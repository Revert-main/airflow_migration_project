# Mode: staging

Staging

| Setting | Value |
| --- | --- |
| debug | False |
| log_level | WARNING |
| restart | on-failure |
| tunnel | False |
| health_interval_sec | 30 |

## Systems

| System | Entry | Port | Config | Start Script |
| --- | --- | --- | --- | --- |
| absolute_core | infinity_core/absolute_core.py | - | generated_modes/staging/configs/absolute_core.json | generated_modes/staging/scripts/start_absolute_core.ps1 |
| guardian | infinity_core/infinity_guardian.py | - | generated_modes/staging/configs/guardian.json | generated_modes/staging/scripts/start_guardian.ps1 |
| api | infinity_api/api_server.py | 5000 | generated_modes/staging/configs/api.json | generated_modes/staging/scripts/start_api.ps1 |
| learner | sara_learner.py | - | generated_modes/staging/configs/learner.json | generated_modes/staging/scripts/start_learner.ps1 |
| chocolate | chocolate_server/server.cjs | 80 | generated_modes/staging/configs/chocolate.json | generated_modes/staging/scripts/start_chocolate.ps1 |
| ftp | chocolate_server/ftp_server.cjs | 2121 | generated_modes/staging/configs/ftp.json | generated_modes/staging/scripts/start_ftp.ps1 |
| ngrok | ngrok_tunnel.py | - | generated_modes/staging/configs/ngrok.json | generated_modes/staging/scripts/start_ngrok.ps1 |

## Start

From Mode Code Chat: `start all staging`

```powershell
powershell -File "generated_modes/staging/start_all.ps1"
```

Generated: 2026-09-22 23:13:58 UTC-5 / 2026-09-23 00:13:58 UTC-4 / 2026-09-23 11:13:58 UTC+7
