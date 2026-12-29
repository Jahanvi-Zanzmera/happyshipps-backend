import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { requireConfig } from '../config/env';
import { unauthorized } from '../utils/appError';
import { queryString } from '../utils/http';

const SIGNATURE_PREFIX = 'hmac-sha256-hex=';

const isEqual = (actual: string, expected: string): boolean => {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
};

/** EasyPost signs the raw request body with the webhook secret. */
export const verifyEasyPostSignature: RequestHandler = (req, _res, next) => {
  const secret = requireConfig('EASYPOST_WEBHOOK_SECRET').normalize('NFKD');
  const digest = createHmac('sha256', secret)
    .update(req.rawBody ?? '')
    .digest('hex');
  const signature = req.get('x-hmac-signature') ?? '';
  if (!isEqual(signature, `${SIGNATURE_PREFIX}${digest}`)) throw unauthorized('Invalid webhook signature');
  next();
};

/** Shippo is given a webhook URL that carries a secret token. */
export const verifyShippoToken: RequestHandler = (req, _res, next) => {
  const expected = requireConfig('SHIPPO_WEBHOOK_TOKEN');
  if (!isEqual(queryString(req.query.token) ?? '', expected)) throw unauthorized('Invalid webhook token');
  next();
};
