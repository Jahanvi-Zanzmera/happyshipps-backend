import cron from 'node-cron';
import { generatePendingBills } from '../domain/billing/billGeneration';
import { logger } from '../utils/logger';

/** Midnight on the first day of each month. */
const SCHEDULE = '0 0 1 * *';

const run = async (): Promise<void> => {
  try {
    const details = await generatePendingBills();
    logger.info('Monthly billing finished', { bills: details.length });
  } catch (error) {
    logger.error('Monthly billing failed', { error });
  }
};

export const startMonthlyBillingJob = (): void => {
  cron.schedule(SCHEDULE, run, { timezone: 'UTC', noOverlap: true });
};
