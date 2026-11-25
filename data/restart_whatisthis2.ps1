Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 5
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | Select-Object -First 2 LocalAddress,LocalPort,OwningProcess

# time: real 2026-11-25T08:34:06.268Z  |  warped 2026-11-25T08:34:51.589Z (+00:00:04.039)  |  5.0x  |  saved 4.039s  |  real 00:00:02.020  |  modelled 00:00:06.059  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
