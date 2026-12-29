import type { ErrorRequestHandler, RequestHandler } from 'express';
import { isAxiosError } from 'axios';
import { Error as MongooseError } from 'mongoose';
import { MulterError } from 'multer';
import { AppError, badRequest, notFound } from '../utils/appError';
import { logger } from '../utils/logger';

const isBodyParserError = (error: unknown): error is Error & { status: number; expose: boolean } =>
  error instanceof Error && 'status' in error && 'expose' in error && error.expose === true;

const isDuplicateKeyError = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 11000;

const bodyParserMessage = (status: number): string =>
  status === 413 ? 'Request body is too large' : 'Invalid request body';

/** Turns any thrown value into an error that is safe to show to the client. */
const toAppError = (error: unknown): AppError => {
  if (error instanceof AppError) return error;
  if (error instanceof MongooseError.ValidationError) {
    return badRequest('Validation error', { errors: Object.values(error.errors).map(({ message }) => message) });
  }
  if (error instanceof MongooseError.CastError) return badRequest('Invalid data format');
  if (error instanceof MulterError) return badRequest('File upload error', { errors: [error.message] });
  if (isDuplicateKeyError(error)) return new AppError(409, 'This record already exists');
  if (isBodyParserError(error)) return new AppError(error.status, bodyParserMessage(error.status));
  if (isAxiosError(error)) return new AppError(502, 'An external service could not process the request', { cause: error });
  return new AppError(500, 'Internal server error', { cause: error });
};

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(notFound('Route not found'));
};

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  const appError = toAppError(error);
  if (appError.status >= 500) {
    logger.error('Request failed', { method: req.method, path: req.path, error: appError.cause ?? appError });
  }
  if (res.headersSent) {
    next(error);
    return;
  }
  res.status(appError.status).json({
    success: false,
    message: appError.message,
    data: appError.data,
    ...(appError.errors === undefined ? {} : { errors: appError.errors }),
  });
};
