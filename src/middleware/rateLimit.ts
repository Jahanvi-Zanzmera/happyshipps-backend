import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import { env } from '../config/env';

const MINUTE = 60_000;

const createLimiter = (windowMs: number, limit: number, skipSuccessfulRequests = false): RateLimitRequestHandler =>
  rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.rateLimitDisabled,
    message: { success: false, message: 'Too many requests, please try again later', data: [] },
  });

export const apiLimiter = createLimiter(MINUTE, 600);
/** Counts failed attempts only, so users who share an IP address are not locked out. */
export const signInLimiter = createLimiter(15 * MINUTE, 20, true);
/** For endpoints that send messages or check one-time codes. */
export const sensitiveLimiter = createLimiter(15 * MINUTE, 20);
/** For public endpoints that query prices. */
export const publicLimiter = createLimiter(MINUTE, 60);
