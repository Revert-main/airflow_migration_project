# Changelog

All notable changes to Bot-Photal / whatisthis.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/spec/v2.0.0.html).

## [1.2.0] — 2026-10-12

### Fixed
- **Disk space crisis resolved** — Deleted 22.7 GB orphaned GGUF models from `blobs\` (gemma4 16.2 GB, Qwen3 8B 5 GB, clip 1.1 GB, gemma4-assistant 0.4 GB). C: free space: 3.8 GB → 25.5 GB.
- **Chinese text defects in Sound Lab** — Fixed 2 Thai strings with fused Chinese characters in `chocolate_server/server.cjs` (chill.desc, epic.th).
- **OpenCode gateway port hardcoded to dead 4097** — Both `start_all.ps1` and `restart_choco.ps1` now probe port 4096 first, fallback to 4097 only if needed.
- **Uncaught SQLite "database is locked" crash** — `refreshDevops()` socket callbacks wrapped in try/catch; telemetry failures no longer crash the portal.
- **NVIDIA references removed** — Detection pattern in `data/model_offload.cjs` changed from `"Radeon|NVIDIA|Arc"` to `"Radeon|Arc"` (no NVIDIA hardware on this box).
- **Mint proxy rate limiting** — Added circuit breaker, retry with exponential backoff, and concurrency limit (6) to `chocolate_server/mint/index.cjs`.

### Added
- **AMD Radeon RX 7600 local LLM service** — Single-version, RAM-efficient `amd_llm_service.ps1` + `amd_service.cjs` with routes: `/thiscode/amd/start|stop|status|install`.
- **Unified key management** — `keys.cjs` with platform-specific fallback files (Windows: `%LOCALAPPDATA%\whatisthis\thiscode\keys.json`, Linux: `$XDG_CONFIG_HOME/whatisthis/thiscode/keys.json`). Routes: `/thiscode/keys` (presence only, never values).
- **This-Good Zen provider** — Added `thisgood` and `teerak` sources to `thiscode/config.json` (HTTPS, port 443, public API key).
- **Mint config synced** — `thiscode/config.json` on mint VM updated to match Windows (v1.1.0 with This-Good sources).

### Changed
- **Portal version** — `VERSION` bumped to 1.2.0.
- **thiscode config version** — `chocolate_server/whatisthis/thiscode/config.json` bumped to 1.1.0.
- **OpenCode health check** — `/api/servers` now reports `healthy: true` on HTTP 200 (gateway serves HTML at `/global/health`, not JSON).

### Security
- **Key values never logged** — `keys.cjs` only reports presence (boolean), never actual key values in responses or logs.

## [1.1.0] — 2026-09-29

The release where the ISO went from "builds and boots" to "installs and runs".

### Fixed

- **The 8.3 rename pass could not find anything, and the install stopped at 23 missing entries.**
  `String.LastIndexOf('.')` in PowerShell binds to the wrong overload and returns the
  **string's length** — 8 for `node.exe`, 10 for `answer.cjs` — so every name took the
  "no extension" branch and the dot was mangled into an underscore: `NODE_EXE`,
  `ANSWER_CJS`, `WT_ASSIS_HTM`. Replaced with a greedy regex, which has no overloads to
  resolve.
- **The rename pass lived in two places.** It was inline in `install.ps1` and copied into
  the test as a PowerShell template literal inside a JS string, so the tested code and the
  shipped code were different text. Four defects passed a green suite and only appeared
  during a real install. It is now `install/fix_names.ps1`, and `data/rename_pass_test.cjs`
  runs that exact file.
- **Moving directory entries nested directories inside directories.** A directory entry was
  moved onto a directory the file moves had already created, producing `pages\PAGES` and
  `WHATISTH\whatisthis`. Only files are moved now; directories are created as the files
  land in them.
- **The new tree was built at `app.new\app`, giving `app\app\...`.** Manifest paths carry an
  `app/` prefix that has to be stripped for the destination and kept for the existence
  check.
- **Re-running the installer deleted a working installation.** The pass looked only for
  truncated names; a second run found none, built an empty tree, and swapped it in. It now
  detects an already-correct tree and exits without touching it. This was the most serious
  of the four: it was data loss reachable by double-clicking the installer.
- **`build_iso.ps1` reported success without writing anything.** Writing to a still-mounted
  image throws `EBUSY` from `writeFileSync`; the exit code was never checked, so the script
  continued and re-ran the inspection against the *previous* file, which passed. Several
  consecutive "successful" builds produced a byte-identical ISO and no payload change
  reached the disc. It now dismounts first and fails loudly.
- **`fix_names.ps1` was not staged onto the ISO**, so no image built after the refactor
  would have installed.
- **The installer's service-failure message was generic.** It now reads the Code Integrity
  event and prints the actual reason, and says plainly in the summary that a scheduled task
  is in use because a security policy blocked the binary — "a security policy blocked this
  file" and "the port was taken" need different fixes.
- **Healthy services were being reported as failed and silently replaced by the scheduled
  task.** The installer slept a fixed 8 seconds after `Start-Service` and looked once. The
  service reaching "Running" and the port answering are not the same moment: from the log,
  node loads the index and the listener appears about 5 seconds later, on top of the SCM's
  own start latency. The 8-second window was a coin flip that it lost often enough to
  matter. Both the service wait and the final health check now poll for up to 60 seconds,
  waiting for the port to answer rather than for a status flag.

### Added

- `install/fix_names.ps1` — restores real filenames from `payload.json` after copying.
  Windows mounts this image as 8.3 because the El Torito catalog must sit at LBA 16–17 and
  the descriptor at LBA 17 opens with `0x01`, the same value a Joliet descriptor uses, so
  the reader stops before reaching the Joliet tree. The catalog position is not negotiable
  without losing BIOS boot, so the names are restored on the target instead.
- `data/rename_pass_test.cjs` — runs the real script against a synthetic 8.3 tree, and
  asserts the installed leaves are exactly the manifest's leaves, not merely present.
  `KNOWLEDG.CJS` and `knowledge.cjs` are different files and only one of them resolves.
- `validateBrief` in `studio.cjs` — the fifth stage validator, and the most load-bearing:
  every other stage reads the brief, so an empty one failed three stages downstream with an
  error pointing nowhere near the cause. Catches a missing `summary`/`goal`, a missing
  `constraints` list, a missing `done_when`, and criteria that cannot be observed. A
  criterion containing a number passes, because "under 3 seconds" is checkable even though
  it says "fast".
- Per-stage timeouts, streamed progress and real cancellation in
  `dags/infinity_botphotal_studio_dag.py` (300/600/600/600/900s). A SIGTERM now kills the
  child node process instead of leaving it decoding; a `STOP` file in the run directory
  cancels without needing a scheduler. `botphotal_studio_run.cjs` reports progress on stderr,
  never stdout, because the DAG parses the last stdout line as the result.
- `VERSION`, and this file.

### Changed

- The rename pass is a standalone script that takes `-InstallDir` and `-Manifest`, so the
  tested artifact is the shipped artifact.
- Progress and cancellation in the studio runner, so a slow stage is visibly slow rather
  than indistinguishable from a hung one.

### Known limitations

- The Windows service compiles an unsigned `whatisthis-service.exe` at install time, so a
  machine with an Application Control / WDAC policy may refuse it. The installer falls back
  to a scheduled task with an AtStartup trigger, which starts with the machine and works
  fully. The installer reports the real reason it fell back; on this box the service
  registers and starts normally.
- The local model decodes at roughly 0.3 tok/s with CPU offload. GPU offload has to be
  enabled in LM Studio itself. Retrieval-only answering is unaffected and remains the
  primary path.
- The boot floppy carries the installer and cannot install Windows on a machine with no
  OS. Windows PE is required for that case.
- GCS deployment is blocked on `billingEnabled=false`.

## [1.0.0] — 2026-09-28

First release: the assistant, the settings authority, the bootable ISO, and the setup
wizard.

- `root.cjs` as the single settings authority: defaults → file → model preference →
  environment, with provenance, locked env keys and atomic writes with retry.
- `/setup` wizard, `/welcome` read-only page, and `setup.js` client.
- `brain.cjs` wall-clock deadline with partial answers preserved; model preference honoured;
  memory switch gating both recall and write.
- El Torito + FAT12 boot image, ISO 9660 + Joliet writer, `install.cmd` → `install.ps1`
  chain, index-only fallback answering with `[file:line]` citations.

<!-- time: real 2026-10-26T15:11:19.070Z  |  warped 2026-10-26T15:13:02.458Z (+00:01:43.389)  |  5.0x  |  saved 103.389s  |  real 00:00:51.694  |  modelled 00:02:35.083  |  timesession: saved by the session that wrote it -->
