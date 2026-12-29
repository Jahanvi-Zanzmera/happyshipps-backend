import 'dotenv/config';
import { AppError } from '../utils/appError';

type RequiredVariable = 'MONGODB_URI' | 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET';

/** Variables needed only by the feature that uses them; checked when that feature runs. */
export type FeatureVariable =
  | 'EASYPOST_PROD_API_KEY'
  | 'EASYPOST_WEBHOOK_SECRET'
  | 'SHIPPO_PROD_API_KEY'
  | 'SHIPPO_WEBHOOK_TOKEN'
  | 'ACCESS_KEY'
  | 'SECRET_ACCESS_KEY'
  | 'REGION'
  | 'BUCKET'
  | 'CLIENT_ID'
  | 'CLIENT_SECRET'
  | 'BREAVO_API_KEY'
  | 'ADMIN_EMAIL'
  | 'ADMIN_EMAIL_PASSWORD';

const readRequired = (name: RequiredVariable): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

const readList = (name: string, fallback: string[]): string[] => {
  const value = process.env[name];
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

const isProduction = process.env.NODE_ENV === 'production';
const productionOrigins = ['https://app.happyshipps.in', 'https://parceloft.vercel.app'];
const developmentOrigins = ['http://localhost:3000', 'http://localhost:8081'];

export const env = {
  isProduction,
  port: Number(process.env.PORT ?? 5000),
  mongoUri: readRequired('MONGODB_URI'),
  jwtAccessSecret: readRequired('JWT_ACCESS_SECRET'),
  jwtRefreshSecret: readRequired('JWT_REFRESH_SECRET'),
  corsOrigins: readList('CORS_ORIGINS', isProduction ? productionOrigins : [...productionOrigins, ...developmentOrigins]),
  appUrl: process.env.APP_URL ?? 'https://app.happyshipps.in',
  /** Number of reverse proxies in front of the app; needed for correct client IPs. */
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  rateLimitDisabled: process.env.RATE_LIMIT_DISABLED === 'true' && !isProduction,
  monthlyBillingJobEnabled: process.env.ENABLE_MONTHLY_BILLING_JOB === 'true',
} as const;

/** Reads a feature variable, failing with a client-safe error that never names the value. */
export const requireConfig = (name: FeatureVariable): string => {
  const value = process.env[name];
  if (!value) {
    throw new AppError(503, 'This feature is not configured on the server', {
      cause: new Error(`Missing environment variable: ${name}`),
    });
  }
  return value;
};
