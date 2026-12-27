# dot-files/vscode — VSCode profile snapshot

Recovered 2026-12-27 after the desktop profile was lost (`C:\Users\User\AppData\Roaming\Code`
does not exist; `C:\Users\Administrator\...` was reset to a fresh 985-byte settings.json).

## Layout

| Folder | Source (measured 2026-12-27) | What it is |
|---|---|---|
| `desktop/` | `C:\Users\This-Project\AppData\Roaming\Code\User` | VSCode **desktop** profile — settings.json 13,986 B (2026-12-14), 159 keys, keybindings/tasks/mcp/snippets/profiles |
| `code-server-wsl/` | WSL `Ubuntu-26.04`:`/home/this-project/.local/share/code-server/User` | **code-server :8090** (browser VSCode) profile — settings.json 17,034 B (2026-12-26, newest of all three) |

Not included on purpose: `globalStorage/`, `workspaceStorage/`, `History/`, `Backups/`,
`state.vscdb*`, `machineid` (live state / binary / machine identity), and the fresh
985-byte Administrator settings (junk from the reset — backed up locally instead, see below).

## Lineage of the lost desktop profile

`C:\Windows.old\Users\User\...\Code\User` (settings 10,774 B, 2026-11-19)
→ `C:\Users\This-Project\...\Code\User` (settings 13,986 B, 2026-12-14) = same lineage
(`google.cloud.region` head matches), newest/largest copy — this is what `desktop/` snapshots.

## Redaction

- `code-server-wsl/settings.json`: 4 Google API keys (`llama-vscode.api_key*`,
  `AIzaSy…` 39 chars) replaced with `<REDACTED-LOCAL-ONLY-see-wsl-settings>` in this
  snapshot only. The live WSL file is untouched.
- `mcp.json` entries are `${input:…}` variable references — no literal secrets (verified
  by walking every key path).
- Full rescan after sanitizing: 0 hits (`sk-`, `ghp_`, `github_pat_`, `AKIA`, `AIza`,
  `eyJ`, `xox*`).

## Restore

```powershell
# desktop (VSCode not running; back up current first)
Copy-Item desktop\* C:\Users\Administrator\AppData\Roaming\Code\User\ -Recurse -Force
# pre-restore state of the fresh profile: C:\Users\Administrator\AppData\Roaming\Code\User.bak-20261227-fresh
```

The 2026-12-27 restore already ran: `settings.json` SHA256 MATCH
(`13C17D22574A944912661703329644502F08C1C495D5CB607903F0364BB05DBF`, 13,986 B, 159 keys).
