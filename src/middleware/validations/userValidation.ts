import { check, body, query } from "express-validator";

export const validateUser = [
    check("userName", "User name is required").not().isEmpty().isLength({ min: 3, max: 50 }).withMessage("User name must be between 3 and 50 characters"),
    check("email", "Email is required").not().isEmpty().isEmail().withMessage("Invalid email format"),
    check("phoneNumber", "Phone number is required").not().isEmpty().isMobilePhone('any', { strictMode: false }).withMessage("Invalid phone number format"),
    check("password", "Password is required").not().isEmpty().isLength({ min: 6 }).withMessage("Password must be at least 6 characters"),
    // check("role", "Role is required").not().isEmpty().isIn(['admin', 'user', 'guest']).withMessage("Invalid role"),
];

export const validateUserCredentials = [
    check("email", "Email is required").not().isEmpty().isEmail().withMessage("Invalid email format"),
    check("password", "Password is required").not().isEmpty().isLength({ min: 6 }).withMessage("Password must be at least 6 characters"),
]

export const changePasswordValidation = [
    body('oldPassword')
        .notEmpty()
        .withMessage('Old password is required'),
    body('newPassword')
        .notEmpty()
        .withMessage('New password is required')
        .isLength({ min: 6 })
        .withMessage('New password must be at least 6 characters long')
];


export const getUsersValidation = [
    query('userType').optional().isIn(['admin', 'user', 'aggregator']).withMessage('Invalid userType'),
    query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
    query('limit').optional().isInt({ min: 1 }).withMessage('Limit must be a positive integer'),
    query('sortBy').optional().isString().withMessage('SortBy must be a string'),
    query('sortOrder').optional().isIn(['asc', 'desc']).withMessage('SortOrder must be either "asc" or "desc"'),
    query('userId').optional().isMongoId().withMessage('Invalid userId format'),
    query('search').optional().isString().withMessage('Search must be a string'),
];


export const forgotPasswordValidation = [
    check('email').isEmail().withMessage('Invalid email address'),
];

export const resetPasswordValidation = [
    check('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long'),
];