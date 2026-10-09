$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'"
foreach ($p in $procs) {
    Write-Output ('PID=' + $p.ProcessId + ' CMD=' + $p.CommandLine)
}

# time: real 2026-10-07T10:36:26.115Z  |  warped 2026-10-07T10:36:26.501Z (+00:00:00.298)  |  5.0x  |  saved 0.298s  |  real 00:00:00.150  |  modelled 00:00:00.448  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
