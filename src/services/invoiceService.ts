import type { InvoiceStatus } from '../constants/statuses';
import { InvoiceModel } from '../models/invoiceModel';
import { notFound } from '../utils/appError';
import type { Pagination } from '../utils/pagination';

export const listInvoices = (userId: string, status: InvoiceStatus, { skip, limit }: Pagination) =>
  InvoiceModel.find({ userId, status }).sort({ invoiceDate: -1, _id: 1 }).skip(skip).limit(limit).lean();

export const markInvoicePaid = async (invoiceId: string) => {
  const invoice = await InvoiceModel.findByIdAndUpdate(
    invoiceId,
    { $set: { status: 'PAID' } },
    { returnDocument: 'after' },
  ).lean();
  if (!invoice) throw notFound('Invoice not found');
  return invoice;
};
