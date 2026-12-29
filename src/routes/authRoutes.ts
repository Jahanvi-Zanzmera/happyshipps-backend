import { Router } from 'express';
import * as auth from '../controllers/authController';
import { sensitiveLimiter, signInLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { refreshTokenRules, signInRules, signUpRules } from '../validations/userValidation';

export const authRoutes = Router();

authRoutes.post('/sign-up', sensitiveLimiter, validate(signUpRules), auth.signUp);
authRoutes.post('/sign-in', signInLimiter, validate(signInRules), auth.signIn);
authRoutes.post('/refresh-token', validate(refreshTokenRules), auth.refreshToken);
