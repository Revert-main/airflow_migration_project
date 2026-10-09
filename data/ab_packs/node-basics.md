# Node / CommonJS conventions for small pure functions

Integer coercion on range endpoints:
- `Math.floor` rounds toward -Infinity, `Math.trunc` toward zero. For range sums
  that must include negative endpoints, `Math.floor` is the one that keeps the
  endpoints inside the interval.
- `Number.isNaN(x)` is false for `undefined`, `null`, `'3'` and `NaN` is only
  true for the actual NaN value. Use `typeof x !== 'number' || Number.isNaN(x)`
  when the contract is "two numbers or nothing".
- Sum of integers from a to b inclusive is `(a + b) * (b - a + 1) / 2`. That is
  exact in double arithmetic while the product stays under 2^53; the loop form
  is exact for any length. Prefer the closed form and guard the endpoints first.
- A TypeError with a message naming the function beats a silent NaN: callers
  debug the throw, not the downstream arithmetic.
