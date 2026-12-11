Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 20
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','

# time: real 2026-12-11T07:27:44.916Z  |  warped 2026-12-11T07:27:46.447Z (+00:00:00.900)  |  5.0x  |  saved 0.900s  |  real 00:00:00.449  |  modelled 00:00:01.349  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
