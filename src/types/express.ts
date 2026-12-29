import type { AuthUser } from './auth';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
    /** Unparsed body, kept only for webhook signature checks. */
    rawBody?: Buffer;
  }
}
