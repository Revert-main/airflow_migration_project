$p = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
$ids = ($p | ForEach-Object { $_.ProcessId }) -join ','
Write-Output ("PID=" + $ids + " count=" + $p.Count)

# time: real 2026-11-25T08:34:05.086Z  |  warped 2026-11-25T08:34:48.043Z (+00:00:01.675)  |  5.0x  |  saved 1.675s  |  real 00:00:00.838  |  modelled 00:00:02.513  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
