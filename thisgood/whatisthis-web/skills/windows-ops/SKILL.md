---
name: windows-ops
description: Operate the Windows host (This-Pc / ap) from this Mint box: how each channel in works and its limits, PowerShell 7 service/process/network administration, the chocolate portal and its exec gate, WSL2 systemd quirks, and the exact recovery runbook for a dead portal. Load for any task that touches Windows, its services, or the portal.
---

# Windows host operations (This-Pc / ap — one machine, two names)

Identity: a single Windows 11 host, `This-Pc`, also called `ap`. Count is 1 —
never treat them as two machines. Current addresses: `192.168.108.1` (alive,
SMB only), `192.168.1.37` (dead NIC, 2026-10-11), `192.168.144.1` (dead
VMware NIC — the portal once advertised itself here). Runner user is
`This-Project` (limited token unless elevated). Elevate deliberately:
a `RunLevel=Limited` token cannot stop the portal and sees empty
`Win32_Process.CommandLine` — the standing cause of "restart did nothing".

## The ways in (and what each cannot do)

| channel | what | limits |
|---|---|---|
| SMB `\\<host>\Users`, `\E`, `\D` | whole project + drives, read-only | writes return `STATUS_ACCESS_DENIED`; `G$` denied for our account |
| portal HTTP port 80 | pages, `/tools/health`, exec gate | dies with the portal process; nothing else answers 80 |
| exec gate `POST /bot-vscode/save` + `POST /api/run` | real pwsh/WSL execution | needs exec token (`~/.config/whatisthis/exec.token`); ceiling 900000 ms; a portal restart resets your own connection (expected) |
| proxy `127.0.0.1:8081` | same portal, forwarded | honest 502/504 when the portal is gone |
| ngrok tunnel | public URL of the portal | rotates; stale URLs 404 at ngrok, not at us |
| WSL bash | systemd, Airflow, Postgres | user `this-project`, no passwordless sudo |

No ssh (not installed), no WinRM (Stopped), no VMware guest→host exec,
no shared folders (`/mnt/hgfs` absent). If portal HTTP and SMB are both
dark, the job needs the human at the keyboard — say so, do not thrash.

## PowerShell 7 (pwsh) administration

- Use pwsh 7 (`F:\Program Files\PowerShell\7\pwsh.exe`), not 5.1: ternary
  and `??` differ, and a script reviewed under one fails under the other.
- Services/ports/processes:
  `Get-Service X`, `Get-NetTCPConnection -State Listen -LocalPort 80`,
  `Get-Process node | Select Id,Path`, owner of a port via
  `Get-NetTCPConnection` → `OwningProcess`.
- Killing the portal: `Stop-Process -Id <pid> -Force` needs an elevated
  token; from a Limited runner it returns Access denied while reporting
  success-shaped output — verify with a fresh `Get-NetTCPConnection`.
- Logs that tell the truth: `chocolate_server\logs\restart-diag.txt`
  (every restart attempt appends), `server-*.out.log` (bind address on the
  `🚀` line), `E:\whoisthis_db` mtimes (mail/music/AI-check = background
  jobs alive even when HTTP is dead).

## Chocolate portal specifics

- `chocolate_server\runner\index.cjs` registers `POST /api/run`
  (method direct/dry-run, `file` must already exist under the workspace
  `bot_vscode_sim\workspace`); `POST /bot-vscode/save` writes there only.
- Writing real code = stage then move: save content to the workspace, run a
  script that backs up the target to `$env:TEMP` and `Copy-Item`s into
  `dags\ data\ pages\ chocolate_server\ generated_modes\` or the root.
  `ps1_write` is that ritual as one tool; `.ps1` results get a parse check,
  `.py` a `py_compile`, sizes compared staged-vs-written.
- Restart path (the only one): scheduled task `choco-restart` →
  `restart_choco.bat` → `restart_choco.ps1`, `RunLevel=Highest`.
  From an elevated prompt: `Start-ScheduledTask -TaskName choco-restart`.
  Then read `restart-diag.txt` — `step1 killed pid` + fresh node pid on
  port 80, or the exact refusal. Never restart via win tools directly:
  they are children of port 80 and kill their own channel.

## WSL2 (Ubuntu-26.04: Airflow, Postgres)

- Two systemd scopes: system units (`postgres`, Airflow system units) vs
  user units (`--user`: airflow-dag-processor, airflow-tunnel). Check BOTH
  scopes before declaring a unit missing; `--user` as root addresses the
  wrong manager — run it as `this-project`.
- System units cannot start/stop without interactive auth: bounce by
  `SIGKILL`ing the `MainPID` (`Restart=always` revives); `SIGTERM` is
  swallowed. User units take normal `systemctl --user`.
- Networking (mirrored mode, `VirtioProxy`): IP changes on Wi-Fi moves and
  even WSL restarts (NIC names change every boot — never hardcode);
  missing default route = off-subnet dead while gateway pings fine
  (`ensure-default-route.service`); wedged virtio loopback = 127.0.0.1
  SYNs vanish (`ip link set loopback0 down/up` as root); DNS only when
  unresolving (`ensure-network.service`). WSL never had a route to the
  VMware `192.168.108.x` side — that is permanent, not a regression.

## Life signs order (cheapest first)

1. `port 445` (SMB) — machine alive? 2. `port 80` + `GET /tools/health`
   (real HTTP, not TCP — the VMware gateway accepts every port). 3. exec
   gate (`/api/run/methods` with token). 4. `E:\whoisthis_db` mtimes +
   `restart-diag.txt` tail over SMB. Report the layer it died on.

## Recovery runbook (human on Windows, copy-paste ready)

```powershell
# elevated PowerShell on This-Pc:
Start-ScheduledTask -TaskName choco-restart
Start-Sleep 20
Get-NetTCPConnection -State Listen -LocalPort 80 | Select OwningProcess
Get-Content F:\Users\User\airflow_migration_project\chocolate_server\logs\restart-diag.txt -Tail 8
```

Mint follows on its own: hosts_watch re-measures every 5 min, all callers
resolve the address per call (no restarts), and the recovery note fires by
itself. 3ds Max specifics live in the maxscript-3dsmax skill and
`knowledge/3dsmax-batch-output.md`; VMware-guest facts in
`knowledge/vmware-ubuntu-desktop.md`.
