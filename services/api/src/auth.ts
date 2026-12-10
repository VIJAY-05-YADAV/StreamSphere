import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction } from 'express';
import { prisma } from './db';
const secret = process.env.JWT_SECRET || 'dev-secret-change-me';
export const hashPassword = (p:string) => bcrypt.hash(p, 10);
export const verifyPassword = (p:string,h:string) => bcrypt.compare(p,h);
export function tokenFor(user:{id:string;role:string;email:string}) {
  return jwt.sign({sub:user.id, role:user.role, email:user.email}, secret, {expiresIn:'2h'});
}
export interface AuthedRequest extends Request { user?: {id:string;role:string;email:string} }
export function auth(req:AuthedRequest,res:Response,next:NextFunction) {
  const raw=req.headers.authorization?.replace(/^Bearer /,'');
  if(!raw) return res.status(401).json({error:{code:'UNAUTHORIZED',message:'Sign in required'}});
  try { const p:any=jwt.verify(raw,secret); req.user={id:p.sub,role:p.role,email:p.email}; next(); }
  catch { return res.status(401).json({error:{code:'TOKEN_INVALID',message:'Session expired; sign in again'}}); }
}
export const allow = (...roles:string[]) => (req:AuthedRequest,res:Response,next:NextFunction) => {
  if(!req.user || !roles.includes(req.user.role)) return res.status(403).json({error:{code:'FORBIDDEN',message:'Insufficient permissions'}});
  next();
};
export async function activeSubscription(userId:string) {
  const sub=await prisma.subscription.findUnique({where:{userId}});
  return !!sub && sub.status==='ACTIVE' && sub.expiresAt > new Date();
}
