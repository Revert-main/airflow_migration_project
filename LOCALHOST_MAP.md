# Localhost map — both machines, measured 2026-10-06

What every local listener does, who owns it, and where a change has to be made.
One file, no page split. Every row below was measured on this date, not recalled:

```
ss -tlnp                                  ubuntu listeners
systemctl [--user] list-units             who owns each one
curl -D- http://127.0.0.1:<port>/         what each port actually answers
win_pwsh  Get-NetTCPConnection + CIM      Windows listeners + command lines
win_wsl   ss -tlnp / systemctl            WSL2 listeners + Airflow units
ngrok api /api/tunnels                    the public tunnel
```

Three execution contexts exist, and they are not interchangeable:
**Ubuntu** (this box), **Windows host** (`this-pc` / `192.168.1.37`),
**WSL2** (Ubuntu-26.04 *inside* the Windows host — Airflow and Postgres live there).

---

## 1. Topology

```mermaid
flowchart TB
    subgraph INET["Internet"]
        NGROK["ngrok tunnel<br/>gloating-parasail-various.ngrok-free.dev"]
        CFD["cloudflared quick tunnel<br/>Airflow UI"]
    end

    subgraph U["Ubuntu 26.04 — ubuntu-2604 — 192.168.108.128"]
        GATE["whatisthis-gate :8443<br/>TLS + password"]
        WEB["whatisthis-web :8080<br/>tools / ops / airflow / chat"]
        GW["opencode :4096<br/>model gateway"]
        P80["portal-proxy80 :80<br/>fix injection"]
        P81["portal-proxy :8081<br/>fix injection + relay"]
        RELAY["TCP relay :4196"]
        BRIDGE["airflow-bridge :8091"]
        SYNC["localsync :8092"]
        WDT["watchdog timer<br/>every 5 min"]
    end

    subgraph W["Windows host — this-pc — 192.168.1.37 / 192.168.108.1"]
        PORTAL["chocolate server :80<br/>node server.cjs — every portal page"]
        SMB["SMB :445<br/>share users"]
        MS["mode chat :8022"]
        INFIN["infinity API :5000"]
        OCW["opencode ×3<br/>:4096 :4097 :4199"]
        RELAYW["WSL relay dllhost<br/>:8091 :8793 :8794"]
    end

    subgraph X["WSL2 Ubuntu-26.04 inside Windows"]
        API["airflow api-server :8091"]
        SCHED["scheduler + triggerer +<br/>dag-processor + celery worker"]
        LOG["serve-log :8793 :8794"]
        PG[("postgres :5433")]
        RD[("redis :6379")]
        DAGS[("dags/ 26 files<br/>/mnt/c/Users/User/…")]
    end

    NGROK --> GATE --> WEB
    WEB --> GW
    WEB --> BRIDGE
    P80 --> PORTAL
    P81 --> PORTAL
    BRIDGE --> PORTAL
    PORTAL --> RELAYW --> API
    RELAYW --> LOG
    API --> PG
    SCHED --> PG
    SCHED --> RD
    API --> DAGS
    BRAIN["brain.cjs (Windows)"] -. "LAN :4196" .-> RELAY -. "127.0.0.1:4096" .-> GW
    U -. "SMB read" .-> SMB
    CFD --> X
    WDT -. "checks + restarts" .-> U
```

---

## 2. Ubuntu — what each port does

Bind `127.0.0.1` = reachable only from this box. Bind `0.0.0.0` = reachable from the LAN.

