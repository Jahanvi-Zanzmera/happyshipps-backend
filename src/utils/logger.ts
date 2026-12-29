import { isAxiosError } from 'axios';

type Level = 'debug' | 'info' | 'warn' | 'error';

const PRIORITY: Record<Level | 'silent', number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|api[-_]?key|cookie|otp|email|phone/i;
const REDACTED = '[REDACTED]';
const MAX_DEPTH = 5;

const threshold = PRIORITY[(process.env.LOG_LEVEL as Level) ?? 'info'] ?? PRIORITY.info;

/** Keeps only what helps debugging. HTTP errors carry request headers, which hold carrier API keys. */
const serializeError = (error: Error, depth: number): Record<string, unknown> => {
  if (isAxiosError(error)) {
    return {
      name: error.name,
      code: error.code,
      status: error.response?.status,
      method: error.config?.method,
      host: error.config?.url ? safeHost(error.config.url, error.config.baseURL) : undefined,
    };
  }
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    ...(error.cause ? { cause: redact(error.cause, depth + 1) } : {}),
  };
};

const safeHost = (url: string, baseURL?: string): string | undefined =>
  URL.canParse(url, baseURL) ? new URL(url, baseURL).host : undefined;

export const redact = (value: unknown, depth = 0): unknown => {
  if (value instanceof Error) return serializeError(value, depth);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[TRUNCATED]';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, SENSITIVE_KEY.test(key) ? REDACTED : redact(item, depth + 1)]),
  );
};

const write = (level: Level, message: string, details?: unknown): void => {
  if (PRIORITY[level] < threshold) return;
  const entry = { time: new Date().toISOString(), level, message, ...(details === undefined ? {} : { details: redact(details) }) };
  const stream = level === 'error' ? process.stderr : process.stdout;
  stream.write(`${JSON.stringify(entry)}\n`);
};

export const logger = {
  debug: (message: string, details?: unknown) => write('debug', message, details),
  info: (message: string, details?: unknown) => write('info', message, details),
  warn: (message: string, details?: unknown) => write('warn', message, details),
  error: (message: string, details?: unknown) => write('error', message, details),
};
