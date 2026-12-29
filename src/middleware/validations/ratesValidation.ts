import { body } from 'express-validator';

const validCategories = [
    'FASHION ACCESSORIES',
    'MECHANICAL MOVEMENT WRIST WATCH',
    'FASHION ACCESSORIES ASSORTED JEWELRY'
];

export const rateValidationRules = [
    body('service').notEmpty().withMessage('Service is required'),
    body('carrier').notEmpty().withMessage('Carrier is required'),
    body('rate').notEmpty().withMessage('Rate is required'),
    body('currency').isIn(['USD', 'INR']).withMessage('Invalid currency'),

];

export const rateDeleteValidation = [
    body('ids')
        .isArray({ min: 1 })
        .withMessage('IDs must be an array of Mongo IDs with at least one ID'),
    body('ids.*')
        .isMongoId()
        .withMessage('Invalid rate ID format')
];

export const rateCalculatorValidation = [
    body('country').notEmpty().withMessage('Country is required'),
    body('category').notEmpty().withMessage('category is required'),
];

export const validMongoDBID = body('rateId').isMongoId().withMessage('Invalid rate ID format');
