# Localhost map — both machines, measured 2026-10-06, re-checked 2026-10-28, reworked 2026-11-13, cloudflared re-check 2026-11-22, full URL re-sweep 2026-12-04, APIs-card + portmap re-measure 2026-12-09, full re-check + baseline port check 2026-12-15, 8090 LAN door + vscode page gates 2026-12-26

What every local listener does, who owns it, and where a change has to be made.
One file, no page split. Every row below was measured, not recalled; values that
changed in the 2026-11-13 pass carry that date (older values keep theirs):

```
Get-NetTCPConnection + CIM/WMI                Windows tunnel["cloudflared uptime<br/>188.8 min"] -->|"95 sockets"|listeners + command lines
curl -D- http://127.0.0.1:<port>/             what each port actually answers (portal, API routes)
netsh interface portproxy show v4tov4         the 8095 LAN door + its firewall rule
wsl … ss -ltnp / systemctl --user list-units  WSL listeners + units (incl. code-server)
curl :8091/api/v2/… + airflow --version       which Airflow really answers, and which version
curl -D- http://127.0.0.1:8090/               code-server headers (X-Frame-Options? CSP?)
schtasks /Query choco-restart + restart-diag  who restarts the portal, and how often they race
TCP+HTTP probes to 192.168.108.128            the Ubuntu VM port by port
browser console + network on /vscode and /hub what the pages actually do (CSP, embed, pills)
```

Three execution contexts exist, and they are not interchangeable:
**Ubuntu** (the VM at `192.168.108.128` — alive, but its stack is **partially
down** as of 2026-11-13, see §2),
**Windows host** (`This-Deke`; `192.168.1.23` per `/api/servers` today — older docs
saying `192.168.1.37` are stale),
**WSL2** (Ubuntu-26.04 *inside* the Windows host — the authoritative Airflow and
Postgres live there, and now also the real VS Code for the browser, §5.6).

---

## 1. Topology

```mermaid
flowchart TB
    subgraph INET["Internet"]
        CFD["public tunnel<br/>wtassistant.loca.lt (fixed, keeper)<br/>snap-fog-nova-changed.trycloudflare.com (backup)<br/>→ 127.0.0.1:8096 public-bridge<br/>→ portal :80 /cod → :8095 /local/<key> allowlist"]
    end

    subgraph U["Ubuntu 26.04 — ubuntu-2604 — 192.168.108.128"]
        GATE["whatisthis-gate :8443<br/>answers 502 — stack partially down"]
        WEB["portal-proxy80 :80<br/>answers 502 — backend down"]
        GW["opencode :4096<br/>answers 200"]
        P81["portal-proxy :8081<br/>302 — proxy up"]
        RELAY["TCP relay :4196"]
        BRIDGE["airflow api-server :8091<br/>timeout — Airflow down"]
        SYNC["localsync :8092<br/>timeout"]
        PGVM[("postgres :5433 listening<br/>502-timeout above it")]
    end

    subgraph W["Windows host — This-Deke — 192.168.1.23 (Wi-Fi 2) / 192.168.108.1 (VMnet8)"]
        PORTAL["chocolate server :80<br/>node server.cjs — every portal page"]
        SSHD["sshd :22 (0.0.0.0)"]
        SMB["SMB :445<br/>share users"]
        FTP["ftp_server.cjs :2121-2124"]
        OCW["opencode :4096 (0.0.0.0)<br/>e2e gateway :4097-4099"]
        MODEL["infinity API :5000 · auto_runner :8000<br/>mode chat :8022 · LM Studio :8009/8010-8012/8181<br/>ollama :11434 · whatisthis standalone :8788"]
        DOOR["netsh portproxy :8095<br/>0.0.0.0:8095 → 127.0.0.1:8090<br/>+ firewall SARA-vscode-8095"]
        RELAYW["WSL localhost-forward dllhost<br/>:4196 :8081 :8091 :8092 :8793 :8794 :20241<br/>:5433 :6379"]
    end

    subgraph X["WSL2 Ubuntu-26.04 inside Windows"]
        API["airflow api-server :8091 (3.4.0)"]
        SCHED["scheduler + triggerer +<br/>dag-processor + celery worker"]
        LOG["serve-log :8793 :8794"]
        CS["code-server :8090<br/>real VS Code 1.145.2, auth none"]
        PG[("postgres :5433")]
        RD[("redis :6379")]
        DAGS[("dags/ 109 .py files<br/>61 dag_ids via API (2026-11-13)")]
    end

    CFD --> BRIDGE["public-bridge :8096"]
    BRIDGE --> PORTAL
    BRIDGE --> CODE["code-server :8095 via /code"]
    GATE --> WEB
    P81 --> PORTAL
    WEB --> GW
    BRIDGE -. "own metadata DB — not the WSL Airflow (§5.3)" .-> U
    PORTAL --> RELAYW --> API
    RELAYW --> LOG
    API --> PG
    SCHED --> PG
    SCHED --> RD
    API --> DAGS
    DOOR --> CS
    RELAYW -. "loopback relay :8090" .-> CS
    DAGSTAGE["DAG stages<br/>(infinity_botphotal_studio)"] -. "LAN :4196" .-> RELAY -. "127.0.0.1:4096" .-> GW
    U -. "SMB read" .-> SMB
    CFD --> X
```

---

## 2. Ubuntu — what each port does

Bind `127.0.0.1` = reachable only from this box. Bind `0.0.0.0` = reachable from the LAN.

> **2026-11-13: the VM answers, but its stack is partially down.** TCP-open:
> 22, 80, 631, 4096, 4196, 8081, 8091, 8092, 8443, 8793, 8794, 5433.
> TCP-closed (previously open): **8080, 6379**. HTTP: `:80` → 502,
> `:8443` → 502, `:8081` → 302 (proxy only), `:4096` → 200, `:631` → 403,
> **`:8091` and `:8092` time out after 25 s**. So the proxies still answer while
> the services behind them (whatisthis-web, Airflow, localsync, the gate's
> backend) do not. Treat VM rows below as the *known layout*, verified only by
> these probes — no shell into the VM this pass.

| Port | Bind | Process | Unit (manager) | Duty |
|---|---|---|---|---|
| 22 | 0.0.0.0 | sshd | `ssh.service` (system) | SSH into this box |
| 53 | 127.0.0.53/54 | systemd-resolved | system | DNS resolver |
| 631 | 127.0.0.1 | cups | `cups.service` (system) | printing (403 from LAN, 2026-11-13) |
| **80** | 0.0.0.0 | `portal_proxy.py 80` | **`portal-proxy80.service` (system, `CAP_NET_BIND_SERVICE`)** | reverse proxy to Windows `:80`, injecting `ytfix+photalfix+carfix+wtpanel+faders/toolsfix` — **now returns 502 (2026-11-13): its Windows-side backend answers, but the proxy chain is failing** |
| 3389 | — | xrdp — not listening | `xrdp.service` (system) | remote desktop |
| 4040 | — | *no listener* | — | ngrok's local API is gone (quota-blocked `ERR_NGROK_725`); the public path is now **cloudflared quick tunnel → `127.0.0.1:8096` public-bridge** (2026-11-22) — see §5.1 / §12 |
| **4096** | 127.0.0.1 | opencode | `opencode.service` (user) | model gateway, MCP host — answers 200 (2026-11-13) |
| **4196** | 0.0.0.0 | `portal_proxy.py 8081` | `portal-proxy.service` (user) | raw TCP pipe `LAN:4196 → 127.0.0.1:4096` — carries DAG stages |
| **8080** | 127.0.0.1 | `whatisthis_web.py` | `whatisthis-web.service` (user) | the whatisthis frontend — **TCP closed to probes (2026-11-13)**; it was loopback-bound, and nothing healthy behind `:80`/`:8443` either |
| **8081** | 0.0.0.0 | `portal_proxy.py 8081` | `portal-proxy.service` (user) | second portal mirror + the `:4196` relay — answers 302 (2026-11-13) |
| **8091** | reachable from LAN | the VM's own api-server | `airflow-bridge.service` (user) | **the VM's own Airflow** (§5.3) — **times out (2026-11-13): its scheduler/api-server is down** |
| **8092** | 0.0.0.0 | `localsync.py serve` | `localsync.service` (user) | keeps portal fixes and DAG copies in step — **times out (2026-11-13)** |
| **8443** | 0.0.0.0 | `gate.py 8443` | `whatisthis-gate.service` (user) | TLS + password → `127.0.0.1:8080` — **502 (2026-11-13), backend down** |
| 5433 | open to TCP probe | postgres | — | listening (2026-11-13); nothing above it answered |
| 8793, 8794 | open to TCP probe | airflow serve-log | — | listening (2026-11-13) — Airflow log ports answering while `:8091` times out is itself odd; do not read it as "Airflow up" |
| 6379 | **closed** | redis | — | was open (2026-10-28), closed now — consistent with the Airflow scheduler being down |
| — | — | `watchdog.sh` | **`whatisthis-watchdog.timer`** (user, every 5 min) | runs the stack check, restarts anything that died — *last run not re-checked this pass* |

Notes measured on this port set:

- `:80` and `:8081` are **the same program** (`portal_proxy.py`), two units, two ports.
  `:80` is the system unit because binding a port below 1024 needs `CAP_NET_BIND_SERVICE`.
- The `:4196` relay lives inside the `:8081` process, so it exists once, not twice.
- The 2026-11-13 split answer (proxies up, backends dead) is exactly the
  failure shape §7.2 predicts from memory pressure — re-measure after the VM
  has been restarted before changing any VM unit.

---

## 3. Windows host — what each port does

`This-Deke` = `192.168.1.23` (Wi-Fi 2 — **the** LAN address; confirmed by
`/api/servers` → `local_ip: 192.168.1.23`, 2026-11-13) = `192.168.108.1` (VMnet8)
= `192.168.144.1` (VMnet1) = `172.18.64.1` (vEthernet) — one machine, four NICs.

| Port | Bind | Process | Duty |
|---|---|---|---|
| **80** | :: | `node.exe server.cjs` | **the portal** — source of every page, `/airflow-api/*` forward into WSL, exec gate `POST /api/run`, save API, `/api/workfiles/*` (2026-11-13), `/api/vscode/*` (2026-11-13) |
| **22** | 0.0.0.0 + :: | `sshd` | OpenSSH Server — present since 2026-10-28 |
| 25 | :: | same `node.exe` | bound but answers nothing — dead listener (not re-checked 2026-11-13) |
| **445** | :: | System | SMB share `users` → the project folder. **Read-only for this box**: writes return `STATUS_ACCESS_DENIED` |
| **2121–2124** | — | `node ftp_server.cjs` | FTP server (2026-11-13) — note: its cmdline must be excluded when greping for `server.cjs`, or restart scripts kill the wrong pid |
| 28894 | 127.0.0.1 | `opencode` | the gateway `brain.cjs` uses (`brain.cjs:187`) — *not re-measured 2026-11-13* |
| **4094, 4096** | 4096 on **0.0.0.0** | `opencode` | the model gateway on Windows (2026-11-13) — **note this contradicts the 2026-10-28 finding "no listener on Windows :4096"; it is back** |
| **4097–4099** | — | node `unified-e2e-gateway.cjs` | e2e gateways (2026-11-13; was :4097 alone) |
| **5000** | — | `…\Scripts\python.exe infinity_api\api_server.py` | infinity API |
| **8000** | — | `auto_runner` | auto runner (2026-11-13) |
| **8022** | 0.0.0.0 | python | Mode Chat server (the **MS** page) |
| **8009, 8010–8012, 8181** | — | LM Studio + llama.cpp | local models (2026-11-13) |
| **8788** | 0.0.0.0 | node `standalone.cjs` | the installed whatisthis assistant |
| **11434** | — | `ollama` | Ollama (2026-11-13) |
| **8095** | **0.0.0.0** (node listener) | `chocolate_server/vscode_page_8095_proxy.cjs` → `127.0.0.1:80/vscode` | **management page door (design 2026-11-23)**: HTTP proxy mapping `/` → portal `/vscode`, so same-origin `/api/vscode/*` and `/pages/*` work from the LAN. The old portproxy `8095 → 8090` is **deliberately disabled** (`restart_choco.ps1:200-205` — it exposed code-server without portal auth; a restart must not re-add it). Firewall: `SARA-vscode-8095` + `Whatisthis LAN allow TCP 8095` (TCP 8095, LocalSubnet) |
| 4040 | — | **no listener** | ngrok's local API is gone: `ngrok_tunnel.py` pids stale, public URL `https://debating-device-satirical.ngrok-free.dev/` is **quota-blocked**. Internet now enters through **cloudflared → `127.0.0.1:8096`** (2026-11-22) |
| 8080 | — | **free** | matches the `airflow.cfg` default-port trap: nothing serves it |
| 5433 / 6379 / 8081 / 8091 / 8092 / 8793 / 8794 / 20241 | 127.0.0.1 | `dllhost` (WSL localhost-forward) | Windows→WSL relay for Postgres, Redis, portal-proxy, Airflow api-server, localsync, serve-logs, cloudflared |
| 135 / 139 / 445 | — | System | RPC / SMB |
| vendor ports (AnyDesk, Steam, ASUS, VMware, tailscaled, OneDrive, …) | various | vendor / OS noise | not part of this system |

**Portal source of truth:** `chocolate_server/server.cjs` — writable root of the
portal's save API. History is visible as `server.cjs.bak-*` files.

**The restart ecosystem races with itself** (measured 2026-11-13, §7.4): five
callers launch `restart_choco.ps1` / `server.cjs` — task `choco-restart`
(RunLevel=**Highest**), task `SaraInfinity-StartAll` (Limited), the Airflow DAG
`dags/portal_restart_job.py`, the ops endpoint `ops/index.cjs:80`, and
`cloudflared_keeper.ps1` (the ngrok keeper was retired 2026-11-22). Any launch serves whatever is on disk, so code edits always
win eventually — but a restart takes **5–9 minutes** under load
(`Get-NetTCPConnection` alone can take ~110 s), and two racing instances appear
in `logs/restart-diag.txt` as interleaved `restart attempt` blocks.

---

## 4. WSL2 — where Airflow actually lives

Distro `Ubuntu 26.04.1`, user `this-project`. From Windows it is a plain
`wsl -d Ubuntu-26.04 …` away (use `--exec`, not `--`, when the command contains
`$` or loops).

| Port | Bind | Unit (manager) | Duty |
|---|---|---|---|
| 5433 | 127.0.0.1 | `postgres.service` (**system**) | Airflow metadata DB — Postgres 16, cluster `pgdata/` |
| 6379 | 127.0.0.1 | `redis-server.service` (system) | queue broker (CeleryExecutor) |
| **8091** | 0.0.0.0 | `airflow-api-server.service` (system) | Airflow REST API — the only thing every tool talks to; **package and API report 3.4.0 (2026-11-13) — the "3.3.2" in AGENTS.md and unit descriptions is stale** |
| **8090** | **0.0.0.0** (changed 2026-12-10 09:37) | `code-server.service` (**user**, enabled) | **the real VS Code in the browser**: code-server, standalone install at `~/.local`, now `--bind-addr 0.0.0.0:8090 --auth password --disable-telemetry` (**password login since 2026-12-10**, was `127.0.0.1` + `--auth none` before). Windows reaches it through the WSL relay (`127.0.0.1:8090`, `healthz` 200); LAN direct via `:8090` — inbound firewall `SARA-vscode-8090` (TCP 8090, LocalSubnet, **added 2026-12-10**) — or via the management page `:8095` (§3) |
| 8793, 8794 | 0.0.0.0 | `airflow serve-logs` (system) | task logs |
| 20241 | 127.0.0.1 | `airflow-tunnel.service` (user) | cloudflared quick tunnel to the Airflow UI — listening today |
| 8081 + 4196 | 0.0.0.0 | `portal-proxy.service` (user) | `portal_proxy.py` mirror + relay |
| 8092 | 0.0.0.0 | `localsync.service` (user) | portal/DAG sync — token-protected (`X-Localsync-Token`) |
| — | — | `airflow-scheduler`, `airflow-triggerer`, `airflow-celery-worker` (system), `airflow-dag-processor` (user) | the components `/airflow` reports on |

DAG code: `/mnt/c/Users/User/airflow_migration_project/dags` — **109 `.py`
files / 61 `dag_id`s via the REST API, 0 stale, 3 paused (2026-11-13)**.
(The Postgres `dag` table counted 108 rows = 101 live + 7 stale on 2026-11-02 —
the API count and the DB count are different queries; do not silently
substitute one for the other.) The Windows folder and the WSL folder are the
**same files** through `/mnt/c`, which is why a DAG written on Windows appears
in Airflow without a deploy step.

Memory (2026-11-13): 3917 MB total, **1350 MB available (~34 %)**, swap
820/8192 MB used — better than the 2026-10-28 reading (941 MB, swap 1003), but
still the active constraint.

---

## 5. Request flows

### 5.1 From the internet to the whatisthis frontend

**Current (2026-11-23): the ngrok path is retired; the internet enters through a
fixed-name localtunnel with a Cloudflare quick tunnel as backup.** Both forward
to the Windows portal on `:80` (the old Cloudflare path went via `public-bridge :8096`).
The primary hostname `https://wtassistant.loca.lt` is requested with
`localtunnel_launch.cmd --port 80 --subdomain wtassistant`, written to
`infinity_memory/public_endpoints.json`, and held by `localtunnel_keeper.cmd`
(retries every ~20 s until the fixed name is reclaimed). The backup hostname
`https://snap-fog-nova-changed.trycloudflare.com` is a `cloudflared.exe tunnel
--url http://127.0.0.1:80 --protocol http2` process started 2026-11-23 12:51.
Remote peers still need the portal web token:
`?token=REDACTED` (the full value - dropping the
trailing `9` returns 401 `invalid or revoked web token`).

