$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'"
foreach ($p in $procs) {
    Write-Output ('PID=' + $p.ProcessId + ' CMD=' + $p.CommandLine)
}

# time: real 2026-11-25T08:34:05.718Z  |  warped 2026-11-25T08:34:49.939Z (+00:00:02.940)  |  5.0x  |  saved 2.940s  |  real 00:00:01.470  |  modelled 00:00:04.410  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
