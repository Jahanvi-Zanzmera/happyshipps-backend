import { query } from 'express-validator';

export const invoiceValidation = [
    query('invoiceId').notEmpty().withMessage('invoiceId is required').isMongoId().withMessage('Invalid invoiceId ID'),
];