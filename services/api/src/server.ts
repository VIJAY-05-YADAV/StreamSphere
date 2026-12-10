import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { z } from 'zod';
import { prisma } from './db';
import { auth, allow, AuthedRequest, hashPassword, verifyPassword, tokenFor, activeSubscription } from './auth';
import type { Response, NextFunction, RequestHandler } from 'express';
import { mediaQueue } from './queue';

const app=express();
app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}));
app.use(cors({origin:process.env.WEB_ORIGIN?.split(',') || true}));
app.use(express.json({limit:'2mb'}));
app.use(morgan('dev'));
app.use((req,res,next)=>{(req as any).requestId=crypto.randomUUID();res.setHeader('x-request-id',(req as any).requestId);next();});
app.use('/api/auth',rateLimit({windowMs:15*60*1000,limit:100}));
app.use('/uploads',express.static(process.env.UPLOAD_DIR || './uploads'));
const uploadDir=process.env.UPLOAD_DIR || './uploads'; fs.mkdirSync(uploadDir,{recursive:true});
const upload=multer({dest:uploadDir,limits:{fileSize:500*1024*1024},fileFilter:(_r,f,cb)=>cb(null,['video/mp4','video/webm','video/quicktime'].includes(f.mimetype))});
const wrap = (
  fn: (req: AuthedRequest, res: Response, next: NextFunction) => unknown
): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
};

app.get('/api/health',(_req,res)=>res.json({status:'ok',service:'streamsphere-api',time:new Date().toISOString()}));
app.get('/api/ready',wrap(async(_req,res)=>{await prisma.$queryRaw`SELECT 1`;res.json({status:'ready'});}));
const openapiPath=path.resolve(process.cwd(),'openapi.yaml');
const openapiDoc=YAML.parse(fs.readFileSync(openapiPath,'utf8'));
app.use('/api-docs',swaggerUi.serve,swaggerUi.setup(openapiDoc));

app.post('/api/auth/login',wrap(async(req,res)=>{
 const schema=z.object({email:z.string().email(),password:z.string().min(8)});
 const input=schema.parse(req.body); const user=await prisma.user.findUnique({where:{email:input.email}});
 if(!user || !(await verifyPassword(input.password,user.passwordHash))) return res.status(401).json({error:{code:'BAD_CREDENTIALS',message:'Email or password is incorrect'}});
 res.json({token:tokenFor(user),user:{id:user.id,name:user.name,email:user.email,role:user.role}});
}));
app.get('/api/auth/me',auth,wrap(async(req:AuthedRequest,res)=>{const u=await prisma.user.findUnique({where:{id:req.user!.id},select:{id:true,name:true,email:true,role:true,subscription:true}});res.json(u);}));