| Port | Bind | Process | Unit (manager) | Duty |
|---|---|---|---|---|
| 22 | 0.0.0.0 | sshd | `ssh.service` (system) | SSH into this box |
| 53 | 127.0.0.53/54 | systemd-resolved | system | DNS resolver |
| 631 | 127.0.0.1 | cups | `cups.service` (system) | printing |
| **80** | 0.0.0.0 | `portal_proxy.py 80` | **`portal-proxy80.service` (system, `CAP_NET_BIND_SERVICE`)** | reverse proxy to Windows `:80`, injecting `ytfix+joyfix+carfix+wtpanel+faders/toolsfix` |
| 3389 | * | xrdp | `xrdp.service` (system) | remote desktop |
| 4040 | 127.0.0.1 | ngrok | `ngrok-whatisthis.service` (user) | ngrok local API — tunnel config |
| **4096** | 127.0.0.1 | opencode | `opencode.service` (user) | model gateway, MCP host, `/skill` `/session` API |
| **4196** | 0.0.0.0 | `portal_proxy.py 8081` | `portal-proxy.service` (user) | raw TCP pipe `LAN:4196 → 127.0.0.1:4096` so the Windows `brain.cjs` needs no edit |
| **8080** | 127.0.0.1 | `whatisthis_web.py` | `whatisthis-web.service` (user) | the whatisthis frontend: tools, ops, issues, hub, SARA pages, chat proxy. Loopback only — the gate is the front door |
| **8081** | 0.0.0.0 | `portal_proxy.py 8081` | `portal-proxy.service` (user) | second portal mirror + the `:4196` relay above |
| **8091** | 127.0.0.1 | `airflow_local.py` | `airflow-bridge.service` (user) | **local Airflow API bridge**: one retry policy, one upstream — `→ 192.168.1.37/airflow-api → WSL` |
| **8092** | 0.0.0.0 | `localsync.py serve` | `localsync.service` (user) | keeps portal fixes and DAG copies in step across all entry points; `/` answers 404 by design (status routes only) |
| **8443** | 0.0.0.0 | `gate.py 8443` | `whatisthis-gate.service` (user) | TLS + password → `127.0.0.1:8080`. Plain `http://:8443` gets no answer; unauthenticated gets `401` — enforced |
| 35341 | 127.0.0.1 | `code` | — | VS Code remote server |
| — | — | `watchdog.sh` | **`whatisthis-watchdog.timer`** (user, every 5 min) | runs the stack check, restarts anything that died, exits 0 |

Notes measured on this port set:

- `:80` and `:8081` are **the same program** (`portal_proxy.py`), two units, two ports.
  `:80` is the system unit because binding a port below 1024 needs `CAP_NET_BIND_SERVICE`.
- The `:4196` relay lives inside the `:8081` process, so it exists once, not twice.
- `:8443` from the LAN answers `401`; from `127.0.0.1` with `http://` it returns nothing —
  that is the gate doing its job, not a fault.

---

## 3. Windows host — what each port does

`this-pc` = `192.168.108.1` (LAN B) = `192.168.1.37` (LAN A) = the same machine, two NICs.

| Port | Bind | Process | Duty |
|---|---|---|---|
| **80** | :: | `node.exe server.cjs` (pid 43144) | **the portal** — source of every page: home `whatisthis — home`, `/whoisthis`, `/tools`, `/bot`, `/dashboard`, the `/airflow-api/*` forward into WSL, the exec gate `POST /api/run`, `/bot-vscode/save` |
| 25 | :: | same `node.exe` | bound but answers nothing (`port25=000`) — unused listener |
| 445 | :: | System | SMB share `users` → the project folder. **Read-only for this box**: writes return `STATUS_ACCESS_DENIED` |
| 4096 / 4097 / 4199 | 127.0.0.1 | `opencode` ×3 | three Windows-side opencode instances |
| 5000 | 0.0.0.0 | `…\.venv\Scripts\python.exe infinity_api\api_server.py` | infinity API |
| 8022 | 127.0.0.1 | python | Mode Chat server (the **MS** page) |
| 8091 / 8793 / 8794 | 127.0.0.1 | `dllhost` (WSL relay) | forwards Windows loopback → WSL `airflow api-server` and `serve-log` |
| 4100, 4125 | 0.0.0.0 | python — command line not readable from here | unknown; 0.0.0.0 so LAN-reachable |
| 8788 | 127.0.0.1 | node — command line not readable from here | unknown |
| 135 / 139 / 445 | — | System | RPC / SMB |
| 7070, 27036, 9012, 13030, 2179, 3240, 902/912, 48079, 42050, 57601, 56986 | various | AnyDesk, Steam, ASUS Armoury, ROGLive, VMware, usbipd, tailscaled, OneDrive, VS Code, NetBeans | vendor / OS noise — not part of this system |

**Not present:** `sshd` (nothing on :22) and WinRM. This is the single item the
watchdog reports as "only the windows host can fix", and it is why every Windows
action has to go through the portal's own command channel instead of a shell.

**Portal source of truth:** `chocolate_server/server.cjs` (664 KiB) — a writable
root of the portal's save API. Its history is visible as `server.cjs.bak-*` files.

---

## 4. WSL2 — where Airflow actually lives

Distro `Ubuntu 26.04.1`, user `this-project`. Not reachable as a shell from here:
everything goes through the Windows portal or the local bridge.

| Port | Bind | Unit (manager) | Duty |
|---|---|---|---|
| 5433 | 127.0.0.1 | `postgres.service` (user) | Airflow metadata DB |
| 6379 | 127.0.0.1 | `redis-server.service` (system) | queue broker |
| **8091** | 0.0.0.0 | `airflow-api-server.service` (system) | Airflow REST API — the only thing every tool talks to |
| 8793, 8794 | 0.0.0.0 | `airflow serve-log` (system) | task logs |
| 20241 | 127.0.0.1 | `airflow-tunnel.service` (user) | cloudflared quick tunnel to the Airflow UI |
| — | — | `airflow-scheduler`, `airflow-triggerer`, `airflow-celery-worker` (system), `airflow-dag-processor` (user) | the four components `/airflow` reports on |

