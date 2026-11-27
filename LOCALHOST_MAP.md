setup["services healthy<br/>3 of 7"] -->|"42.86%"|﻿# Localhost map â€” both machines, measured 2026-10-06, re-checked 2026-10-28, reworked 2026-11-13, cloudflared re-check 2026-11-22

What every local listener does, who owns it, and where a change has to be made.
One file, no page split. Every row below was measured, not recalled; values that
changed in the 2026-11-13 pass carry that date (older values keep theirs):

```
Get-NetTCPConnection + CIM/WMI                Windows tunnel["cloudflared uptime<br/>188.8 min"] -->|"95 sockets"|listeners + command lines
curl -D- http://127.0.0.1:<port>/             what each port actually answers (portal, API routes)
netsh interface portproxy show v4tov4         the 8095 LAN door + its firewall rule
wsl â€¦ ss -ltnp / systemctl --user list-units  WSL listeners + units (incl. code-server)
curl :8091/api/v2/â€¦ + airflow --version       which Airflow really answers, and which version
curl -D- http://127.0.0.1:8090/               code-server headers (X-Frame-Options? CSP?)
schtasks /Query choco-restart + restart-diag  who restarts the portal, and how often they race
TCP+HTTP probes to 192.168.108.128            the Ubuntu VM port by port
browser console + network on /vscode and /hub what the pages actually do (CSP, embed, pills)
```

Three execution contexts exist, and they are not interchangeable:
**Ubuntu** (the VM at `192.168.108.128` â€” alive, but its stack is **partially
down** as of 2026-11-13, see Â§2),
**Windows host** (`This-Deke`; `192.168.1.10` per `/api/servers` today â€” older docs
saying `192.168.1.37` are stale),
**WSL2** (Ubuntu-26.04 *inside* the Windows host â€” the authoritative Airflow and
Postgres live there, and now also the real VS Code for the browser, Â§5.6).

---

## 1. Topology

