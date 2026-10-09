# Mode: build

Consolidate all support code into one stamped build package

| Setting | Value |
| --- | --- |
| debug | False |
| log_level | INFO |
| restart | on-failure |
| tunnel | False |
| health_interval_sec | 60 |

## Systems

| System | Entry | Port | Config | Start Script |
| --- | --- | --- | --- | --- |
| absolute_core | infinity_core/absolute_core.py | - | generated_modes/build/configs/absolute_core.json | generated_modes/build/scripts/start_absolute_core.ps1 |
| guardian | infinity_core/infinity_guardian.py | - | generated_modes/build/configs/guardian.json | generated_modes/build/scripts/start_guardian.ps1 |
| api | infinity_api/api_server.py | 5000 | generated_modes/build/configs/api.json | generated_modes/build/scripts/start_api.ps1 |
| learner | sara_learner.py | - | generated_modes/build/configs/learner.json | generated_modes/build/scripts/start_learner.ps1 |
| chocolate | chocolate_server/server.cjs | 80 | generated_modes/build/configs/chocolate.json | generated_modes/build/scripts/start_chocolate.ps1 |
| ftp | chocolate_server/ftp_server.cjs | 2121 | generated_modes/build/configs/ftp.json | generated_modes/build/scripts/start_ftp.ps1 |
| ngrok | ngrok_tunnel.py | - | generated_modes/build/configs/ngrok.json | generated_modes/build/scripts/start_ngrok.ps1 |

## Start

From Mode Code Chat: `start all build`

```powershell
powershell -File "generated_modes/build/start_all.ps1"
```

Generated: 2026-09-22 23:13:58 UTC-5 / 2026-09-23 00:13:58 UTC-4 / 2026-09-23 11:13:58 UTC+7
