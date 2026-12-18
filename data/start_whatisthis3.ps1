Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','

# time: real 2026-12-16T04:04:06.148Z  |  warped 2026-12-16T04:04:30.781Z (+00:00:16.417)  |  5.0x  |  saved 16.417s  |  real 00:00:08.208  |  modelled 00:00:24.625  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