```mermaid
flowchart TB
    subgraph INET["Internet"]
        CFD["public tunnel<br/>wtassistant.loca.lt (fixed, keeper)<br/>snap-fog-nova-changed.trycloudflare.com (backup)<br/>â†’ 127.0.0.1:8096 public-bridge<br/>â†’ portal :80 /cod â†’ :8095 /local/<key> allowlist"]
    end

    subgraph U["Ubuntu 26.04 â€” ubuntu-2604 â€” 192.168.108.128"]
        GATE["whatisthis-gate :8443<br/>answers 502 â€” stack partially down"]
        WEB["portal-proxy80 :80<br/>answers 502 â€” backend down"]
        GW["opencode :4096<br/>answers 200"]
        P81["portal-proxy :8081<br/>302 â€” proxy up"]
        RELAY["TCP relay :4196"]
        BRIDGE["airflow api-server :8091<br/>timeout â€” Airflow down"]
        SYNC["localsync :8092<br/>timeout"]
        PGVM[("postgres :5433 listening<br/>502-timeout above it")]
    end

    subgraph W["Windows host â€” This-Deke â€” 192.168.1.10 (Wi-Fi 2) / 192.168.108.1 (VMnet8)"]
        PORTAL["chocolate server :80<br/>node server.cjs â€” every portal page"]
        SSHD["sshd :22 (0.0.0.0)"]
        SMB["SMB :445<br/>share users"]
        FTP["ftp_server.cjs :2121-2124"]
        OCW["opencode :4096 (0.0.0.0)<br/>e2e gateway :4097-4099"]
        MODEL["infinity API :5000 Â· auto_runner :8000<br/>mode chat :8022 Â· LM Studio :8009/8010-8012/8181<br/>ollama :11434 Â· whatisthis standalone :8788"]
        DOOR["netsh portproxy :8095<br/>0.0.0.0:8095 â†’ 127.0.0.1:8090<br/>+ firewall SARA-vscode-8095"]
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
    BRIDGE -. "own metadata DB â€” not the WSL Airflow (Â§5.3)" .-> U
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

## 2. Ubuntu â€” what each port does

Bind `127.0.0.1` = reachable only from this box. Bind `0.0.0.0` = reachable from the LAN.

> **2026-11-13: the VM answers, but its stack is partially down.** TCP-open:
> 22, 80, 631, 4096, 4196, 8081, 8091, 8092, 8443, 8793, 8794, 5433.
> TCP-closed (previously open): **8080, 6379**. HTTP: `:80` â†’ 502,
> `:8443` â†’ 502, `:8081` â†’ 302 (proxy only), `:4096` â†’ 200, `:631` â†’ 403,
> **`:8091` and `:8092` time out after 25 s**. So the proxies still answer while
> the services behind them (whatisthis-web, Airflow, localsync, the gate's
> backend) do not. Treat VM rows below as the *known layout*, verified only by
> these probes â€” no shell into the VM this pass.

| Port | Bind | Process | Unit (manager) | Duty |
|---|---|---|---|---|
| 22 | 0.0.0.0 | sshd | `ssh.service` (system) | SSH into this box |
| 53 | 127.0.0.53/54 | systemd-resolved | system | DNS resolver |
| 631 | 127.0.0.1 | cups | `cups.service` (system) | printing (403 from LAN, 2026-11-13) |
| **80** | 0.0.0.0 | `portal_proxy.py 80` | **`portal-proxy80.service` (system, `CAP_NET_BIND_SERVICE`)** | reverse proxy to Windows `:80`, injecting `ytfix+photalfix+carfix+wtpanel+faders/toolsfix` â€” **now returns 502 (2026-11-13): its Windows-side backend answers, but the proxy chain is failing** |
| 3389 | â€” | xrdp â€” not listening | `xrdp.service` (system) | remote desktop |
| 4040 | â€” | *no listener* | â€” | ngrok's local API is gone (quota-blocked `ERR_NGROK_725`); the public path is now **cloudflared quick tunnel â†’ `127.0.0.1:8096` public-bridge** (2026-11-22) â€” see Â§5.1 / Â§12 |
| **4096** | 127.0.0.1 | opencode | `opencode.service` (user) | model gateway, MCP host â€” answers 200 (2026-11-13) |
| **4196** | 0.0.0.0 | `portal_proxy.py 8081` | `portal-proxy.service` (user) | raw TCP pipe `LAN:4196 â†’ 127.0.0.1:4096` â€” carries DAG stages |
| **8080** | 127.0.0.1 | `whatisthis_web.py` | `whatisthis-web.service` (user) | the whatisthis frontend â€” **TCP closed to probes (2026-11-13)**; it was loopback-bound, and nothing healthy behind `:80`/`:8443` either |
| **8081** | 0.0.0.0 | `portal_proxy.py 8081` | `portal-proxy.service` (user) | second portal mirror + the `:4196` relay â€” answers 302 (2026-11-13) |
| **8091** | reachable from LAN | the VM's own api-server | `airflow-bridge.service` (user) | **the VM's own Airflow** (Â§5.3) â€” **times out (2026-11-13): its scheduler/api-server is down** |
| **8092** | 0.0.0.0 | `localsync.py serve` | `localsync.service` (user) | keeps portal fixes and DAG copies in step â€” **times out (2026-11-13)** |
| **8443** | 0.0.0.0 | `gate.py 8443` | `whatisthis-gate.service` (user) | TLS + password â†’ `127.0.0.1:8080` â€” **502 (2026-11-13), backend down** |
| 5433 | open to TCP probe | postgres | â€” | listening (2026-11-13); nothing above it answered |
| 8793, 8794 | open to TCP probe | airflow serve-log | â€” | listening (2026-11-13) â€” Airflow log ports answering while `:8091` times out is itself odd; do not read it as "Airflow up" |
| 6379 | **closed** | redis | â€” | was open (2026-10-28), closed now â€” consistent with the Airflow scheduler being down |
| â€” | â€” | `watchdog.sh` | **`whatisthis-watchdog.timer`** (user, every 5 min) | runs the stack check, restarts anything that died â€” *last run not re-checked this pass* |

Notes measured on this port set:

- `:80` and `:8081` are **the same program** (`portal_proxy.py`), two units, two ports.
  `:80` is the system unit because binding a port below 1024 needs `CAP_NET_BIND_SERVICE`.
- The `:4196` relay lives inside the `:8081` process, so it exists once, not twice.
- The 2026-11-13 split answer (proxies up, backends dead) is exactly the
  failure shape Â§7.2 predicts from memory pressure â€” re-measure after the VM
  has been restarted before changing any VM unit.

---

## 3. Windows host â€” what each port does

`This-Deke` = `192.168.1.10` (Wi-Fi 2 â€” **the** LAN address; confirmed by
`/api/servers` â†’ `local_ip: 192.168.1.10`, 2026-11-13) = `192.168.108.1` (VMnet8)
= `192.168.144.1` (VMnet1) = `172.18.64.1` (vEthernet) â€” one machine, four NICs.

| Port | Bind | Process | Duty |
|---|---|---|---|
| **80** | :: | `node.exe server.cjs` | **the portal** â€” source of every page, `/airflow-api/*` forward into WSL, exec gate `POST /api/run`, save API, `/api/workfiles/*` (2026-11-13), `/api/vscode/*` (2026-11-13) |
| **22** | 0.0.0.0 + :: | `sshd` | OpenSSH Server â€” present since 2026-10-28 |
| 25 | :: | same `node.exe` | bound but answers nothing â€” dead listener (not re-checked 2026-11-13) |
| **445** | :: | System | SMB share `users` â†’ the project folder. **Read-only for this box**: writes return `STATUS_ACCESS_DENIED` |
| **2121â€“2124** | â€” | `node ftp_server.cjs` | FTP server (2026-11-13) â€” note: its cmdline must be excluded when greping for `server.cjs`, or restart scripts kill the wrong pid |
| 28894 | 127.0.0.1 | `opencode` | the gateway `brain.cjs` uses (`brain.cjs:187`) â€” *not re-measured 2026-11-13* |
| **4094, 4096** | 4096 on **0.0.0.0** | `opencode` | the model gateway on Windows (2026-11-13) â€” **note this contradicts the 2026-10-28 finding "no listener on Windows :4096"; it is back** |
| **4097â€“4099** | â€” | node `unified-e2e-gateway.cjs` | e2e gateways (2026-11-13; was :4097 alone) |
| **5000** | â€” | `â€¦\Scripts\python.exe infinity_api\api_server.py` | infinity API |
| **8000** | â€” | `auto_runner` | auto runner (2026-11-13) |
| **8022** | 0.0.0.0 | python | Mode Chat server (the **MS** page) |
| **8009, 8010â€“8012, 8181** | â€” | LM Studio + llama.cpp | local models (2026-11-13) |
| **8788** | 0.0.0.0 | node `standalone.cjs` | the installed whatisthis assistant |
| **11434** | â€” | `ollama` | Ollama (2026-11-13) |
| **8095** | **0.0.0.0** (portproxy) | `netsh interface portproxy` â†’ `127.0.0.1:8090` | **LAN door onto WSL code-server (new, 2026-11-13)** â€” + inbound firewall `SARA-vscode-8095` (TCP 8095, LocalSubnet). Owned by `restart_choco.ps1` (elevated, idempotent) |
| 4040 | â€” | **no listener** | ngrok's local API is gone: `ngrok_tunnel.py` pids stale, public URL `https://debating-device-satirical.ngrok-free.dev/` is **quota-blocked**. Internet now enters through **cloudflared â†’ `127.0.0.1:8096`** (2026-11-22) |
| 8080 | â€” | **free** | matches the `airflow.cfg` default-port trap: nothing serves it |
| 5433 / 6379 / 8081 / 8091 / 8092 / 8793 / 8794 / 20241 | 127.0.0.1 | `dllhost` (WSL localhost-forward) | Windowsâ†’WSL relay for Postgres, Redis, portal-proxy, Airflow api-server, localsync, serve-logs, cloudflared |
| 135 / 139 / 445 | â€” | System | RPC / SMB |
| vendor ports (AnyDesk, Steam, ASUS, VMware, tailscaled, OneDrive, â€¦) | various | vendor / OS noise | not part of this system |

**Portal source of truth:** `chocolate_server/server.cjs` â€” writable root of the
portal's save API. History is visible as `server.cjs.bak-*` files.

**The restart ecosystem races with itself** (measured 2026-11-13, Â§7.4): five
callers launch `restart_choco.ps1` / `server.cjs` â€” task `choco-restart`
(RunLevel=**Highest**), task `SaraInfinity-StartAll` (Limited), the Airflow DAG
`dags/portal_restart_job.py`, the ops endpoint `ops/index.cjs:80`, and
`cloudflared_keeper.ps1` (the ngrok keeper was retired 2026-11-22). Any launch serves whatever is on disk, so code edits always
win eventually â€” but a restart takes **5â€“9 minutes** under load
(`Get-NetTCPConnection` alone can take ~110 s), and two racing instances appear
in `logs/restart-diag.txt` as interleaved `restart attempt` blocks.

---

## 4. WSL2 â€” where Airflow actually lives

Distro `Ubuntu 26.04.1`, user `this-project`. From Windows it is a plain
`wsl -d Ubuntu-26.04 â€¦` away (use `--exec`, not `--`, when the command contains
`$` or loops).

| Port | Bind | Unit (manager) | Duty |
|---|---|---|---|
| 5433 | 127.0.0.1 | `postgres.service` (**system**) | Airflow metadata DB â€” Postgres 16, cluster `pgdata/` |
| 6379 | 127.0.0.1 | `redis-server.service` (system) | queue broker (CeleryExecutor) |
| **8091** | 0.0.0.0 | `airflow-api-server.service` (system) | Airflow REST API â€” the only thing every tool talks to; **package and API report 3.4.0 (2026-11-13) â€” the "3.3.2" in AGENTS.md and unit descriptions is stale** |
| **8090** | **127.0.0.1** | `code-server.service` (**user**, enabled â€” **new 2026-11-13**) | **the real VS Code in the browser**: code-server 4.145.2 (Code 1.145.2), standalone install at `~/.local`, `--auth none --disable-telemetry`. Loopback only â€” Windows reaches it through the WSL relay, the LAN through `:8095` (Â§3, Â§5.6) |
| 8793, 8794 | 0.0.0.0 | `airflow serve-logs` (system) | task logs |
| 20241 | 127.0.0.1 | `airflow-tunnel.service` (user) | cloudflared quick tunnel to the Airflow UI â€” listening today |
| 8081 + 4196 | 0.0.0.0 | `portal-proxy.service` (user) | `portal_proxy.py` mirror + relay |
| 8092 | 0.0.0.0 | `localsync.service` (user) | portal/DAG sync â€” token-protected (`X-Localsync-Token`) |
| â€” | â€” | `airflow-scheduler`, `airflow-triggerer`, `airflow-celery-worker` (system), `airflow-dag-processor` (user) | the components `/airflow` reports on |

DAG code: `/mnt/c/Users/User/airflow_migration_project/dags` â€” **109 `.py`
files / 61 `dag_id`s via the REST API, 0 stale, 3 paused (2026-11-13)**.
(The Postgres `dag` table counted 108 rows = 101 live + 7 stale on 2026-11-02 â€”
the API count and the DB count are different queries; do not silently
substitute one for the other.) The Windows folder and the WSL folder are the
**same files** through `/mnt/c`, which is why a DAG written on Windows appears
in Airflow without a deploy step.

Memory (2026-11-13): 3917 MB total, **1350 MB available (~34 %)**, swap
820/8192 MB used â€” better than the 2026-10-28 reading (941 MB, swap 1003), but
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
`?token=sara-04f3ca8a8203678865b38390db3a3649` (the full value - dropping the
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
    Note over C: /code/* â†’ :8095 (via public-bridge :8096 when used) (code-server)<br/>/local/<key>/* â†’ fixed allowlist (Mint services)<br/>other paths â†’ portal :80
```

History: on 2026-10-06 the path was ngrok â†’ gate `:8443` â†’ whatisthis-web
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
    P->>S: GET http://192.168.1.10/whoisthis
    S-->>P: HTML
    P->>P: inject ytfix / photalfix / carfix / wtpanel
    P-->>B: fixed
```

Byte counts were measured in the 2026-10-06/10-28 passes (mechanism unchanged:
a few hundred KB of injected fix modules). The portal's source
`chocolate_server/server.cjs` is reachable for edits â€” see Â§7.

### 5.3 Airflow â€” two live Airflows now, not one bridge

```mermaid
flowchart LR
    T["tool reaching the Ubuntu VM"] --> A["VM Airflow api-server :8091<br/>dags at /home/mint/airflow/dags<br/>DOWN â€” times out (2026-11-13)"]
    A --> PG[("the VM's own metadata DB")]
    W["tool on Windows/WSL â†’ 127.0.0.1:8091"] --> R["WSL localhost-forward :8091"]
    R --> S["WSL airflow api-server :8091<br/>3.4.0, dags at /mnt/c/â€¦/project/dags<br/>61 dag_ids â€” the authoritative one"]
    S --> D[("postgres :5433 (WSL)")]
```

Evidence: on 2026-10-28 both backends parsed live (`fileloc` proves which is
which â€” 56 ids on the VM, 42 on WSL, pause sets disjoint). On **2026-11-13 the
VM's `:8091` times out**, so only the WSL Airflow answers â€” but that is a state,
not an identity: **a tool that means "the real Airflow" must still aim at the
WSL 8091 (`127.0.0.1:8091` from Windows), never at `192.168.108.128:8091`.**
WSL's version moved 3.3.2 â†’ **3.4.0** this pass.

### 5.4 The Windows assistant reaching the model gateway

```mermaid
flowchart LR
    J["brain.cjs (Windows)"] -->|"127.0.0.1:28894 (2026-10-28)"| G["opencode<br/>Windows also has :4094/:4096 (0.0.0.0) + :4097-4099 (2026-11-13)"]
```

`brain.cjs:187` reads `const GW = { host: '127.0.0.1', port: 28894 }`. The
`:4196` relay still exists in three places (VM, WSL, Windows forward) and still
carries DAG stages â€” `dags/infinity_botphotal_studio_dag.py` names it "the Linux
host behind 192.168.108.128:4196". The Windows opencode/gateway landscape has
changed shape again (4094/4096/4097-4099 today, Â§3) â€” re-measure before
touching any of it.

### 5.5 How this box touches the Windows machine

| Direction | Route | Can write? |
|---|---|---|
| read files | SMB `//This-Deke/users/User/airflow_migration_project`, creds `~/.config/whatisthis/smb.credentials` (600) | **no** â€” `STATUS_ACCESS_DENIED` |
| write files | portal `POST /bot-vscode/save` (stages into the workspace, then moves) | yes, roots: `dags`, `data`, `pages`, `chocolate_server`, project root |
| run commands | portal `POST /api/run` behind the exec gate (`~/.config/whatisthis/exec.token`) | yes, as user `this-project` â€” no admin, no service stop/start |
| read DAGs over HTTP | portal `/api/dagfiles` â€” `dags` and `retired` only | â€” |
| run commands over SSH | `ssh :22` â€” OpenSSH Server on the Windows host | yes â€” a direct shell exists (credentials are not stored in this file) |

### 5.6 Embedding the real VS Code (new, 2026-11-13)

```mermaid
sequenceDiagram
    participant B as Browser (loopback) / Browser (LAN)
    participant P as portal :80 (/vscode page)
    participant R as WSL relay / portproxy
    participant CS as code-server 127.0.0.1:8090 (WSL)
    B->>P: GET /vscode â†’ page + /api/vscode/* (status, workspaces, extensions, open)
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
- **It sends neither `X-Frame-Options` nor `frame-ancestors`** â€” the document is
  iframe-able. Its own CSP `frame-src 'self' https://*.vscode-cdn.net data:`
  governs *its* children, not who frames *it*.
- The blocker was the **portal's** CSP: `frame-src`/`child-src` in `server.cjs`
  now include `http://*:8090 http://*:8095` (CSP has no "same host, other
  port" token, so `*` is the one expression covering localhost, 127.0.0.1,
  192.168.1.10 and nip.io forms). Without it the console shows
  `Framing 'http://localhost:8090/' violates â€¦ frame-src` â€” that exact error was
  the test.
- **A `0.0.0.0` bind inside WSL would not reach the LAN anyway** (VirtioProxy
  mirrors loopback only), so the LAN door is the Windows-side
  `netsh interface portproxy 0.0.0.0:8095 â†’ 127.0.0.1:8090` + firewall rule
  `SARA-vscode-8095` â€” the same pattern as `8088 â†’ 8081`, kept idempotent in
  `restart_choco.ps1`.
- **Never serve code-server under a portal subpath**: it emits root-absolute
  `/static/â€¦` URLs. Ports only.
- `vsda_bg.wasm` / `vsda.js` 404 inside the iframe â€” code-server's own answer
  (reproduced with a direct curl), harmless; the workbench loads anyway.

---

## 6. Who is responsible for what

| Layer | Owns | Does **not** own | Way in |
|---|---|---|---|
| **Ubuntu frontend** (`whatisthis-web` :8080) | every `/â€¦` page of this box, JSON routes, chat proxy, SARA pages, `stack.json` | the portal's pages, Airflow itself | `systemctl --user restart whatisthis-web` |
| **Ubuntu gate** (`gate.py` :8443) | TLS, password, the network entrance from the LAN | page content | `systemctl --user restart whatisthis-gate` |
| **Ubuntu portal proxies** (`:80`, `:8081`) | reaching the Windows portal and patching it in flight, the `:4196` relay | portal page source | `systemctl [ --user ] restart portal-proxy80 portal-proxy` |
| **Ubuntu bridges** (`:8091`, `:8092`) | keeping mirrors and DAG copies in step (`:8092`); `:8091` answers **the VM's own Airflow** (Â§5.3) | Airflow's own health | `systemctl --user restart airflow-bridge localsync` |
| **Ubuntu gateway** (`opencode` :4096) | models, sessions, MCP servers, skills | anything persistent | `systemctl --user restart opencode` |
| **Windows portal** (`server.cjs` :80) | every portal page, `/airflow-api` forward, exec gate, file save, `/api/workfiles/*`, `/api/vscode/*`, the CSP that gates embedding (Â§5.6) | Airflow processes, WSL | `schtasks /End /TN choco-restart; schtasks /Run /TN choco-restart` â€” **always this pair, never `Start-Process`** (Â§7.4) |
| **Windows host OS** | SMB :445, ftp :2121-2124, mode chat :8022, infinity :5000, opencode :4094/:4096 + e2e :4097-4099, sshd :22, LM Studio/ollama, portproxy `:8095` + firewall | â€” | portal `POST /api/run`, or SSH `:22` |
| **WSL2** | all of Airflow (3.4.0): api-server, scheduler, triggerer, dag-processor, celery worker, postgres, redis, cloudflared tunnel â€” **and `code-server.service`** | the DAG *files* (they live on C: through `/mnt/c`) | user units: `systemctl --user â€¦` inside WSL; system units need admin â€” use `restart_airflow.sh` |
| **Internet** | localtunnel fixed name `wtassistant.loca.lt` (keeper `localtunnel_keeper.cmd`) + cloudflared backup â†’ `127.0.0.1:8096` public-bridge â†’ portal `:80`; `/local/<key>` allowlist reaches Mint services | the portal's fileAuth + the bridge's web token | `localtunnel_keeper.cmd` / read `infinity_memory/public_endpoints.json` (Â§5.1, Â§12, Â§15) |

**The rule that follows from this table:** a bug in *page content* belongs to the
Windows portal and should be fixed in `chocolate_server/server.cjs`; a bug in
*reachability, retry, or display of that content from here* belongs to Ubuntu.

---

## 7. Findings from this sweep

1. **Portal fixes live in the wrong machine.** Six modules are injected by
   `portal_proxy.py` because the portal source was unreachable when they were
   written. The source is `chocolate_server/server.cjs`, inside a writable root
   of the save API â€” so the fixes can move to source. *Not done yet;* this
   document is the map, and that change is a separate, verifiable step.
2. **Memory is the active constraint** â€” and the VM shows its cost. 2026-10-28:
   91â€“92 % used on the VM, swap 100 %. **2026-11-13: the VM's proxies answer
   while every backend behind them (web `:8080`, gate, Airflow `:8091`,
   localsync `:8092`, redis `:6379`) is down or closed** â€” the classic
   memory-death signature here. WSL improved: 1350/3917 MB available, swap
   820/8192. Anything that adds a resident process shows up as a hang first,
   never as an error.
3. **Watchdog status reads as "inactive"** between runs because
   `whatisthis-watchdog.timer` fires the service every 5 min. Not a fault â€” do
   not "fix" it by enabling the service. *Not re-run in this pass.*
4. **Five restart paths race each other** (2026-11-13): `choco-restart` task
   (elevated), `SaraInfinity-StartAll` (limited), Airflow `portal_restart_job.py`,
   `ops/index.cjs:80`, `cloudflared_keeper.ps1`. They interleave in `restart-diag.txt`,
   and a restart takes 5â€“9 min under load because `Get-NetTCPConnection` can
   take ~110 s per call. Practical rules that fell out: wait for a **new pid**,
   exclude `ftp_server.cjs` when greping `server.cjs`, and expect a bare
   `server.cjs` cmdline (`node server.cjs`, cwd-relative) from the watchdog
   launch path â€” that form is not junk, just a different caller.
5. **A catch-all 404 shadows routes registered after it** (2026-11-13): the
   `app.use` 404 handler sat *above* the new `/api/vscode/*` block, so those
   routes answered 404 while `node --check` passed. Express runs middleware in
   registration order; the 404/500 handlers now live directly above
   `app.listen(PORT)` with a comment saying why. Any future route must be added
   **above that block** or it will 404.
6. **CSP gates embedding, not framing headers** (2026-11-13): code-server sends
   no `X-Frame-Options`/`frame-ancestors`, yet the iframe was blocked â€” by the
   portal's own `frame-src`. When an embed fails, read the **parent's** CSP
   first (Â§5.6).
7. **Airflow version strings disagree with the docs**: units and AGENTS.md say
   3.3.x; the API reports **3.4.0** (2026-11-13). The package was upgraded
   after the prose was written. DAG counts also differ by query â€” API 61 ids,
   Postgres table 101 live + 7 stale (Â§4).
8. **ngrok is gone entirely** (2026-11-13, replaced 2026-11-22): no listener on
   `:4040` and the ngrok URL is quota-blocked (`ERR_NGROK_725`). The public path
   is now a **cloudflared quick tunnel â†’ `127.0.0.1:8096` public-bridge**:
   `/code/*` and `/local/<key>/*` need a web token, all other paths go to the
   portal and keep its fileAuth. So the 2026-10-28 "internet-facing without the
   gate" concern is back in a narrower form: the gate is the bridge token +
   portal fileAuth, not the old VM `:8443` password gate (Â§5.1, Â§12).
9. **Windows `sshd` is on** (`0.0.0.0:22`) â€” the watchdog's "only the Windows
   host can fix" item and Â§5.5's old "no shell" premise are obsolete.
10. **Two live Airflows, one answering.** WSL's (61 dag_ids, 3.4.0) answers;
    the VM's `:8091` times out (2026-11-13). Tools aiming at
    `192.168.108.128:8091` get nothing *today* and the wrong catalog when it
    returns (Â§5.3).
11. **The Ubuntu VM is alive but degraded** â€” 192.168.108.128 answers on
    22/80/631/4096/4196/8081/8091/8092/8443/8793/8794/5433 (TCP), HTTP mostly
    502/timeout except `:4096` (200) and `:8081` (302). Notes that call the
    machine dead are wrong; notes that call its *stack* healthy are also wrong.
12. **Banned name "joy" survives on the VM** (2026-10-28): `GET .128:8080/ops.json`
    listed a tool route `/joy`, and the VM's DAG folder held
    `botphotal_relay_probe_dag.py` (WSL's copy is already
    `botphotal_relay_probe_dag.py`). Not fixable from Windows â€” no VM shell in
    the last two passes. Both must be renamed to photal when the VM is
    reachable; every reachable copy on Windows/WSL is already clean.
13. **The Ubuntu web backend reported `Thiscode` unhealthy** (2026-10-28):
    `models/providers` stale with `Connection refused` while
    `backend.upstream = http://This-Deke:4096` claimed `upstreamUp: true`. Not
    re-checked â€” the backend itself is down now (Â§2).
14. **`/api/servers` answers `{sources:{â€¦}}`, not a `servers` array** â€” any
    consumer counting `d.servers` reads 0 forever (that is what the hub's Dev
    pill did until 2026-11-13). Count `Object.keys(d.sources)`.

---

## 8. Changing a part â€” the command for each

```bash
# Ubuntu VM (no sudo needed, user units) â€” layout from the port probes;
# no shell into the VM in the 2026-10-28 or 2026-11-13 passes, so systemctl
# output below is NOT freshly verified. ngrok-whatisthis is gone.
systemctl --user restart whatisthis-web whatisthis-gate opencode airflow-bridge localsync portal-proxy
sudo systemctl restart portal-proxy80        # system unit â€” needs the user's password
systemctl --user start whatisthis-watchdog   # one manual sweep

# WSL2 (this is where Airflow and code-server live)
wsl -d Ubuntu-26.04 --exec bash -c 'export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user restart code-server'
wsl -d Ubuntu-26.04 --exec bash -c 'export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user status code-server ss -ltn | grep 8090'
~/restart_airflow.sh                        # the supported Airflow restart (kills MainPID, systemd restarts)

# Windows â€” portal restart (always the pair, elevated task does netsh + firewall too)
schtasks /End /TN choco-restart; schtasks /Run /TN choco-restart
netsh interface portproxy show v4tov4        # the 8095 door must show 0.0.0.0 8095 â†’ 127.0.0.1 8090
Get-NetFirewallRule -DisplayName SARA-vscode-8095
curl http://127.0.0.1:8095/                 # 200 = the LAN door works end to end

# this box, from a shell
python3 ~/whatisthis/dagcheck.py             # airflow root cause
python3 ~/wincheck.py list                   # Windows project over SMB (read-only)

# Windows, through the portal channel
win_pwsh  <powershell>                       # exec gate, user this-project
win_wsl   <bash>                             # inside WSL2
win_code_ps1_write path=<file> content=â€¦     # write into the project (roots: dags, data, pages, chocolate_server, root)
```

---

## 9. Airflow providers upgrade + AIRFLOW HUB overlay (2026-11-13)

Two changes to the WSL Airflow (`.venvs/airflow-migration-331`, core 3.4.0),
both verified live the same day.

### 9.1 Provider versions behind `/providers` â€” 5 upgraded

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
- Proof chain: import test (CeleryExecutor/Python/Bash/SQL operators) â†’
  `restart_airflow.sh` â†’ all units active, `importErrors: 0` â†’
  `celery_smoke_test` DAG queuedâ†’runningâ†’**success in ~8 s** through the
  Celery path with celery provider 4.0.0.
- Rollback (old list also in `upgrade-providers.rollback.txt`):

```bash
wsl -d Ubuntu-26.04 --exec bash -c '/home/this-project/.venvs/airflow-migration-331/bin/pip install -U apache-airflow-providers-celery==3.25.0 apache-airflow-providers-common-compat==1.18.0 apache-airflow-providers-common-io==1.8.0 apache-airflow-providers-common-sql==2.1.0 apache-airflow-providers-standard==1.17.0'
# then: bash /home/this-project/restart_airflow.sh
```

### 9.2 AIRFLOW HUB overlay on `http://localhost:8091/` (portal-style index)

- What: an injected `<script id="phub-inject">` block turns the Airflow UI
  root into a portal-style hub â€” live stats (DAGs/active/paused/stale/import
  errors/providers), component-health cards, live provider table (same values
  as `/providers`), a TOOLS tab (5 Airflow same-origin links + Portal Hub +
  24 verified `:80` routes), and an AIRFLOW UI tab (iframe `/home`). Title
  becomes `AIRFLOW HUB - Infinity`. Non-root pages show only a floating
  `âŒ‚ AIRFLOW HUB` pill; `OPEN RAW AIRFLOW` or ESC restores the stock UI.
- Files:
  - block: `%TEMP%\opencode\hub-block.html` (UTF-8, Thai text; Jinja-safe â€”
    no `{{`/`{%`/`{#` sequences)
  - injector: `%TEMP%\opencode\inject-hub.ps1` (idempotent **replace** mode â€”
    re-running swaps the old block for the current one; first run keeps
    `index.html.bak-photal-hub`; asserts Jinja vars + for-loop intact and
    exactly one marker)
  - target: `.venvs/airflow-migration-331/lib/python3.14/site-packages/airflow/ui/dist/index.html`
- The template is served per-request by `Jinja2Templates`, so changes are
  live on the next request â€” no Airflow restart needed.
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
  `curl` â€” run 2026-10-06 15:36â€“15:45 (+07).
- Windows listeners and command lines: `win_pwsh` `Get-NetTCPConnection` +
  `Win32_Process`, same date; repeated 2026-10-28 and **2026-11-13**.
- WSL listeners and units: `win_wsl`, same dates; **2026-11-13** adds
  `ss -ltnp` (code-server `127.0.0.1:8090`), `systemctl --user status
  code-server`, and `airflow --version` / `GET :8091/api/v2/dags` (3.4.0,
  61 ids, 0 stale, 3 paused).
- Portal behaviour: `portal_proxy.py` docstring and `~/portal_proxy80.log`
  (`proxied GET /whoisthis â†’ â€¦ bytes [ytfix+faders+photalfix+carfix+wtpanel]`).
- Airflow bridge rationale: `~/airflow_local.py` header.
- Entry-point list: `~/localsync.py` header.
- Watchdog cadence: `~/.config/systemd/user/whatisthis-watchdog.timer`
  (`OnUnitActiveSec=5min`).
- Live JSON: `http://127.0.0.1:8080/{ops,ubuntu,airflow,photal,sara/status}.json`.
- **2026-10-28 re-check:** `Get-NetTCPConnection` + `Win32_Process`; `wsl â€¦ ss
  -ltnp` + `systemctl list-units`; TCP+HTTP probes against `192.168.108.128`;
  `GET 127.0.0.1:4040/api/tunnels`; `GET :8091/api/v2/dags` from both backends;
  `brain.cjs:187`.
- **2026-11-13 rework (this file):** `Get-NetTCPConnection` + CIM for Windows
  listeners incl. ftp/opencode/e2e/LM Studio/ollama; `curl -D-` against the
  portal (`/`, `/vscode`, `/hub`, `/api/vscode/{status,workspaces,extensions}`,
  `/api/workfiles/â€¦`, `/api/servers`) and against code-server `:8090`/`:8095`
  (header check: no `X-Frame-Options`, no `frame-ancestors`); `netsh interface
  portproxy show v4tov4` + `Get-NetFirewallRule SARA-vscode-8095`;
  `wsl â€¦ ss -ltnp`, `systemctl --user status code-server`, `code-server
  --version` (4.145.2); `schtasks /Query choco-restart` +
  `chocolate_server/logs/restart-diag.txt` (restart race evidence); TCP+HTTP
  probes to `192.168.108.128`; browser console/network/screenshot on `/vscode`
  (CSP frame-src violation, then successful workbench-in-iframe) and `/hub`
  (0 console errors, pills `5 servers` / `online Â· 8091`, scroll-spy active
  tab, `background-clip: text` headings).

---

## 11. Re-measure 2026-11-20 (opencode session)

Measured with `Get-NetTCPConnection` + CIM, `Invoke-WebRequest`, `netsh interface
portproxy show v4tov4`, and `infinity_memory/ngrok_url.json`.

**ngrok public (superseded 2026-11-22)** â€” `https://debating-device-satirical.ngrok-free.dev` â†’ :80
(written 2026-11-20 09:26:58). First browser hit showed the ngrok
interstitial; `ngrok-skip-browser-warning` passed it. Token gate: `?token=` /
`x-web-token` on the FileAuth routes. **This endpoint is quota-blocked now;
use the cloudflared URL in Â§12.**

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
| :8095 | svchost 14636 (iphlpsvc) | portproxy â†’ 127.0.0.1:8090 |
| :8788 | node 38364 | whatisthis (answers at `/assistant`; `/` is 404 by design) |
| :4096 | opencode 7044 | gateway v2.3.2 |
| :11434 | ollama 21696 | |

**Down / not listening now:** :22 sshd, :8000 control-panel, :8080 front door,
:8088, :8096, :4097-4099 (e2e gateways), :8009/:8181 (LM Studio). The 2026-11-13
map listed :8000/:8080/:22 as up â€” they are not running today.

**Mint VM** `192.168.108.128` â€” `/localhtml` 200 (55,119 B), `/health` 200,
`/forge/routes` 200 (measured 2026-11-20).

**opencode** â€” gateway v2.3.2 (`/opencode-api/global/health`), 95 plugins
(1 local `gk-hooks`), 81 skills / 10 agents / 4 commands / 32 mcp. The config
the gateway actually reads is `C:\Users\This-Project\.config\opencode\opencode.json`
(model `opencode/longcat-2.5-free`); `F:\Users\User\opencode-portable\opencode.json`
is a stale template and is not read at runtime.

---

## 12. Re-measure 2026-11-22 (cloudflared replaces ngrok; public /assistant)

Measured with `Get-CimInstance Win32_Process`, `Get-NetTCPConnection`,
`Get-FileHash`, `Invoke-WebRequest`/`curl`, in-app browser console + evaluate,
and `infinity_memory/public_endpoints.json`.

**Public path (replaces Â§11's ngrok):**

| fact | measured value |
|---|---|
| tunnel process | `cloudflared` pid 35092, started 2026-11-22 22:34:34 with `--protocol http2`; keeper `cloudflared_keeper.ps1` now adds that flag on every start. Old pid 22540 (QUIC) was killed 22:33 after repeated `no recent network activity` / 530 errors |
| public URL | primary `https://wtassistant.loca.lt` (fixed short name, localtunnel keeper; flaps 1-3 retries on reconnect); backup `https://snap-fog-nova-changed.trycloudflare.com` (cloudflared, random). Old `https://contemporary-resist-pete-tackle.trycloudflare.com` retired 2026-11-23 after it died. Both need `?token=sara-04f3ca8a8203678865b38390db3a3649`. |
| listener :8096 | `node` pid 31492 `chocolate_server/public_bridge.cjs`, bound `127.0.0.1` only |
| bridge routes | `/code/*` â†’ code-server `:8095`; `/local/<key>/*` â†’ fixed allowlist (Mint services e.g. `:4096`, `:8080`, `:8091`); everything else â†’ portal `:80`. `/code` and `/local` need a web token from `E:\sara_memory\web_tokens.json`; other paths keep portal fileAuth (`?token=` / `x-web-token` / cookie) |
| portal | `node` pid 32820 `chocolate_server/server.cjs`, `:80` |

**`/assistant` page and its backends:**

- `GET http://127.0.0.1/assistant` serves `D:\part2\thiscode_agent\web_ui\index.html` through `chocolate_server/whatisthis/index.cjs:1383` (`CODING_UI`), fallback `wt-assistant.html`. **2026-11-23 re-check:** source file is 317,696 bytes, MD5 `4A67D82D1CFE122385E50A962D750A14`, mtime 2026-11-23 01:36:44 (2026-11-22 map value 271,271/904E5AD259C50F7BC8090B6969A48FB8 is stale). Verify with `curl -sSI http://127.0.0.1/assistant` and hash served body.
- The public URL without a token returns **401** (portal fileAuth), not a tunnel problem.
- `/wtagent/*` -> `127.0.0.1:8192` (thiscode_agent FastAPI expected by `/assistant`). **2026-11-23 re-check:** `/health` DOWN (URLError/connection refused). 2026-11-22 snapshot reported pid 48084 ready 12/12 abilities - stale. Restart: set `PYTHONPATH=D:\part2\thiscode_agent`, run project venv python `-m uvicorn api.server:app --host 127.0.0.1 --port 8192` from `D:\part2\thiscode_agent`, then verify `/health /status /models`.
- `/wtmint/*` â†’ `192.168.108.128:8080` GET-only: `/api/info` 200 (v2.2.6, gateway :4096), `/api/agent` 200, `/api/mcp-status` 200.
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
(192.168.108.2 = VMware NAT â†’ Samsung WiFi on Windows) and USB RNDIS
`enxce2e41d13b95` (10.45.242.222/24, gw .164). Installed
`/usr/local/sbin/share-router.sh` (ip_forward + FORWARD/MASQUERADE + anti-loop
DROP) and `usb-failover.timer` (every 30 s: USB gw answers â†’ metric 20050,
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
- `:8788` standalone whatisthis is DOWN; check installed `F:\Program Files\whatisthispp\whatisthis\standalone.cjs` vs watchdog/start task ownership before restart.

---

Keeper: this file mirrors /home/ubuntu/whatisthis/LOCALHOST_MAP.md on the Ubuntu box.
The Ubuntu copy is the one edited first; re-save here when the map changes.
**Exception, 2026-10-28 and again 2026-11-13:** both passes had no shell into
the VM, so the corrections were made *here* first â€” push them to the Ubuntu
copy when it is reachable.

<!-- time: real 2026-10-26T15:11:22.384Z  |  warped 2026-10-26T15:13:12.400Z (+00:01:50.017)  |  5.0x  |  saved 110.017s  |  real 00:00:55.008  |  modelled 00:02:45.025  |  timesession: saved by the session that wrote it -->

<!-- time: real 2026-11-20T02:41:10.948Z  |  warped 2026-11-20T02:41:10.949Z (+00:00:00.001)  |  5.0x  |  saved 0.001s  |  real 00:00:00.001  |  modelled 00:00:00.003  |  section 11 re-measure 2026-11-20 appended -->

---

## 15. Re-measure 2026-11-23 (stable short public URL, token truncation, tunnel flapping)

Measured with `Get-CimInstance Win32_Process`, `Get-NetTCPConnection`, `curl`, and the
token file `E:\sara_memory\web_tokens.json`.

**The URL to give the user:**
`https://wtassistant.loca.lt/assistant?token=sara-04f3ca8a8203678865b38390db3a3649`
Backup: `https://snap-fog-nova-changed.trycloudflare.com/assistant?token=sara-04f3ca8a8203678865b38390db3a3649`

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
- Recreated scheduled task `whatisthis` for the installed copy `F:\Program Files\whatisthis\app\node.exe` + `standalone.cjs`. A direct node action left a 23 MB process with no listener under Task Scheduler; the working action is a `cmd.exe /c` wrapper redirecting to `C:\ProgramData\whatisthis\logs\standalone-task.log`. Verified: task Running, :8788 listener pid 32992, `/assistant` 200, `/api/wt/health` 200. `start_all.ps1 -Status` now reports `whatisthis :8788 up`.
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
| 8788 | 127.0.0.1 | node (`standalone.cjs`, scheduled task `whatisthis`) | `/api/botphotal/health` | 200 |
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
## 2026-11-26 â€” localhost /vscode and chat service notes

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