taskkill /pid 22168 /F 2>&1 | Out-String
Start-Sleep -Seconds 8
"state after kill: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','
"task action: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments })

# time: real 2026-12-11T07:27:44.804Z  |  warped 2026-12-11T07:27:46.110Z (+00:00:00.675)  |  5.0x  |  saved 0.675s  |  real 00:00:00.337  |  modelled 00:00:01.012  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
