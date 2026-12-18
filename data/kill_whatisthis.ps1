taskkill /pid 22168 /F 2>&1 | Out-String
Start-Sleep -Seconds 8
"state after kill: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','
"task action: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments })

# time: real 2026-12-16T04:04:05.967Z  |  warped 2026-12-16T04:04:30.236Z (+00:00:16.054)  |  5.0x  |  saved 16.054s  |  real 00:00:08.027  |  modelled 00:00:24.081  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
