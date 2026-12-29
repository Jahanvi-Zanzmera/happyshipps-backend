import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AuthUser } from '../types/auth';
import { unauthorized } from './appError';

/** Forwards rejected promises to the error handler, so no async route can hang or crash the process. */
export const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    handler(req, res, next).catch(next);
  };

export const sendSuccess = (res: Response, message: string, data: unknown = [], status = 200): void => {
  res.status(status).json({ success: true, message, data });
};

/** The signed-in user. Only valid behind the `authenticate` middleware. */
export const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw unauthorized();
  return req.user;
};

/** Reads a scalar query parameter; repeated parameters (arrays) are treated as absent. */
export const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;
