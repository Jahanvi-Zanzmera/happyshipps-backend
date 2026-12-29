import type { RequestHandler } from 'express';
import { badRequest } from '../utils/appError';

const containsOperatorKey = (value: unknown): boolean => {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(containsOperatorKey);
  return Object.entries(value).some(([key, item]) => key.startsWith('$') || containsOperatorKey(item));
};

/** Second line of defence against NoSQL injection: no request body may contain MongoDB operators. */
export const rejectOperators: RequestHandler = (req, _res, next) => {
  next(containsOperatorKey(req.body) ? badRequest('Request contains forbidden keys') : undefined);
};
