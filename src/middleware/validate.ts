import type { RequestHandler } from 'express';
import { validationResult, type ValidationChain } from 'express-validator';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/http';

/** Runs the rules and stops the request with one consistent 400 response if any fail. */
export const validate = (rules: ValidationChain[]): RequestHandler =>
  asyncHandler(async (req, _res, next) => {
    await Promise.all(rules.map((rule) => rule.run(req)));
    // Submitted values are left out, so passwords are never echoed back.
    const errors = validationResult(req).formatWith((error) => ({
      type: error.type,
      msg: String(error.msg),
      ...(error.type === 'field' ? { path: error.path, location: error.location } : {}),
    }));
    if (!errors.isEmpty()) throw new AppError(400, 'Validation failed', { errors: errors.array() });
    next();
  });
