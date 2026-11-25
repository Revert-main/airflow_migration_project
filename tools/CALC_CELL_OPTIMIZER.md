# Calculator cell optimiser — 2026-11-25

## What changed

The Cells card in the workbench now has `min`, `max`, `maximise/minimise` and
an **Optimize cells** button. Source of truth: `thiscode_agent/web_ui/index.html`
in this project; the portal reads the deployed copy at
`D:\part2\thiscode_agent\web_ui\index.html` (`chocolate_server/whatisthis/index.cjs:1439`).

"Best value" is not defined by `evaluate()` (`core/formulas.py:2597-2618` returns
one formula result, not a score). The panel therefore asks the operator for an
explicit objective: the largest or smallest **numeric** result inside an
explicit `[min, max]` range.

## Algorithm

1. `calcCellRefs()` expands ranges such as `A1:C6` to every referenced cell,
   then adds single references. Off-grid references are ignored.
2. `calcCandidates()` builds at most 9 values per cell: `min`, `max`, the
   current value, and 6 evenly spaced interior points.
3. Coordinate descent: for one referenced cell at a time, each candidate is
   posted to `POST /calc` with the rest of the grid held fixed. Four requests
   run concurrently, capped at `refs x 9` evaluations (max 54 for A1:C6).
4. The best numeric result wins, the value is written back to the grid input,
   and `calcRun()` shows the final answer. Non-numeric or failed results are
   skipped; the old grid survives an error.

The page never evaluates a formula itself. Every candidate goes through `/calc`,
the same endpoint all modes use, so dev/test/prod/build see identical semantics.
`api()` gained an optional `timeoutMs` (`index.html:1989,1998-2001`); the
optimiser passes 30 s (`index.html:3812`) because this box's gateway answered
one `/calc` call in 17.9 s under load while normal panels keep their 6 s
fail-fast rule.

`/calc` batches formulas against **one** cells object (`api/server.py:1186-1210`),
which is why per-candidate assignments use separate requests rather than one
large batch.

## Verified

- Both copies: 6 inline scripts, 0 syntax errors.
- Pure-function test: `SUM(A1:A3, B1)` -> `A1,A2,A3,B1`;
  `AVERAGE(A1:C2)` -> all 6 cells; `BITAND(A1,B1)` -> `A1,B1`;
  `1+2` -> none; candidates for `[1,100]` include both 1 and 100 (9 values).
- Live `POST /wtagent/calc` with `SUM(A1:A3)`: cell value 1 -> `3`,
  value 100 -> `300` — the optimiser's upper bound really is the maximum for
  that formula.
- Served `/assistant` after the edit: `200`, 353,918 bytes, 7 new markers and
  the 30 s budget at line 3812. Final live `/calc` with all three cells at 100
  returned `300` in 0.0086 s.
- A browser session loaded `/assistant`, switched to the Calc panel and filled
  the optimiser form, but the click test was interrupted by an opencode server
  restart; the end-to-end button click is therefore **not** claimed as verified.
  A Playwright verify script was attempted and removed because `playwright` is
  not installed in this WSL node runtime (`MODULE_NOT_FOUND`).
- No credentials, tokens or secrets were added to this file or the KB.

## Limits

Coordinate descent is a bounded heuristic, not a global optimiser: formulas
with interacting cells (for example `POW(A1,B1)` with a joint constraint) can
settle on a local best. Increasing the candidate count or adding constraints
requires a server-side optimiser, which was not added here. Under high load a
full run can take a minute; the button stays disabled and the note reports
progress.