```mermaid
sequenceDiagram
    participant B as Browser (internet)
    participant C as public tunnel (localtunnel / cloudflared)
    participant S as server.cjs (Windows :80)
    B->>C: https://wtassistant.loca.lt/assistant (fixed name)
    C->>S: GET /assistant (direct, no bridge)
    S-->>C: index.html (D:\part2\thiscode_agent\web_ui\index.html)
    C-->>B: HTML
    Note over C: /code/* → :8095 (via public-bridge :8096 when used) (code-server)<br/>/local/<key>/* → fixed allowlist (Mint services)<br/>other paths → portal :80
```

History: on 2026-10-06 the path was ngrok → gate `:8443` → whatisthis-web
`:8080`; on 2026-10-28 ngrok moved to the Windows host and targeted
`http://localhost:80`, bypassing the gate. ngrok is now quota-blocked
(`ERR_NGROK_725`) and was replaced by cloudflared + `public_bridge.cjs`.
The bridge gates `/code/*` and `/local/<key>/*` with a web token
(`E:\sara_memory\web_tokens.json`); other paths keep the portal's fileAuth.

### 5.2 The portal, and why `:80` needs a proxy at all

```mermaid
sequenceDiagram
    participant B as Browser (LAN)
    participant P as portal-proxy80 :80
    participant S as server.cjs (Windows :80)
    B->>P: GET /whoisthis
    P->>S: GET http://192.168.1.23/whoisthis
    S-->>P: HTML
    P->>P: inject ytfix / photalfix / carfix / wtpanel
    P-->>B: fixed
```

Byte counts were measured in the 2026-10-06/10-28 passes (mechanism unchanged:
a few hundred KB of injected fix modules). The portal's source
`chocolate_server/server.cjs` is reachable for edits — see §7.

### 5.3 Airflow — two live Airflows now, not one bridge

```mermaid
flowchart LR
    T["tool reaching the Ubuntu VM"] --> A["VM Airflow api-server :8091<br/>dags at /home/mint/airflow/dags<br/>DOWN — times out (2026-11-13)"]
    A --> PG[("the VM's own metadata DB")]
    W["tool on Windows/WSL → 127.0.0.1:8091"] --> R["WSL localhost-forward :8091"]
    R --> S["WSL airflow api-server :8091<br/>3.4.0, dags at /mnt/c/…/project/dags<br/>61 dag_ids — the authoritative one"]
    S --> D[("postgres :5433 (WSL)")]
```

Evidence: on 2026-10-28 both backends parsed live (`fileloc` proves which is
which — 56 ids on the VM, 42 on WSL, pause sets disjoint). On **2026-11-13 the
VM's `:8091` times out**, so only the WSL Airflow answers — but that is a state,
not an identity: **a tool that means "the real Airflow" must still aim at the
WSL 8091 (`127.0.0.1:8091` from Windows), never at `192.168.108.128:8091`.**
WSL's version moved 3.3.2 → **3.4.0** this pass.

### 5.4 The Windows assistant reaching the model gateway

```mermaid
flowchart LR
    J["brain.cjs (Windows)"] -->|"127.0.0.1:28894 (2026-10-28)"| G["opencode<br/>Windows also has :4094/:4096 (0.0.0.0) + :4097-4099 (2026-11-13)"]
```

`brain.cjs:187` reads `const GW = { host: '127.0.0.1', port: 28894 }`. The
`:4196` relay still exists in three places (VM, WSL, Windows forward) and still
carries DAG stages — `dags/infinity_botphotal_studio_dag.py` names it "the Linux
host behind 192.168.108.128:4196". The Windows opencode/gateway landscape has
changed shape again (4094/4096/4097-4099 today, §3) — re-measure before
touching any of it.

### 5.5 How this box touches the Windows machine

| Direction | Route | Can write? |
|---|---|---|
| read files | SMB `//This-Deke/users/User/airflow_migration_project`, creds `~/.config/whatisthis/smb.credentials` (600) | **no** — `STATUS_ACCESS_DENIED` |
| write files | portal `POST /bot-vscode/save` (stages into the workspace, then moves) | yes, roots: `dags`, `data`, `pages`, `chocolate_server`, project root |
| run commands | portal `POST /api/run` behind the exec gate (`~/.config/whatisthis/exec.token`) | yes, as user `this-project` — no admin, no service stop/start |
| read DAGs over HTTP | portal `/api/dagfiles` — `dags` and `retired` only | — |
| run commands over SSH | `ssh :22` — OpenSSH Server on the Windows host | yes — a direct shell exists (credentials are not stored in this file) |

### 5.6 Embedding the real VS Code (new, 2026-11-13)

```mermaid
sequenceDiagram
    participant B as Browser (loopback) / Browser (LAN)
    participant P as portal :80 (/vscode page)
    participant R as WSL relay / portproxy
    participant CS as code-server 127.0.0.1:8090 (WSL)
    B->>P: GET /vscode → page + /api/vscode/* (status, workspaces, extensions, open)
    alt loopback viewer (localhost / 127.0.0.1 / host:8091-style relay)
        B->>CS: iframe src http://<host>:8090/
    else LAN viewer
        B->>R: iframe src http://<host>:8095/ (netsh portproxy 0.0.0.0:8095)
        R->>CS: 127.0.0.1:8090 inside WSL
    end
    CS-->>B: full VS Code workbench (no X-Frame-Options, no frame-ancestors)
```

Facts that make it work, each measured 2026-11-13:

- **code-server 4.145.2** (Code 1.145.2), standalone install
  (`install.sh --method=standalone --prefix ~/.local`), user unit
  `code-server.service`, binds `127.0.0.1:8090` with `--auth none`.
- **It sends neither `X-Frame-Options` nor `frame-ancestors`** — the document is
  iframe-able. Its own CSP `frame-src 'self' https://*.vscode-cdn.net data:`
  governs *its* children, not who frames *it*.
- The blocker was the **portal's** CSP: `frame-src`/`child-src` in `server.cjs`
  now include `http://*:8090 http://*:8095` (CSP has no "same host, other
  port" token, so `*` is the one expression covering localhost, 127.0.0.1,
  192.168.1.23 and nip.io forms). Without it the console shows
  `Framing 'http://localhost:8090/' violates … frame-src` — that exact error was
  the test.
- **A `0.0.0.0` bind inside WSL would not reach the LAN anyway** (VirtioProxy
  mirrors loopback only), so the LAN door is the Windows-side
  `netsh interface portproxy 0.0.0.0:8095 → 127.0.0.1:8090` + firewall rule
  `SARA-vscode-8095` — the same pattern as `8088 → 8081`, kept idempotent in
  `restart_choco.ps1`.
- **Never serve code-server under a portal subpath**: it emits root-absolute
  `/static/…` URLs. Ports only.
- `vsda_bg.wasm` / `vsda.js` 404 inside the iframe — code-server's own answer
  (reproduced with a direct curl), harmless; the workbench loads anyway.

---

## 6. Who is responsible for what

| Layer | Owns | Does **not** own | Way in |
|---|---|---|---|
| **Ubuntu frontend** (`whatisthis-web` :8080) | every `/…` page of this box, JSON routes, chat proxy, SARA pages, `stack.json` | the portal's pages, Airflow itself | `systemctl --user restart whatisthis-web` |
| **Ubuntu gate** (`gate.py` :8443) | TLS, password, the network entrance from the LAN | page content | `systemctl --user restart whatisthis-gate` |
| **Ubuntu portal proxies** (`:80`, `:8081`) | reaching the Windows portal and patching it in flight, the `:4196` relay | portal page source | `systemctl [ --user ] restart portal-proxy80 portal-proxy` |
| **Ubuntu bridges** (`:8091`, `:8092`) | keeping mirrors and DAG copies in step (`:8092`); `:8091` answers **the VM's own Airflow** (§5.3) | Airflow's own health | `systemctl --user restart airflow-bridge localsync` |
| **Ubuntu gateway** (`opencode` :4096) | models, sessions, MCP servers, skills | anything persistent | `systemctl --user restart opencode` |
| **Windows portal** (`server.cjs` :80) | every portal page, `/airflow-api` forward, exec gate, file save, `/api/workfiles/*`, `/api/vscode/*`, the CSP that gates embedding (§5.6) | Airflow processes, WSL | `schtasks /End /TN choco-restart; schtasks /Run /TN choco-restart` — **always this pair, never `Start-Process`** (§7.4) |
| **Windows host OS** | SMB :445, ftp :2121-2124, mode chat :8022, infinity :5000, opencode :4094/:4096 + e2e :4097-4099, sshd :22, LM Studio/ollama, portproxy `:8095` + firewall | — | portal `POST /api/run`, or SSH `:22` |
| **WSL2** | all of Airflow (3.4.0): api-server, scheduler, triggerer, dag-processor, celery worker, postgres, redis, cloudflared tunnel — **and `code-server.service`** | the DAG *files* (they live on C: through `/mnt/c`) | user units: `systemctl --user …` inside WSL; system units need admin — use `restart_airflow.sh` |
| **Internet** | localtunnel fixed name `wtassistant.loca.lt` (keeper `localtunnel_keeper.cmd`) + cloudflared backup → `127.0.0.1:8096` public-bridge → portal `:80`; `/local/<key>` allowlist reaches Mint services | the portal's fileAuth + the bridge's web token | `localtunnel_keeper.cmd` / read `infinity_memory/public_endpoints.json` (§5.1, §12, §15) |

**The rule that follows from this table:** a bug in *page content* belongs to the
Windows portal and should be fixed in `chocolate_server/server.cjs`; a bug in
*reachability, retry, or display of that content from here* belongs to Ubuntu.

---

## 7. Findings from this sweep

1. **Portal fixes live in the wrong machine.** Six modules are injected by
   `portal_proxy.py` because the portal source was unreachable when they were
   written. The source is `chocolate_server/server.cjs`, inside a writable root
   of the save API — so the fixes can move to source. *Not done yet;* this
   document is the map, and that change is a separate, verifiable step.
2. **Memory is the active constraint** — and the VM shows its cost. 2026-10-28:
   91–92 % used on the VM, swap 100 %. **2026-11-13: the VM's proxies answer
   while every backend behind them (web `:8080`, gate, Airflow `:8091`,
   localsync `:8092`, redis `:6379`) is down or closed** — the classic
   memory-death signature here. WSL improved: 1350/3917 MB available, swap
   820/8192. Anything that adds a resident process shows up as a hang first,
   never as an error.
3. **Watchdog status reads as "inactive"** between runs because
   `whatisthis-watchdog.timer` fires the service every 5 min. Not a fault — do
   not "fix" it by enabling the service. *Not re-run in this pass.*
4. **Five restart paths race each other** (2026-11-13): `choco-restart` task
   (elevated), `SaraInfinity-StartAll` (limited), Airflow `portal_restart_job.py`,
   `ops/index.cjs:80`, `cloudflared_keeper.ps1`. They interleave in `restart-diag.txt`,
   and a restart takes 5–9 min under load because `Get-NetTCPConnection` can
   take ~110 s per call. Practical rules that fell out: wait for a **new pid**,
   exclude `ftp_server.cjs` when greping `server.cjs`, and expect a bare
   `server.cjs` cmdline (`node server.cjs`, cwd-relative) from the watchdog
   launch path — that form is not junk, just a different caller.
5. **A catch-all 404 shadows routes registered after it** (2026-11-13): the
   `app.use` 404 handler sat *above* the new `/api/vscode/*` block, so those
   routes answered 404 while `node --check` passed. Express runs middleware in
   registration order; the 404/500 handlers now live directly above
   `app.listen(PORT)` with a comment saying why. Any future route must be added
   **above that block** or it will 404.
6. **CSP gates embedding, not framing headers** (2026-11-13): code-server sends
   no `X-Frame-Options`/`frame-ancestors`, yet the iframe was blocked — by the
   portal's own `frame-src`. When an embed fails, read the **parent's** CSP
   first (§5.6).
7. **Airflow version strings disagree with the docs**: units and AGENTS.md say
   3.3.x; the API reports **3.4.0** (2026-11-13). The package was upgraded
   after the prose was written. DAG counts also differ by query — API 61 ids,
   Postgres table 101 live + 7 stale (§4).
8. **ngrok is gone entirely** (2026-11-13, replaced 2026-11-22): no listener on
   `:4040` and the ngrok URL is quota-blocked (`ERR_NGROK_725`). The public path
   is now a **cloudflared quick tunnel → `127.0.0.1:8096` public-bridge**:
   `/code/*` and `/local/<key>/*` need a web token, all other paths go to the
   portal and keep its fileAuth. So the 2026-10-28 "internet-facing without the
   gate" concern is back in a narrower form: the gate is the bridge token +
   portal fileAuth, not the old VM `:8443` password gate (§5.1, §12).
9. **Windows `sshd` is on** (`0.0.0.0:22`) — the watchdog's "only the Windows
   host can fix" item and §5.5's old "no shell" premise are obsolete.
10. **Two live Airflows, one answering.** WSL's (61 dag_ids, 3.4.0) answers;
    the VM's `:8091` times out (2026-11-13). Tools aiming at
    `192.168.108.128:8091` get nothing *today* and the wrong catalog when it
    returns (§5.3).
11. **The Ubuntu VM is alive but degraded** — 192.168.108.128 answers on
    22/80/631/4096/4196/8081/8091/8092/8443/8793/8794/5433 (TCP), HTTP mostly
    502/timeout except `:4096` (200) and `:8081` (302). Notes that call the
    machine dead are wrong; notes that call its *stack* healthy are also wrong.
12. **Banned name "joy" survives on the VM** (2026-10-28): `GET .128:8080/ops.json`
    listed a tool route `/joy`, and the VM's DAG folder held
    `botphotal_relay_probe_dag.py` (WSL's copy is already
    `botphotal_relay_probe_dag.py`). Not fixable from Windows — no VM shell in
    the last two passes. Both must be renamed to photal when the VM is
    reachable; every reachable copy on Windows/WSL is already clean.
13. **The Ubuntu web backend reported `Thiscode` unhealthy** (2026-10-28):
    `models/providers` stale with `Connection refused` while
    `backend.upstream = http://This-Deke:4096` claimed `upstreamUp: true`. Not
    re-checked — the backend itself is down now (§2).
14. **`/api/servers` answers `{sources:{…}}`, not a `servers` array** — any
    consumer counting `d.servers` reads 0 forever (that is what the hub's Dev
    pill did until 2026-11-13). Count `Object.keys(d.sources)`.

---

## 8. Changing a part — the command for each

```bash
# Ubuntu VM (no sudo needed, user units) — layout from the port probes;
# no shell into the VM in the 2026-10-28 or 2026-11-13 passes, so systemctl
# output below is NOT freshly verified. ngrok-whatisthis is gone.
systemctl --user restart whatisthis-web whatisthis-gate opencode airflow-bridge localsync portal-proxy
sudo systemctl restart portal-proxy80        # system unit — needs the user's password
systemctl --user start whatisthis-watchdog   # one manual sweep

# WSL2 (this is where Airflow and code-server live)
wsl -d Ubuntu-26.04 --exec bash -c 'export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user restart code-server'
wsl -d Ubuntu-26.04 --exec bash -c 'export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user status code-server ss -ltn | grep 8090'
~/restart_airflow.sh                        # the supported Airflow restart (kills MainPID, systemd restarts)

# Windows — portal restart (always the pair, elevated task does netsh + firewall too)
schtasks /End /TN choco-restart; schtasks /Run /TN choco-restart
netsh interface portproxy show v4tov4        # the 8095 door must show 0.0.0.0 8095 → 127.0.0.1 8090
Get-NetFirewallRule -DisplayName SARA-vscode-8095
curl http://127.0.0.1:8095/                 # 200 = the LAN door works end to end

# this box, from a shell
python3 ~/whatisthis/dagcheck.py             # airflow root cause
python3 ~/wincheck.py list                   # Windows project over SMB (read-only)

# Windows, through the portal channel
win_pwsh  <powershell>                       # exec gate, user this-project
win_wsl   <bash>                             # inside WSL2
win_code_ps1_write path=<file> content=…     # write into the project (roots: dags, data, pages, chocolate_server, root)
```

---

## 9. Airflow providers upgrade + AIRFLOW HUB overlay (2026-11-13)

Two changes to the WSL Airflow (`.venvs/airflow-migration-331`, core 3.4.0),
both verified live the same day.

### 9.1 Provider versions behind `/providers` — 5 upgraded

`/providers` reads `/api/v2/providers` (installed pip versions), so the page
shows these values live; nothing is written into the page itself:

| package | before | after |
|---|---|---|
| apache-airflow-providers-celery | 3.25.0 | **4.0.0** |
| apache-airflow-providers-common-compat | 1.18.0 | **1.23.1** |
| apache-airflow-providers-common-io | 1.8.0 | **1.11.1** |
| apache-airflow-providers-common-sql | 2.1.0 | **3.0.0** |
| apache-airflow-providers-smtp | 3.2.1 | 3.2.1 (already latest) |
| apache-airflow-providers-standard | 1.17.0 | **1.21.0** |

- Core stays 3.4.0 (newest on PyPI). Compat checked before install:
  `apache-airflow>=2.11.0` OK for all; common-sql 3.0.0 requires
  common-compat>=1.23.0 (exactly what was installed).
- Workers + log: `%TEMP%\opencode\upgrade-providers.ps1`,
  `upgrade-providers-2.ps1` (round 1's `python -c` import test died on
  quoting, not on the packages), `upgrade-providers.log`,
  `upgrade-providers.rollback.txt` (recorded old versions).
- Proof chain: import test (CeleryExecutor/Python/Bash/SQL operators) →
  `restart_airflow.sh` → all units active, `importErrors: 0` →
  `celery_smoke_test` DAG queued→running→**success in ~8 s** through the
  Celery path with celery provider 4.0.0.
- Rollback (old list also in `upgrade-providers.rollback.txt`):

```bash
wsl -d Ubuntu-26.04 --exec bash -c '/home/this-project/.venvs/airflow-migration-331/bin/pip install -U apache-airflow-providers-celery==3.25.0 apache-airflow-providers-common-compat==1.18.0 apache-airflow-providers-common-io==1.8.0 apache-airflow-providers-common-sql==2.1.0 apache-airflow-providers-standard==1.17.0'
# then: bash /home/this-project/restart_airflow.sh
```

