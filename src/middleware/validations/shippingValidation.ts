import { body, param } from 'express-validator';

export const createShippingServiceValidation = [
    body('pickupAddressId')
        .isString().withMessage('Pickup address ID must be a valid MongoDB Object ID'),

    body('deliveryAddressId')
        .isString().withMessage('Delivery address ID must be a valid MongoDB Object ID'),

    body('orderValue')
        .isNumeric().withMessage('Order value must be a number')
        .isFloat({ min: 0 }).withMessage('Order value must be a positive number'),

    body('appliedWeight')
        .isNumeric().withMessage('Applied weight must be a number')
        .isFloat({ min: 0 }).withMessage('Applied weight must be a positive number'),

    body('orderId')
        .isString().withMessage('Order ID must be a string')
        .notEmpty().withMessage('Order ID is required'),

    body('dimension.height')
        .isNumeric().withMessage('Height must be a number')
        .isFloat({ min: 0 }).withMessage('Height must be a positive number'),

    body('dimension.width')
        .isNumeric().withMessage('Width must be a number')
        .isFloat({ min: 0 }).withMessage('Width must be a positive number'),

    body('dimension.length')
        .isNumeric().withMessage('Length must be a number')
        .isFloat({ min: 0 }).withMessage('Length must be a positive number'),

    body('service')
        .isString().withMessage('Service must be a string')
        .notEmpty().withMessage('Service is required')
];

export const selectShippingServiceValidation = [
    param('orderId')
        .isString().withMessage('Order ID must be a valid MongoDB Object ID')
        .notEmpty().withMessage('Order ID is required'),
    body('rateId')
        .isString().withMessage('Rate ID must be a valid MongoDB Object ID')
        .notEmpty().withMessage('Rate ID is required'),
    body('service').notEmpty().withMessage('service is required value EASYPOST | SHIPPPO')
]


export const createUserOrderShipmentValidation = [
    param('orderId')
        .isString().withMessage('Order ID must be a valid MongoDB Object ID')
        .notEmpty().withMessage('Order ID is required'),

    body('toAddress')
        .isString().withMessage('To address must be a string')
        .matches(/^adr_[a-f0-9]{32}$/).withMessage('Invalid toAddress format'),

    body('fromAddress')
        .isString().withMessage('From address must be a string')
        .matches(/^adr_[a-f0-9]{32}$/).withMessage('Invalid fromAddress format'),

    body('parcel')
        .isObject().withMessage('Parcel must be an object'),

    body('parcel.length')
        .isFloat({ min: 0 }).withMessage('Length must be a positive number'),

    body('parcel.width')
        .isFloat({ min: 0 }).withMessage('Width must be a positive number'),

    body('parcel.height')
        .isFloat({ min: 0 }).withMessage('Height must be a positive number'),

    body('parcel.weight')
        .isFloat({ min: 0 }).withMessage('Weight must be a positive number'),
];


export const resolveWeightDiscrepancyValidation = [
    param('discrepancyId')
        .isString().withMessage('Discrepancy ID must be a valid MongoDB Object ID')
        .notEmpty().withMessage('Discrepancy ID is required'),

    body('price')
        .isNumeric().withMessage('Price must be a number')
        .isFloat({ min: 0 }).withMessage('Price must be a positive number'),
]
