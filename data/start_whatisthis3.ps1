Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','

# time: real 2026-11-25T08:34:06.456Z  |  warped 2026-11-25T08:34:52.152Z (+00:00:04.415)  |  5.0x  |  saved 4.415s  |  real 00:00:02.208  |  modelled 00:00:06.623  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
