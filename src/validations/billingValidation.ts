import { body, query } from 'express-validator';
import { INVOICE_STATUSES } from '../constants/statuses';
import { mongoIdBody, optionalText, paginationQuery, requiredAmount, requiredText } from './common';

export const generateBillsRules = [
  query('date').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid date format'),
  query('maxRetries')
    .optional({ values: 'falsy' })
    .isInt({ min: 0, max: 5 })
    .withMessage('maxRetries must be between 0 and 5'),
];
export const listBillsRules = [
  ...paginationQuery(),
  query('userId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid userId format'),
  query(['startDate', 'endDate']).optional({ values: 'falsy' }).isISO8601().withMessage('Invalid date format'),
];
export const recordPaymentRules = [
  mongoIdBody('userId', 'Invalid user ID'),
  requiredText('billId', 'billId is required'),
  requiredAmount('amountReceived'),
  body('amountReceivedDate').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid amountReceivedDate'),
  optionalText('paymentMode'),
];

export const invoiceIdRules = [query('invoiceId').isMongoId().withMessage('Invalid invoiceId ID')];
export const listInvoicesRules = [
  ...paginationQuery(),
  query('status')
    .optional({ values: 'falsy' })
    .toUpperCase()
    .isIn([...INVOICE_STATUSES])
    .withMessage('Invalid status value'),
];