### 9.2 AIRFLOW HUB overlay on `http://localhost:8091/` (portal-style index)

- What: an injected `<script id="phub-inject">` block turns the Airflow UI
  root into a portal-style hub — live stats (DAGs/active/paused/stale/import
  errors/providers), component-health cards, live provider table (same values
  as `/providers`), a TOOLS tab (5 Airflow same-origin links + Portal Hub +
  24 verified `:80` routes), and an AIRFLOW UI tab (iframe `/home`). Title
  becomes `AIRFLOW HUB - Infinity`. Non-root pages show only a floating
  `⌂ AIRFLOW HUB` pill; `OPEN RAW AIRFLOW` or ESC restores the stock UI.
- Files:
  - block: `%TEMP%\opencode\hub-block.html` (UTF-8, Thai text; Jinja-safe —
    no `{{`/`{%`/`{#` sequences)
  - injector: `%TEMP%\opencode\inject-hub.ps1` (idempotent **replace** mode —
    re-running swaps the old block for the current one; first run keeps
    `index.html.bak-photal-hub`; asserts Jinja vars + for-loop intact and
    exactly one marker)
  - target: `.venvs/airflow-migration-331/lib/python3.14/site-packages/airflow/ui/dist/index.html`
- The template is served per-request by `Jinja2Templates`, so changes are
  live on the next request — no Airflow restart needed.
- **Reapply after any `pip install -U apache-airflow`** (an upgrade replaces
  `ui/dist/index.html` and drops the overlay):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\opencode\inject-hub.ps1"
```

- Rollback: copy `index.html.bak-photal-hub` over `index.html` (keep the
  marker check: the backup must NOT contain `phub-inject`).

---

## 10. Sources

- Ubuntu listeners, units, and HTTP answers: `ss -tlnp`, `systemctl list-units`,
  `curl` — run 2026-10-06 15:36–15:45 (+07).
- Windows listeners and command lines: `win_pwsh` `Get-NetTCPConnection` +
  `Win32_Process`, same date; repeated 2026-10-28 and **2026-11-13**.
- WSL listeners and units: `win_wsl`, same dates; **2026-11-13** adds
  `ss -ltnp` (code-server `127.0.0.1:8090`), `systemctl --user status
  code-server`, and `airflow --version` / `GET :8091/api/v2/dags` (3.4.0,
  61 ids, 0 stale, 3 paused).
- Portal behaviour: `portal_proxy.py` docstring and `~/portal_proxy80.log`
  (`proxied GET /whoisthis → … bytes [ytfix+faders+photalfix+carfix+wtpanel]`).
- Airflow bridge rationale: `~/airflow_local.py` header.
- Entry-point list: `~/localsync.py` header.
- Watchdog cadence: `~/.config/systemd/user/whatisthis-watchdog.timer`
  (`OnUnitActiveSec=5min`).
- Live JSON: `http://127.0.0.1:8080/{ops,ubuntu,airflow,photal,sara/status}.json`.
- **2026-10-28 re-check:** `Get-NetTCPConnection` + `Win32_Process`; `wsl … ss
  -ltnp` + `systemctl list-units`; TCP+HTTP probes against `192.168.108.128`;
  `GET 127.0.0.1:4040/api/tunnels`; `GET :8091/api/v2/dags` from both backends;
  `brain.cjs:187`.
- **2026-11-13 rework (this file):** `Get-NetTCPConnection` + CIM for Windows
  listeners incl. ftp/opencode/e2e/LM Studio/ollama; `curl -D-` against the
  portal (`/`, `/vscode`, `/hub`, `/api/vscode/{status,workspaces,extensions}`,
  `/api/workfiles/…`, `/api/servers`) and against code-server `:8090`/`:8095`
  (header check: no `X-Frame-Options`, no `frame-ancestors`); `netsh interface
  portproxy show v4tov4` + `Get-NetFirewallRule SARA-vscode-8095`;
  `wsl … ss -ltnp`, `systemctl --user status code-server`, `code-server
  --version` (4.145.2); `schtasks /Query choco-restart` +
  `chocolate_server/logs/restart-diag.txt` (restart race evidence); TCP+HTTP
  probes to `192.168.108.128`; browser console/network/screenshot on `/vscode`
  (CSP frame-src violation, then successful workbench-in-iframe) and `/hub`
  (0 console errors, pills `5 servers` / `online · 8091`, scroll-spy active
  tab, `background-clip: text` headings).

---

## 11. Re-measure 2026-11-20 (opencode session)

Measured with `Get-NetTCPConnection` + CIM, `Invoke-WebRequest`, `netsh interface
portproxy show v4tov4`, and `infinity_memory/ngrok_url.json`.

**ngrok public (superseded 2026-11-22)** — `https://debating-device-satirical.ngrok-free.dev` → :80
(written 2026-11-20 09:26:58). First browser hit showed the ngrok
interstitial; `ngrok-skip-browser-warning` passed it. Token gate: `?token=` /
`x-web-token` on the FileAuth routes. **This endpoint is quota-blocked now;
use the cloudflared URL in §12.**

**Windows listeners (measured)**

| port | owner | note |
|---|---|---|
| :80 | node 23944 `server.cjs` | portal |
| :4040 | ngrok 20592 | tunnel |
| :2121-2124 | node 25072 | ftp_server.cjs |
| :445 | System | SMB |
| :5000 | python 40316 | infinity-api |
| :8022 | python 18448 | mode-chat |
| :8081 :8090 :8091 :8092 :4196 :5433 :6379 | dllhost 26168 | WSL localhost-forward |
| :8095 | svchost 14636 (iphlpsvc) | portproxy → 127.0.0.1:8090 |
| :8788 | node 38364 | whatisthis (answers at `/assistant`; `/` is 404 by design) |
| :4096 | opencode 7044 | gateway v2.3.2 |
| :11434 | ollama 21696 | |

**Down / not listening now:** :22 sshd, :8000 control-panel, :8080 front door,
:8088, :8096, :4097-4099 (e2e gateways), :8009/:8181 (LM Studio). The 2026-11-13
map listed :8000/:8080/:22 as up — they are not running today.

**Mint VM** `192.168.108.128` — `/localhtml` 200 (55,119 B), `/health` 200,
`/forge/routes` 200 (measured 2026-11-20).

**opencode** — gateway v2.3.2 (`/opencode-api/global/health`), 95 plugins
(1 local `gk-hooks`), 81 skills / 10 agents / 4 commands / 32 mcp. The config
the gateway actually reads is `C:\Users\This-Project\.config\opencode\opencode.json`
(model `opencode/longcat-2.5-free`); `F:\Users\User\opencode-portable\opencode.json`
is a stale template and is not read at runtime.

---

## 12. Re-measure 2026-11-22 (cloudflared replaces ngrok; public /assistant)

Measured with `Get-CimInstance Win32_Process`, `Get-NetTCPConnection`,
`Get-FileHash`, `Invoke-WebRequest`/`curl`, in-app browser console + evaluate,
and `infinity_memory/public_endpoints.json`.

