import { body,query,param } from 'express-validator';
import mongoose from 'mongoose';

export const shipmentValidationRules = [
    // Validate shipment array
    body('shipment').isArray({ min: 1 }).withMessage('At least one shipment is required'),
    body('shipment.*.service_code')
        .exists({ checkFalsy: true }).withMessage('Service code is required')
        .notEmpty().withMessage('Service code cannot be empty')
        .isString().withMessage('Service code must be a string'),
    
    // Validate deliveryAddressId
    body('shipment.*.orderId')
        .exists({ checkFalsy: true }).withMessage('Order ID is required')
        .notEmpty().withMessage(' order ID cannot be empty')
        .custom(value => mongoose.Types.ObjectId.isValid(value)).withMessage('Invalid order ID'),

];


export const validOrderIdInQuery = [
    param('orderId')
        .notEmpty().withMessage('Order ID is required')
];

export const validOrderId = [
    body('orderId')
        .notEmpty().withMessage('Order ID is required')
        .isMongoId().withMessage('Invalid order ID')
];


export const validateRetrieveShipments = [
    query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
    query('limit').optional().isInt({ min: 1 }).withMessage('Limit must be a positive integer'),
    query('shipmentId').optional().isMongoId().withMessage('Invalid shipment ID')
];