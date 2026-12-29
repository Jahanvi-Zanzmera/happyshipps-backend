import { body,param, query, check, ValidationChain } from 'express-validator';


export const createUserOrderValidation: ValidationChain[] = [
    // toAddress validation
    body('toAddress').isObject().withMessage('toAddress must be an object'),
    body('toAddress.street1').isString().notEmpty().withMessage('street1 is required'),
    body('toAddress.street2').optional().isString(),
    body('toAddress.city').isString().notEmpty().withMessage('city is required'),
    body('toAddress.name').isString().notEmpty().withMessage('name is required'),
    body('toAddress.state').isString().notEmpty().withMessage('state is required'),
    body('toAddress.zip').isString().notEmpty().withMessage('zip is required'),
    body('toAddress.country').isString().notEmpty().withMessage('country is required'),
    body('toAddress.email').isEmail().withMessage('Invalid email'),
    body('toAddress.phone').isMobilePhone('any').withMessage('Invalid phone number'),

    // fromAddress validation
    body('fromAddress').isObject().withMessage('fromAddress must be an object'),
    body('fromAddress.street1').isString().notEmpty().withMessage('street1 is required'),
    body('fromAddress.street2').optional().isString(),
    body('fromAddress.city').isString().notEmpty().withMessage('city is required'),
    body('fromAddress.name').isString().notEmpty().withMessage('name is required'),
    body('fromAddress.state').isString().notEmpty().withMessage('state is required'),
    body('fromAddress.zip').isString().notEmpty().withMessage('zip is required'),
    body('fromAddress.country').isString().notEmpty().withMessage('country is required'),
    body('fromAddress.email').isEmail().withMessage('Invalid email'),
    body('fromAddress.phone').isMobilePhone('any').withMessage('Invalid phone number'),

    // shipments validation
    body('shipments').isObject().withMessage('shipments must be an object'),
    body('shipments.item').isArray().notEmpty().withMessage('shipments.item must be a non-empty array'),
    body('shipments.category')
        .isString()
        .notEmpty()
        .withMessage('shipments.category is required')
        .isIn(['FASHION ACCESSORIES', 'MECHANICAL MOVEMENT WRIST WATCH', 'FASHION ACCESSORIES ASSORTED JEWELRY'])
        .withMessage('Invalid category. Must be one of: FASHION ACCESSORIES, MECHANICAL MOVEMENT WRIST WATCH, or FASHION ACCESSORIES ASSORTED JEWELRY'),
    // body('shipments.quantity').isInt({ min: 1 }).withMessage('shipments.quantity must be a positive integer'),
    // body('shipments.price').isFloat({ min: 0 }).withMessage('shipments.price must be a non-negative number'),
    // body('shipments.SKU').isString().notEmpty().withMessage('shipments.SKU is required'),
    // body('shipments.weight').isFloat({ min: 0 }).withMessage('shipments.weight must be a non-negative number'),
    // body('shipments.HSNCode').isString().notEmpty().withMessage('shipments.HSNCode is required'),

    // packageDimension validation
    body('packageDimension').isObject().withMessage('packageDimension must be an object'),
    body('packageDimension.length').isFloat({ min: 0 }).withMessage('packageDimension.length must be a non-negative number'),
    body('packageDimension.width').isFloat({ min: 0 }).withMessage('packageDimension.width must be a non-negative number'),
    body('packageDimension.height').isFloat({ min: 0 }).withMessage('packageDimension.height must be a non-negative number'),
    body('packageDimension.weight').isFloat({ min: 0 }).withMessage('packageDimension.weight must be a non-negative number'),
];


export const createOrderValidator = [
    // To Address Validation
    body('to_address.id')
        .notEmpty()
        .withMessage('To address ID is required')
        .isString()
        .withMessage('To address ID must be a string'),

    // From Address Validation
    body('from_address.id')
        .notEmpty()
        .withMessage('From address ID is required')
        .isString()
        .withMessage('From address ID must be a string'),

    // Shipments Validation
    body('shipments')
        .isArray({ min: 1 })
        .withMessage('At least one shipment is required')
        .bail()
        .custom(shipments => {
            for (const shipment of shipments) {
                const parcel = shipment.parcel;
                const parcelFields = ['name', 'quantity', 'price', 'SKU', 'weight', 'length', 'height', 'HSNCode'];
                for (const field of parcelFields) {
                    if (parcel[field] === undefined) {
                        throw new Error(`Each parcel must have ${field}`);
                    }
                }
                if (parcel.quantity <= 0) {
                    throw new Error('Parcel quantity must be greater than zero');
                }
                if (parcel.price < 0) {
                    throw new Error('Parcel price cannot be negative');
                }
                if (parcel.weight <= 0) {
                    throw new Error('Parcel weight must be greater than zero');
                }
                if (parcel.length <= 0 || parcel.height <= 0) {
                    throw new Error('Parcel dimensions must be greater than zero');
                }
            }
            return true;
        }),


];

