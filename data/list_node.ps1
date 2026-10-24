$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'"
foreach ($p in $procs) {
    Write-Output ('PID=' + $p.ProcessId + ' CMD=' + $p.CommandLine)
}

# time: real 2026-10-23T16:21:45.216Z  |  warped 2026-10-23T16:21:46.037Z (+00:00:00.626)  |  5.0x  |  saved 0.626s  |  real 00:00:00.313  |  modelled 00:00:00.939  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
