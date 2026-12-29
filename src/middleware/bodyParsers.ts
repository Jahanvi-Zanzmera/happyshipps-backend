import express, { type Request, type RequestHandler } from 'express';
import { rejectOperators } from './rejectOperators';

const DEFAULT_LIMIT = '2mb';
const LARGE_LIMIT = '50mb';
/** Bulk routes read their body with `parseLargeBody`, after the user is authenticated. */
const LARGE_BODY_PATHS = ['/v1/api/admin/order/import', '/v1/api/admin/order/mapping'];

const isLargeBodyPath = (path: string): boolean =>
  LARGE_BODY_PATHS.includes(path.toLowerCase().replace(/\/+$/, ''));

const keepRawBody = (req: Request, _res: unknown, buffer: Buffer): void => {
  if (req.originalUrl.startsWith('/v1/api/webhook')) req.rawBody = buffer;
};

const parseJson = express.json({
  limit: DEFAULT_LIMIT,
  verify: (req, res, buffer) => keepRawBody(req as Request, res, buffer),
});

const parseDefaultJson: RequestHandler = (req, res, next) => {
  if (isLargeBodyPath(req.path)) next();
  else parseJson(req, res, next);
};

export const parseBody: RequestHandler[] = [
  parseDefaultJson,
  express.urlencoded({ limit: DEFAULT_LIMIT, extended: true }),
  rejectOperators,
];

export const parseLargeBody: RequestHandler[] = [express.json({ limit: LARGE_LIMIT }), rejectOperators];