export const shippoOrderValidator = [
    // To Address Validation
    body('to_address.id')
        .notEmpty()
        .withMessage('To address ID is required')
        .isString()
        .withMessage('To address ID must be a string'),

    // Placed At Validation
    body('placed_at')
        .notEmpty()
        .withMessage('Placed at is required')
        .isISO8601()
        .withMessage('Placed at must be a valid ISO 8601 date'),

    // Weight and Weight Unit Validation
    body('weight')
        .notEmpty()
        .withMessage('Weight is required')
        .isFloat({ gt: 0 })
        .withMessage('Weight must be a positive number'),

    body('weight_unit')
        .notEmpty()
        .withMessage('Weight unit is required')
        .isString()
        .withMessage('Weight unit must be a string'),
];


export const validateFetchAllOrders = [
    query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer').toInt(),
    query('limit').optional().isInt({ min: 1 }).withMessage('Limit must be a positive integer').toInt(),
    query('sort').optional().isIn(['asc', 'desc']).withMessage('Sort must be either asc or desc'),
    query('orderType').optional().isIn(['PENDING', 'READY_TO_PICKUP', 'MANIFEST','ORDER_IN_BOUND','ORDER_GENERATED','ORDER_OUT_BOUND', 'IN_TRANSIT', 'DELIVERED', 'NOT_DELIVERED', 'RETURNED','ADMIN','CANCELLED']).withMessage('Invalid order type'),
    query('orderID').optional().isString().withMessage('Order ID must be a string'),
    query('status').optional().isIn(['all', 'out of pickup', 'Pickup Rescheduled', 'Pickup Schedule', 'Pending Pickup', 'Pickup Error', 'Pickup Cancel', 'Pickup Fail']).withMessage('Invalid status'),
    query('minAmount').optional().isFloat({ min: 0 }).withMessage('Min amount must be a non-negative number').toFloat(),
    query('maxAmount').optional().isFloat({ min: 0 }).withMessage('Max amount must be a non-negative number').toFloat(),
    query('startDate').optional().isISO8601().withMessage('Invalid start date format'),
    query('endDate').optional().isISO8601().withMessage('Invalid end date format'),
    query('dateFilter').optional().isIn(['all', 'today', 'yesterday', 'last 7 days', 'last 30 days', 'this month', 'last month', 'custom']).withMessage('Invalid date filter'),
];


export const validateDayWiseOrder = [
    check('startDate').optional().isISO8601().toDate().withMessage('Invalid startDate format'),
    check('endDate').optional().isISO8601().toDate().withMessage('Invalid endDate format'),
    check('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
    check('limit').optional().isInt({ min: 1 }).withMessage('Limit must be a positive integer')
]


// Validation middleware for updating an order
export const updateOrderValidation = [
    // Validate that orderId is a valid MongoDB ObjectId
    param('orderId').isMongoId().withMessage('Invalid order ID'),

    // Validate shipments (if present)
    body('shipments')
        .optional()
        .custom((value) => {
            return value.every((item: any) => {
                return (
                    Array.isArray(item.item) &&
                    typeof item.category === 'string' &&
                    typeof item.quantity === 'number' &&
                    typeof item.price === 'number' &&
                    typeof item.SKU === 'string' &&
                    typeof item.HSNCode === 'string' &&
                    typeof item.weight === 'number'
                );
            });
        }).withMessage('Invalid shipment data'),

    // Validate packageDimension (if present)
    body('packageDimension')
        .optional()
        .isObject().withMessage('Package dimension must be an object')
        .custom((value: any) => {
            return (
                typeof value.length === 'number' &&
                typeof value.width === 'number' &&
                typeof value.height === 'number' &&
                typeof value.weight === 'number'
            );
        }).withMessage('Invalid package dimension data')
];

export const requireOrderIdInParam = [
    param('orderId').isMongoId().withMessage('Invalid order ID')
];
