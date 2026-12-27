Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','

# time: real 2026-12-26T13:03:20.392Z  |  warped 2026-12-26T13:03:21.460Z (+00:00:00.889)  |  5.0x  |  saved 0.889s  |  real 00:00:00.444  |  modelled 00:00:01.333  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
