# Mode: experiment

Cross-machine-experiments-probe-created-2026-10-25

| Setting | Value |
| --- | --- |
| debug | False |
| log_level | INFO |
| restart | on-failure |
| tunnel | False |
| health_interval_sec | 30 |

## Systems

| System | Entry | Port | Config | Start Script |
| --- | --- | --- | --- | --- |
| absolute_core | infinity_core/absolute_core.py | - | generated_modes/experiment/configs/absolute_core.json | generated_modes/experiment/scripts/start_absolute_core.ps1 |
| guardian | infinity_core/infinity_guardian.py | - | generated_modes/experiment/configs/guardian.json | generated_modes/experiment/scripts/start_guardian.ps1 |
| api | infinity_api/api_server.py | 5000 | generated_modes/experiment/configs/api.json | generated_modes/experiment/scripts/start_api.ps1 |
| learner | sara_learner.py | - | generated_modes/experiment/configs/learner.json | generated_modes/experiment/scripts/start_learner.ps1 |
| chocolate | chocolate_server/server.cjs | 80 | generated_modes/experiment/configs/chocolate.json | generated_modes/experiment/scripts/start_chocolate.ps1 |
| ftp | chocolate_server/ftp_server.cjs | 2121 | generated_modes/experiment/configs/ftp.json | generated_modes/experiment/scripts/start_ftp.ps1 |
| ngrok | ngrok_tunnel.py | - | generated_modes/experiment/configs/ngrok.json | generated_modes/experiment/scripts/start_ngrok.ps1 |

## Start

From Mode Code Chat: `start all experiment`

```powershell
powershell -File "generated_modes/experiment/start_all.ps1"
```

Generated: 2026-10-25 07:43:42 UTC-5 / 2026-10-25 08:43:42 UTC-4 / 2026-10-25 19:43:42 UTC+7
