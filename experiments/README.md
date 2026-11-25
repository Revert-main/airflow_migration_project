# experiments/

Shared experiment workspace for the two machines this stack runs on, so both
sides stay in step instead of drifting apart.

| Machine | Host | Where this folder lives |
|---|---|---|
| Windows | This-Pc (192.168.1.10) | `F:\Users\User\airflow_migration_project\experiments\` |
| Mint VM | mint-virtual-machine (ssh alias `ubuntu-vm`) | `/home/mint/experiments/` |

## What is shared and what is not

`README.md`, `VERSION`, `settings.json` and `MANIFEST.sha256` are
**byte-identical on both machines** — `MANIFEST.sha256` holds their sha256
checksums, so drift is detectable, not a matter of opinion.

`tool-versions.json` is **per machine on purpose**: it records the tools as they
actually are on the box it sits on, so the two copies are supposed to differ.

## Layout

```
experiments/
  README.md          this file (shared)
  VERSION            folder schema version (shared)
  settings.json      endpoints, machines, mode-chat facts (shared)
  MANIFEST.sha256    checksums of the shared files (shared)
  tool-versions.json snapshot of local tool versions (per machine)
  mode-chat/         Mint only: the mode chat server copy run on this VM
```

## Verify no drift (run on either machine)

```sh
cd experiments && sha256sum -c MANIFEST.sha256
```

Every line must say `OK`. On Windows (PowerShell):

```powershell
Get-Content experiments\MANIFEST.sha256 | ForEach-Object {
  $h, $f = $_ -split '\s+', 2
  $real = (Get-FileHash "experiments\$f" -Algorithm SHA256).Hash.ToLower()
  "{0}  {1}" -f $(if ($real -eq $h) { 'OK    ' } else { 'FAIL  ' }), $f
}
```

## Re-sync shared files (Windows → Mint)

```powershell
scp experiments\README.md experiments\VERSION experiments\settings.json `
    experiments\MANIFEST.sha256 ubuntu-vm:/home/mint/experiments/
```

Then re-run the verify command above on Mint. After editing any shared file,
regenerate the manifest on Windows first:

```powershell
cd experiments
$lines = 'README.md','VERSION','settings.json' | ForEach-Object {
  "$((Get-FileHash $_ -Algorithm SHA256).Hash.ToLower())  $_"
}
[IO.File]::WriteAllText("$PWD\MANIFEST.sha256", (($lines -join "`n") + "`n"))
```

Do not use `Set-Content ... -NoNewline` for this: it writes the array elements
with no separator, so the manifest collapses onto one line and `sha256sum -c`
fails on a filename that contains three hashes.

## History

- 2026-10-25 — created (schema 1). Same day: mode chat's `experiment` mode
  created on Windows, and a second mode chat instance started on the Mint VM
  from `experiments/mode-chat/mode_chat_server.py` (flask 3.1.3 + psutil 5.9.8
  were already installed there), later promoted to the systemd user unit
  `mode-chat.service` (enabled, linger on) so it survives a reboot.
  The server file itself got two portability fixes that day: `BASE_DIR` now
  falls back to the script's own folder when the hardcoded Windows root does
  not exist, and a `key=value` input error answers as text instead of HTTP 500.
