Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 8
"task state now: $((Get-ScheduledTask -TaskName 'whatisthis').State)"
"task info: state=$((Get-ScheduledTaskInfo -TaskName 'whatisthis').State) lastResult=$((Get-ScheduledTaskInfo -TaskName 'whatisthis').LastTaskResult)"
Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 3 LocalAddress,LocalPort,OwningProcess
"restart issued at $(Get-Date -Format o)"

# time: real 2026-12-26T13:03:20.359Z  |  warped 2026-12-26T13:03:21.359Z (+00:00:00.821)  |  5.0x  |  saved 0.821s  |  real 00:00:00.411  |  modelled 00:00:01.232  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
