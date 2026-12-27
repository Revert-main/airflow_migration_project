# Machine State Summary - Portal :80, Duo Integration, Port Status

## Generated: Fri Dec 25 2026

### 📡 Port Status Overview

| Port | Service | Status | Notes |
|------|---------|--------|-------|
| **80** | Main portal | 🟢 Listening on 0.0.0.0 | Primary working route |
| **8095** | Pod 8095 | 🟢 Listening on 0.0.0.0 | Active |
| **8192** | wtagent | 🔴 **ECONNREFUSED** | Connection refused - unavailable |
| **4095-4099** | OpenCode gateway | 🟢 Listening on 127.0.0.1 | Sara's opencode service |
| **49374** | Sara web interface | 🟡 404 Not Found | Modal present but path not found |
| **8091** | Airflow API | 🟢 Operational | API server on :8091 |
| **8090** | API/sara | 🟢 Listening on 127.0.0.1 | Sara workbench/API |
| **8097** | Graphics/vision | 🟢 Listening | Sara graphics system |
| **2121-2124** | FTP server | 🟢 Listening | chocolate_server FTP |
| **80** | HTTP | 🟢 Listening on 0.0.0.0 | Confirmed via AGENTS.md |

### 👤 Sara-Duo Identity

- **Fusion identity**: `photal / duo-infinity`
- **Owner**: `THIS-DEKE` (permanent, owner-first locked true)
- **Role**: `bot duo` - screen assistant
- **Memory entries**: 10 persisted in C:\memory
- **Knowledge files**: 1436 files, 27 capabilities recorded, 44 declared
- **Language**: Thai (th), answer mode: unlimited
- **Deep doctor**: enabled

### 📊 Resource Metrics

| Resource | Status |
|----------|--------|
| **AMD RAM** | 15.8 GB total, **0.6 GB free** (96% used - critical) |
| **GPU** | AMD Radeon RX 7600 |
| **GPU service** | Port 8180: **DOWN** (honestly reported, never guessed) |
| **Live service status** | Down - reported as-is |

### 🔗 Hub / Duo Integration

- `/api/hub/run` walks every group and topic card
- One link card kept at `/assistant/sara`
- **FileAuth routes**: `/ftp*`, `/ide*`, `/mail*`, `/tools*`, `/bot*`, `/hub`, `/system`
- **PrivateOnly routes**: `/codex/*`, `/lex`, `/binary`
- Sara modal catalog: 24 panels, 10 fixed synthetix tools, 7 models, 33 MCP servers, 13 settings
- **wtagent 8192**: Currently refused despite being in port list

### ⚠️ Key Observations

1. **Portal 80** is the primary and working web route (confirmed 0.0.0.0 listen)
2. **wtagent 8192** is unavailable (ECONNREFUSED) despite port listing
3. **Opencode gateway** runs on ports 4095-4099 behind the scenes
4. **Sara-Duo fusion** is fully active: one identity, one memory home, one owner
5. **RAM is critically low** (0.6 GB free) - may affect service availability
6. **GPU service** on port 8180 is down - reported honestly, never guessed

### 📋 Latest Work Shared with Duo

- Hub integration via `/api/hub/run` walks all groups and topic cards
- Portal routes serve FileAuth and PrivateOnly as configured
- Sara modal catalog fully populated with all panels and tools
- Dual-time tracking: UTC-5, UTC-4, UTC+7 offsets recorded
- Workbench defaults: bounded probes, 4 workers, zero retries
- All writes credited to Duo identity through `/api/sara/identity`

### 🛠️ Recommended Actions

1. **Investigate wtagent 8192** - why connection refused despite being listed
2. **Monitor RAM usage** - critical at 96% used, 0.6 GB free
3. **GPU service on 8180** - may need restart or investigation
4. **Portal 80 health** - currently stable, continue monitoring
5. **Consider resource optimization** given constrained RAM state
