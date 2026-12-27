$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'"
foreach ($p in $procs) {
    Write-Output ('PID=' + $p.ProcessId + ' CMD=' + $p.CommandLine)
}

# time: real 2026-12-26T13:03:20.274Z  |  warped 2026-12-26T13:03:21.105Z (+00:00:00.651)  |  5.0x  |  saved 0.651s  |  real 00:00:00.326  |  modelled 00:00:00.977  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
