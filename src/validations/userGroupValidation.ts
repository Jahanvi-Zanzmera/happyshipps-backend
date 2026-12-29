import { body, query } from 'express-validator';
import { mongoIdBody, paginationQuery, requiredText } from './common';

const groupId = mongoIdBody('groupId', 'Invalid Group ID format');
const numericQuery = (field: string) =>
  query(field).optional({ values: 'falsy' }).isFloat().withMessage(`${field} must be a number`);

export const createGroupRules = [
  requiredText('groupName', 'Group name is required'),
  body('users').isArray({ min: 1 }).withMessage('At least one user ID is required'),
  body('users.*').isMongoId().withMessage('Invalid user ID'),
  body('pricingSet.price').isFloat({ min: 0 }).withMessage('Price must be a number').toFloat(),
  body('services').isArray({ min: 1 }).withMessage('At least one service is required'),
  body('services.*').isString().notEmpty().withMessage('Service cannot be empty'),
];

export const updateGroupRules = [
  groupId,
  body('groupName').optional().isString().withMessage('Group name must be a string'),
  body(['users', 'userIds']).optional().isArray({ min: 1 }).withMessage('At least one user ID is required'),
  body(['users.*', 'userIds.*']).isMongoId().withMessage('Invalid User ID format'),
  body('pricingSet.price').optional().isFloat({ min: 0 }).withMessage('Price must be a number').toFloat(),
  body('totalOrderCount')
    .optional()
    .isInt({ min: 0 })
    .withMessage('Total order count must be a non-negative integer')
    .toInt(),
  body('services').optional().isArray().withMessage('Services must be an array'),
  body('services.*').isString().withMessage('Service must be a string'),
];

export const deleteGroupRules = [groupId];

export const listGroupsRules = [
  ...paginationQuery(),
  query(['userId', 'groupId']).optional({ values: 'falsy' }).isMongoId().withMessage('Invalid ID format'),
  ...['minPrice', 'maxPrice', 'minOrderCount', 'maxOrderCount'].map(numericQuery),
];
