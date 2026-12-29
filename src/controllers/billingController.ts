import type { InvoiceStatus } from '../constants/statuses';
import * as billGeneration from '../domain/billing/billGeneration';
import * as billListings from '../domain/billing/billListings';
import * as payments from '../domain/billing/payments';
import * as invoiceService from '../services/invoiceService';
import { asyncHandler, currentUser, queryString, sendSuccess } from '../utils/http';
import { readPagination } from '../utils/pagination';

export const generateBills = asyncHandler(async ({ query }, res) => {
  const date = queryString(query.date);
  const retries = query.retry === 'true' ? Number(queryString(query.maxRetries) ?? 1) : 0;
  const data = await billGeneration.generateMonthlyBills({ date: date ? new Date(date) : undefined, retries });
  sendSuccess(res, 'Billing generation completed successfully', data);
});

export const recordPayment = asyncHandler(async (req, res) => {
  const { userId, billId, amountReceived, amountReceivedDate, paymentMode } = req.body as {
    userId: string;
    billId: string;
    amountReceived: number;
    amountReceivedDate?: string;
    paymentMode?: string;
  };
  const data = await payments.recordPayment({
    userId,
    billId,
    amount: amountReceived,
    receivedAt: amountReceivedDate,
    paymentMode,
  });
  sendSuccess(res, 'Bills updated successfully', data);
});

export const listMyBills = asyncHandler(async (req, res) => {
  const pagination = readPagination(req.query);
  const status = queryString(req.query.status);
  const data = await billListings.listCustomerBills(currentUser(req).userId, pagination, status);
  sendSuccess(res, 'Bills fetched successfully', data);
});

export const listAllBills = asyncHandler(async (req, res) => {
  const { query } = req;
  const filter = {
    status: queryString(query.status),
    userId: queryString(query.userId),
    startDate: queryString(query.startDate),
    endDate: queryString(query.endDate),
    searchText: queryString(query.searchText),
  };
  const data = await billListings.listAllBills(currentUser(req).userId, filter, readPagination(query));
  sendSuccess(res, data.bills.length > 0 ? 'Bills fetched successfully' : 'No bills found', data);
});

export const listInvoices = asyncHandler(async (req, res) => {
  const status = (queryString(req.query.status) ?? 'ISSUED') as InvoiceStatus;
  const data = await invoiceService.listInvoices(currentUser(req).userId, status, readPagination(req.query));
  sendSuccess(res, 'Invoices fetched successfully', data);
});

export const markInvoicePaid = asyncHandler(async (req, res) => {
  const invoice = await invoiceService.markInvoicePaid(queryString(req.query.invoiceId) ?? '');
  sendSuccess(res, 'Invoice marked as paid', invoice);
});
