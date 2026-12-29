import mongoose from 'mongoose';
import { env } from './env';
import { logger } from '../utils/logger';

let connection: Promise<typeof mongoose> | null = null;

mongoose.connection.on('error', (error) => logger.error('MongoDB connection error', error));
mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));

/** Connects once and reuses the connection, so it is safe to call on every serverless invocation. */
export const connectDatabase = (): Promise<typeof mongoose> => {
  connection ??= mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 30_000 }).catch((error) => {
    connection = null;
    throw error;
  });
  return connection;
};

export const disconnectDatabase = async (): Promise<void> => {
  connection = null;
  await mongoose.disconnect();
};
