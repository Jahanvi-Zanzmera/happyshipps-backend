import { body, query, type ValidationChain } from 'express-validator';
import { ASSIGNABLE_ROLES } from '../constants/roles';
import { mongoIdBody, mongoIdParam, paginationQuery, requiredText } from './common';

const MIN_PASSWORD_LENGTH = 8;
/** bcrypt ignores everything after 72 bytes. */
const MAX_PASSWORD_LENGTH = 72;

const email = body('email')
  .isString()
  .withMessage('Email is required')
  .bail()
  .trim()
  .isEmail()
  .withMessage('Invalid email format');

const userName = body('userName')
  .isString()
  .withMessage('User name is required')
  .bail()
  .trim()
  .isLength({ min: 3, max: 50 })
  .withMessage('User name must be between 3 and 50 characters');

const phoneNumber = body('phoneNumber')
  .isString()
  .withMessage('Phone number is required')
  .bail()
  .isMobilePhone('any', { strictMode: false })
  .withMessage('Invalid phone number format');

const newPassword = (field: string): ValidationChain =>
  body(field)
    .isString()
    .withMessage('Password is required')
    .bail()
    .isLength({ min: MIN_PASSWORD_LENGTH, max: MAX_PASSWORD_LENGTH })
    .withMessage(`Password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters long`);

const assignableRole = (field: string): ValidationChain =>
  body(field).toUpperCase().isIn([...ASSIGNABLE_ROLES]).withMessage('Invalid role');

const optionalBoolean = (field: string): ValidationChain =>
  body(field).optional().isBoolean().withMessage(`${field} must be a boolean`).toBoolean(true);

const optionalWhenEmpty = (field: string): ValidationChain => body(field).optional({ values: 'falsy' }).isString();

export const signUpRules = [
  userName,
  email,
  phoneNumber,
  newPassword('password'),
  body('shipmentPerDay').optional({ values: 'falsy' }).isInt({ min: 0 }).withMessage('Invalid shipmentPerDay').toInt(),
];
export const signInRules = [email, requiredText('password', 'Password is required')];
export const refreshTokenRules = [requiredText('refreshToken', 'Refresh token is required')];
export const emailRules = [email];
export const verifyOtpRules = [email, body('emailOtp').notEmpty().withMessage('OTP is required').customSanitizer(String)];
export const resetPasswordRules = [
  query('token').isString().withMessage('Invalid or expired token'),
  newPassword('password'),
];
export const changePasswordRules = [requiredText('oldPassword', 'Old password is required'), newPassword('newPassword')];

export const updateProfileRules = [
  body('userName')
    .optional()
    .isString()
    .bail()
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage('User name must be between 3 and 50 characters'),
  body('phoneNumber')
    .optional()
    .isMobilePhone('any', { strictMode: false })
    .withMessage('Invalid phone number format'),
  body('shipmentPerDay').optional().isInt({ min: 0 }).withMessage('Invalid shipmentPerDay').toInt(),
];

export const listUsersRules = [
  ...paginationQuery(),
  query('userId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid userId format'),
  query('sortOrder')
    .optional({ values: 'falsy' })
    .isIn(['asc', 'desc'])
    .withMessage('SortOrder must be either "asc" or "desc"'),
];

export const createUserRules = [userName, email, phoneNumber, newPassword('password'), assignableRole('role')];
export const manageRoleRules = [mongoIdBody('id', 'Invalid user ID'), assignableRole('role')];
export const setActiveRules = [
  mongoIdBody('userId', 'Invalid user ID'),
  body('isActive').isBoolean().withMessage('isActive should be a [true | false]').toBoolean(true),
];
export const approvalRules = [
  mongoIdParam('userId', 'Invalid user ID'),
  body('isApproved').isBoolean().withMessage('isApproved must be a boolean [true | false]').toBoolean(true),
];

/** Administrators send the whole form, so empty fields mean "unchanged". */
export const updateAccountRules = [
  mongoIdParam('userId', 'Invalid user ID'),
  optionalWhenEmpty('userName').trim().isLength({ min: 3, max: 50 }).withMessage('Invalid user name'),
  optionalWhenEmpty('email').trim().isEmail().withMessage('Invalid email format'),
  optionalWhenEmpty('phoneNumber')
    .isMobilePhone('any', { strictMode: false })
    .withMessage('Invalid phone number format'),
  body('role')
    .optional({ values: 'falsy' })
    .isIn([...ASSIGNABLE_ROLES])
    .withMessage('Invalid role'),
  optionalBoolean('isDeleted'),
  optionalBoolean('isActive'),
  optionalBoolean('isVerified'),
  body('credit').optional().isFloat().withMessage('credit must be a number').toFloat(),
  body('debit').optional().isFloat().withMessage('debit must be a number').toFloat(),
];
