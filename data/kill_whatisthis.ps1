taskkill /pid 22168 /F 2>&1 | Out-String
Start-Sleep -Seconds 8
"state after kill: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"listeners 8788: " + ((Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue) | ForEach-Object { $_.OwningProcess }) -join ','
"task action: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments })

# time: real 2026-12-26T13:03:20.271Z  |  warped 2026-12-26T13:03:21.095Z (+00:00:00.645)  |  5.0x  |  saved 0.645s  |  real 00:00:00.323  |  modelled 00:00:00.968  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
