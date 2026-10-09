# Mode: dev

Local development mode

| Setting | Value |
| --- | --- |
| debug | True |
| log_level | DEBUG |
| restart | on-failure |
| tunnel | False |
| health_interval_sec | 30 |

## Systems

| System | Entry | Port | Config | Start Script |
| --- | --- | --- | --- | --- |
| absolute_core | infinity_core/absolute_core.py | - | generated_modes/dev/configs/absolute_core.json | generated_modes/dev/scripts/start_absolute_core.ps1 |
| guardian | infinity_core/infinity_guardian.py | - | generated_modes/dev/configs/guardian.json | generated_modes/dev/scripts/start_guardian.ps1 |
| api | infinity_api/api_server.py | 5000 | generated_modes/dev/configs/api.json | generated_modes/dev/scripts/start_api.ps1 |
| learner | sara_learner.py | - | generated_modes/dev/configs/learner.json | generated_modes/dev/scripts/start_learner.ps1 |
| chocolate | chocolate_server/server.cjs | 80 | generated_modes/dev/configs/chocolate.json | generated_modes/dev/scripts/start_chocolate.ps1 |
| ftp | chocolate_server/ftp_server.cjs | 2121 | generated_modes/dev/configs/ftp.json | generated_modes/dev/scripts/start_ftp.ps1 |
| ngrok | ngrok_tunnel.py | - | generated_modes/dev/configs/ngrok.json | generated_modes/dev/scripts/start_ngrok.ps1 |

## Start

From Mode Code Chat: `start all dev`

```powershell
powershell -File "generated_modes/dev/start_all.ps1"
```

Generated: 2026-09-22 23:13:58 UTC-5 / 2026-09-23 00:13:58 UTC-4 / 2026-09-23 11:13:58 UTC+7