app.get('/api/catalog',wrap(async(req,res)=>{
 const page=Math.max(1,Number(req.query.page)||1), limit=Math.min(50,Math.max(1,Number(req.query.limit)||24));
 const q=String(req.query.q||''), category=String(req.query.category||'');
 const where:any={status:'PUBLISHED',...(category?{category}:{}) ,...(q?{OR:[{title:{contains:q,mode:'insensitive'}},{description:{contains:q,mode:'insensitive'}}]}:{})};
 const [items,total]=await Promise.all([prisma.content.findMany({where,orderBy:{createdAt:'desc'},skip:(page-1)*limit,take:limit}),prisma.content.count({where})]);
 res.json({items,total,page,limit});
}));
app.get('/api/catalog/:id',wrap(async(req,res)=>{const item=await prisma.content.findUnique({where:{id:req.params.id}});if(!item||item.status!=='PUBLISHED')return res.status(404).json({error:{code:'NOT_FOUND',message:'Title not found'}});res.json(item);}));
app.post('/api/catalog',auth,allow('ADMIN','EDITOR'),wrap(async(req:AuthedRequest,res)=>{
 const s=z.object({title:z.string().min(2),description:z.string().optional(),category:z.string().min(2),genre:z.string().optional(),year:z.number().int().min(1900).max(2100).optional(),duration:z.number().int().nonnegative().optional(),posterUrl:z.string().optional(),videoUrl:z.string().url().optional(),isPremium:z.boolean().optional()});
 const data=s.parse(req.body);const item=await prisma.content.create({data:{...data,status:'DRAFT'}});res.status(201).json(item);
}));
app.patch('/api/catalog/:id',auth,allow('ADMIN','EDITOR'),wrap(async(req,res)=>{
 const data=z.object({title:z.string().min(2).optional(),description:z.string().optional(),category:z.string().optional(),status:z.enum(['DRAFT','PROCESSING','READY','PUBLISHED','ARCHIVED','FAILED']).optional(),isPremium:z.boolean().optional()}).parse(req.body);
 const item=await prisma.content.update({where:{id:req.params.id},data});res.json(item);
}));
app.post('/api/catalog/:id/publish',auth,allow('ADMIN','EDITOR'),wrap(async(req,res)=>{
 const item=await prisma.content.update({where:{id:req.params.id},data:{status:'PUBLISHED'}});res.json(item);
}));
app.post('/api/media/upload/:contentId',auth,allow('ADMIN','EDITOR','MEDIA_OPS'),upload.single('file'),wrap(async(req:AuthedRequest,res)=>{
 if(!req.file)return res.status(400).json({error:{code:'FILE_REQUIRED',message:'Upload a supported video file'}});
 const content=await prisma.content.findUnique({where:{id:req.params.contentId}});if(!content)return res.status(404).json({error:{code:'NOT_FOUND',message:'Content not found'}});
 const asset=await prisma.mediaAsset.create({data:{contentId:content.id,filename:req.file.originalname,mimeType:req.file.mimetype,size:req.file.size,storageKey:req.file.filename}});
 await prisma.content.update({where:{id:content.id},data:{videoUrl:`/uploads/${req.file.filename}`}});
 const job=await prisma.processingJob.create({data:{contentId:content.id}});
 await mediaQueue.add('process-media',{jobId:job.id,contentId:content.id,assetId:asset.id},{jobId:job.id,attempts:3,backoff:{type:'exponential',delay:1500},removeOnComplete:100});
 await prisma.content.update({where:{id:content.id},data:{status:'PROCESSING'}});
 res.status(202).json({asset,job});
}));
app.get(
  '/api/media/jobs',
  auth,
  allow('ADMIN', 'MEDIA_OPS', 'EDITOR'),
  wrap(async (_req, res) => {
    const jobs = await prisma.processingJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        content: {
          select: { title: true },
        },
      },
    });

    return res.json(jobs);
  })
);
app.post('/api/media/jobs/:id/retry',auth,allow('ADMIN','MEDIA_OPS'),wrap(async(req,res)=>{
 const job=await prisma.processingJob.findUnique({where:{id:req.params.id}});if(!job)return res.status(404).json({error:{code:'NOT_FOUND',message:'Job not found'}});
 await prisma.processingJob.update({where:{id:job.id},data:{status:'QUEUED',error:null}});
 await mediaQueue.add('process-media',{jobId:job.id,contentId:job.contentId},{jobId:job.id+':retry:'+Date.now(),attempts:3,backoff:{type:'exponential',delay:1500}});
 res.json({queued:true});
}));
app.post('/api/playback/:contentId/authorize',auth,wrap(async(req:AuthedRequest,res)=>{
 const content=await prisma.content.findUnique({where:{id:req.params.contentId}});
 if(!content||content.status!=='PUBLISHED')return res.status(404).json({error:{code:'NOT_FOUND',message:'Title unavailable'}});
 if(content.isPremium && !(await activeSubscription(req.user!.id)))return res.status(403).json({error:{code:'ENTITLEMENT_REQUIRED',message:'An active subscription is required'}});
 const deviceId=String(req.body.deviceId||'web').slice(0,100);
 const live=await prisma.playbackSession.count({where:{userId:req.user!.id,revokedAt:null,expiresAt:{gt:new Date()}}});
 if(live>=3)return res.status(409).json({error:{code:'DEVICE_LIMIT',message:'Maximum 3 active devices reached'}});
 const token=crypto.randomBytes(32).toString('hex'), expiresAt=new Date(Date.now()+10*60*1000);
 await prisma.playbackSession.create({data:{userId:req.user!.id,contentId:content.id,tokenHash:crypto.createHash('sha256').update(token).digest('hex'),deviceId,expiresAt}});
 res.json({playbackToken:token,expiresAt,videoUrl:content.videoUrl});
}));
app.post('/api/playback/validate',auth,wrap(async(req:AuthedRequest,res)=>{
 const token=String(req.body.playbackToken||'');const tokenHash=crypto.createHash('sha256').update(token).digest('hex');
 const session=await prisma.playbackSession.findFirst({where:{userId:req.user!.id,tokenHash,revokedAt:null,expiresAt:{gt:new Date()}}});
 if(!session)return res.status(403).json({valid:false,error:'Playback token expired or revoked'});res.json({valid:true,contentId:session.contentId});
}));
app.post('/api/playback/:contentId/progress',auth,wrap(async(req:AuthedRequest,res)=>{
 const seconds=z.number().int().min(0).max(86400).parse(req.body.seconds);
 const content=await prisma.content.findUnique({where:{id:req.params.contentId}});
 if(!content)return res.status(404).json({error:{code:'NOT_FOUND',message:'Content not found'}});
 const completed=content.duration>0 && seconds>=content.duration*60;
 const progress=await prisma.watchProgress.upsert({
  where:{userId_contentId:{userId:req.user!.id,contentId:content.id}},
  create:{userId:req.user!.id,contentId:content.id,seconds,completed},
  update:{seconds,completed}
 });
 res.json(progress);
}));
app.get('/api/progress',auth,wrap(async(req:AuthedRequest,res)=>res.json(await prisma.watchProgress.findMany({where:{userId:req.user!.id},include:{content:true},orderBy:{updatedAt:'desc'}}))));
app.get('/api/playlists',auth,wrap(async(req:AuthedRequest,res)=>res.json(await prisma.playlist.findMany({where:{userId:req.user!.id},include:{items:{include:{content:true}}}}))));
app.post('/api/playlists',auth,wrap(async(req:AuthedRequest,res)=>{const name=z.string().min(1).max(80).parse(req.body.name);res.status(201).json(await prisma.playlist.create({data:{userId:req.user!.id,name}}));}));
app.post('/api/playlists/:id/items',auth,wrap(async(req:AuthedRequest,res)=>{
 const list=await prisma.playlist.findFirst({where:{id:req.params.id,userId:req.user!.id}});if(!list)return res.status(404).json({error:{code:'NOT_FOUND',message:'Playlist not found'}});
 res.status(201).json(await prisma.playlistItem.create({data:{playlistId:list.id,contentId:z.string().parse(req.body.contentId)}}));
}));
app.delete('/api/playlists/:id/items/:itemId',auth,wrap(async(req:AuthedRequest,res)=>{
 const list=await prisma.playlist.findFirst({where:{id:req.params.id,userId:req.user!.id}});if(!list)return res.sendStatus(404);
 await prisma.playlistItem.deleteMany({where:{id:req.params.itemId,playlistId:list.id}});res.sendStatus(204);
}));
app.get('/api/subscription',auth,wrap(async(req:AuthedRequest,res)=>res.json(await prisma.subscription.findUnique({where:{userId:req.user!.id}}))));
app.post('/api/subscription/activate',auth,wrap(async(req:AuthedRequest,res)=>{
 const plan=z.enum(['Basic','Premium','Family']).parse(req.body.plan||'Premium');
 const sub=await prisma.subscription.upsert({where:{userId:req.user!.id},create:{userId:req.user!.id,plan,status:'ACTIVE',expiresAt:new Date(Date.now()+30*86400000)},update:{plan,status:'ACTIVE',startedAt:new Date(),expiresAt:new Date(Date.now()+30*86400000)}});
 res.json({subscription:sub,payment:{provider:'sandbox',status:'approved',reference:'TEST-'+crypto.randomUUID()}});
}));
app.get('/api/admin/overview',auth,allow('ADMIN','SUPPORT','MEDIA_OPS'),wrap(async(_req,res)=>{
 const [users,titles,published,jobs,activeSubs]=await Promise.all([prisma.user.count(),prisma.content.count(),prisma.content.count({where:{status:'PUBLISHED'}}),prisma.processingJob.count({where:{status:{in:['QUEUED','PROCESSING','FAILED']}}}),prisma.subscription.count({where:{status:'ACTIVE',expiresAt:{gt:new Date()}}})]);
 res.json({users,titles,published,jobs,activeSubs});
}));
app.get('/api/admin/users',auth,allow('ADMIN','SUPPORT'),wrap(async(_req,res)=>res.json(await prisma.user.findMany({select:{id:true,name:true,email:true,role:true,createdAt:true},take:100,orderBy:{createdAt:'desc'}}))));
app.get('/api/analytics/watch',auth,allow('ADMIN','MEDIA_OPS','SUPPORT'),wrap(async(_req,res)=>{
 const rows=await prisma.watchProgress.findMany({include:{content:{select:{title:true,category:true}}},take:1000});
 const byTitle:any={};rows.forEach(r=>byTitle[r.content.title]=(byTitle[r.content.title]||0)+r.seconds);
 res.json({totalSessions:rows.length,totalWatchSeconds:rows.reduce((a,r)=>a+r.seconds,0),topTitles:Object.entries(byTitle).sort((a:any,b:any)=>b[1]-a[1]).slice(0,8).map(([title,seconds])=>({title,seconds}))});
}));
app.use((err:any,req:any,res:any,_next:any)=>{console.error(JSON.stringify({level:'error',requestId:req.requestId,message:err.message}));if(err instanceof z.ZodError)return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid request data',details:err.issues}});res.status(err.status||500).json({error:{code:'INTERNAL_ERROR',message:err.status?err.message:'Unexpected server error',requestId:req.requestId}});});
const server=app.listen(Number(process.env.API_PORT)||4000,()=>console.log('StreamSphere API listening on 4000'));
process.on('SIGTERM',async()=>{server.close();await prisma.$disconnect();process.exit(0);});
export default app;