DAG code: `/mnt/c/Users/User/airflow_migration_project/dags` — 26 files,
19 `dag_id`s. The Windows folder and the WSL folder are the **same files**
through `/mnt/c`, which is why a DAG written on Windows appears in Airflow
without a deploy step.

> Unit descriptions say `3.3.1`, the API reports `3.3.2` — the package was
> upgraded after the units were created; the strings were not refreshed.

---

## 5. Request flows

### 5.1 From the internet to the whatisthis frontend

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as ngrok
    participant G as gate :8443 (Ubuntu)
    participant W as whatisthis-web :8080
    B->>N: https://gloating-parasail-various.ngrok-free.dev
    N->>G: TLS termination at the tunnel
    G->>G: check password (web token)
    G->>W: reverse proxy, loopback only
    W->>W: page + JSON routes, 2 worker threads
```

`:8080` never answers the network directly. The gate is the only way in, and it
terminates TLS with a self-signed cert (`whatisthis`, expires 2029-01-06).

### 5.2 The portal, and why `:80` needs a proxy at all

```mermaid
sequenceDiagram
    participant B as Browser (LAN)
    participant P as portal-proxy80 :80
    participant S as server.cjs (Windows :80)
    B->>P: GET /whoisthis
    P->>S: GET http://192.168.1.37/whoisthis
    S-->>P: 175869 bytes HTML
    P->>P: inject ytfix / joyfix / carfix / wtpanel
    P-->>B: 294347 bytes, fixed
```

The portal cannot be edited from this box *by the old route*, so six fix modules
are injected on the way past. **The source it patches is
`chocolate_server/server.cjs`, which is now reachable** — see §7.

### 5.3 Airflow, from any tool on this box

```mermaid
flowchart LR
    T["tool on Ubuntu<br/>dagcheck / airflowview / /airflow"] --> B["airflow-bridge<br/>127.0.0.1:8091"]
    B -->|"one retry policy"| P["192.168.1.37/airflow-api"]
    P --> R["WSL relay dllhost :8091"]
    R --> A["airflow api-server :8091"]
    A --> D[("postgres :5433")]
```

Measured: `200` on this run, with the documented failure mode being **one request
in five returning `502 api-server unreachable`** — that is why a single bridge
with one retry policy exists instead of every tool retrying its own way.

### 5.4 The Windows assistant reaching the model gateway

```mermaid
flowchart LR
    J["brain.cjs (Windows)"] -->|"LAN 192.168.108.128:4196"| R["TCP relay<br/>inside portal_proxy :8081"]
    R -->|"127.0.0.1:4096"| G["opencode gateway<br/>space-bunny-free"]
```

Plain TCP, no HTTP inspection — which is why `brain.cjs` needs no configuration change.

### 5.5 How this box touches the Windows machine

| Direction | Route | Can write? |
|---|---|---|
| read files | SMB `//this-pc/users/User/airflow_migration_project`, creds `~/.config/whatisthis/smb.credentials` (600) | **no** — `STATUS_ACCESS_DENIED` |
| write files | portal `POST /bot-vscode/save` (stages into the workspace, then moves) | yes, roots: `dags`, `data`, `pages`, `chocolate_server`, project root |
| run commands | portal `POST /api/run` behind the exec gate (`~/.config/whatisthis/exec.token`) | yes, as user `this-project` — no admin, no service stop/start |
| read DAGs over HTTP | portal `/api/dagfiles` — `dags` and `retired` only | — |
| anything else | no sshd, no WinRM | impossible |

---

## 6. Who is responsible for what

