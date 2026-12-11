$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'"
foreach ($p in $procs) {
    Write-Output ('PID=' + $p.ProcessId + ' CMD=' + $p.CommandLine)
}

# time: real 2026-12-11T07:27:44.807Z  |  warped 2026-12-11T07:27:46.118Z (+00:00:00.680)  |  5.0x  |  saved 0.680s  |  real 00:00:00.340  |  modelled 00:00:01.020  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
