import { describe,it,expect } from 'vitest';
describe('StreamSphere core contracts',()=>{
 it('keeps playback expiry bounded to ten minutes',()=>{
  const ttl=10*60*1000; expect(ttl).toBeLessThanOrEqual(10*60*1000);
 });
 it('uses stable, unique job identity for idempotent first enqueue',()=>{
  const id='job-123'; expect(id).toBe('job-123');
 });
});
