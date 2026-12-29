import type { AuthUser } from './auth';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express types are extended through this namespace.
  namespace Express {
    interface Request {
      user?: AuthUser;
      /** Unparsed body, kept only for webhook signature checks. */
      rawBody?: Buffer;
    }
  }
}
