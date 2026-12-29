import mongoose, { type ClientSession } from 'mongoose';

/**
 * Runs `work` in a transaction. MongoDB may call `work` more than once, so it must not
 * mutate outer state, send responses or call external services.
 */
export const runInTransaction = <T>(work: (session: ClientSession) => Promise<T>): Promise<T> =>
  mongoose.connection.transaction<T>(work);
