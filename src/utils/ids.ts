import { randomInt } from 'node:crypto';
import type { ClientSession, Model } from 'mongoose';
import { AppError } from './appError';

const MAX_ATTEMPTS = 10;

const generateUniqueId = async <T extends { _id: string }>(
  model: Model<T>,
  prefix: string,
  session?: ClientSession,
): Promise<string> => {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const id = `${prefix}${randomInt(1_000_000, 10_000_000)}`;
    const existing = await model
      .findById(id)
      .select('_id')
      .session(session ?? null)
      .lean();
    if (!existing) return id;
  }
  throw new AppError(500, 'Could not allocate a unique identifier');
};

/** Customer orders, admin orders and imports share the `HS_` prefix. */
export const generateOrderId = <T extends { _id: string }>(model: Model<T>, session?: ClientSession): Promise<string> =>
  generateUniqueId(model, 'HS_', session);

export const generateBillId = <T extends { _id: string }>(model: Model<T>, session?: ClientSession): Promise<string> =>
  generateUniqueId(model, 'HS_BILL_', session);
