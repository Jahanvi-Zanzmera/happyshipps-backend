import { check, query, param, body  } from "express-validator";

export const AdminUserValidation = [
    check('userName').isString().notEmpty().isLength({ min: 3, max: 50 }),
    check('email').isEmail().notEmpty(),
    check('phoneNumber').isMobilePhone('any').notEmpty(),
    check('password').isString().isLength({ min: 6 }),
check('role').isIn(['ADMIN', 'CUSTOMER','ORDER_MANAGER', 'DELIVERY_MAN']),
];

export const validateUserStatusUpdate = [
    check('userId').isMongoId().withMessage('Invalid user ID'),
    check('isActive').isBoolean().withMessage('isActive should be a [true | false]'),
];

export const validateRoles = [
    check('id').isMongoId().withMessage('Invalid user ID'),
    check('role').notEmpty().withMessage('role is required'),
];


export const validateCreateUserGroup = [
    check('groupName').notEmpty().withMessage('Group name is required'),
    check('users').isArray({ min: 1 }).withMessage('At least one user ID is required'),
    check('users.*').isMongoId().withMessage('Invalid user ID'),
    check('pricingSet.price').isNumeric().withMessage('Price must be a number'),
    check('services').isArray({ min: 1 }).withMessage('At least one service is required'),
    check('services.*').notEmpty().withMessage('Service cannot be empty'),
];

export const updateUserGroupValidation = [
    check('groupId')
        .notEmpty().withMessage('Group ID is required')
        .isMongoId().withMessage('Invalid Group ID format'),

    check('userIds')
        .isArray({ min: 1 }).withMessage('At least one user ID is required')
        .custom((value) => {
            // Check if all IDs are valid MongoDB IDs
            if (!value.every((id: string) => /^[0-9a-fA-F]{24}$/.test(id))) {
                throw new Error('Invalid User ID format');
            }
            return true;
        }),

    check('pricingSet.price').isNumeric().withMessage('Price must be a number'),


    check('totalOrderCount')
        .optional()
        .isInt({ min: 0 }).withMessage('Total order count must be a non-negative integer'),

    check('services').optional().isArray().withMessage('Services must be an array')


];


export const deleteUserGroupValidation = [
    check('groupId')
        .notEmpty().withMessage('Group ID is required')
        .isMongoId().withMessage('Invalid Group ID format'),
];


export const getUserGroupsValidation = [
    check('page')
        .optional()
        .isInt({ min: 1 }).withMessage('Page must be a positive integer'),
    check('limit')
        .optional()
        .isInt({ min: 1 }).withMessage('Limit must be a positive integer'),
    check('search')
        .optional()
        .isString().withMessage('Search term must be a string'),
    check('isDeleted')
        .optional()
        .isBoolean().withMessage('isDeleted must be a boolean'),
    check('userId')
        .optional()
        .isString().withMessage('userId must be a string'),
    check('pricingSet')
        .optional()
        .isString().withMessage('pricingSet must be a string'),
    check('minPrice')
        .optional()
        .isNumeric().withMessage('minPrice must be a number'),
    check('maxPrice')
        .optional()
        .isNumeric().withMessage('maxPrice must be a number'),
    check('minOrderCount')
        .optional()
        .isNumeric().withMessage('minOrderCount must be a number'),
    check('maxOrderCount')
        .optional()
        .isNumeric().withMessage('maxOrderCount must be a number'),
    check('service')
        .optional()
        .isString().withMessage('service must be a string')
];


export const requireUserIdWithApproval = [
    param('userId')
        .notEmpty().withMessage('userId is required')
        .isMongoId().withMessage('Invalid user ID'),
    body('isApproved')
        .notEmpty().withMessage('isApproved is required')
        .isBoolean().withMessage('isApproved must be a boolean [true | false]'),
];

export const getAllOrdersValidation = [
    check('page')
        .optional()
        .isInt({ min: 1 }).withMessage('Page must be a positive integer'),
    check('limit')
        .optional()
        .isInt({ min: 1 }).withMessage('Limit must be a positive integer'),
    check('service')
        .optional(),
    check('orderType')
        .optional()
        .isIn(['PENDING', 'READY_TO_PICKUP', 'MANIFEST','ORDER_IN_BOUND','ORDER_GENERATED','ORDER_OUT_BOUND', 'IN_TRANSIT', 'DELIVERED', 'NOT_DELIVERED', 'RETURNED','CANCELLED'])
        .withMessage('Invalid orderType value'),
    check('orderStatus')
        .optional()
        .isIn(['ADVANCED','SYSTEM','MANUAL'])
        .withMessage('Invalid orderType value'),
    check('orderId')
        .optional()
        .isString().withMessage('orderId must be a string'),
];

