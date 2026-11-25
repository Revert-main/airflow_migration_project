'use strict';

/**
 * retry(fn, opts) — call `fn` and, on rejection, try again until the attempt
 * budget is spent; then throw the last error.
 *
 * @param {() => any|Promise<any>} fn Function to call. A synchronous throw is
 *   caught exactly like a rejected promise.
 * @param {object} [opts]
 * @param {number}  [opts.attempts=3] Total number of tries (not extra tries).
 *   attempts = 1 means exactly one call: no retry, no delay. Values below 1
 *   are clamped to 1; anything non-numeric falls back to the default of 3.
 * @param {number}  [opts.delayMs=0] Base delay between tries, in milliseconds.
 * @param {boolean} [opts.jitter=false] When true the real delay is
 *   delayMs * (0.5 + Math.random()).
 * @param {(error: any, attempt: number) => void} [opts.onRetry] Called after
 *   every failed attempt, before the delay, with the 1-based number of the
 *   attempt that just failed. If it throws, that error propagates instead.
 * @returns {Promise<any>} Resolves with whatever `fn` resolves with.
 * @throws {any} The error thrown by the last attempt.
 */

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function normalizeOptions(opts) {
  const source = opts || {};
  const rawAttempts = Number(source.attempts);
  const rawDelay = Number(source.delayMs);

  return {
    attempts:
      Number.isFinite(rawAttempts) && rawAttempts >= 1
        ? Math.floor(rawAttempts)
        : Number.isFinite(rawAttempts)
          ? 1
          : 3,
    delayMs: Number.isFinite(rawDelay) && rawDelay > 0 ? rawDelay : 0,
    jitter: Boolean(source.jitter),
    onRetry: typeof source.onRetry === 'function' ? source.onRetry : null,
  };
}

async function retry(fn, opts) {
  if (typeof fn !== 'function') {
    throw new TypeError('retry(fn, opts): fn must be a function');
  }

  const options = normalizeOptions(opts);
  let lastError;

  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (options.onRetry) {
        options.onRetry(error, attempt);
      }

      if (attempt < options.attempts) {
        let wait = options.delayMs;
        if (options.jitter) {
          wait = options.delayMs * (0.5 + Math.random());
        }
        if (wait > 0) {
          await sleep(wait);
        }
      }
    }
  }

  throw lastError === undefined
    ? new Error('retry: no attempt was made')
    : lastError;
}

module.exports = retry;
