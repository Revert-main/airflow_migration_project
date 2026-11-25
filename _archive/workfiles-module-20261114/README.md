# Retired: `chocolate_server/workfiles/index.cjs` (moved here 2026-11-14)

This module was never wired in. `require('./workfiles/index.cjs')` appeared nowhere in
`chocolate_server/server.cjs`, so `registerWorkfiles()` was never called and none of its
routes were live. It is kept here only so the work is not lost.

Why it was not wired in, rather than deleted outright:

- The live `/workfiles` page (`pages/workfiles.html`) and its API are served by **inline
  routes in `chocolate_server/server.cjs`** (around lines 12551-13660): `/api/workfiles`
  (index), `/browse`, `/read`, `/save`, `/delete`, `/rename`, `/ai`, `/image`,
  `/image-detail`, `/download`, `/hash`, `/inbox`, `/upload`, `/airflow`, `/receive`.
- This module registers a **different, smaller** set under the same `/api/workfiles`
  prefix: `/roots`, `/list`, `/read`, `/check`, `/import`, `/delete`, `/run`. Mounting it
  would collide with `/read` and `/delete` already served inline, and the module has no
  equivalent of the image, hash, download, inbox, airflow or receive routes the page
  actually calls. Wiring it in would have been a regression, not a completion.
- Its ideas that are worth keeping are the `/run` tool list (`health.py`, `dagcheck.py`,
  `dagmap.py`, `dotfind.py`, `localsync status|dagdiff`) and `certify()` (UTF-8 / JSON /
  secret-pattern checks on an imported file). Neither exists in the inline routes today.

If the `/run` tools or `certify` are wanted on the page, add them as new routes in
`server.cjs` beside the existing `/api/workfiles/*` handlers, not by mounting this module.
