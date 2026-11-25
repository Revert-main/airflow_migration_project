taskkill /pid 22168 /F 2>&1 | Out-String
Start-Sleep -Seconds 8
"state after kill: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','
"task action: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments })

# time: real 2026-11-25T08:34:05.691Z  |  warped 2026-11-25T08:34:49.858Z (+00:00:02.885)  |  5.0x  |  saved 2.885s  |  real 00:00:01.443  |  modelled 00:00:04.328  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
