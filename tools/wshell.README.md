# wshell.sh — restart-safe shell for this box

Measured 2026-11-25: recursive `grep -rn` over `/mnt/f` (Windows FS via drvfs)
took over 90 s, was moved to the background by the tool, and was then
cancelled when the opencode server restarted under load. Load average was
25.99 with 3.3 GiB of swap in use. `rg` ran the same search in under a second;
two stale Playwright Chromium children (58808, 59000) were killed when the
browser namespace left the catalog, dropping load to 12.73.

`opencode serve --service` (PID 58070) is this session's server. The other
CLI (8191) belongs to a code-server terminal. Neither may be killed.

## Usage

```bash
W=/mnt/f/Users/User/airflow_migration_project/tools/wshell.sh

$W status                                  # uptime + memory, sub-second
$W search 'airflow\.json' <dir> '*.cjs' '*.py'   # rg, 20 s cap, checkpoint
$W run <tag> <seconds> <cmd> [args ...]    # detached via setsid + nohup
$W wait <tag>                              # DONE rc=... / RUNNING, sub-second
$W list                                    # all checkpoints
$W recover <shell-id-fragment>             # output of a cancelled tool call
```

Checkpoints live in `/tmp/opencode/wshell/<tag>.{out,err,rc,pid}`. The `.rc`
is written atomically, so `wait` never sees a half-written status. Cancelled
tool calls still leave their streamed output in
`~/.local/share/opencode/shell/*/sh_<id>.out`; `recover` reads it back
instead of re-running a slow command.

## Verified

- `bash -n` clean.
- `run smoke 15 bash -c '...; exit 7'` survived a real server restart;
  `wait smoke` returned `DONE smoke rc=7` with both output lines intact.
- `recover 20f72a660001MM2t8pjSKs2TVN` retrieved the full output of a grep
  that had been cancelled earlier in the session.

## Rule

Never run `grep -rn` over `/mnt/f` in a shell call. Use `search` for reads and
`run`/`wait` for anything that might exceed the tool timeout. If a call is
reported cancelled, `recover` its id before re-running it.
