Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 5
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | Select-Object -First 2 LocalAddress,LocalPort,OwningProcess

# time: real 2026-12-26T13:03:20.359Z  |  warped 2026-12-26T13:03:21.361Z (+00:00:00.823)  |  5.0x  |  saved 0.823s  |  real 00:00:00.411  |  modelled 00:00:01.234  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
