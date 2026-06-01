import pRetry, { AbortError } from "p-retry";
import { classifyError, ClassifiedError, RateLimitError } from "./errors.js";
import { logger } from "../logger.js";

export interface RetryOptions {
  retries?: number;
  minTimeoutMs?: number;
  maxTimeoutMs?: number;
  context: string;
}

const DEFAULTS = {
  retries: 4,
  minTimeoutMs: 500,
  maxTimeoutMs: 8_000
};

/**
 * Wrap an async call so:
 *   - Provider errors are classified into RateLimit/Auth/Transient/Fatal.
 *   - Only `retriable: true` errors are retried (RateLimit, Transient).
 *   - RateLimit honours `Retry-After` when the provider returned one.
 *   - Every retry is logged at warn; the final failure throws the
 *     classified error (so callers can pattern-match the type).
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions
): Promise<T> {
  const retries = options.retries ?? DEFAULTS.retries;
  const minTimeout = options.minTimeoutMs ?? DEFAULTS.minTimeoutMs;
  const maxTimeout = options.maxTimeoutMs ?? DEFAULTS.maxTimeoutMs;

  return pRetry(
    async (attempt) => {
      try {
        return await fn();
      } catch (raw) {
        const classified = classifyError(raw, options.context);
        if (!classified.retriable) {
          throw new AbortError(classified.message);
        }
        if (classified instanceof RateLimitError && classified.retryAfterMs !== undefined) {
          await sleep(classified.retryAfterMs);
        }
        logger.warn(
          {
            err: { name: classified.name, message: classified.message },
            attempt,
            retries,
            context: options.context
          },
          "external call failed, will retry"
        );
        throw classified;
      }
    },
    {
      retries,
      minTimeout,
      maxTimeout,
      factor: 2,
      randomize: true,
      onFailedAttempt: () => undefined
    }
  ).catch((err: unknown) => {
    // Unwrap AbortError → original ClassifiedError if we attached one.
    if (err instanceof AbortError) {
      throw classifyError(err, options.context);
    }
    if (err instanceof ClassifiedError) throw err;
    throw classifyError(err, options.context);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
