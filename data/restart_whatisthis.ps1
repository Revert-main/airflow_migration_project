Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 8
"task state now: $((Get-ScheduledTask -TaskName 'whatisthis').State)"
"task info: state=$((Get-ScheduledTaskInfo -TaskName 'whatisthis').State) lastResult=$((Get-ScheduledTaskInfo -TaskName 'whatisthis').LastTaskResult)"
Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 3 LocalAddress,LocalPort,OwningProcess
"restart issued at $(Get-Date -Format o)"

# time: real 2026-11-25T08:34:06.262Z  |  warped 2026-11-25T08:34:51.570Z (+00:00:04.026)  |  5.0x  |  saved 4.026s  |  real 00:00:02.014  |  modelled 00:00:06.040  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
