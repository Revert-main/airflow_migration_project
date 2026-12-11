Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 5
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | Select-Object -First 2 LocalAddress,LocalPort,OwningProcess

# time: real 2026-12-11T07:27:44.877Z  |  warped 2026-12-11T07:27:46.328Z (+00:00:00.820)  |  5.0x  |  saved 0.820s  |  real 00:00:00.410  |  modelled 00:00:01.230  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
