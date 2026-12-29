import { body, param, query, type ValidationChain } from 'express-validator';
import { SHIPMENT_STATUSES } from '../constants/statuses';

/** `HS_1234567`, or the ObjectId that older orders carry. */
export const ORDER_ID = /^(HS_\d+|[a-f\d]{24})$/i;

const MAX_IDS = 1000;
const POSTAL_FIELDS = [
  'name',
  'company',
  'street1',
  'street2',
  'city',
  'state',
  'zip',
  'country',
  'phone',
  'email',
] as const;

/** Rejects numbers and objects, which `matches` and `notEmpty` alone would accept or convert. */
export const requiredText = (field: string, message: string): ValidationChain =>
  body(field).isString().withMessage(message).bail().notEmpty({ ignore_whitespace: true }).withMessage(message);

export const optionalText = (field: string): ValidationChain =>
  body(field)
    .optional({ values: 'null' })
    .custom((value) => typeof value === 'string' || typeof value === 'number')
    .withMessage(`${field} must be a string`)
    .customSanitizer(String);

export const optionalAmount = (field: string): ValidationChain =>
  body(field)
    .optional()
    .isFloat({ min: 0 })
    .withMessage(`${field} must be a non-negative number`)
    .toFloat();

export const requiredAmount = (field: string): ValidationChain =>
  body(field).isFloat({ min: 0 }).withMessage(`${field} must be a non-negative number`).toFloat();

export const mongoIdBody = (field: string, message: string): ValidationChain =>
  body(field).isString().withMessage(message).bail().isMongoId().withMessage(message);

export const mongoIdParam = (field: string, message: string): ValidationChain => param(field).isMongoId().withMessage(message);

export const orderIdParam = param('orderId').matches(ORDER_ID).withMessage('Invalid order ID');

export const orderIdBody = body('orderId')
  .isString()
  .withMessage('Order ID is required')
  .bail()
  .matches(ORDER_ID)
  .withMessage('Invalid order ID');

export const orderIdsBody: ValidationChain[] = [
  body('orderIds').isArray({ min: 1, max: MAX_IDS }).withMessage('Invalid or empty orderIds array'),
  body('orderIds.*').isString().withMessage('Each order ID must be a string'),
];

/** Address fields are strings when given. Which of them are needed depends on the country, so the provider decides. */
export const addressFields = (prefix: string): ValidationChain[] =>
  POSTAL_FIELDS.map((field) => optionalText(`${prefix}.${field}`));

/** Page numbers that clients send as text. Sizes have an upper limit in `readPagination`. */
export const paginationQuery = (sizeParameter = 'limit'): ValidationChain[] => [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query(sizeParameter).optional().isInt({ min: 1 }).withMessage('Limit must be a positive integer'),
];

/** Filters of the order lists. Empty values are what the web app sends for "no filter". */
export const orderListQuery: ValidationChain[] = [
  ...paginationQuery(),
  query('sort').optional({ values: 'falsy' }).isIn(['asc', 'desc']).withMessage('Sort must be either asc or desc'),
  query('startDate').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid start date format'),
  query('endDate').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid end date format'),
];

export const shipmentStatusQuery = (field: string, extra: string[] = []): ValidationChain =>
  query(field)
    .optional({ values: 'falsy' })
    .isIn([...SHIPMENT_STATUSES, ...extra])
    .withMessage(`Invalid ${field} value`);
