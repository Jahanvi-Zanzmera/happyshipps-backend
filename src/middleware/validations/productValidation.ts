import { param, body } from 'express-validator';

export const productValidation = [
    param('productId').optional().isMongoId().withMessage('Invalid product ID')
];

export const createProductValidation = [
    body('name').isString().notEmpty().withMessage('Name is required'),
    body('category').isString().notEmpty().withMessage('Category is required'),
    body('subCategory').isString().notEmpty().withMessage('SubCategory is required')
];