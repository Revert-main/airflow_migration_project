$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'"
foreach ($p in $procs) {
    Write-Output ('PID=' + $p.ProcessId + ' CMD=' + $p.CommandLine)
}

# time: real 2026-12-16T04:04:05.974Z  |  warped 2026-12-16T04:04:30.257Z (+00:00:16.068)  |  5.0x  |  saved 16.068s  |  real 00:00:08.034  |  modelled 00:00:24.102  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
