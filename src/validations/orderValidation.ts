import { body, param, query, type ValidationChain } from 'express-validator';
import { ADMIN_ORDER_TYPES, SHIPMENT_STATUSES } from '../constants/statuses';
import {
  addressFields,
  optionalAmount,
  optionalText,
  orderIdBody,
  orderIdParam,
  orderIdsBody,
  orderListQuery,
  paginationQuery,
  requiredAmount,
  requiredText,
  shipmentStatusQuery,
} from './common';

const DIMENSIONS = ['length', 'width', 'height', 'weight'];

const contentFields: ValidationChain[] = [
  body('shipments').optional().isObject().withMessage('shipments must be an object'),
  body('shipments.items').optional().isArray().withMessage('shipments.items must be an array'),
  body('shipments.items.*').isString().withMessage('Each item must be a string'),
  ...['category', 'SKU', 'HSNCode'].map((field) => optionalText(`shipments.${field}`)),
  ...['quantity', 'price', 'weight'].map((field) =>
    body(`shipments.${field}`)
      .optional({ values: 'falsy' })
      .isFloat({ min: 0 })
      .withMessage(`${field} must be a non-negative number`)
      .toFloat(),
  ),
];
const optionalDimensions = [
  body('packageDimension').optional().isObject().withMessage('packageDimension must be an object'),
  ...DIMENSIONS.map((field) => optionalAmount(`packageDimension.${field}`)),
];
const actingFor = body('userId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid userId');

export const orderIdRules = [orderIdParam];
export const orderIdsRules = orderIdsBody;

export const placeOrderRules = [
  body('toAddress').isObject().withMessage('toAddress must be an object'),
  ...addressFields('toAddress'),
  optionalText('fromAddressId'),
  ...contentFields,
  body('packageDimension').isObject().withMessage('packageDimension must be an object'),
  ...DIMENSIONS.map((field) => requiredAmount(`packageDimension.${field}`)),
  optionalText('note'),
  actingFor,
];

export const updateOrderRules = [
  orderIdParam,
  body('toAddress').optional({ values: 'falsy' }).isObject().withMessage('toAddress must be an object'),
  ...addressFields('toAddress'),
  optionalText('fromAddress'),
  ...contentFields,
  ...optionalDimensions,
  optionalText('note'),
];

export const listOrdersRules = [
  param('userId').optional().isMongoId().withMessage('Invalid userId format'),
  ...orderListQuery,
  shipmentStatusQuery('orderType', ['ADMIN']),
];
export const listEstimatesRules = [...orderListQuery, shipmentStatusQuery('orderType')];
export const listPickupsRules = [
  query('startDate').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid startDate format'),
  query('endDate').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid endDate format'),
];
export const listAdminOrdersRules = [
  ...orderListQuery,
  shipmentStatusQuery('orderType'),
  query('orderStatus')
    .optional({ values: 'falsy' })
    .isIn([...ADMIN_ORDER_TYPES])
    .withMessage('Invalid orderStatus value'),
];
export const listGeneratedOrdersRules = paginationQuery('size');

export const confirmPickupRules = [orderIdParam, requiredText('userId', 'userId is required')];

export const shipmentStatusRules = [
  ...orderIdsBody,
  body('status')
    .isIn([...SHIPMENT_STATUSES, 'DELETE'])
    .withMessage('Invalid status value'),
];

export const adjustOrderRules = [orderIdBody, optionalAmount('price'), ...optionalDimensions, ...contentFields];

export const updateTrackingRules = [
  orderIdParam,
  optionalText('trackingNumber'),
  body('address').optional({ values: 'null' }).isObject().withMessage('address must be an object'),
  ...addressFields('address'),
];

export const mapOrdersRules = [
  body().isArray({ min: 1 }).withMessage('Request body must be an array of orders'),
  body('*.metadata.orderId').isString().withMessage('Each order must include metadata.orderId'),
  body('*.orderData').optional({ values: 'null' }).isObject().withMessage('orderData must be an object'),
  body('*.orderData.shipments').optional({ values: 'null' }).isArray().withMessage('shipments must be an array'),
  body('*.trackingNumber').optional({ values: 'null' }).isString().withMessage('trackingNumber must be a string'),
];

export const importOrdersRules = [body().isArray().withMessage('Request body must be an array of orders')];

export const purchaseLabelRules = [orderIdBody, requiredText('rateId', 'rateId is required')];

export const carrierRatesRules = [
  orderIdParam,
  ...['length', 'width', 'height'].map((field) => optionalAmount(`parcel.${field}`)),
];

export const customerRatesRules = [orderIdParam, requiredText('toAddress', 'To address must be a string')];

export const selectServiceRules = [
  orderIdParam,
  requiredText('rateId', 'Rate ID is required'),
  requiredText('service', 'service is required'),
  body('isSignature').optional().isBoolean().withMessage('isSignature must be a boolean').toBoolean(true),
];

export const checkWeightRules = [
  orderIdParam,
  ...['appliedWeight', 'dimension.length', 'dimension.width', 'dimension.height'].map((field) =>
    body(field).isFloat({ min: 0 }).withMessage('Invalid dimension values.').toFloat(),
  ),
];
export const listDiscrepanciesRules = orderListQuery;
export const resolveDiscrepancyRules = [orderIdParam, optionalAmount('price')];

export const mergeLabelsRules = [
  body('urls')
    .isArray({ min: 1, max: 100 })
    .withMessage('URLs array is required and must have 1 to 100 entries'),
  body('urls.*').isString().withMessage('All URLs must be valid strings'),
];
