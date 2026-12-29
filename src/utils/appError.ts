export interface AppErrorOptions {
  /** Payload returned in `data`. Defaults to an empty array, the API's "no data" value. */
  data?: unknown;
  /** Safe, client-facing error details. */
  errors?: unknown;
  cause?: unknown;
}

/** An expected failure whose status and message are safe to send to the client. */
export class AppError extends Error {
  readonly status: number;
  readonly data: unknown;
  readonly errors: unknown;

  constructor(status: number, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.status = status;
    this.data = options.data ?? [];
    this.errors = options.errors;
  }
}

export const badRequest = (message: string, options?: AppErrorOptions) => new AppError(400, message, options);
export const unauthorized = (message = 'Unauthorized') => new AppError(401, message);
export const forbidden = (message = 'Forbidden') => new AppError(403, message);
export const notFound = (message: string) => new AppError(404, message);
