import { body, query, param } from 'express-validator';

export const validateAddress = [
    body('address.zip').notEmpty().withMessage('zip is required').isLength({ min: 5, max: 10 }).withMessage('zip must be 5 or 10 digits'),
    body('address.state').notEmpty().withMessage('State is required'),
    body('address.country').notEmpty().withMessage('country is required'),
    body('address.city').notEmpty().withMessage('City is required'),
    body('address.street1').notEmpty().withMessage('Address Line 1 is required'),
    // body('address.street2').notEmpty().withMessage('Address Line 2 is required'),
    body('addressType').notEmpty().withMessage('AddressType must be [DELIVERY OR PICKUP]'),
    
];


export const retrieveAddressesValidator = [
    query('page')
        .optional()
        .isInt({ min: 1 })
        .withMessage('Page must be a positive integer'),
    
    query('limit')
        .optional()
        .isInt({ min: 1 })
        .withMessage('Limit must be a positive integer'),

    query('pickupAddress')
        .optional()
        .isBoolean()
        .withMessage('pickupAddress must be a boolean value'),

    query('deliveryAddress')
        .optional()
        .isBoolean()
        .withMessage('deliveryAddress must be a boolean value')
];

export const deletePickupAddressesValidation = [
    body('pickupAddressIds')
        .isArray({ min: 1 })
        .withMessage('pickupAddressIds must be a non-empty array')
        .custom((value) => value.every((id: string) => typeof id === 'string'))
        .withMessage('pickupAddressIds must be an array of strings')
];

export const updatePickupAddressValidation = [
    body('pickupAddressId')
        .isString()
        .withMessage('pickupAddressId must be a string')
        .notEmpty()
        .withMessage('pickupAddressId is required'),
    body('newDetails')
        .isObject()
        .withMessage('newDetails must be an object')
        .notEmpty()
        .withMessage('newDetails is required')
];

export const validateUpdateDeliveryAddress = [
    param('addressId').notEmpty().withMessage('Address ID is required').isMongoId().withMessage('Invalid address ID format'),
    body('address').isObject().withMessage('New details must be an object').custom((value: any) => {
        if (Object.keys(value).length === 0) {
            throw new Error('At least one property should be provided to update');
        }
        return true;
    }),
];


export const validateDeleteDeliveryAddress = [
    param('addressId').notEmpty().withMessage('Address ID is required').isMongoId().withMessage('Invalid address ID format'),
];


export const createDeliveryAddressValidation = [
    body('pinCode').notEmpty().withMessage('pinCode ID is required').isPostalCode('any').withMessage('Invalid pin code format'),
    body('state').not().isEmpty().withMessage('State is required'),
    body('city').not().isEmpty().withMessage('City is required'),
    body('name').not().isEmpty().withMessage('Name is required'),
    body('contactNo').isMobilePhone('any', { strictMode: false }).withMessage('Invalid contact number format'),
    body('addressLine1').not().isEmpty().withMessage('Address line 1 is required'),
];
