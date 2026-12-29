import { BillingModel } from '../../models/billingModel';
import { startOfMonth } from '../../utils/dates';
import { generateBillId } from '../../utils/ids';
import { logger } from '../../utils/logger';
import { runInTransaction } from '../../utils/transaction';
import type { ImportedBills, ImportedCharge } from './billing.types';
import { addUpCharges, billingPeriod, dueDate } from './internal/billAmounts';

const BILLING_DAY_OFFSET = 14;
const SECOND_MS = 1000;
const DAY_MS = 24 * 60 * 60 * SECOND_MS;

const groupBy = <T>(items: T[], key: (item: T) => string): T[][] => {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
};

const monthKey = ({ orderDate }: ImportedCharge): string => startOfMonth(orderDate).toISOString();

const saveBills = (charges: ImportedCharge[]): Promise<number> =>
  runInTransaction(async (session) => {
    const months = groupBy(charges, monthKey);
    for (const month of months) {
      const [{ userId, orderDate }] = month;
      const totals = addUpCharges(
        month.map(({ carrier, price }) => ({ service: { serviceName: carrier, carrier }, price, freight: 0 })),
      );
      const { from } = billingPeriod(orderDate);
      await BillingModel.create(
        [
          {
            _id: await generateBillId(BillingModel, session),
            userId,
            // Imported bills end at the last second of the month, which keeps them apart from generated ones.
            billingPeriod: { from, to: new Date(startOfMonth(orderDate, 1).getTime() - SECOND_MS) },
            billingDate: new Date(from.getTime() + BILLING_DAY_OFFSET * DAY_MS),
            dueDate: dueDate(orderDate),
            orders: month.map(({ orderId }) => orderId),
            ...totals,
            pendingAmount: totals.payableAmount,
          },
        ],
        { session },
      );
    }
    return months.length;
  });

/** Creates one bill per customer and month for imported orders. One customer failing does not stop the others. */
export const createImportedBills = async (charges: ImportedCharge[]): Promise<ImportedBills> => {
  const result: ImportedBills = { billsGenerated: 0, errors: [] };
  for (const customerCharges of groupBy(charges, ({ userId }) => userId)) {
    const [{ userId }] = customerCharges;
    try {
      result.billsGenerated += await saveBills(customerCharges);
    } catch (error) {
      logger.error('Imported orders could not be billed', { userId, error });
      result.errors.push(`Error generating billing for user ${userId}`);
    }
  }
  return result;
};