| Layer | Owns | Does **not** own | Way in |
|---|---|---|---|
| **Ubuntu frontend** (`whatisthis-web` :8080) | every `/…` page of this box, JSON routes, chat proxy, SARA pages, `stack.json` | the portal's pages, Airflow itself | `systemctl --user restart whatisthis-web` |
| **Ubuntu gate** (`gate.py` :8443) | TLS, password, the only network entrance | page content | `systemctl --user restart whatisthis-gate` |
| **Ubuntu portal proxies** (`:80`, `:8081`) | reaching the Windows portal and patching it in flight, the `:4196` relay | portal page source | `systemctl [ --user ] restart portal-proxy80 portal-proxy` |
| **Ubuntu bridges** (`:8091`, `:8092`) | one Airflow base URL + retry policy; keeping mirrors and DAG copies in step | Airflow's own health | `systemctl --user restart airflow-bridge localsync` |
| **Ubuntu gateway** (`opencode` :4096) | models, sessions, MCP servers, skills | anything persistent | `systemctl --user restart opencode` |
| **Windows portal** (`server.cjs` :80) | every portal page, `/airflow-api` forward, exec gate, file save | Airflow processes, WSL | restart of node on that host (portal command channel) |
| **Windows host OS** | SMB :445, mode chat :8022, infinity :5000, three opencode instances, vendor apps | — | portal `POST /api/run` (as `this-project` only) |
| **WSL2** | all of Airflow: api-server, scheduler, triggerer, dag-processor, celery worker, postgres, redis, cloudflared tunnel | the DAG *files* (they live on C: through `/mnt/c`) | `systemctl --user …` inside WSL; system units need admin |
| **Internet** | ngrok → gate; cloudflared → Airflow UI | — | tunnel config in `ngrok-whatisthis.service` / `airflow-tunnel.service` |

**The rule that follows from this table:** a bug in *page content* belongs to the
Windows portal and should be fixed in `chocolate_server/server.cjs`; a bug in
*reachability, retry, or display of that content from here* belongs to Ubuntu.

---

## 7. Findings from this sweep

1. **Portal fixes live in the wrong machine.** Six modules are injected by
   `portal_proxy.py` because the portal source was unreachable when they were
   written. The source is `chocolate_server/server.cjs`, inside a writable root
   of the save API — so the fixes can move to source. *Not done in this pass;*
   this document is the map, and that change is a separate, verifiable step.
2. **Memory is the active constraint.** 91–92 % used of 3396 MB, swap 100 %
   used. It has already produced a 90 s `/airflow.json` timeout. Anything that
   adds a resident process (second editor, extra MCP, local model) will show up
   as a hang first, not as an error.
3. **Watchdog status reads as "inactive".** `whatisthis-watchdog.service` is
   `inactive (dead)` between runs because `whatisthis-watchdog.timer` fires it
   every 5 min; last run: all green except the Windows-only sshd item, plus the
   memory warning. Not a fault — do not "fix" it by enabling the service.
4. **Windows `:25` is a dead listener** on the same node process as the portal.
5. **Three opencode instances on Windows** (`:4096 :4097 :4199`) — only one is
   the gateway the brain uses; the others are idle unless a TUI opened them.
6. **Airflow version strings disagree** (units 3.3.1, API 3.3.2).
7. **SMB cannot write**, so no part of this map depends on writing over SMB. The
   two write paths are the portal save API and the portal exec gate.

---

## 8. Changing a part — the command for each

```bash
# Ubuntu (no sudo needed, user units)
systemctl --user restart whatisthis-web whatisthis-gate opencode airflow-bridge localsync portal-proxy ngrok-whatisthis
sudo systemctl restart portal-proxy80        # system unit — needs the user's password
systemctl --user start whatisthis-watchdog   # one manual sweep
journalctl --user -u whatisthis-web -n 50    # what it just did

# this box, from a shell
python3 ~/whatisthis/dagcheck.py             # airflow root cause
python3 ~/wincheck.py list                   # Windows project over SMB (read-only)
~/.venvs/smb/bin/python /tmp/opencode/skills_scan.py   # share-wide scan (this sweep's tool)

# Windows, through the portal channel
win_pwsh  <powershell>                       # exec gate, user this-project
win_wsl   <bash>                             # inside WSL2
win_code_ps1_write path=<file> content=…     # write into the project (roots: dags, data, pages, chocolate_server, root)
```

---

## 9. Sources

- Ubuntu listeners, units, and HTTP answers: `ss -tlnp`, `systemctl list-units`,
  `curl` — run 2026-10-06 15:36–15:45 (+07).
- Windows listeners and command lines: `win_pwsh` `Get-NetTCPConnection` +
  `Win32_Process`, same date.
- WSL listeners and units: `win_wsl`, same date.
- Portal behaviour: `portal_proxy.py` docstring and `~/portal_proxy80.log`
  (`proxied GET /whoisthis -> 294347 bytes [ytfix+faders+joyfix+carfix+wtpanel]`).
- Airflow bridge rationale: `~/airflow_local.py` header.
- Entry-point list: `~/localsync.py` header.
- Watchdog cadence: `~/.config/systemd/user/whatisthis-watchdog.timer` (`OnUnitActiveSec=5min`).
- Live JSON: `http://127.0.0.1:8080/{ops,ubuntu,airflow,joy,sara/status}.json`.

---
Keeper: this file mirrors /home/ubuntu/whatisthis/LOCALHOST_MAP.md on the Ubuntu box.
The Ubuntu copy is the one edited first; re-save here when the map changes.
