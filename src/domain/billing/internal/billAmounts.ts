import type { BillStatus } from '../../../constants/statuses';
import type { BillService } from '../../../models/billingModel';
import type { Order } from '../../../models/orderModel';
import type { QuotedRate, ShippingRate } from '../../../models/shippingRateModel';
import { startOfMonth } from '../../../utils/dates';

const DUE_DAY = 15;
const DAY_MS = 24 * 60 * 60 * 1000;
const UNKNOWN_SERVICE = { serviceName: 'Standard', carrier: 'Default' };

type Charges = Pick<Order, 'price' | 'discrepancyCharge' | 'signatureCharge'>;

export interface BillTotals {
  services: BillService[];
  totalAmount: number;
  totalFreightCharge: number;
  payableAmount: number;
}

export const freightCharge = ({ discrepancyCharge, signatureCharge }: Partial<Charges>): number =>
  (discrepancyCharge ?? 0) + (signatureCharge ?? 0);

export const billStatus = (paidAmount: number, payableAmount: number): BillStatus => {
  if (paidAmount <= 0) return 'UNPAID';
  return paidAmount >= payableAmount ? 'PAID' : 'PARTIAL_PAID';
};

/** The first and last day of the month, as stored on bills. */
export const billingPeriod = (date: Date): { from: Date; to: Date } => ({
  from: startOfMonth(date),
  to: new Date(startOfMonth(date, 1).getTime() - DAY_MS),
});

/** Bills are due in the middle of the month after the billed one. */
export const dueDate = (date: Date): Date => {
  const due = startOfMonth(date, 1);
  due.setUTCDate(DUE_DAY);
  return due;
};

/** The rate behind the customer's selection, when the quote groups its rates by service. */
export const findSelectedRate = (quote?: ShippingRate): QuotedRate | undefined => {
  const { service, rateId } = quote?.selectedRate ?? {};
  if (!service) return undefined;
  return quote?.rates[service.toLowerCase()]?.find(({ id }) => id === rateId);
};

export const serviceOf = (quote?: ShippingRate): Pick<BillService, 'serviceName' | 'carrier'> => {
  const rate = findSelectedRate(quote);
  return rate ? { serviceName: rate.service, carrier: rate.provider } : UNKNOWN_SERVICE;
};

export interface Charge {
  service: Pick<BillService, 'serviceName' | 'carrier'>;
  price: number;
  freight: number;
}

/** Adds up charges with one line per service and carrier. */
export const addUpCharges = (charges: Charge[]): BillTotals => {
  const lines = new Map<string, BillService>();
  let totalAmount = 0;
  let totalFreightCharge = 0;
  for (const { service, price, freight } of charges) {
    const key = JSON.stringify([service.serviceName, service.carrier]);
    const line = lines.get(key) ?? { ...service, totalAmount: 0, count: 0 };
    line.totalAmount += price;
    line.count += 1;
    lines.set(key, line);
    totalAmount += price;
    totalFreightCharge += freight;
  }
  return {
    services: [...lines.values()],
    totalAmount,
    totalFreightCharge,
    payableAmount: totalAmount + totalFreightCharge,
  };
};