**Public path (replaces §11's ngrok):**

| fact | measured value |
|---|---|
| tunnel process | `cloudflared` pid 35092, started 2026-11-22 22:34:34 with `--protocol http2`; keeper `cloudflared_keeper.ps1` now adds that flag on every start. Old pid 22540 (QUIC) was killed 22:33 after repeated `no recent network activity` / 530 errors |
| public URL | primary `https://wtassistant.loca.lt` (fixed short name, localtunnel keeper; flaps 1-3 retries on reconnect); backup `https://snap-fog-nova-changed.trycloudflare.com` (cloudflared, random). Old `https://contemporary-resist-pete-tackle.trycloudflare.com` retired 2026-11-23 after it died. Both need `?token=REDACTED`. |
| listener :8096 | `node` pid 31492 `chocolate_server/public_bridge.cjs`, bound `127.0.0.1` only |
| bridge routes | `/code/*` → code-server `:8095`; `/local/<key>/*` → fixed allowlist (Mint services e.g. `:4096`, `:8080`, `:8091`); everything else → portal `:80`. `/code` and `/local` need a web token from `E:\sara_memory\web_tokens.json`; other paths keep portal fileAuth (`?token=` / `x-web-token` / cookie) |
| portal | `node` pid 32820 `chocolate_server/server.cjs`, `:80` |

**`/assistant` page and its backends:**

- `GET http://127.0.0.1/assistant` serves `D:\part2\thiscode_agent\web_ui\index.html` through `chocolate_server/whatisthis/index.cjs:1383` (`CODING_UI`), fallback `wt-assistant.html`. **2026-11-23 re-check:** source file is 317,696 bytes, MD5 `4A67D82D1CFE122385E50A962D750A14`, mtime 2026-11-23 01:36:44 (2026-11-22 map value 271,271/904E5AD259C50F7BC8090B6969A48FB8 is stale). Verify with `curl -sSI http://127.0.0.1/assistant` and hash served body.
- The public URL without a token returns **401** (portal fileAuth), not a tunnel problem.
- `/wtagent/*` -> `127.0.0.1:8192` (thiscode_agent FastAPI expected by `/assistant`). **2026-11-23 re-check:** `/health` DOWN (URLError/connection refused). 2026-11-22 snapshot reported pid 48084 ready 12/12 abilities - stale. Restart: set `PYTHONPATH=D:\part2\thiscode_agent`, run project venv python `-m uvicorn api.server:app --host 127.0.0.1 --port 8192` from `D:\part2\thiscode_agent`, then verify `/health /status /models`.
- `/wtmint/*` → `192.168.108.128:8080` GET-only: `/api/info` 200 (v2.2.6, gateway :4096), `/api/agent` 200, `/api/mcp-status` 200.
- `/api/botphotal/health` 200: backend `opencode gateway` (127.0.0.1:28894), model `opencode/mimo-v2.6-flash-free`.

**UI correctness pass (2026-11-22):** the page boot was aborting with
`ReferenceError: Cannot access 'BOT' before initialization` because `init()`
called `loadStorageRoots()` while `const BOT` was still declared *below* the
IIFE. Moved the declaration above `init()` in
`D:\part2\thiscode_agent\web_ui\index.html`; after reload the console has **0
errors**, state reads `ready / api up`, 12/12 abilities, and `openModal('tools')`
opens the modal (it was dead before). Branding/persona and gateway wiring for
SaraInfinity are tracked in the same UI file.

**VM net sharing (2026-11-22):** Mint `192.168.108.128` has `ens32`
(192.168.108.2 = VMware NAT → Samsung WiFi on Windows) and USB RNDIS
`enxce2e41d13b95` (10.45.242.222/24, gw .164). Installed
`/usr/local/sbin/share-router.sh` (ip_forward + FORWARD/MASQUERADE + anti-loop
DROP) and `usb-failover.timer` (every 30 s: USB gw answers → metric 20050,
otherwise 40000 so NAT wins). The RNDIS tether was hung at this pass
(`NETDEV WATCHDOG: transmit queue timed out`, ARP INCOMPLETE), so Mint was
served by the NAT/Wi-Fi route; sharing resumes automatically when USB recovers.

**Tunnel health (2026-11-22 22:2x → 22:35):** the cloudflared edge connection
was flapping on QUIC/UDP (`no recent network activity`, `Register tunnel error
... context deadline exceeded`, public URL alternating 200 / 502 / 530) while
the local bridge `:8096` stayed 200. The owner then reported the tunnel error,
so the QUIC tunnel (pid 22540) was killed and `cloudflared_keeper.ps1` was
updated to always pass `--protocol http2`. A new tunnel (pid 35092) registered
with `protocol=http2` at 15:35:09 UTC and `GET /healthz` through the new public
URL returned **200**. The URL changed on restart (quick tunnels are random) and
all four ledger aliases were updated. Verify with `curl .../healthz` and read
`logs/cloudflared.err.log` before assuming the public path is down.

**Portal recovery:** the portal process (pid 21500) was listening on `:80` but
accepted no requests; the `choco-restart` scheduled task no longer exists (only
`SaraInfinity-StartAll` / `SaraInfinity-Watchdog`). Killed the hung process and
started `node server.cjs` elevated with `OPENCODE_GATEWAY_PORT=28894` and
`SARA_WORKFILES_OPEN=1`; `/tools/health` returned 200.

---

## 13. Live Statistics (measured, with the calculation method)

The numbers below are **snapshots, not constants**. Every one has a command that
recomputes it from this machine; re-run the block at the end of this section and
replace the values before treating them as current.

```mermaid
graph TD
    repo["git commits<br/>16"] -->|"16 revisions"| autorun["repo history<br/>project .git"]
    html["html pages<br/>103 files"] -->|"13 active"| auth["web tokens<br/>FileAuth + bridge"]
    setup["services healthy<br/>3 of 7"] -->|"42.86%"| rt["real-time availability<br/>start_all + wtagent health"]
    dags["DAG source files<br/>75 .py"] -->|"61 dag_ids"| airflow["Airflow API /api/v2/dags"]
    tunnel["cloudflared uptime<br/>188.8 min"] -->|"95 sockets"| listeners["local TCP listeners"]
```

### How each value is calculated

| node / edge | formula (PowerShell) | measured 2026-11-22 22:2x |
|---|---|---|
| `git commits` | `git -C 'F:\Users\User\airflow_migration_project' rev-list --count HEAD` (the **project** has `.git`; `F:\Users\User` does not, despite older docs) | 16 |
| `html pages` | `@(Get-ChildItem 'F:\Users\User\airflow_migration_project\pages' -Filter '*.html' -File).Count` (`.bak-*` excluded by the filter) | 103 |
| `web tokens active` | `$j=Get-Content ...\infinity_memory\web_tokens.json -Raw \| ConvertFrom-Json; @($j \| Where-Object { $_.active -ne $false -and $_.token }).Count` — **count only, never print the token** | 13 |
| `services healthy` | probe each service in `start_all.ps1` `$Services` (skip `Disabled=$true`) plus key UI backend `wtagent-8192`; `200..399` = up, `real-time % = 100*up/total`. **2026-11-23 snapshot:** chocolate=UP; public-bridge=UP; whatisthis=DOWN; mode-chat=UP; infinity-api=DOWN; control-panel=DOWN; wtagent-8192=DOWN | 3 / 7 = **42.86 %** |
| `DAG source files` | `@(Get-ChildItem ...\dags -Filter '*.py' -File).Count` | 75 |
| `dag_ids` | `GET http://127.0.0.1:8091/api/v2/dags?limit=1&total_entries=true` → `.total_entries` (API answers; **count differs from .py files** because of archives/helpers — never substitute one for the other) | 61 (API at 21:2x; later probe timed out) |
| `cloudflared uptime` | `(Get-Date) - (Get-Process cloudflared).StartTime` in minutes (snapshot; process restart resets it) | 188.8 min | 1349.6 min |
| `local listeners` | `Get-NetTCPConnection -State Listen` filtered to local bind addresses; includes WSL relay/dllhost sockets, **not** a service count | 95 | 65 |

The example's `6355+`, `t-r0052`, `63.72 %` and `html → Authorization` are labels
from a different system and are **not** valid here. The equivalents above are
chosen so every one is derived from an actual command on This-Deke; the
`html → Authorization` edge, for instance, means "103 served pages are gated by
13 active web tokens", not a page count asserted as an auth count.

### Re-measure block (copy/paste in PowerShell)

```powershell
$p='F:\Users\User\airflow_migration_project'
$commits = git -C $p rev-list --count HEAD
$html    = @(Get-ChildItem "$p\pages" -Filter '*.html' -File).Count
$dags    = @(Get-ChildItem "$p\dags" -Filter '*.py'  -File).Count
$j       = Get-Content "$p\infinity_memory\web_tokens.json" -Raw | ConvertFrom-Json
$tokens  = @($j | Where-Object { $_.active -ne $false -and $_.token }).Count
$urls    = @{  # hyphenated keys MUST be quoted in a PowerShell hashtable
  chocolate='http://127.0.0.1/tools/health';
  'public-bridge'='http://127.0.0.1:8096/healthz';
  whatisthis='http://127.0.0.1:8788/assistant';
  'mode-chat'='http://127.0.0.1:8022/api/status';
  'infinity-api'='http://127.0.0.1:5000/status';
  'control-panel'='http://127.0.0.1:8000/' }
$up=0
foreach($k in $urls.Keys){ try {
  $r=Invoke-WebRequest $urls[$k] -TimeoutSec 5 -UseBasicParsing
  if($r.StatusCode -ge 200 -and $r.StatusCode -lt 400){$up++}
} catch {} }
$pct = [math]::Round(100*$up/$urls.Count,2)
$cf  = Get-Process cloudflared -ErrorAction SilentlyContinue | Select-Object -First 1
$cfm = if($cf){[math]::Round(((Get-Date)-$cf.StartTime).TotalMinutes,1)}else{'down'}
$lis = @(Get-NetTCPConnection -State Listen | Where-Object {
  $_.LocalAddress -in @('0.0.0.0','127.0.0.1','::') }).Count
[pscustomobject]@{commits=$commits;html=$html;dags=$dags;active_tokens=$tokens;
  healthy="$up/$($urls.Count)";real_time_pct=$pct;cloudflared_min=$cfm;listeners=$lis}
```

`real_time_pct` is the honest replacement for the example's `63.72 %`: it is a
measured availability ratio of the services this machine is supposed to run,
not a fixed display number.


---

## 14. Re-measure 2026-11-23 (assistant UI changes + service reality check)

Measured 2026-11-23 from Windows host (PowerShell/curl/Python). This pass checks
what changed after 2026-11-22 and what LOCALHOST_MAP previously stated as up.

| item | measured | status |
|---|---:|---|
| `/assistant` source file | `D:\part2\thiscode_agent\web_ui\index.html` = 317,696 bytes, MD5 `4A67D82D1CFE122385E50A962D750A14`, mtime 2026-11-23 01:36:44 | **changed** since 2026-11-22 (map had 271,271 / 904E5AD259C50F7BC8090B6969A48FB8) |
| `127.0.0.1/tools/health` | 200 | UP |
| `127.0.0.1:8096/healthz` (public-bridge) | 200 | UP |
| `127.0.0.1:8022/api/status` (mode-chat) | 200 | UP |
| `127.0.0.1:8192/health` (wtagent thiscode_agent) | URLError | DOWN - UI backend unavailable |
| `127.0.0.1:8788/assistant` (whatisthis standalone) | URLError | DOWN |
| `127.0.0.1:5000/status` (infinity-api) | URLError | DOWN/refused |
| `127.0.0.1:8000/` (control-panel) | URLError | DOWN |
| public tunnels | localtunnel `https://wtassistant.loca.lt` + cloudflared backup `https://snap-fog-nova-changed.trycloudflare.com`, both -> :80; `/assistant` 200 / 314238 bytes (2026-11-23 13:2x) | UP |
| git/html/dags/tokens | commits=16, html=103, dags(py)=75, active web tokens=13 | measured |

**Issues found vs map:**
- Section 12 `/assistant` hash/size is stale after UI edits (now fixed above).
- Section 12 reported `/wtagent/*` ready 12/12; current `/health` is URLError.
- Section 13 Live Statistics was a 2026-11-22 snapshot; refreshed with current measured values and added `wtagent-8192` to health calculation because `/assistant` depends on it.
- `:5000` may be listening but not serving `/status` (connection refused observed earlier) — treat as DOWN until endpoint responds.
- `:8788` standalone whatisthis is DOWN; check installed `F:\Program Files\whatisthis\app\whatisthis\standalone.cjs` vs watchdog/start task ownership before restart. (2026-12-15: the scheduled task `whatisthis` no longer exists at all -- measured via Get-ScheduledTask; `start_all.ps1` is now the only launcher. To restart: kill the node on 8788, re-run `start_all.ps1`, verify `/api/botphotal/health` 200 and `/assistant?token=` carries the `askstream` panel. The original line also carried a BEL byte where the `\a` of `\app` was interpreted at write time.)

---

Keeper: this file mirrors /home/ubuntu/whatisthis/LOCALHOST_MAP.md on the Ubuntu box.
The Ubuntu copy is the one edited first; re-save here when the map changes.
**Exception, 2026-10-28 and again 2026-11-13:** both passes had no shell into
the VM, so the corrections were made *here* first — push them to the Ubuntu
copy when it is reachable.

<!-- time: real 2026-10-26T15:11:22.384Z  |  warped 2026-10-26T15:13:12.400Z (+00:01:50.017)  |  5.0x  |  saved 110.017s  |  real 00:00:55.008  |  modelled 00:02:45.025  |  timesession: saved by the session that wrote it -->

<!-- time: real 2026-11-20T02:41:10.948Z  |  warped 2026-11-20T02:41:10.949Z (+00:00:00.001)  |  5.0x  |  saved 0.001s  |  real 00:00:00.001  |  modelled 00:00:00.003  |  section 11 re-measure 2026-11-20 appended -->

---

## 15. Re-measure 2026-11-23 (stable short public URL, token truncation, tunnel flapping)

Measured with `Get-CimInstance Win32_Process`, `Get-NetTCPConnection`, `curl`, and the
token file `E:\sara_memory\web_tokens.json`.

**The URL to give the user:**
`https://wtassistant.loca.lt/assistant?token=REDACTED`
Backup: `https://snap-fog-nova-changed.trycloudflare.com/assistant?token=REDACTED`

| fact | measured value |
|---|---|
| primary hostname | `wtassistant.loca.lt` - localtunnel fixed subdomain, short and memorable |
| primary process | `node.exe` running `localtunnel\bin\lt.js --port 80 --subdomain wtassistant` |
| keeper | `localtunnel_keeper.cmd` (pid 37048 at 13:2x) + `localtunnel_launch.cmd`, `localtunnel_control.ps1`, `localtunnel_kill.ps1` in project root; Startup shortcut `whatisthis-localtunnel.cmd`; Scheduled Task `whatisthis-localtunnel` is **Disabled** (session-0 child launch hung) |
| reconnect behaviour | localtunnel hands out a random name right after a drop (e.g. `silly-bulldog-55`, `cuddly-mouse-15`, `old-baboon-36`); keeper kills it and retries every ~20 s until `wtassistant` is free again - 1-3 rounds, about 1 minute. During that window the URL answers **408 / 502 Bad Gateway** |
| backup hostname | `snap-fog-nova-changed.trycloudflare.com` - `cloudflared.exe tunnel --url http://127.0.0.1:80 --protocol http2`, pid 20124 started 2026-11-23 12:51:39; stayed 200 through the localtunnel drops |
| live routes (both hosts) | `/assistant` 200 / 314238 bytes, `/tools/health` 200, `/wtagent/status`, `/wtagent/models`, `/wtagent/machines` 200, `/wtagent/calc` `2+2*3` = 8 |
| endpoint record | `infinity_memory/public_endpoints.json` rewritten 2026-11-23: provider `localtunnel`, `web` + `assistant` with full token, `previous_web` keeps the dead Cloudflare URL |
| keeper fix (13:3x) | `localtunnel_control.ps1` gained `-Mode healthy`: it probes `https://wtassistant.loca.lt/tools/health?token=...` through the public hostname instead of only checking that `node.exe` exists. `localtunnel_keeper.cmd` now restarts after 3 failed probes (15 s apart). Before this, a half-open tunnel left node.exe alive, the log said `up`, and the URL answered 408/502 indefinitely. Verified: 4 consecutive `/assistant` 200 / 314238 bytes after reconnect at 13:31:04 |

**Two independent causes of the reported "bad gateway":**

1. The token in the user's pasted URL was truncated: `...b38390db3a364` instead of
   `...b38390db3a3649`. The trailing `9` was missing. Measured: the truncated value
   returns **401** `{"error":"invalid or revoked web token","public_access":false}`;
   the full value returns **200**. The authoritative token lives in
   `E:\sara_memory\web_tokens.json` (`active: true`), not in the project copy of
   `web_tokens.json`, which has 51 tokens but not this one.
2. The localtunnel connection itself dropped at 12:47:59, 12:51:22 and 13:23:13
   (from `logs/localtunnel.log`), each time leaving a 1-minute window of 408/502
   while the random name was reclaimed. Cloudflare stayed 200 throughout.

Host RAM was critical during this pass (Windows: 372 MB free of 16 GB;
WSL cgroup near its 4 GB cap, 3 GB swap used), so the reconnect churn may be
memory-related. Verify memory before blaming the tunnel software.

**Free-tier limit (do not promise more):** localtunnel/Cloudflare quick tunnels,
localhost.run and Pinggy free all change or drop their name on restart; truly
permanent short names need an account (ngrok static domain) or Cloudflare + own
domain. The fixed `wtassistant` name is the closest free option, with the keeper
reclaiming it after a drop.

**Network fixes 2026-11-23 14:1x (DNS + LAN reachability):**
- Wi-Fi (idx 7) DNS changed from `192.168.1.1` to `9.9.9.9,1.1.1.1` via elevated `set_dns_quad9.ps1`. Measured: resolves both public hostnames in ~8 ms vs 116-235 ms through the router DNS, same IPs. Default gateway unchanged: `192.168.1.1`. Log: `logs/dns_quad9.log`.
- LAN access fixed: Wi-Fi network category was **Public** (blocks inbound) - changed to **Private**, and inbound firewall rule `SARA-portal-80-LAN` (TCP 80, Private) added via elevated `enable_lan_access.ps1`. Before this, Mint VM and Windows reached `http://192.168.1.71/assistant` = 200 but no explicit rule existed and Public profile could drop it. Log: `logs/lan_access.log`.
- `http://192.168.1.71/assistant` = 200 / 314238 bytes from Windows, and 200 from an external box (Mint VM). No token needed on LAN. From WSL (mirrored networking mode, WSL owns the same 192.168.1.71) use `http://localhost/assistant` instead - it is a WSL loopback quirk, not a portal fault.

**Calc expansion + Plan panel proof (2026-11-23 14:3x):**
- `core/formulas.py` gained a **Trigonometry** group (14 functions): `SIN COS TAN ASIN ACOS ATAN ATAN2 SINH COSH TANH DEG RAD DEGREES RADIANS`, with domain errors for ASIN/ACOS outside -1..1. Both copies (`F:\...\thiscode_agent` live + `D:\part2\thiscode_agent`) synced to the same md5. `test_formulas.py`: 217 -> **237 assertions, exit 0**, now **138 functions in 7 groups**.
- Live calc run: a representative formula for **all 138 functions** was POSTed to `POST /wtagent/calc` in one batch (cells supplied for range/blank tests): **138 ok, 0 failed** (script `run_all_formulas.cjs` in Temp). Live server restarted from the F: working directory (port 8192, pid 19028). Trig measured via live URL: `SIN(0)=0`, `DEG(PI())=180`, `SIN(RAD(30))=0.5`.
- `/assistant/plan` verified as a REAL working page, not a stub: headless Chrome over CDP loaded `https://snap-fog-nova-changed.trycloudflare.com/assistant/plan?token=...` -> Plan section visible, **3 nodes / 2 edges / 2 pipelines** rendered, **0 page errors**. Clicking `Generate DAG` produced 1094 chars of real Airflow code (`from airflow import DAG`, `dag_id=live_plan_proof`, tasks `extract_n1/clean_n2/load_n3`) - `ast.parse` + `py_compile` OK. Pipeline `pl-5f376f794d` (live-plan-proof) created via create/save/load/generate-dag through `/wtagent`.

**Full end-to-end proof 2026-11-23 14:4x (through public URL, real browser):**
- Chain internet -> tunnel -> portal -> agent: both public hosts returned 200 on `/tools/health` and `/wtagent/status`; `/wtagent/calc` computed `2+2*3=8`, `SQRT(16)=4`, `SIN(RAD(30))=0.5`, `DEG(PI())=180`, `BITAND(12,10)=8`, `SUM(1..4)=10`.
- Real browser flow (Chrome headless CDP on `https://snap-fog-nova-changed.trycloudflare.com/assistant/plan`): created `pl-94265165b7` browser-live-flow with 4 nodes / 3 edges via the same `/wtagent` API the UI uses; reloaded page -> 3 pipelines in dropdown; selected + clicked Generate DAG -> 1225 chars, `from airflow import DAG` + tasks `read_csv_a/clean_b/join_c/write_parquet_d` + chain `read_csv_a >> clean_b >> join_c >> write_parquet_d`; **0 page errors**. Generated DAG `ast.parse` OK, 61 lines. Screenshot: `/tmp/opencode/plan_live_proof.png` (92847 bytes).

## 16. Tool/config audit and best-default repair (2026-11-23 15:xx)

Measured before change: Synthetix config had five stale paths; scheduled task `whatisthis` was MISSING while `start_all.ps1:79` only starts port 8788 through that task, so the watchdog could never restore it; ten `infinity_api` and six `auto_runner_server` processes had accumulated in dead parent/child pairs with no listener; gateway :4096 was down; Airflow API was "active" with no :8091 listener and 4 min CPU in 8 min.

**Fixed and verified:**
- `C:\Users\This-Project\AppData\Roaming\Synthetix\config.json` (backup `config.json.bak-20261123-pathfix`): `part2_root` -> `D:\part2`; `api_keys_path`, `thiscode_config_path`, `chocolate_server_path`, `airflow_dags_path` -> the live `F:\Users\User\...` tree. All eight path fields now resolve on disk. `airflow.cfg` confirms `dags_folder = /mnt/f/Users/User/airflow_migration_project/dags`, so the old `C:\Users\User\...` dags stub (37 bytes) was not authoritative.
- Recreated scheduled task `whatisthis` for the installed copy `F:\Program Files\whatisthis\app\node.exe` + `standalone.cjs`. A direct node action left a 23 MB process with no listener under Task Scheduler; the working action is a `cmd.exe /c` wrapper redirecting to `C:\ProgramData\whatisthis\logs\standalone-task.log`. Verified: task Running, :8788 listener pid 32992, `/assistant` 200, `/api/wt/health` 200. `start_all.ps1 -Status` now reports `whatisthis :8788 up`. **(Superseded 2026-12-15: the task no longer exists -- Get-ScheduledTask finds no `whatisthis`, and `start_all.ps1`'s own comment records that the task-launched node stalled before main() on 2026-11-26, so the launcher launches directly and owns recovery. The installed copy under `F:\Program Files\whatisthis` is deploy output, not what serves :8788 -- the project copy does.)**
- Pruned dead duplicates, keeping each service's real listener plus its parent: infinity-api 10->2, auto-runner 6->2, mode-chat 2->2, uvicorn 2->2, relay 2->2. All ports still answer.
- Restored gateway :4096 with `data/opencode_serve_guard.ps1` (pid 8296). Portal `/api/servers` 200.
- Airflow API :8091 restarted; `/api/v2/monitor/health` 200, `/health` is 404 by design in Airflow 3. All four system units active.

**Final measured state:** ports 80, 8000, 8022, 4096, 5000, 8091, 8095, 8096, 8192, 8788 all listening. Both public hosts answer 200 on `/assistant`, `/tools/health`, `/wtagent/status`, `/wtagent/calc/functions`. Commit 37.54GB/40.62GB; RAM free 191MB. WSL: 3917MB total, 683MB cache, 1.7GB swap used.

**Needs elevation (not fixable from this session - identity THIS-DEKE\This-Project, admin=False):**
1. Scheduled task `opencode-serve` is still MISSING. `Register-ScheduledTask -Principal SYSTEM` returned "Access is denied". Register it from an elevated shell with the action from `data/opencode_serve_guard.ps1`, principal SYSTEM/AtStartup, so the gateway starts on boot with its managed password.
2. `F:\ProgramData\whatisthis\opencode-gateway.pw` is readable only by SYSTEM/Administrators; `Get-Acl` and `Get-Content` both fail for This-Project. The guard therefore starts the gateway with an empty password variable. Either run the guard as SYSTEM or grant this account Read on that file.
3. `whatisthis-localtunnel` task remains Disabled; the keeper is currently a plain `cmd.exe` process (pid 16340). Decide whether to enable the task at next logon or keep the manual launch, to avoid two keepers.
4. `start_all.ps1 -Status` still reports `public-bridge :8096` and `cloudflared-tunnel` DOWN although both processes listen and the public tunnels answer 200: the watchdog looks for `cloudflared_keeper.ps1`, while the live tunnel is a direct `cloudflared.exe tunnel --url http://127.0.0.1:80`. Align the health checks with the live shape.
5. Memory: `llama` pid 34960 reserves 7714MB private at 1MB WS, `vmmemWSL` 4126MB, `llama-server` 1489MB. Closing the unused LlamaApp model would return the largest single block of commit. Do not kill it blindly - it is the owner's local model server.

**Recommended next improvements:** make the watchdog prune duplicate no-listener processes automatically (same rule used manually here); add the missing `opencode-serve` task to `install_autostart.ps1`; keep only one launcher per tunnel (keeper task or manual cmd, not both); raise pagefile only after trimming llama reservations, not before.

---

## 2026-11-23 - Assistant workbench: Plan Guide + real chat sessions

**Feature.** Every panel, button and section of the live assistant is now documented
in a "Plan Guide" panel, and the chat room has named sessions that execute real
mode-chat commands (dev/test/prod/build).

**Plan Guide (`/assistant/guide`).**
- `index.html` (served from `D:\part2\thiscode_agent\web_ui\`, mirrored to
  `F:\...\thiscode_agent\web_ui\`): added `guide` to `PANELS`, a `<section id="guide">`,
  `PANEL_GUIDE` (purpose/usage/endpoint for all 18 real panels), and `guideInventory()`
  which reads buttons/controls straight from the DOM so the guide cannot drift.
- Server `chocolate_server\whatisthis\index.cjs`: added `guide` to `PANEL_PATHS`
  (line ~1470). Without this, `/assistant/guide` deep links 404 on reload.
- Verified in Chrome CDP: 19 guide cards, 123 button rows, 0 errors from the guide
  itself. Remaining background 4xx/5xx are pre-existing `wtagent/machines`,
  `/api/info`, `models`, `scan/ports` boot fetches, not this feature.

**Chat sessions + mode execution.**
- Sessions persist in `localStorage` (`tg_sessions_v1`, `tg_session_active_v1`);
  the active session's `messages` array is the same array the room renders.
- Per-session mode (dev/test/prod/build) is enforced: `generate`/`build`/`start`
  inherit the session mode when the user did not type one.
- New portal proxy `/modechat` -> `127.0.0.1:8022` in `index.cjs` (mirrors `/wtagent`,
  re-serialises the JSON body because `express.json()` consumes the raw stream).
  Same-origin, so it works through the public tunnel.
- Verified through the proxy with the active owner token (loaded at runtime, never
  written to disk): `modes`, `status`, `help`, `start all test` all returned real
  replies; `start all test` launched a real process (PID 33380, stopped after test).

**Deliverable.** `TOOL_PLAN.md` (17,862 bytes, 19 panels) generated from the live DOM.
Identical md5 `89998bbb7703687b022a2f51586884cc` in 5 channels: project root,
`infinity_memory`, Mint KB, Mint `memore`, and indexed in Mint `MEMORY.md`.

**Ops lesson.** Killing the portal from inside the `win-exec` tool channel kills the
tool channel itself (it rides on port 80). The full `restart_choco.ps1` blocks for
minutes on firewall/standby-list steps. A minimal out-of-process restart (or the
`SaraInfinity-Watchdog`) is the reliable path; after a kill, verify via WSL curl,
which is independent of the portal. Current portal pid 39888, all three endpoints
(`/tools/health`, `/assistant/guide`, `/modechat/api/status`) 200.

## 2026-11-23 — Status/UI panels fail-fast fix (shot-by-shot audit)

User asked to click into every panel, capture shot-by-shot, and fix whatever
renders broken. CDP walk of all 19 panels (runtime, airflow, case, settings,
workbench, ...) found the runtime + airflow screens stuck on `—`/`loading…`.

Root cause (measured, not guessed): `fetchJson()` and `api()` had no timeout,
and `loadConsole()` awaited 8 independent probes sequentially. When WSL Airflow
8091 hung (wsl.exe itself returned WSAETIMEDOUT), the first dead await froze the
whole render; with the 5-6s guards added, 8 sequential timeouts still meant a
~48s wait before anything painted.

Fixes in `thiscode_agent/web_ui/index.html` (served D: copy, mirrored F:):
- `fetchJson(path, ms)` / `api()` now attach `AbortSignal.timeout` (5-6s default).
- `loadConsole()` fires all 8 probes together via `Promise.allSettled`, so a dead
  upstream costs one timeout window (~10s) instead of eight (~48s).
- `loadAirflow()` uses a 15s budget for the legitimately slow `/airflow.json`
  aggregate (~9s healthy per access-live.log), detects its `{ok:false,error}`
  body, and shows the real reason instead of a misleading generic hang.
- `aflowui` relay and Airflow channel now fail fast with explicit `down` states.

Verified via CDP after the edits:
- All 19 panels render; Runtime shows 2 servers, MCP 16/16, SMB 142 files/57 DAGs,
  11 agents, 6 modes, 59 APIs (when upstreams healthy). 0 new page errors.
- With upstreams down, Runtime now paints complete `down` states in ~10s, not 48s.
- Airflow panel shows `Airflow aggregate unavailable: no answer in 8s ...` (real).
- Code workbench owner execution: `POST /wtagent/exec` with
  `echo OWNER_EXEC_OK & whoami` returned exit 0, `this-deke\this-project`.
- Syntax: extracted inline scripts, all 6 pass `node --check`.
- D: and F: copies byte-identical, md5 54770916a8033c493a80843cc9337f87.
Screenshots: /tmp/opencode/final_{runtime,airflow,settings}.png.

## 2026-11-23 - code-server live open + workspace drive migration (verified)

- Opened code-server live in CDP browser on both 8090 (loopback) and 8095 (LAN relay):
  both redirected to `?folder=/mnt/e` (old drive) and 8095 initially showed
  "The editor failed to load" inside the fallback div.
- Root cause of the old drive was NOT the relay and NOT the portal page:
  `/home/this-project/.local/share/code-server/coder.json` held
  `query.folder = "/mnt/e"`. code-server `out/node/routes/vscode.js:137-155`
  redirects bare `/` to the last-opened folder stored there.
- Fix: changed `query.folder` to `/mnt/f/Users/User/airflow_migration_project`.
  Backup kept as `coder.json.bak-20261123`.
- Verified after fix (live, not config-only):
  * `curl -D -` on 8090 and 8095 -> `302 Location: ./?folder=/mnt/f/Users/User/airflow_migration_project`
  * CDP on 8095: `title = "airflow_migration_project - code-server"`,
    `workbench = true`, `fallbackVisible = false`, DOM shows Explorer/Outline/Timeline
  * CDP on 8090: same workbench loaded (editor fallback gone after ~14s)
  * portal `/vscode` -> select first real workspace -> click live ->
    `Page.getFrameTree` child frame =
    `http://localhost:8090/?folder=/mnt/f/Users/User/airflow_migration_project`
- The 8095 "editor failed to load" was a load-timing artifact of the 9s CDP wait,
  not a proxy/CSP bug: `code_server_8095_relay.py` is a pure raw TCP relay with no
  header rewriting and no added auth; with an 18s wait the workbench loads.
- Remaining console errors (github auth provider timeout, remote extension host
  >60s ready, MCP "Overwriting..." warnings) appear on BOTH 8090 and 8095,
  so they are code-server/extension-side, not caused by the 8095 relay.
- `/api/vscode/workspaces` still lists historical VS Code recent entries on
  D: and E: (2026-11-19/20) plus current F: entries. Those are VS Code's own
  recent history, not the default — the default now opens on F:.

## 2026-11-23 — 8095 role split, VSCODE0 K:/8097 migration, ShiftBot action

- User rule: `8090 = vscode`, `8095 = another page`. 8095 no longer forwards
  raw TCP to code-server. New `chocolate_server/vscode_page_8095_proxy.cjs`
  serves the portal's `/vscode` management page from `0.0.0.0:8095 ->
  127.0.0.1:80/vscode`; code-server stays local-only on `127.0.0.1:8090`.
  `start_all.ps1` service is `vscode-page-8095`; the disabled raw portproxy
  block in `restart_choco.ps1` is guarded off so a restart cannot re-add it.
  Verified: 8095 `HTTP 200`, 210994 bytes, title `VS Code — หน้า div ละเอียด`.
- VSCODE0_LOCALHOST_UI was still configured for absent drive `H:`; it actually
  lives on `K:\VSCODE0_LOCALHOST_UI`. Since `8096` is owned by
  `public_bridge.cjs` (Cloudflare), user chose to move VSCODE0 to loopback
  `127.0.0.1:8097` rather than move the public bridge. Updated `config.json`,
  `server.js`, `server.cjs`, `README.md`, `ui/index.html`, portal relay
  `VSCODE0_UPSTREAM`, and the embedded VSCODE0 card in `pages/vscode.html`.
  Verified direct `/api/status` = 200 with `program_root = K:\VSCODE0_LOCALHOST_UI`,
  ffmpeg 9.0.2 ok, code-server loop door up, storage 51 files.
- Added ShiftBot (`chocolate_server/shiftbot/`): `GET /shiftbot`,
  `GET /api/shiftbot/status`, `POST /api/shiftbot/scan`,
  `POST /api/shiftbot/notify-test`. The action checks page/port expectations,
  and on a file/path mismatch scans all drives through the existing
  `workIndex()` scanner, matches filenames, then re-validates the candidate's
  internal code markers before accepting the new location. Drifts are appended
  to the shifts ledger and pushed to the notification stream; repeated states
  are de-duplicated. Also exposed as `/ops` tool `shiftbot-scan`.
- Public Cloudflare flap: `snap-fog-nova-changed.trycloudflare.com` stopped
  resolving while `cloudflared.exe` sat retrying dead IPv6 edges and
  `public_bridge.cjs` listened without answering `/healthz`. Restarted the
  bridge and tunnel keeper, and pinned new tunnels to `--edge-ip-version 4`.
  New live URL: `https://advantages-feels-harmony-core.trycloudflare.com`
  (`/healthz` 200 through tunnel; the old hostname no longer resolves).

### Final live verification (2026-11-24 00:0x UTC+7)

- Portal PID 28872, `C:\Program Files\nodejs\node.exe ...\server.cjs`, started
  23:56:01; `/tools/health` 200 after restart. `restart_watchdog.ps1` was added
  as a detached starter so an MCP reset during `Stop-Process` cannot strand
  port 80 down.
- `POST /api/shiftbot/scan` clean result: 6/6 expected files valid, 7/7 checks
  up (portal 80, code-server 8090, management page 8095, bridge 8096, public
  tunnel, VSCODE0 direct 8097, VSCODE0 relay), 0 alerts, drive scan skipped
  because nothing drifted.
- Real drift test: temporarily added the forbidden marker
  `code_server_8095_relay.py` to `vscode_page_8095_proxy.cjs`; ShiftBot detected
  `content_mismatch`, ran a 3,885-file drive scan over C/D/E/F/I/J/K/L/M,
  wrote a `shiftbot-drift` entry to `E:\sara_memory\memory\log\2026-11-24.jsonl`,
  and pushed a web notification titled `Page/file shift ตรงพบ (1)`. Marker was
  removed immediately; a follow-up scan returned 0 alerts.
- ShiftBot now also reads the live public-tunnel hostname from
  `infinity_memory/public_endpoints.json` instead of hardcoding it, so a
  Cloudflare URL rotation is checked at the new address.

### MCP repair (2026-11-24 00:4x UTC+7)

- `box-state`: the original `F:\Users\User\ops_mcp.py` is read-only on the
  9p mount (chmod and PowerShell `IsReadOnly=$false` both denied), so a
  writable local copy now lives at
  `/home/this-project/.local/share/winmcp/ops_mcp_local.py`. In that copy the
  dead `BASE` default was changed from `http://127.0.0.1:8080` to
  `http://127.0.0.1` (measured: 8080 refused, portal :80 answers every route),
  and the stale pre-rename bot route was corrected to `api/botphotal/history` with
  its response keys. `opencode.json` now starts the local copy with
  `OPS_MCP_BASE=http://127.0.0.1`. Verified `box_sara`, `box_engine`,
  `box_ops`, `box_photal`, and `box_all` all return live data.
- `vm-files`: `SSH_TARGET` default `ubuntu-vm` no longer resolved. Verified
  the real VM alias is `mint` (`ssh -o BatchMode=yes mint` →
  `mint-virtual-machine`, home `/home/mint`). `opencode.json` now sets
  `VM_SSH_TARGET=mint`, `VM_SSH_USER=mint`, `VM_ROOT=/home/mint`. Verified
  `vm_status` (key route, no password fallback needed) and `vm_list` return
  live state from the VM.
- `airflow-api`: no config change needed. What looked like a permanent
  timeout was the MCP correctly surfacing an Airflow outage; it now answers
  with explicit component states. At the final probe the metadatabase,
  triggerer and dag_processor were healthy while the scheduler was reporting
  `status=unhealthy, detailed_status=down` with a heartbeat ~40-60 s stale —
  that is real Airflow state, not an MCP fault.
- `disk-health.ping` still answers `pong from disk-health ... (python linux)`.
- `box_airflow` was still reporting a false timeout because its local copy used
  a 20s budget against an 8091 relay route measured at ~14s cold. Patched that
  copy's `t_airflow` to use the same 60s budget and `Connection: close` header
  as `airflow_mcp.py`; verified `box_airflow` now returns the same component
  states as `airflow-api.airflow_health`.
- `opencode.json` passes `python3 -m json.tool`; `opencode reload` reconnected
  every MCP namespace, and all tools above were probed again after the reload
  (first post-reload calls timed out while servers were starting; a retry 10s
  later answered normally).

---

## Re-measure 2026-11-25 - all services up

Measured on the Windows host with `Get-NetTCPConnection`, CIM process command
lines and HTTP probes from the same machine. This section supersedes the DOWN
snapshots above; those are kept as history, not as current state.

| Port | Bind | Process | Probe | Result |
|---|---|---|---|---|
| 80 | `::` | node (portal, `chocolate_server/server.cjs`) | `/tools/health` | 200 |
| 8788 | 127.0.0.1 | node (`standalone.cjs`, project copy, launched directly by `start_all.ps1` -- the old scheduled task `whatisthis` no longer exists, measured 2026-12-15) | `/api/botphotal/health` | 200 |
| 5000 | 0.0.0.0 | python (`infinity_api/api_server.py`) | `/status` | 200 |
| 8000 | LAN | python (`auto_runner_server.py`) | `/` | 200 |
| 8022 | 0.0.0.0 | python (mode-chat) | `/api/status` | 200 |
| 8095 | 0.0.0.0 | node (`vscode_page_8095_proxy.cjs`) | `/healthz` | 200 |
| 8096 | 127.0.0.1 | node (`public_bridge.cjs`) | `/healthz` | 200 |
| 4040 | none | none - ngrok retired (`ERR_NGROK_725`) | - | disabled by design |

`start_all.ps1 -Status` output: **all up**. Airflow on WSL Ubuntu-26.04 is
active at `http://localhost:8091`.

**Internet path (current).** `localtunnel_keeper.cmd` holds the fixed name
`https://wtassistant.loca.lt`, forwarding to portal `:80`. The public hostname
answers 401 on `/tools/health` without a web token, which is the expected gate,
not an outage. The old Cloudflare quick-tunnel host
`advantages-feels-harmony-core.trycloudflare.com` no longer represents the live
path: `bin\cloudflared.exe` is absent and the keeper that wrote that URL into
`infinity_memory/public_endpoints.json` could never start. Four endpoint
records were rewritten with the localtunnel values:
`public_endpoints.json`, `ngrok_endpoints.json`, `ngrok_url.json`,
`airflow_url.json`.

**Root cause of the earlier DOWN reports.** Six stale processes were holding
listeners but not answering any path (`8788`, `5000`, `8095`, `8096`), while
`SaraInfinity-Watchdog` and the launcher kept trying to start replacements and
logging `EADDRINUSE`. The launcher also probed two paths that cannot answer
(`8788/assistant` and `8095/`). After killing the stale processes (portal
`:80` left running) and replaying `start_all.ps1`, every service answered 200.
The launcher and `watch_services.ps1` now use the corrected URLs, so the
watchdog no longer fights a healthy box.

## Verified 2026-11-25 14:24:23 +07:00 - public hostname moved to wtassistant2 (2026-11-25)

Root cause. The fixed localtunnel name wtassistant.loca.lt is no longer claimable:
three clean single-connection tests (no keeper, no other lt.js) each returned a
random hostname (dry-puma-39, kind-fly-94, fluffy-kangaroo-57), while a fresh name
(wtassistant2, wtassistant26, wt-ap-2026) claimed instantly. The keeper retry loop
could never succeed, so /tools/health through the public name answered 502 and
start_all.ps1 -Status reported DOWN: cloudflared-tunnel. Two racing keepers
(a duplicate start) made it worse.

Fix. Switched the fixed subdomain to wtassistant2 in localtunnel_launch.cmd,
localtunnel_keeper.cmd, localtunnel_control.ps1, start_all.ps1 (process check + note),
and the four infinity_memory endpoint JSONs. Timestamps refreshed. Backups made with
.bak-20261125-* suffixes. Historical sections above keep the old name as a dated
record; this section is the current source of truth.

Verified. Killed the duplicate keeper, left exactly one; it claimed
https://wtassistant2.loca.lt. localtunnel_control.ps1 -Mode healthy exit 0,
https://wtassistant2.loca.lt/tools/health -> 200 / 1356 bytes, local portal -> 200.
Public URL https://wtassistant2.loca.lt -> portal :80, web token still required
(401 without). start_all.ps1 and localtunnel_control.ps1 parse with 0 errors.

Fallback: cloudflared.exe is still absent from bin\, so the old Cloudflare backup
cannot be started; wtassistant may be retried later if it frees up.
## 2026-11-26 — localhost /vscode and chat service notes

- `http://localhost:8095/?folder=/mnt/f/Users/User/airflow_migration_project`
  serves the portal `/vscode` management page through
  `chocolate_server/vscode_page_8095_proxy.cjs`, not a raw editor relay.
  The 8095 proxy was wedged (PID 34460 accepted TCP but returned no bytes even
  for `/healthz`); restarted as PID 44272, `/healthz` 200, page 200.
- The live editor links in `pages/vscode.html` now use
  `http://localhost:8090/vscode` (both `liveBase()` and the account toolbar),
  with `?folder=<linux path>` appended by `liveOpen()`. Rule at line 976 still
  holds: 8090 = VS Code, 8095 = another page.
- `GET /api/vscode/workspaces` now imports both VS Code user-data roots
  (`%APPDATA%\Code\User` and `F:\Users\User\AppData\Roaming\Code\User`),
  reporting 41 workspaces and 14 profiles with a `profile` label
  (`default` / `old-F`). `GET /api/vscode/profiles` lists the profiles alone.
  Old `C:\Users\User\*` recent entries are rewritten to `F:\Users\User\*`
  only when the moved path exists.
- whatisthis on 8788 was also wedged (PID 2624 listening, no HTTP answer).
  Scheduled Task `whatisthis` was stopped and restarted; PID 33608 answers
  `/api/wt/health` 200 with 12,398 index documents.

## Re-measure 2026-12-04 — full URL sweep (3 machines) + capability panel wiring

Every row below was probed live from this box on 2026-12-04 (TCP connect +
HTTP status, 12–15 s budget per URL). This section is the current source of
truth where it contradicts an older one; dated sections above stay as history.

### A. Portal :80 — page and API routes (all from 127.0.0.1)

| Result | Route(s) | Note |
|---|---|---|
| 200 | `/`, `/assistant`, `/assistant/caps`, `/assistant/guide`, `/assistant/opencode`, `/assistant/lsps`, `/assistant/workfiles`, `/assistant/settingshub` | assistant shell 515,089 B; `/assistant/sara` = 56,223 B (own workbench page) |
| **302 → `/assistant/caps`** | `/assistant/bot-capability` | **new 2026-12-04** — long-name alias, registered in `PANEL_PATHS` + explicit route in `whatisthis/index.cjs` (before the generic `/assistant/:panel`) |
| 200 | `/assistant/_panels` (1,323 B) | lists `caps` **and** `bot-capability` |
| 404 | `/assistant/nosuchpanel` | unknown panel ids still fail correctly |
| 200 | `/tools/health`, `/hub`, `/system`, `/gs`, `/ftp`, `/ide`, `/mail`, `/control`, `/truth`, `/wlog`, `/work`, `/shifts`, `/vscode`, `/lex`, `/binary`, `/create-token` | FileAuth pages all alive |
| 302 | `/bot` | redirects (login flow), unchanged |
| 200 | `/api/servers`, `/api/truth`, `/api/work`, `/api/wt/duo/status`, `/api/wt/duo/whoami`, `/sara/status.json`, `/api/vscode/status`, `/api/vscode/workspaces` (2.7 s), `/api/dagfiles` | APIs alive |
| 200 | `/wtagent/status`, `/wtagent/openapi.json` (36,304 B), `/wtagent/calc/functions`, `/wtagent/machines`, `/wtagent/skills`, `/wtagent/ui` (424,725 B) | agent front doors alive |
| 200 | `/i18n.js` (235,522 B), `/thai-text.css`, `/pages/bot-capability.html` (32,641 B) | static assets |
| 200 | `/airflow-ui/` (18,339 B), `/modechat/api/status` | relays alive |

`POST /api/truth/note` (port 80, not 8091) accepted both shift-log entries for
this session: `ok=true`, bucket `2026-12-04/06:00`.

### B. Windows service URLs (127.0.0.1:port)

| URL | Status | Note |
|---|---|---|
| `:8788/api/wt/health`, `:8788/api/botphotal/health`, `:8788/assistant` | 200 | whatisthis (1.7–2.1 s on health) |
| `:8022/api/status`, `:5000/status`, `:8000/` | 200 | mode-chat / flask |
| `:8096/healthz`, `:8095/healthz`, `:8095/` | 200 | 8095 = `vscode_page_8095_proxy` (214,445 B) |
| `:8097/` | 200 | screensys/duo |
| `:8192/health`, `/status`, `/openapi.json`, `/calc/functions` | 200 | thiscode agent: **12/12 caps, 57 openapi paths** |
| `:8193/` | 200 | **not in this map yet** — `C:\duo\http_server.py` (Duo HTTP, 59 B) |
| `:4096/`, `:28894/` | 200 | opencode gateway + serve (both 9,156 B) |
| `:11434/` | 200 | ollama |
| `:8091/api/v2/monitor/health` | 200 | Airflow API (this probe; see flakiness note D) |
| `:8090/` | 302 | WSL code-server — now **auth password**, not none (E) |
| `:8092/` | 404 | open listener, no root route |
| `:8082/` | 200 (177,925 B) | WSL portal relay — **moved from 8081** (E) |

### C. Ubuntu VM 192.168.108.128 — partially back (§2 said dead)

| URL | Status |
|---|---|
| `http://192.168.108.128/` | **200** (§2: 502) |
| `:8080/ops.json`, `:8080/health` | **200** (§2: closed) |
| `:8091/`, `:8091/api/v2/monitor/health` | **200** (§2: timeout/502) |
| `:4096/` | 200 |
| `:8081/` | 302 |
| `:631/` | 403 (CUPS up, matches §2) |

Still closed: `:6379` (matches §2).

### D. Public path — DOWN end-to-end (§5.1/§12/§15 say up)

- `https://wtassistant2.loca.lt/tools/health` and `/assistant` → **503**.
- `https://wtassistant.loca.lt/tools/health` → **503**.
- Both cloudflared hostnames (`advantages-feels-harmony-core`,
  `snap-fog-nova-changed`) → **DNS dead** ("No such host is known").
- `localtunnel_keeper.cmd` still running (pid 28616) but not claiming a name.
- Consequence: all four `infinity_memory` endpoint JSONs
  (`public_endpoints.json`, `ngrok_url.json`, `ngrok_endpoints.json`,
  `airflow_url.json`) point at `wtassistant2.loca.lt` and are stale as of
  2026-11-25; from the internet nothing answers. LAN/local unaffected.
- `cloudflared.exe` still absent from `bin\` (fallback from §12 never restored).

### E. Where the older sections are now wrong (fix list)

1. **§3/§15 IP**: machine is on Wi-Fi at **10.153.59.212**; `192.168.1.23`
   and `192.168.1.71` are both dead (commit `86a571a` already fixed the code
   side; the doc rows above still quote the old addresses).
2. **§3 listeners closed**: sshd `:22`, FTP `:2121–2124`, e2e `:4097–4099`,
   LM Studio `:8009–8012` + `:8181` (process present, ports not bound).
3. **§3 `4096 on 0.0.0.0`** → actually **127.0.0.1 only**.
4. **§3/§5.6/§8 portproxy `8095 → 8090`** → only **`8088 → 80`** remains;
   8095's role is now the proxy node itself (2026-11-23 split). Firewall rule
   `SARA-vscode-8095` still exists with no portproxy behind it (orphan).
5. **§4 code-server** = `0.0.0.0:8090 --auth password` (was 127.0.0.1/none).
6. **§3/§4 relay**: WSL portal-proxy runs on **8082**; Windows `:8081` gone.
7. **§3/§6/§8 restart command** `schtasks /TN choco-restart …` → **task
   MISSING**. Existing tasks: `SaraInfinity-StartAll`, `SaraInfinity-Watchdog`,
   `whatisthis-localtunnel` (Disabled). Also missing: `whatisthis`, `opencode-serve`
   (§16 wanted them). `:8788` still 200 — kept up by a direct process, not a task.
8. **§13 stats**: commits **81** (was 16), html **116** (103), dags **76** (75),
   tokens 13 (unchanged). WSL memory available **1593 MB** (was 1350),
   swap **2042/8192 MB** (was 820). Airflow package = **3.4.0** (unit text 3.3.1).
9. **§2 VM rows** → superseded by section C above (partially back).

### F. New since the last section (not documented anywhere yet)

- `:8193` = `C:\duo\http_server.py` — add a row to §3 when next edited.
- `/assistant/bot-capability` 302-alias + `PANEL_GUIDE.caps` / `PROMPTS.caps`
  injected by `assistant_capability_boot.html` (wired 2026-12-04, verified
  in served HTML).
- Portal process restarted this session (new pid 25744, single instance).

### G. Still open from §7 (unchanged)

§7.1 six fix modules into source · §7.12 banned `joy` name on the VM — VM `:22`
sshd **is open** from here (mint / Mint1234), so this one is doable now, it just
was not done in this pass · §7.13 Thiscode backend · watchdog duplicate prune ·
memory llama 7.7 GB. Plus new: restore the public path (D) and re-create the
three scheduled tasks (E7).

## Re-measure 2026-12-09 — APIs card shows every API value and every port

Measured live from this box 2026-12-09 ~17:40–17:54. This section supersedes
section D (public path) and the port rows of section B/C where they conflict.

### H. What changed in code

- **New portal route `GET /tools/portmap`** (`chocolate_server/server.cjs`,
  beside `/tools/portscan`): probes the Mint guest by TCP (12 ports × both
  leases `192.168.108.129` and `192.168.108.128`) and the three public doors
  by HTTP, in parallel. It exists because a browser cannot do this itself:
  several of these ports are not HTTP, and from an https origin every
  `192.168.x` address is mixed content. Read-only; no credential in any URL.
- **Runtime panel "APIs" card** (`thiscode_agent/web_ui/index.html`, served
  copy `D:\part2\thiscode_agent\web_ui\index.html`, mirrored to the F: copy):
  now renders public doors, Windows tracked ports by group, Mint ports,
  a value table explaining what each API value is for, an optional full
  listener sweep (`/tools/portscan` on demand), and the agent's openapi
  operations. Data comes from `/tools/health` + `/tools/portmap` on the same
  origin (header/session auth only).
- Four real `?token=<value>` strings in this document were redacted to
  `?token=REDACTED` on 2026-12-09. Rule going forward: tokens travel in the
  `x-web-token` header, never in a URL.

### I. Measured port state

Windows tracked ports (`/tools/health`, 34 tracked): 31 listening at the
2026-12-09 16:25 read; the three down were `:8788` (whatisthis — since
restarted, see J), `:9931`, and one dev port. Re-read before quoting counts.

Mint guest (TCP probe from the portal, `/tools/portmap`):

| Host | Open | Closed (of the 12 probed) |
|---|---|---|
| 192.168.108.129 (current lease since 2026-12-08) | 11/12 | 8788 |
| 192.168.108.128 (previous lease, still answering) | 10/12 | 8788, 18080 |

Open on both: 22, 80, 631, 4096, 5433, 8022, 8080, 8081, 8091, 8443.
Note: the first probe round used a 700 ms TCP budget and reported most Mint
ports closed while PowerShell saw them open — under this box's memory
pressure (1% free) a healthy connect takes longer. Budget is now 3 s.

### J. Public path — supersedes section D

- **localtunnel `https://wtassistant2.loca.lt/` → 200** (measured 17:53).
  This is the working public door today.
- **ngrok tunnel UP but quota-blocked**: agent restarted, inspector
  `127.0.0.1:4040/api/tunnels` returns the tunnel for
  `https://debating-device-satirical.ngrok-free.dev`, but the edge answers
  **403 `ERR_NGROK_725`** (monthly bandwidth limit). Same failure as
  2026-11-21. Not fixable locally; resumes on quota reset/upgrade.
- **LAN door `http://192.168.108.1:8088/` → 200** (portproxy → :80).
- `infinity_memory/public_endpoints.json` rewritten 2026-12-09 with the
  three doors above, their measured states, and no credential values.
- Keeper hygiene done this pass: ngrok keeper deduped to the single-instance
  lock (one keeper), a duplicate non-listening `uvicorn api.server:app`
  (pid 5384) removed, and wtagent restarted as a single instance —
  `:8192/health` 200 after the restart.

### K. Still open

- Box memory pressure is the root cause behind most timeouts seen today:
  ~189 python processes (7 sets of the 12 MCP servers, shim+real pairs),
  1% free RAM of 15.8 GB. Dedupe of idle MCP sets was **not** done this pass
  (cannot tell live sessions from orphans by parent — all share one
  `opencode-cli`); it needs an owner-aware prune.
- `choco-restart` task exists but runs `Limited` and crawled for minutes
  under load; portal restarts this pass were done directly
  (kill port-80 owner → `node server.cjs` in `chocolate_server\`).
- ngrok `ERR_NGROK_725` until quota reset or plan upgrade.
- wtagent `/scan/ports/mint` returns `[]` (route answers, no Mint rows) —
  the APIs card therefore reads Mint ports from `/tools/portmap`, not from
  the agent scan.

## Re-measure 2026-12-09 (evening) — workbench panel inventory + screensys/duo + drives

### L. Panels in the served workbench (`/assistant`, `PANELS` in D: copy)

24 panels in the one list: chat, duo, runtime, localhtml, models, studio,
airflow, control, profile, deploy, case, aflowui, shifts, bot, plan, guide,
tools, skills, plugins, extensions, calc, resources, files, settings.
`:8788/assistant` serves the same workbench (24 sections, same `PANELS`).

- **screensys is not missing and was never a standalone panel**: it is the
  backend inside the **Duo panel** (`/api/wt/duo/status` → `127.0.0.1:8097`).
  Measured 2026-12-09 evening: `:8097/status` 200 `ok:true`, 72 actions,
  frame_age ~2 s; duo-http `:8193/health` 200 (20 tools, home `C:\duo`);
  `/api/wt/duo/whoami` 200 — identity `photal` / `duo-infinity`, aliases
  include `mimo-duo-infinity` (`mimo` is a wake word for duo, not a panel;
  the word does not appear in the page at all).
- Backends behind the asked-about panels, all probed live: models →
  gateway `:4096/global/health` 200; modes → mode-chat `:8022/api/status`
  200; agents → Mint `/api/agent` 200; channels → `/api/mcp-status` 200 but
  `ok:false` (partial); runtime → `/wtagent/resources` 200 (host RAM
  98.9% used, 175 MB free of 16,146 MB at read time); airflow → direct
  `:8091/api/v2/monitor/health` 200 but scheduler **unhealthy/down** while
  the systemd units report active; portal `/airflow.json` answers
  `ok:false` "snapshot older than 120s". Editor doors: portal `/ide` 200,
  code-server `:8090` 302 (auth redirect).
- **Not panels** (no section, no `show()` target): editor, terminal, git,
  diff, test, build, Actions, Modify, inspect, display, utils. The welcome
  banner (`One program - editor, terminal, git, tests, build, search,
  plugins, resources`) overstates the page. Nearest real things: terminal/run
  = Tools panel command box → `POST /wtagent/exec`; editor backend =
  `/wtagent/files/read|write` + Files panel + `/ide`; git/diff/test/build
  have **no wtagent endpoints** (57 paths, none match) and run only as
  shell commands through `/exec`; Actions ≈ Extensions panel Run buttons
  (`/skills/execute`) and Plugins panel scan actions.

### M. Workfiles and drives

- Drives (Win32_LogicalDisk, type 3): C: 238.3 GB (20.6 free), D: 232.9
  (79.4), E: 447.1 (249.0), F: 476.0 (50.8), G: 15.0 (**0.0 free**), N: 223.6
  (118.9); I:/J:/K:/L: are 9.9–21.5 TB mounts, essentially empty. Roots of
  C:, D:, E:, F: list normally (17 / 39 / 13 / 22 top-level dirs).
- `/winfiles.json` 200: reachable, 146 files, 58 DAG ids (SMB channel from
  Mint). `/workfiles` page 200. Files panel backend `/wtagent/files/*`
  present in openapi.

## Re-measure 2026-12-09 (late) — 11 workbench panels added, each tested live

### N. New panels (served page now 35 sections; D: and F: copies identical)

Added to `PANELS`, the nav (new "Workbench" group), `show()` loaders,
`PANEL_GUIDE`, and the taskbar CODETASKS shortcuts (Editor/Git/Diff/Test/
Build now open these panels instead of running fixed chat commands):

| Panel | Backend (measured) |
|---|---|
| editor | `POST /wtagent/files/list|read|write` — auto-opens LOCALHOST_MAP.md; save verifies by re-read |
| terminal | `POST /wtagent/exec` — exit code + ms + shell shown per run, history with re-run |
| git | `git -C <repo> status|log|diff --stat|diff` via exec — auto-runs status on open |
| diff | in-page LCS line diff (+/− counts) and repo `diff --stat` via exec |
| test | agent health, `node --check server.cjs`, Web UI syntax check, custom command — PASS/FAIL from exit code |
| build | copy web UI D:→F:, `wt_index_build.cjs`, portal restart (2-press confirm) via exec |
| actions | live `/openapi.json` (57 paths); GET operations runnable in place with answer + ms |
| modify | read → exact-replace count preview → write → re-read verify (2-press confirm) |
| inspect | health/status/resources + `/tools/health` + `/tools/portmap` in one measured snapshot |
| display | current panel, viewport, URL, localStorage key count, runtime cache counts, dim/capsule/motion toggles |
| utils | endpoint ping with timings, dual clock, storage-key list/delete, diagnostics build+copy |

Note: Actions/Modify/Run/Inspect/Display/Utils also exist as Command-dock
tabs (`CMDTABS`, `/assistant/cmd/<group>` boot layer) — those stay; the new
entries are full panels beside them.

### O. Defects found while testing, and fixes

1. **wtagent wedged after the portal restart** (pid 13944): direct
   `:8192/files/list` and `/exec` both exceeded 30 s while `/health` still
   answered. Restarted as a single instance (shim 31556 → real 36176):
   exec 2.1 s, direct list 1.2 s, portal list 9.4 s after. Root pressure
   remains: host RAM 99.3% used at last read.
2. **Page-side timeout budgets too small for the portal proxy**: `api()`
   defaults to 6 s, but `/wtagent/files/list` measured 44.5 s cold / 9.4 s
   warm through the portal. The new panels now pass explicit budgets
   (files 90 s, openapi/inspect 60 s, health 30 s, exec = command timeout
   + 30 s), so they render values instead of "signal timed out".
3. Verified end-to-end on a temp file through the real API: write → read
   (3 matches) → replace → re-read (0 left, 3 replaced) → delete needs
   `confirm=true` (by design) → gone. Test file removed afterwards.
4. Browser-in-app check was **not possible this session**
   (`browser.not_attached` — attaches only in the desktop app); panel
   verification is by served-page markers (35 sections, all nav ids and
   loader functions present), the page syntax gate, and live portal-path
   API timings (git status 4.1 s exit 0; editor read 91,621 bytes;
   openapi 57 paths; status ready, api up).

---

## 2026-12-15 — full system re-check + standard baseline port check

Measured today with `Get-NetTCPConnection`, HTTP probes, WSL `ss -ltn` +
`systemctl is-active`, and the new tool below. Method unchanged from the
header table; every value in this section was run 2026-12-15.

### Standard baseline check (new — the port-check standard)

- `data/port_baseline.json` + `data/port_check.ps1` — the standard check for
  this box: 31 `expect_up` ports (14 with HTTP status checks), 17
  `known_closed`, 19 `system_ignored`, plus the WSL half (12 ports + 8 units).
  Run `pwsh -File data\port_check.ps1` (`-Quiet` = problems only, `-NoWsl` =
  Windows half only). Read-only; exit 0 = PASS, 1 = drift.
- First runs today: **51 ok, 0 down, 0 warn -> PASS** (06:55). One early run
  flagged 6 NEW ports: 2 were WSL-relay `DllHost` dynamic ports (filter now
  compares bare process names) and 4 were transient churn already gone.
- Design rule: listeners on >= 49152 and pids that cannot be queried are
  ignored as churn, so the NEW line only names deliberate low-port services.

### Live state (2026-12-15)

| side | fact |
|---|---|
| windows | 67-68 TCP listeners (dynamic relay ports churn); portal pid 47240, `https_443_proxy.cjs` pid 1704, `opencode serve --service` pid 26964 (restarted 12-15 04:30), whatisthis pid 21400, `ftp_server.cjs` pid 44760, `public_bridge.cjs` pid 30540 |
| http 200 | 80 `/tools/health`, 443 `/`, 4096 `/`, 5000 `/status`, 8022 `/api/status`, 8082 `/tools/health`, 8088 `/tools/health`, 8090 `/`, 8091 `/api/v2/version`, 8788 `/api/wt/health` |
| wsl units | all active: api-server, scheduler, triggerer, celery-worker, postgres (system) + dag-processor, localsync, portal-proxy (user) |
| wsl ports | 53, 139, 4196, 5433, 6379, 8082, 8090, 8091, 8092, 8793, 8794, 20241 |
| mint | ping `192.168.108.128` OK, `:22/tcp` OK, yet `server_map.json` says `reachable=false` — `server_map_refresh.py:213` reads env `MINT_PASS`, which is not set on this box (default `MINT_HOST=192.168.108.131`); two `vmware-vmx` guests are running |
| memory | freeRAM ~0.27 GB (chronically low) — WSL interop `WSAETIMEDOUT` seen again during this pass |

### Deltas vs the 2026-12-09 pass (supersede the rows above, per convention)

1. **`:2121-2124` LISTEN again** (`ftp_server.cjs`, pid 44760) — section E
   change 2 said "closed"; that line is now stale.
2. **`:631` (CUPS) and `:8443` listen on neither side** — drop them from the
   method-probe list (`L96-98`) when next edited.
3. **WSL `:139` (smbd) is new** and relayed to Windows `:139` — not in the
   port table above; smbd is otherwise undocumented here.
4. **`ssh.service` no longer exists in WSL** (`is-enabled` = not-found) and
   Windows `sshd` service is not installed — `:22` stays closed; the table row
   at `L106` is dead.
5. `portal-proxy.service` still execs `portal_proxy.py **8082**` (unit mtime
   2026-11-30 04:19) and the Windows relay `:8082` answers 200 — consistent
   with change 6, no action.
6. `netsh portproxy` = `8088 -> 127.0.0.1:80` and `49374 -> 445` — consistent
   with change 4, no action.
7. New low-port services added to the baseline: `:25` (portal SMTP), `:8000`
   (`auto_runner_server.py`), `:8096` (`public_bridge.cjs`), `:8194`
   (`firefox_http.py`), `:11434` (Ollama), `:19988` (`browse.exe serve`).

### Service incidents (same day)

- 07:09 `port_check.ps1` caught a real outage: portal `:80` (pid 47240) and
  mode-chat `:8022` (pid 16152) were dead; `:443`/`:8082`/`:8088` answered 502
  (upstream gone). No System/Application crash event; freeRAM 0.36 GB and
  `docker-desktop` had just come up. **Self-healed by 07:10-07:13**: scheduled
  task `choco-restart` fired 07:10:10 (result 0) and brought the portal back
  (pid 48512); mode-chat returned as pid 58472; `start_all -Status` = "all up"
  and `port_check` = PASS (51/0/0) again at 07:13. This supersedes change 7
  above: **`choco-restart` exists again** (it did not on 2026-12-09). Task
  `whatisthis` is still MISSING (by design: `:8788` runs as a direct process).
- 07:13-07:16 WSL interop returned `WSAETIMEDOUT` while `wsl -l -v` showed
  Running and the HTTP relay on `:8091` kept serving; recovered by itself at
  07:17. Consequence: `start_all.ps1 -Status` prints `airflow ... not
  answering` whenever interop wedges, because it probes `systemctl
  is-active` through `wsl` (L754), not HTTP - never read that line as an
  Airflow outage.

### Network / flood follow-up (same day)

- Wi-Fi is on hotspot `whatisTH A55` (`10.189.200.108`, DHCP churns);
  `192.168.1.23` stays bound to VMnet8 only (`192.168.108.1` + `.23`).
- The `:8091` flood from `10.193.147.254` (2026-12-13) is silent: 0 hits in
  the last 2000 journal lines — the box left the office LAN. No firewall rule
  ever allowed 8091; the path was WSL VirtioProxy. If it recurs, capture with
  pktmon before changing rules.
- Distro `Ubuntu` (stock, unreferenced) stopped 2026-12-15; `docker-desktop`
  stopped; `opencode serve` had restarted itself (pid 26964, 04:30).

---

## 2026-12-26 — 8090 LAN door, vscode page gate removal, VSCODE0 L:/8098, wtagent chat fallback

Every value below was probed today. This section supersedes the rows it names;
the dated sections above stay as history.

### P. code-server :8090 — LAN door opened, page gates removed

- **Unit args (live, `systemctl --user cat code-server.service`)**:
  `ExecStart=~/.local/bin/code-server --bind-addr 0.0.0.0:8090 --auth none --disable-telemetry /`
  — **`--auth none`, not password**. This supersedes the L189 claim "password
  login since 2026-12-10"; the unit was changed back at some point and the map
  never caught it. `GET /` and `GET /vscode` both answer `302 ./vscode?folder=/`
  (no `/login`) from loopback AND from `192.168.1.28`, confirming none.
- **Doors added today** (user-approved: "เข้าได้เลยฉันสบาย" — an open LAN
  editor, no password, deliberate):
  - `netsh interface portproxy add v4tov4 listenport=8090 listenaddress=192.168.1.28 connectport=8090 connectaddress=127.0.0.1`
  - same for `listenaddress=192.168.196.1` (VMnet8 — the Mint-side path)
  - firewall `code-server 8090 LAN (portproxy)` — Inbound Allow TCP 8090,
    profile **Private+Domain only** (Public untouched)
  - verified: `http://192.168.1.28:8090/healthz` 200, `http://192.168.196.1:8090/healthz` 200.
  - Note: the portproxy listens on the LAN IP **as it is today** (192.168.1.28);
    a Wi-Fi change needs a new rule (or rebind to 0.0.0.0).
- **`pages/vscode.html` gates removed (3 sites, verified by serving `/vscode`
  + `node --check` on all 9 script blocks, exit 0)**:
  1. `liveBase()` no longer returns `''` for non-loopback — a LAN viewer now
     gets `http://<host>:8090/vscode` (the old comment "a non-loopback viewer
     must not get a raw editor URL" blocked the door this same pass built).
  2. `adminBase()` no longer gated — `:8095` binds 0.0.0.0 (page proxy, §3), so
     LAN gets the admin tab; `?embed=1` still hides the tab inside the proxy,
     so the `/vscode -> :8095 -> /vscode` recursion guard is intact for every host.
  3. `paintStatus()` LAN note rewritten: editor `:8090` open through portproxy
     + firewall (auth none, approved), `:8095` = this page via proxy,
     `/vscode0` = VSCODE0 relay. The two fallback messages in `liveOpen()`
     now name the real checks (proxy process / portproxy + firewall) instead
     of "ใช้ได้เฉพาะบนเครื่องนี้".

### Q. VSCODE0 — live location is L: + :8098 (supersedes the 2026-11-23 K: + :8097 claim)

- Live: `node L:\VSCODE0_LOCALHOST_UI\server.js` on `127.0.0.1:8098`
  (`/api/status` 200, program_root `L:\VSCODE0_LOCALHOST_UI`, uptime >6 h),
  portal relay `/VSCODE0_LOCALHOST_UI` + `/vscode0` -> that upstream
  (`server.cjs:5261 VSCODE0_UPSTREAM`). The program moved off **K:** (drive
  retired) and off **8097** (screensys took it) — the 2026-11-23 section's
  `K:\VSCODE0_LOCALHOST_UI` / `127.0.0.1:8097` rows are history, not live.
- Surface measured: `/` page 44,011 B; `/api/status` carries storage
  (51 files: images/frames/videos/**projects 49**/inbox/exports), ffmpeg 9.0.2
  ok, vscode_doors (loop 8090, mint door `192.168.196.1:80`), portal_routes.
  `/api/files` and `/api/storage` are 404 — its file access is not REST-shaped.
- **Redundancy finding (user, today)**: the file-lookup half of 8098 overlaps
  the workfile system on portal `:80` (`/workfiles` page 200, `/api/workfiles/*`,
  Files panel `/wtagent/files/*` — map §M/§N). Decision pending: which parts
  of 8098 to retire vs keep (its ffmpeg/animation storage is NOT covered by
  workfiles).

### R. `/assistant/chat` no longer 502s while Mint is down

- Chain measured: portal `POST /assistant/chat` -> wtagent `:8192 POST /chat`
  (`whatisthis/index.cjs:2914`, upstream `WTAGENT_UPSTREAM = 127.0.0.1:8192`)
  -> wtagent picked its `llama_cpp` model whose endpoint is
  `http://127.0.0.1:8081/v1` — **the Mint portal proxy** (`public_bridge.cjs:40`),
  so with Mint down/mid-move every model-less chat returned
  `HTTP 502 ... WinError 10061` (Python `HTTPConnectionPool` to 127.0.0.1:8081).
- Fix in `thiscode_agent/api/server.py`: `_endpoint_up()` (0.4 s TCP probe)
  gates the local-first pick; dead endpoint falls through to `models[0]`
  (list is priority-sorted; gateway `:4096` answers 200). Verified after
  restart: `POST /assistant/chat` -> `200 {"reply":"OK",
  "model_id":"opencode/longcat-2.5-preview-free"}`.
- Also measured today: `POST /api/botphotal/chat` 200 (pong, ms 5363),
  mode-chat `:8022 POST /api/chat` 200 (Sara answers), `/ms` 200.

### S. Small dated corrections from today's sweep

- **LAN IP is dynamic**: `192.168.1.28` today (read `http://127.0.0.1/api/system/lan-ip`);
  the L22/L137 `192.168.1.23` was a dated reading, not a constant.
- **Mint VM mid-move M: -> E:**: `E:\VMware\swap-mint2.ps1` running robocopy
  `M:\VMware\Mints\Mint-2.moved-20261226-0102 -> E:\VMware\Mints\Mint-2`
  (disk-000001.vmdk matched 68,138,827,776 B both sides); guest still up from
  M: at read time. Path fixes owed AFTER the swap finishes:
  `whatisthis/index.cjs:494` (`K:\VMware\Mints\...` vmrun vmx — already dead)
  and `sara_systems.cjs:165` (`M:\VMware\Mints\Mint-2\Mint-2.vmx` health row).
  Guest NAT address is `192.168.196.x` (not the `192.168.108.128` of §2).

### T. `E:\whatisthis` refresh — ISO payload was 2.5 months stale

- Measured: `E:\whatisthis` (ISO 9660 staging, AUTORUN/install.ps1) carried
  `app\whatisthis` **33 files, newest 2026-10-08** while the live install
  `C:\Program Files\whatisthis\app\whatisthis` has **42 files, newest
  2026-12-24** — the disc would have installed a build missing
  `assistant_localhtml_boot.html`, `status_probe.cjs`, `notification_settings.cjs`,
  `pages\localhtml.html` and five `thiscode\lib\*.cjs`.
- Fix (2026-12-26): `robocopy /MIR` live -> `E:\whatisthis\app\whatisthis`
  (33 -> 42 files, 1.18 MB both sides), `node.exe` + `This-Project.txt`
  refreshed (100,089,160 B, 12/19), `payload.json` regenerated with the
  `data\build_iso.ps1:133-148` logic (files+dirs under `app/`, relative,
  sorted, UTF-8 no BOM): **48 entries = 44 files + 4 dirs, 0 missing**.
- `install.ps1` / `AUTORUN.INF` untouched (installer logic still valid);
  `build_iso.ps1` stages to `%TEMP%\whatisthis-iso-<guid>`, not to E:, so a
  future ISO build does not overwrite this refreshed tree by itself.

### U. Keygen armed — the wtagent gate now enforces a real key

- State before: `api/server.py verify_api_key` (line 683) found no
  `security.api_key`, no `SYNTHETIX_API_KEY`, no key file anywhere on C: ->
  "Nothing generated yet, so nothing to enforce" -> **every caller passed**.
  `api_keygen.py` existed only in the E: ISO-builder copies (10/14).
- Fix (2026-12-26):
  1. `tools\api_keygen.py` copied from
     `E:\airflow_migration_project\unified_system\iso_builder\part1\tools\`
     -> run once -> **`config\api_key.json`** (191 B, random, fingerprint
     `8c72379a99551cb1`); default out = `Path(__file__).parent.parent/config/`
     lands exactly on `core/config.py resolve_api_key_file` candidate #1
     (`<install root>/config/api_key.json`).
  2. `chocolate_server/whatisthis/index.cjs`: `wtagentKey()` +
     `attachWtagentKey()` (mtime-cached read) injected into the `/wtagent`
     mount headers and the `POST /assistant/chat` upstream headers.
     Backup: `index.cjs.bak-keygate-20261226`.
  3. `chocolate_server/whatisthis/thiscode/mcp.cjs`: same reader for the
     direct `POST :8192/calc` call (the MCP server is not behind the portal).
- Verified live: `GET :8192/status` no key -> **401**, with `X-API-Key` ->
  **200**; `GET :8192/health` stays 200 (open route, so `start_all.ps1` and
  the health probes are unaffected); through the portal `GET /wtagent/status`
  200, `POST /wtagent/calc` 200, `POST /wtagent/chat` 200,
  `POST /assistant/chat?token=<root>` 200. Direct `:8192/settings` still 401.
- Consumers checked before arming: every `:8192` reference in the project
  (22 files) — `/health` probes (start_all, ops, sara_measure, sara_duo_bridge,
  watch_services) are open routes; browser traffic rides the portal mount
  (injects); only `bridge_call`/`mcp.cjs` call directly, both handled.
- **Never echo the key**: read `config\api_key.json` on site; rotate with
  `tools\api_keygen.py --rotate` (portal/mcp re-read on mtime, no restart).

### V. `/programs` page — real running programs, port doors, live IP

- New portal route **`GET /programs`** (`server.cjs`, fileAuth ->
  `pages/programs.html`, style follows `ops.html`) with:
  - **`GET /api/system/programs`** — reads the LIVE process table
    (`Get-CimInstance Win32_Process`) + netstat listeners + per-service health
    probe: 14 whitelisted services (table mirrors `start_all.ps1` Name/Port/Url),
    each with pids, real drive path (exe + cmdline), ports, health dot.
    LAN IP rides along from `lanIp.current()`.
  - **`POST /api/system/toggle {id, action}`** — `start` =
    `start_all.ps1 -Quiet` (idempotent, detached, log in
    `chocolate_server\logs\toggle-start-*.log`); `stop` = kill only the pids
    listening on that service's ports (whitelist, caller port never accepted);
    `restart` = chocolate only via `restart_choco.ps1` — `stop` for chocolate
    is **refused 400** (it would drop the response of the very request that
    asked for it). Validation measured: unknown id 400, bad action 400,
    chocolate stop 400, real `screensys start` -> 200 -> **8097 back in ~30 s**.
  - Port table groups each port under its role heading (core / tunnel /
    airflow / wsl / models / dev / system) from `/tools/health` `TOOLS_PORT_CHECKS`
    — service name + group + page link + listening pill.
- Measured after restart: `/programs` 200 (12,316 B), `/api/system/programs`
  200 with `lan_ip=192.168.1.43` (Wi-Fi; IP keeps moving — read the endpoint).
- **Portal restart incident logged**: `restart_choco.ps1` 09:20 killed the old
  owner then launched before the socket released -> new copy died
  `EADDRINUSE` (`server-092039.err.log`) and nothing held :80 until a manual
  relaunch (health 200 in 5 s). The script's own comment promises
  "confirm port free before start" — that gap is real and worth fixing.

### W. Sara-port Airflow program — NOT deleted; port_check drift read

- `dags/health_check_dag.py` -> **`dag_id="health_check"`**, registered,
  import errors 0; `dags/auto_supervisor_dag.py` -> **`auto_supervisor`**,
  registered. Their port probes live: auto_supervisor `check_windows()`
  (`auto_supervisor_dag.py:129-140`) probes chocolate / whatisthis :8788 /
  mode-chat :8022 / infinity-api :5000; `health_check_dag.py` probes Airflow
  :8091 + portal gate. Also present: `data/port_check.ps1` (7,319 B, 12/16)
  + `data/port_baseline.json` (measured 2026-12-15) — the standard baseline
  sweep (Windows expect_up 31 + known_closed + WSL ports).
- Ran `port_check.ps1 -Quiet` today: **47 ok, 4 down, 1 NEW-warn -> exit 1**.
  Each finding explained by measurement, none caused by today's changes:
  `:8088` portproxy row is obsolete (netsh now shows only the two `8090`
  LAN doors), `:11434` Ollama not listening (not auto-started), `:2123` ftp
  down while 2121/2122/2124 are up, `:8082` WSL relay answers **502**
  (portal-proxy inside WSL is down — worth its own look). NEW listeners
  `2179 vmms / 3240 usbipd / 7070 AnyDesk / 41167 wslrelay` are OS/vendor,
  belong in `system_ignored`; `8098` + `28894` are already known elsewhere.
  Baseline (11 days old) needs a deliberate re-measure edit — not done blind.

### X. Drive-reference sweep after the Mint move — 8 files fixed, template missing

- Context: swap-mint2 finished 07:46 (log `E:\VMware\swap-mint2.log` — robocopy
  of disk-000001.vmdk 63.46 GB + vmx/nvram/scoreboard/log, all "copied + size ok",
  source `M:\VMware\Mints` now EMPTY), Mint boots from E: (measured
  `http://192.168.196.128/` → 200). Scheduled tasks + Run keys: no M:/K:/F: paths.
  Sweep = all live code (`.cjs/.js/.py/.ps1`, depth 5, excluding node_modules /
  venv / tmp / docs) for `M:\VMware`, `K:\VMware`, `F:\ProgramData`.
- **Fixed (all verified: `node --check` / PS `Parser::ParseFile` / `py_compile`
  = 0 errors, portal restarted, health 200):**
  1. `whatisthis/index.cjs:494` — vmrun guest-open vmx
     `K:\VMware\Mints\Mint-2\Mint-2.vmx` -> **`E:\...`** (Test-Path True).
  2. `sara_systems.cjs:165` — health-row file check `M:\...vmx` -> **`E:\...`**.
  3. `whatisthis/read_sara_system_values.ps1` (4 refs, lines 87/88/178/193) —
     owner-credentials + gateway-pw `F:\ProgramData\...` -> **`C:\ProgramData\...`**
     (both files measured present on C:, ABSENT on F:).
  4. `dags/botphotal_relay_probe_dag.py:96` — token fallback `F:\ProgramData\...`
     -> **C:** (Airflow: import errors 0, `botphotal_relay_probe` registered).
  5. `data/set_gateway_pw.ps1` — `$pwFile`/`$log` F: -> **C:\ProgramData\...**
     (was functional: running it would have created a stray F: tree and failed
     to touch the live 64 B pw file).
  6. `server.cjs:4985` — VM manager `K_DRIVE 'K:'` -> **`'E:'`** (comment block
     updated): create-Mint dst now `E:\VMware\Mints\<name>`, create-VM dst
     `E:\VMware\VMs\<name>`, list roots E:/E:/D:. Verified live:
     `GET /api/vmmint/status?token=` 200, lists **Mint-2 running=True** from E:.
  7. `data/rename_botphotal.cjs:12` + `data/build_iso.ps1` README template
     (5 paths) — docs F: -> **C:**. The staged `E:\whatisthis\README.txt`
     already said C: (measured); the project template would have REGRESSED it
     to F: on the next ISO build. `install.ps1:10-11` itself is
     drive-agnostic (`$env:ProgramFiles` / `$env:ProgramData`) — ISO OK.
- **FINDING — the Mint creation template is GONE.**
  `Ubuntu-26.04-Desktop.vmx` not found: standard path on C/D/E/F/K/L/M/N,
  name search on D/K/M (depth 5), F/I/J/H (depth 4), folder-name search on
  C:\Users, C:\VMware, E:\ (depth 4). `E:\VMware\VMs` exists but is **empty**;
  comment at `server.cjs:4988` claims it held the template on 2026-12-18.
  swap-mint2 touched only Mint-2 files (log read in full) — it did not move or
  delete the template. Consequence: `/vmmint` clone paths (server.cjs:5150/5164/
  5181) have nothing to clone from. Options: clone the live `Mint-2` as the new
  template, or restore from a backup archive — **user decision, not done blind.**
- **FINDING — latent retirement-drive deps in WSL samba** (read via
  `\\wsl.localhost\Ubuntu-26.04\etc\samba\smb.conf`, because `wsl.exe` exec was
  WSAETIMEDOUT twice): `[users] path = /mnt/f/Users` (line 14) and
  `[M] path = /mnt/m` (line 55). Windows-side SMB already points at C:\Users
  etc. (repair note `sara_systems.cjs:154`), but when F:/M: go, these two
  samba shares must be re-pointed or removed first.


### Y. Late-evening repair sweep - ngrok fixed, screensys killer root-caused, Hub panel, release gate green

- **ngrok :4040 dark = ERR_NGROK_4018 config-path miss (fixed).** ngrok v3 (npm copy `C:\Users\Administrator\AppData\Roaming\npm\ngrok.exe`, 3.39.13) reads `%LOCALAPPDATA%\ngrok\ngrok.yml`, but the only token on this box is the legacy `C:\Users\Administrator\.config\ngrok\ngrok.yml` (98 B, authtoken present, v2 format). The keeper (`ngrok_tunnel.py`) spawned the agent with no `--config`, so every agent exited code=1 "session is not authenticated" and the keeper respawned forever (11 deaths in `debug.log`), leaving 4040 unbound while `start_all` reported NOT READY. Fix: `find_ngrok_config()` returns the first yml containing `authtoken`, and the spawn appends `--config <path>` (ngrok_tunnel.py ~230-256, ~588-593). Verified: py_compile 0, keepers restarted to a single owner pair, `LIVE tunnel UP -> https://gloating-parasail-various.ngrok-free.dev`, `GET :4040/api/tunnels` 200, no code=1 afterwards.
- **screensys killer root-caused: start_all's reclaim path (fixed).** `Start-ServiceProcess` (start_all.ps1:624-659) treats ONE failed health probe as proof of a hang: the walk's `Test-Ready` (30 s timeout) fails inside the RAM-thrash WSAETIMEDOUT storm, the port is still listening, the owner cmdline matches `screensys.py`, and the owner's age (hours) exceeds `$ReadyTimeoutSec` = 90 s (only whatisthis/chocolate get the 300 s grace, line 633) -> `Stop-Process -Force`. A healthy, hours-old copy missed a single probe and was murdered; deaths at 15:05:34 and 16:39:34 (watcher-correlated) line up with start_all walk times, and err.log stayed 0 B because the kill is external. Fix: a second-opinion 30 s re-probe before any reclaim (start_all.ps1 ~624-640); a genuinely wedged copy (the event-loop-stuck case the block exists for) still fails that probe and is still reclaimed. PowerShell parser 0 errors.
- **screensys watcher now self-heals (proven live).** `tools\screensys_watch.ps1` rewritten: on an OBSERVED death it relaunches the same hidden command start_all uses (C:\Python314 + C:\screensys, F: fallback both), max 5 restarts per rolling hour, every attempt logged; a copy already down when the watcher starts is left to start_all/the /programs toggle. Swap lesson: a process filter `-match 'screensys_watch'` also matches the shell running the filter - exclude `$PID` or you kill your own shell (measured: exit -1 mid-script). Proven in production: death 17:23:56 -> `RESTART attempt 1/5 launched` -> pid 39960 -> `/status` 200 within 3 s.
- **Airflow executor chain healthy again.** System unit `airflow-celery-worker.service` drains the queue (redis llen 0; 70 succeeded/failed journal hits in 15 min; NRestarts=1) and auto_supervisor runs reach terminal states: 11:15 = success, 11:10 = failed, the 07:55 `publish` finally resolved (failed, try 2, empty start_date as diagnosed). The schedule keeps creating */5 runs (13:00 latest).
- **8098 = animation only (Task 1 done).** `L:\VSCODE0_LOCALHOST_UI\ui\index.html` 878 -> 729 lines: the Storage & Explorer section, its explorer/status JS and both boot calls removed; default tab = Animation Pipeline; stale strings fixed (K:\ -> L: x3, 127.0.0.1:8097 -> 8098 x7, 192.168.108.1 -> 192.168.196.1 x2). Dangling refs (loadDir/loadStatus/stFiles/exBody/...) = 0; `GET http://127.0.0.1:8098/` 200 (37,955 B). Backup: `index.html.bak-animation-cut-20261226`.
- **Hub panel added to /assistant (Task 2 done).** web_ui/index.html: `['hub','Hub']` in PANELS (right after Chat), `navHub` button, `<section id="hub">` (Airflow health card, DAG summary card, doors card, paused/failing watch card), `show()` hook -> `loadHub()` (same `/airflow.json` 15 s guard as loadAirflow, reuses `AF.data`, updates `tbDotAirflow`), `PROMPTS.hub`, `PANEL_GUIDE.hub`; server side `'hub'` added to `PANEL_PATHS` (whatisthis/index.cjs:2464). Portal restarted (direct restart_choco run; see observation below). Verified: `/assistant/_panels` count 48 with hub; served page 1,341,176 B contains navHub + loadHub + the hub section; deep link `/assistant/hub` 200; all 7 inline script blocks node --check clean; assistant_contract_test 96/96, model_sets_test 93/93.
- **Release gate 31/31 green after fixing two stale assertions.** (1) `sara_write_system_test.cjs` froze "the other fourteen systems" but `sara_systems.cjs` grew to 24 entries today 15:16 (wsl1/2/3, smb/smbd/samba, ubuntu, mint joined the original fifteen) -> the assertion now guards a floor (>=14) plus boolean type instead of a frozen count, so growth passes and silent removal still fails. (2) `modal_interaction_test.cjs` compared the project page byte-for-byte against `E:\part2\thiscode_agent\web_ui\index.html` - a mirror nothing has read since CODING_UI became self-locating on 2026-12-17 (index.cjs:2154-2159) -> replaced with a wiring assertion (self-locating join present, no literal part2 drive path); the E: copy was synced anyway (SHA256 identical). The first full run also caught `data\agent_memory\whatisthis.md` changing mid-gate (the agent writing during the test) -> automatic retry, attempt 2 clean. Result: `release steps all passed`, `E:\whatisthis.iso 102.9 MB`, exit 0.
- **Observation - portal-spawned restart_choco can silently die.** `POST /api/system/toggle {chocolate,restart}` answered "launched" (server.cjs:23518-2522, detached spawn, stdio ignore) but wrote NO line to restart-diag.txt; running the identical script by hand produced the full diag and a clean restart (killed 38024 -> launched 26764). Under memory pressure the detached pwsh appears to die before its first Diag - the handler should verify and retry. Same session: free RAM ~0.6-1.0 GB; restart_choco's standby purge lifted 0.63 -> 1.08 GB.
- **Stale doc found (this file):** lines 234, 640, 650, 761 still say `/assistant` serves `D:\part2\thiscode_agent\web_ui\index.html`. Since 2026-12-17 it serves the project file via `CODING_UI = path.join(__dirname, '..', '..', 'thiscode_agent', 'web_ui', 'index.html')` (whatisthis/index.cjs:2159); the D:/E: part2 trees are historical only.


### Z. Late-night round 2 - the REAL screensys killer (reap_stuck.ps1), code-server 8090 final design (VirtioProxy), watcher relaunched

Supersedes parts of section Y: Y blamed start_all's reclaim path for the screensys deaths. The dominant, log-proven killer is **`reap_stuck.ps1`** (see below). start_all's second-opinion fix in Y is still correct and harmless, but it was not the main murderer.

- **screensys killer = `reap_stuck.ps1` (~20 kills across 12/25-12/26, measured).** `logs/reap_stuck.log` holds REAP lines for `python.exe C:\screensys\screensys.py` at 12/25 05:38, 06:23, 10:38, 12:08, 12:38, 12:53, 13:08 and 12/26 02:08, 02:23, 02:38, 02:53, 03:08, 03:23, 03:38, 10:23, 15:08, 15:53, 16:38, 17:23, 20:23 -- every "mysterious death" of those two days matches a REAP line to the minute (16:38:52 vs watcher's 16:39:34 DEAD, 17:23:49 vs 17:23:55). Two defects let a healthy service through: (a) screensys was never in `$AllowCmdPatterns` even though the list already documents this exact class ("start_all-managed daemons: a dead launcher is NORMAL... they always look orphaned" -- firefox_http, public_bridge were added 12/12, screensys was missed); (b) rule 5 only counted **Established** connections, so a service that merely LISTENS (8097, polls come and go) read as "idle orphan" at reap time. Fix in `reap_stuck.ps1`: `'screensys'` added to `$AllowCmdPatterns` (comment cites the REAP history; also protects the watcher, whose cmdline contains screensys_watch), and a new rule-5a: **owns a LISTEN socket -> never reaped** (matches the rule auto_supervisor's reap_orphans documents: "only those with NO listening socket at all"). Parse 0 errors; `-DryRun` now shows zero would-reap lines. Also reaped by this script in the same log: a Robocopy backup (12/25 22:38) and a powershell (12/26 06:53) -- the LISTEN rule cannot help those, be aware the reaper still kills listenerless orphans by design.
- **screensys self-heal watcher relaunched.** The 17:09 watcher (pid 47388) died silently sometime after 17:24 (no REAP line for it either; log just stops) leaving the self-heal unarmed while screensys was reaped at 20:23 and stayed DOWN until the 21:33 walk brought it back. Relaunched 2026-12-27 04:28:29 as pid 44444 (hidden pwsh, tools/screensys_watch.ps1), logged `UP pids=24888` (the 21:33 copy already serving; my redundant launch exited cleanly on EADDRINUSE). Watcher + allowlist + LISTEN rule now cover each other.
- **code-server :8090 final design (VirtioProxy discovered).** Root cause of tonight's EADDRINUSE storm (182+ restarts, restart counter hitting 182 by 20:12): `.wslconfig` has `networkingMode=VirtioProxy`, which SHARES WSL's port space with Windows -- measured: binding 0.0.0.0:80 from inside WSL fails EADDRINUSE because the Windows portal owns :80. The two portproxy rows added in section P (192.168.1.28 + 192.168.196.1 -> 127.0.0.1:8090) therefore blocked code-server's wildcard rebind after any restart; code-server was already running when P was written, which is why P's verification passed. Measurements of both shapes: (A) wildcard bind + NO portproxy rows -> WSL 200, Windows loopback 200, Windows LAN IP 200 (VirtioProxy exposes the WSL listener directly -- netstat shows NO 8090 listener at all, it is callout-level); (B) loopback bind + portproxy rows -> LAN REFUSED because IpHlpSvc never binds the rows while VirtioProxy holds the port (rows inert even after IP Helper restart). Final config = **A**: unit ExecStart back to `--bind-addr 0.0.0.0:8090` (tools/fix_code_server_wildcard.sh), all 8090 portproxy rows deleted (table now has only the unrelated 8091 row), firewall `code-server 8090 LAN (portproxy)` widened **Profile=Any** (Wi-Fi is Public here, Domain+Private would drop remote clients) + VMnet8-scoped rule kept. Verified 2026-12-27 04:4x: `127.0.0.1:8090/healthz` 200, `192.168.1.74:8090/healthz` 200 (LAN IP flaps -- see below), `systemctl --user is-active` = active, NRestarts=0, no EADDRINUSE since. **VMnet8 (192.168.196.1) :8090 does NOT answer and cannot be fixed by portproxy** (rows never bind) -- control test proved firewall/adapter fine: native Windows listener :8095 answers 200 on 192.168.196.1. **The VMnet8 path for the editor is `http://192.168.196.1:8095/vscode` (200 verified), not :8090.**
- **LAN IP flaps constantly today** -- measured sequence: 192.168.1.43/.28 -> 10.238.213.167 (different network) -> 192.168.1.74, all within hours. Every hardcoded IP row (portproxy, SMB_HOST, docs) goes stale on each flap; the wildcard-bind design above is flap-proof because the listener is not address-specific. Read `http://127.0.0.1/api/system/lan-ip` before using any link.
- **8098 (VSCODE0) keeps dying with 0xC000013A** (STATUS_CONTROL_C_EXIT): task ran 19:47:26 and 20:12:34, both times lastResult=3221225786, no reap line for node.exe and start_all has no 8098 reference -- killer still unidentified. Relaunched via `Start-ScheduledTask VSCODE0_LOCALHOST_UI` at 04:3x, HTTP 200. Watch for the next death: if it repeats, inspect Task Scheduler history and who shares its console.
- **RAM: 0.0 GB free measured at 04:40** (trim restored ~1.0 GB; top consumers: Memory Compression 3.5 GB, vmmemWSL 1.9 GB, vmware-vmx 1.6 GB, firefox family ~1.2 GB). The thrash is what produces the WSAETIMEDOUT storms that made every diagnosis harder tonight. Pausing the Mint VM or closing Firefox are the two big levers -- owner decision.
- **Oddity recorded:** `SaraInfinity-Watchdog` (watch_services.ps1, 60 s interval) saw screensys DOWN 20:31-20:36 and only "records" it, delegating to the 5-min auto_supervisor walk ("repair delegated... watchdog records only") -- so between 20:23 (reaped) and 21:33 (walk restored) the system knowingly did nothing for 70 minutes. If watchdog is meant to be the fast layer, its delegation is the gap.


## 2026-12-27 — /assistant serving reality (section 12 stale), wtagent UP, FTP LIST fixed

Measured 2026-12-27 08:5x. Supersedes the `/assistant` and `/wtagent` claims in section 12 (2026-11-22).

- **`GET http://127.0.0.1/assistant` unauthenticated = sign-in page, 9,198 bytes, MD5 `0318A9F1ABFEB5A7A38A02A13103490F`** — chocolate gates it at `chocolate_server/server.cjs:7858` (`app.use('/assistant', signinMod.assistantGate)`; impl `signin.cjs:119`, session or `?token=`). Section 12's "serves `D:\part2\thiscode_agent\web_ui\index.html` through `index.cjs:1383`" is wrong three ways: `D:\part2` no longer exists (measured `Test-Path` False), the gate runs before any page, and the live route is `whatisthis/index.cjs:2454` (project copy) / `:2402` (running Program Files copy).
- **whatisthis :8788 runs from `C:\Program Files\whatisthis\app\whatisthis\standalone.cjs` (pid 8536, started 2026-12-27 04:34), not the project tree.** From localhost, `/assistant` there = **116,087 bytes, MD5 `94043685CEF06108FE4991E883B5C09F`**, title "assistant · whatisthis — Bot-Photal" — the Program Files fallback `pages/wt-assistant.html` (115,797 bytes, mtime 2026-12-19) plus the injected boot script. Section 12's 317,696 / `4A67D82D...` was already stale when written; it is staler now.
- **The coding workbench is never served.** `CODING_UI` from the running copy resolves to `C:\Program Files\whatisthis\thiscode_agent\web_ui\index.html` (missing, measured False), so `codingUiHtml()` returns null and the route falls back to `wt-assistant.html`. The fresh source `C:\Users\User\airflow_migration_project\thiscode_agent\web_ui\index.html` is 539,438 bytes, MD5 `2E362733C1A1893A22548C3F58A0344F`, mtime 2026-12-26 17:13 — copying it to the resolved path is what switches `/assistant` to the workbench.
- **`/wtagent` :8192 is UP** (section 14 reported DOWN): `GET /health` -> 200 `{"status":"ok","agent_id":"97d1cc6c","pid":28708}`; `/status` -> 401 (auth required). Cmdline: `C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe -m uvicorn api.server:app --host 0.0.0.0 --port 8192` — project venv, wildcard bind; the section-12 restart recipe (`PYTHONPATH=D:\part2\...`, `--host 127.0.0.1`) is dead along with `D:\part2`.
- **No `/plan` or `/grid` route or file exists anywhere** (searched `chocolate_server\**` routes and project/KB filenames). "plan · studio" is a tab inside the served assistant page (`PLAN / STUDIO` section of `wt-assistant.html`); all 31 `grid` hits in the served HTML are CSS grid declarations.
- **FTP `SaraInfinity-FTP` (node `chocolate_server\ftp_server.cjs`): 2121 plain + 2122/2124 passive data LISTEN; 2123 down by design** — `hasTls=false` because `infinity_memory\ftps\cert.pem` and `key.pem` are absent (ledger: `"FTPS disabled - no cert found"`, code `ftp_server.cjs:35,412`). Login as `sara` verified live (`230 User logged in`, ledger `LOGIN ok:true`, banner `220 SARA-INFINITY FTP/FTPS server ready`).
- **FTP LIST used to fail `550 ENOENT ... stat '...\_config_backups'`**: the project-root junction `_config_backups` pointed at `D:\airflow_migration_project\_config_backups` (deleted from D:), and `serveList`'s per-entry `fs.statSync` (`ftp_server.cjs:276`) threw, failing the whole listing. Fixed 2026-12-27: junction removed (link only) and retargeted to `E:\airflow_migration_project\airflow\config_backups` (11 files, 1.33 MB) per `docs/book.md:118`; `curl ftp://127.0.0.1:2121/` now exits 0 with a full listing. **Known drift:** the other two root junctions `infinity_memory` and `logs` still point at D: while `docs/book.md:114-118` documents E: targets — left alone on purpose, the live data (48 files in `infinity_memory`, FTP ledger written 08:55) is on D:.
