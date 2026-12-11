Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 8
"task state now: $((Get-ScheduledTask -TaskName 'whatisthis').State)"
"task info: state=$((Get-ScheduledTaskInfo -TaskName 'whatisthis').State) lastResult=$((Get-ScheduledTaskInfo -TaskName 'whatisthis').LastTaskResult)"
Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 3 LocalAddress,LocalPort,OwningProcess
"restart issued at $(Get-Date -Format o)"

# time: real 2026-12-11T07:27:44.876Z  |  warped 2026-12-11T07:27:46.327Z (+00:00:00.820)  |  5.0x  |  saved 0.820s  |  real 00:00:00.409  |  modelled 00:00:01.229  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
