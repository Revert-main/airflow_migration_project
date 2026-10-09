# Changelog

All notable changes to Bot-Joy / whatisthis.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/spec/v2.0.0.html).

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
  `dags/infinity_botjoy_studio_dag.py` (300/600/600/600/900s). A SIGTERM now kills the
  child node process instead of leaving it decoding; a `STOP` file in the run directory
  cancels without needing a scheduler. `botjoy_studio_run.cjs` reports progress on stderr,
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
