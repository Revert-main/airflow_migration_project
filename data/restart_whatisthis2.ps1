Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 5
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | Select-Object -First 2 LocalAddress,LocalPort,OwningProcess

# time: real 2026-12-16T04:04:06.101Z  |  warped 2026-12-16T04:04:30.639Z (+00:00:16.322)  |  5.0x  |  saved 16.322s  |  real 00:00:08.161  |  modelled 00:00:24.483  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
