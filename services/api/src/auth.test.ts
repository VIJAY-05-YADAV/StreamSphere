import { describe, it, expect, vi } from 'vitest';
import type { Response, NextFunction } from 'express';
import {
  hashPassword,
  verifyPassword,
  tokenFor,
  auth,
  allow,
  type AuthedRequest,
} from './auth';
import jwt from 'jsonwebtoken';

function mockResponse() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

describe('StreamSphere authentication and authorization', () => {
  it('hashes passwords securely', async () => {
    const hash = await hashPassword('Password123!');
    expect(hash).not.toBe('Password123!');
    expect(hash).toMatch(/^\$2[aby]\$/);
  });

  it('verifies correct and incorrect passwords', async () => {
    const hash = await hashPassword('Password123!');
    await expect(verifyPassword('Password123!', hash)).resolves.toBe(true);
    await expect(verifyPassword('WrongPassword', hash)).resolves.toBe(false);
  });

  it('generates a valid JWT with user claims', () => {
    const token = tokenFor({
      id: 'user-123',
      role: 'VIEWER',
      email: 'viewer@streamsphere.test',
    });

    const payload = jwt.decode(token) as jwt.JwtPayload;

    expect(payload.sub).toBe('user-123');
    expect(payload.role).toBe('VIEWER');
    expect(payload.email).toBe('viewer@streamsphere.test');
  });

  it('sets JWT expiry to two hours', () => {
    const token = tokenFor({
      id: 'user-123',
      role: 'VIEWER',
      email: 'viewer@streamsphere.test',
    });

    const payload = jwt.decode(token) as jwt.JwtPayload;
    expect(payload.exp! - payload.iat!).toBe(2 * 60 * 60);
  });

  it('rejects requests without a bearer token', () => {
    const req = { headers: {} } as AuthedRequest;
    const res = mockResponse();
    const next = vi.fn() as unknown as NextFunction;

    auth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects invalid JWT tokens', () => {
    const req = {
      headers: { authorization: 'Bearer invalid-token' },
    } as AuthedRequest;
    const res = mockResponse();
    const next = vi.fn() as unknown as NextFunction;

    auth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows authorized roles and rejects unauthorized roles', () => {
    const next = vi.fn() as unknown as NextFunction;
    const res = mockResponse();

    const allowedReq = {
      user: { id: 'admin-1', role: 'ADMIN', email: 'admin@test.com' },
    } as AuthedRequest;

    allow('ADMIN', 'SUPPORT')(allowedReq, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    const deniedReq = {
      user: { id: 'viewer-1', role: 'VIEWER', email: 'viewer@test.com' },
    } as AuthedRequest;

    const deniedNext = vi.fn() as unknown as NextFunction;
    const deniedRes = mockResponse();

    allow('ADMIN', 'SUPPORT')(deniedReq, deniedRes, deniedNext);
    expect(deniedRes.status).toHaveBeenCalledWith(403);
    expect(deniedNext).not.toHaveBeenCalled();
  });
});
