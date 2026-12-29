import { body, param } from 'express-validator';
import { mongoIdBody, mongoIdParam, requiredText } from './common';

const categoryFields = [
  requiredText('category', 'Category is required'),
  requiredText('HSNCode', 'HSNCode is required'),
  body('items').optional().isArray().withMessage('Items must be an array'),
  body('items.*').isString().withMessage('Each item must be a string'),
];
const ids = [
  body('ids').isArray({ min: 1 }).withMessage('IDs must be an array with at least one ID'),
  body('ids.*').isString().bail().isMongoId().withMessage('Invalid ID format'),
];

export const createCategoryRules = categoryFields;
export const updateCategoryRules = [mongoIdParam('categoryId', 'Invalid category ID'), ...categoryFields];
export const getCategoryRules = [param('productId').optional().isMongoId().withMessage('Invalid product ID')];
export const deleteByIdsRules = ids;

export const rateCalculatorRules = [
  requiredText('country', 'Country is required'),
  mongoIdBody('category', 'category is required'),
];
