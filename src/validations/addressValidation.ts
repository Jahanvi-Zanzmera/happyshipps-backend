import { body, param, query } from 'express-validator';
import { ADDRESS_TYPES } from '../constants/statuses';
import { addressFields, mongoIdParam, ORDER_ID, requiredText } from './common';

const addressId = mongoIdParam('addressId', 'Invalid address ID format');

const completeAddress = [
  ...addressFields('address'),
  body('address.zip').isLength({ min: 5, max: 10 }).withMessage('zip must be 5 to 10 characters'),
  body('address.state').notEmpty().withMessage('State is required'),
  body('address.country').notEmpty().withMessage('country is required'),
  body('address.city').notEmpty().withMessage('City is required'),
  body('address.street1').notEmpty().withMessage('Address Line 1 is required'),
];

export const createAddressRules = [
  ...completeAddress,
  body('addressType').isIn([...ADDRESS_TYPES]).withMessage('AddressType must be [DELIVERY OR PICKUP]'),
];

export const updateAddressRules = [
  addressId,
  body('address').isObject().withMessage('New details must be an object'),
  ...addressFields('address'),
];

export const addressIdRules = [addressId];

export const listAddressesRules = [
  param('addressId').optional().isMongoId().withMessage('Invalid address ID format'),
  query('addressType')
    .optional({ values: 'falsy' })
    .toUpperCase()
    .isIn([...ADDRESS_TYPES])
    .withMessage('Invalid address type'),
];

export const primaryAddressRules = [requiredText('addressId', 'addressId is required')];

export const verifyAddressRules = [
  requiredText('serviceId', 'serviceId is required'),
  body('address').isObject().withMessage('Address is required'),
  ...addressFields('address'),
  body('orderId').optional({ values: 'falsy' }).isString().matches(ORDER_ID).withMessage('Invalid order ID'),
];
