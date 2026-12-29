import type { RequestHandler } from 'express';
import { UserModel } from '../models/userModel';
import type { Role } from '../constants/roles';
import { verifyAccessToken, type TokenPayload } from '../services/tokenService';
import { AppError, forbidden, unauthorized } from '../utils/appError';
import { asyncHandler, currentUser } from '../utils/http';

const readBearerToken = (header?: string): string | undefined => {
  const [scheme, token] = header?.split(' ') ?? [];
  return scheme?.toLowerCase() === 'bearer' ? token : undefined;
};

const decode = (token: string): TokenPayload => {
  try {
    return verifyAccessToken(token);
  } catch (cause) {
    throw new AppError(403, 'Invalid token', { cause });
  }
};

/** Requires a valid access token of an active account. The role always comes from the database. */
export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const token = readBearerToken(req.headers.authorization);
  if (!token) throw unauthorized('No token provided');

  const payload = decode(token);
  const user = await UserModel.findById(payload.userId).select('role isActive isDeleted tokenVersion').lean();
  if (!user || !user.isActive || user.isDeleted) throw unauthorized('Account is deactivated or unauthorized');
  if ((user.tokenVersion ?? 0) !== payload.tokenVersion) throw unauthorized('Session has expired, please sign in again');

  req.user = { userId: user._id.toString(), role: user.role };
  next();
});

/** Restricts a route to the given roles. Use after `authenticate`. */
export const requireRole =
  (roles: readonly Role[], message = 'Access denied'): RequestHandler =>
  (req, _res, next) => {
    next(roles.includes(currentUser(req).role) ? undefined : forbidden(message));
  };

export const requireAdmin = requireRole(['ADMIN'], 'Access denied. Admins only.');
