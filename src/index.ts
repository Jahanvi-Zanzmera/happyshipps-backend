import { app } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env } from './config/env';
import { startMonthlyBillingJob } from './jobs/monthlyBillingJob';
import { logger } from './utils/logger';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const start = async (): Promise<void> => {
  await connectDatabase();
  const server = app.listen(env.port, () => logger.info('Server started', { port: env.port }));
  if (env.monthlyBillingJobEnabled) startMonthlyBillingJob();

  const shutDown = (signal: string): void => {
    logger.info('Shutting down', { signal });
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    server.close(() => {
      disconnectDatabase()
        .then(() => process.exit(0))
        .catch(() => process.exit(1));
    });
  };
  process.once('SIGINT', shutDown);
  process.once('SIGTERM', shutDown);
};

start().catch((error: unknown) => {
  logger.error('The server could not be started', { error });
  process.exit(1);
});
