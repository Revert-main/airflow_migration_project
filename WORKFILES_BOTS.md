# Shared work index for bots (2026-11-23)

All bots on Mint and the Windows host use the same work index:

    https://contemporary-resist-pete-tackle.trycloudflare.com/workfiles

The web token is NOT in this file. On Mint it lives in
`~/.config/whatisthis/workfiles.token` (mode 600); the base URL lives in
`~/.config/whatisthis/workfiles.base`. If the Cloudflare URL rotates, change
only `workfiles.base`.

## One command for every bot

    python3 ~/whatisthis/workfiles.py health
    python3 ~/whatisthis/workfiles.py index --limit 20
    python3 ~/whatisthis/workfiles.py search <query> --limit 30
    python3 ~/whatisthis/workfiles.py inbox
    python3 ~/whatisthis/workfiles.py browse 'F:/Users/User/airflow_migration_project' --limit 50
    python3 ~/whatisthis/workfiles.py read 'F:/.../notes.md'
    python3 ~/whatisthis/workfiles.py save 'F:/.../notes.md' --file ./notes.md

## What changed on 2026-11-23

- Drives: the old `DriveType=3` filter showed C:-F: only. This machine has
  C:-M: (13 letters). The index and browse now enumerate every ready volume.
  The WSL `\\wsl.localhost\Ubuntu-26.04` home is still included.
- Speed: the index used to walk up to 200000 files with no deadline and died
  at 125 s with Cloudflare 524. It now has a 12 s default budget
  (`?full=1` for the exhaustive walk), scans the project, sara_memory and
  whoisthis_db first, and reports `partial: true` when it stopped early.
  A cold call is ~43 s end to end; the 60 s server cache answers in <1 s.
- Access: `workfilesOwnerOnly` now accepts any ACTIVE web token, so a bot
  does not need an owner login or a tunnel that happens to land on loopback.
  Anonymous callers and members are still refused; mutating calls are logged
  to the ledger as `WORKFILES_TOKEN WRITE`.
- Edit: save/rename/delete/upload were already present on the page and are
  now usable by bots through the CLI. Saves keep the 16 MB cap, the secret
  deny-list, .bak backups, mtime conflict check and the Python syntax gate.

## Mint VM files and the assistant hand-off (2026-11-25)

`/workfiles` now has a **Mint VM** mode (fourth/next mode button beside Airflow).
It is read-only and reaches Mint the same way `/api/exec` does: WSL -> `ssh mint`
(key auth). Two owner-only routes back it:

    curl -s 'http://127.0.0.1/api/workfiles/mint/browse?path=/home/mint'
    curl -s 'http://127.0.0.1/api/workfiles/mint/read?path=/home/mint/whatisthis/shiftlog.py'

Allowed roots on Mint: `/home/mint`, `/tmp`, `/srv`, `/var/www`. `..` and secret
file names are refused by the remote helper before any read. Files over 512 KB
and binary files are refused by the read route; reads are capped at 200 KB of
text. Nothing here writes to Mint, and the Windows save/rename/delete/verify
verbs are disabled for Mint files.

Every file row (local or Mint) has an **Attach -> /assistant** button. It reads
the file, writes a one-shot `wt_handoff` record to the browser's localStorage,
then opens `/assistant`; the serve hook there consumes the record once and
prefills the composer. Nothing is sent to the model until the user presses Send.

## Hard rules

- Never print the token, in chat, in HTML, or in a log line.
- Credentials are denied by `workIsSecretFile` in index, browse, read and save.
  Do not weaken that list to "find" a key; this page is intentionally not a
  credential store.
- If `/tools/health` answers 401, the token rotated. Source of truth is
  `E:\sara_memory\web_tokens.json` on Windows, not a code change.
- The scheduled task `choco-restart` does not exist on this host (measured
  2026-11-23). If the portal is down, mode-chat on `192.168.108.1:8022` is a
  separate live channel:

      curl -s -X POST http://192.168.108.1:8022/api/chat \
        -H 'Content-Type: application/json' \
        -d '{"message":"start chocolate","confirm":true}'

  or run `chocolate_server/restart_choco.ps1` when the exec gate answers.
