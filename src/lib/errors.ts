/**
 * Classified errors. Every external boundary in the worker wraps its calls
 * with `retry.ts` and throws one of these, never raw provider errors.
 *
 * RateLimitError  — 429-style throttles. Retry with exponential backoff.
 * AuthError       — 401/403. Never retry. Surface to operator immediately.
 * TransientError  — Network errors, 5xx, connection resets. Retry.
 * FatalError      — 4xx (non-429), schema mismatch, invalid input. No retry.
 */

export class ClassifiedError extends Error {
  public readonly retriable: boolean;

  constructor(message: string, opts: { cause?: unknown; retriable: boolean; name: string }) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = opts.name;
    this.retriable = opts.retriable;
  }
}

export class RateLimitError extends ClassifiedError {
  public readonly retryAfterMs: number | undefined;
  constructor(message: string, opts: { cause?: unknown; retryAfterMs?: number } = {}) {
    super(message, { cause: opts.cause, retriable: true, name: "RateLimitError" });
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export class AuthError extends ClassifiedError {
  constructor(message: string, opts: { cause?: unknown } = {}) {
    super(message, { cause: opts.cause, retriable: false, name: "AuthError" });
  }
}

export class TransientError extends ClassifiedError {
  constructor(message: string, opts: { cause?: unknown } = {}) {
    super(message, { cause: opts.cause, retriable: true, name: "TransientError" });
  }
}

export class FatalError extends ClassifiedError {
  constructor(message: string, opts: { cause?: unknown } = {}) {
    super(message, { cause: opts.cause, retriable: false, name: "FatalError" });
  }
}

interface ErrorShape {
  status?: number;
  statusCode?: number;
  code?: string;
  message?: string;
  headers?: Record<string, string | undefined>;
}

function readStatus(err: ErrorShape): number | undefined {
  if (typeof err.status === "number") return err.status;
  if (typeof err.statusCode === "number") return err.statusCode;
  return undefined;
}

function readRetryAfterMs(err: ErrorShape): number | undefined {
  const headers = err.headers;
  if (headers === undefined) return undefined;
  const raw = headers["retry-after"] ?? headers["Retry-After"];
  if (raw === undefined) return undefined;
  const seconds = Number.parseInt(raw, 10);
  if (Number.isFinite(seconds)) return seconds * 1_000;
  return undefined;
}

/**
 * Map an arbitrary thrown value to one of our classified errors. Used at
 * external boundaries (HTTP clients, SDKs) so the rest of the codebase
 * only ever pattern-matches on these four classes.
 */
export function classifyError(err: unknown, context: string): ClassifiedError {
  if (err instanceof ClassifiedError) return err;

  const shape = (err ?? {}) as ErrorShape;
  const status = readStatus(shape);
  const code = shape.code;
  const message = shape.message ?? String(err);

  if (status === 429) {
    return new RateLimitError(`${context}: rate limited`, {
      cause: err,
      ...(readRetryAfterMs(shape) !== undefined ? { retryAfterMs: readRetryAfterMs(shape) as number } : {})
    });
  }
  if (status === 401 || status === 403) {
    return new AuthError(`${context}: ${message}`, { cause: err });
  }
  if (status !== undefined && status >= 500 && status < 600) {
    return new TransientError(`${context}: ${message}`, { cause: err });
  }
  if (code === "ETIMEDOUT" || code === "ECONNRESET" || code === "ECONNREFUSED" || code === "EAI_AGAIN") {
    return new TransientError(`${context}: ${message}`, { cause: err });
  }
  return new FatalError(`${context}: ${message}`, { cause: err });
}
