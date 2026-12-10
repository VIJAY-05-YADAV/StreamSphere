import 'dotenv/config';
import { Worker, Job } from 'bullmq';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import { connection } from './queue';
import { prisma } from './db';

const execFileAsync = promisify(execFile);
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
const processedDir = path.join(uploadDir, 'processed');

type MediaJobData = {
  jobId: string;
  contentId: string;
  assetId?: string;
};

type ProbeResult = {
  streams?: Array<{ codec_type?: string }>;
  format?: { duration?: string };
};

function safeUploadPath(storageKey: string): string {
  const resolved = path.resolve(uploadDir, storageKey);
  if (!resolved.startsWith(uploadDir + path.sep)) {
    throw new Error('Invalid media storage path');
  }
  return resolved;
}

async function probeVideo(inputPath: string): Promise<number> {
  const { stdout } = await execFileAsync(
    'ffprobe',
    [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=codec_type',
      '-of', 'json',
      inputPath,
    ],
    { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 }
  );

  const result = JSON.parse(stdout) as ProbeResult;
  const hasVideo = result.streams?.some((stream) => stream.codec_type === 'video');
  const duration = Number(result.format?.duration);

  if (!hasVideo) throw new Error('Uploaded file contains no video stream');
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Invalid or missing video duration');
  }
  if (duration > 6 * 60 * 60) {
    throw new Error('Video duration exceeds the 6-hour limit');
  }

  return duration;
}

async function transcodeVideo(inputPath: string, outputPath: string): Promise<void> {
  const tempOutput = `${outputPath}.tmp.mp4`;

  try {
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.promises.rm(tempOutput, { force: true });

    await execFileAsync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel', 'error',
        '-y',
        '-i', inputPath,
        '-map', '0:v:0',
        '-map', '0:a?',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '23',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-movflags', '+faststart',
        tempOutput,
      ],
      { timeout: 30 * 60 * 1000, maxBuffer: 5 * 1024 * 1024 }
    );

    const outputStat = await fs.promises.stat(tempOutput);
    if (!outputStat.isFile() || outputStat.size < 1024) {
      throw new Error('FFmpeg output is missing or unexpectedly small');
    }

    // Verify the generated MP4 before publishing it.
    await probeVideo(tempOutput);
    await fs.promises.rename(tempOutput, outputPath);
  } catch (error) {
    await fs.promises.rm(tempOutput, { force: true }).catch(() => undefined);
    throw error;
  }
}

const worker = new Worker<MediaJobData>(
  'media-processing',
  async (job: Job<MediaJobData>) => {
    const { jobId, contentId } = job.data;
    const currentAttempt = job.attemptsMade + 1;
    const maxAttempts = Number(job.opts.attempts || 1);

    await prisma.processingJob.update({
      where: { id: jobId },
      data: {
        status: 'PROCESSING',
        attempts: { increment: 1 },
        error: null,
      },
    });

    let outputPath: string | undefined;

    try {
      const content = await prisma.content.findUnique({
        where: { id: contentId },
      });

      if (!content) throw new Error('Content no longer exists');

      const asset = job.data.assetId
        ? await prisma.mediaAsset.findUnique({ where: { id: job.data.assetId } })
        : await prisma.mediaAsset.findFirst({
            where: { contentId },
            orderBy: { createdAt: 'desc' },
          });

      if (!asset || asset.contentId !== contentId) {
        throw new Error('Media asset not found for this content');
      }

      const inputPath = safeUploadPath(asset.storageKey);
      await fs.promises.access(inputPath, fs.constants.R_OK);

      const durationSeconds = await probeVideo(inputPath);
      const outputName = `${contentId}-${jobId}.mp4`;
      outputPath = path.join(processedDir, outputName);

      await transcodeVideo(inputPath, outputPath);

      await prisma.$transaction([
        prisma.processingJob.update({
          where: { id: jobId },
          data: { status: 'COMPLETED', error: null },
        }),
        prisma.content.update({
          where: { id: contentId },
          data: {
            status: 'READY',
            videoUrl: `/uploads/processed/${outputName}`,
            duration: Math.max(1, Math.ceil(durationSeconds / 60)),
          },
        }),
      ]);

      return {
        processed: true,
        contentId,
        output: `/uploads/processed/${outputName}`,
        durationSeconds,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const finalAttempt = currentAttempt >= maxAttempts;

      await prisma.processingJob.update({
        where: { id: jobId },
        data: {
          status: finalAttempt ? 'FAILED' : 'QUEUED',
          error: message.slice(0, 500),
        },
      }).catch((dbError) => {
        console.error('Could not update failed processing job:', dbError);
      });

      await prisma.content.update({
        where: { id: contentId },
        data: { status: finalAttempt ? 'FAILED' : 'PROCESSING' },
      }).catch((dbError) => {
        console.error('Could not update content processing status:', dbError);
      });

      if (outputPath) {
        await fs.promises.rm(outputPath, { force: true }).catch(() => undefined);
      }

      throw error;
    }
  },
  { connection, concurrency: 2 }
);

worker.on('completed', (job) => {
  console.log('media job completed', job.id);
});

worker.on('failed', (job, error) => {
  console.error('media job failed', job?.id, error.message);
});

worker.on('error', (error) => {
  console.error('media worker error', error);
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}; closing media worker`);
  await worker.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
