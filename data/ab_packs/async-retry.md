# Async retry, backoff and jitter

Shape of a retry helper:
- `attempts` means *total tries*, not extra tries. attempts=1 is a single call.
- Always rethrow the *last* error, never the first: the last one carries the
  failure that ended the sequence.
- `onRetry(error, attempt)` fires after a failure and *before* the delay, with
  attempt numbered from 1, so a caller can log "failed on try 2 of 3".
- A synchronous throw from `fn` must be caught too — `await fn()` does not
  turn a sync throw into a rejected promise it already did; it *does* throw
  synchronously if `fn` itself throws before returning a promise, so wrap the
  call in try/catch inside an async function.

Backoff:
- Jitter widens a fixed delay into `delay * (0.5 + Math.random())`, which
  spreads a thundering herd without needing a full exponential schedule.
- Delays use `setTimeout` inside a promise; never a busy wait.
- Measuring elapsed time for a test should allow tolerance: timers are not
  exact, and a warped clock makes them fire sooner than the requested ms.
