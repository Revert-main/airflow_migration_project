# Parsing human durations to milliseconds

Units and multipliers (largest first):
- `d` = 86400000, `h` = 3600000, `m` = 60000, `s` = 1000, `ms` = 1.
- The unit matcher must try `ms` before `m`, otherwise `500ms` is read as
  `500m` plus a dangling `s`. Anchor with a regex like
  /(\d+(?:\.\d+)?)\s*(ms|[dhms])/g and iterate the matches.

Grammar rules that make a parser testable:
- A number with no unit is an error, not zero: `'1'` means nothing.
- An unknown letter run (`'1x'`) is an error naming the unit, not a skip.
- Case-insensitive: `'1H'` is `'1h'`. Trim the whole string; allow spaces
  between pairs but never inside a pair.
- A leading `-` negates the whole value, not each pair.
- Decimal numbers are allowed (`1.5h`), and the result is rounded to an
  integer millisecond at the end.
- Overflow: reject any value whose magnitude exceeds Number.MAX_SAFE_INTEGER
  with a message, because a silently wrong large number is worse than a throw.
- A full-string match check after parsing catches trailing junk such as `'1m1'`.
