# check14.ps1 - WSL quick probe (short timeouts)
$ErrorActionPreference = 'SilentlyContinue'

"=== A. wsl -l --quiet ==="
$j = & 'C:\Windows\System32\wsl.exe' -l --quiet 2>&1
"  exit=$LASTEXITCODE"; $j | ForEach-Object { "  " + ($_ -replace "`0", '').TrimEnd() }

"=== B. wsl simple echo (Ubuntu-26.04) ==="
$o = & 'C:\Windows\System32\wsl.exe' -d Ubuntu-26.04 -- echo WSL_SIMPLE_OK 2>&1
"  exit=$LASTEXITCODE"; $o | ForEach-Object { "  " + ($_ -replace "`0", '').TrimEnd() }

"=== C. systemctl is-system-running ==="
$o2 = & 'C:\Windows\System32\wsl.exe' -d Ubuntu-26.04 -- systemctl is-system-running 2>&1
"  exit=$LASTEXITCODE"; $o2 | ForEach-Object { "  " + ($_ -replace "`0", '').TrimEnd() }

# time: real 2026-12-26T13:03:20.418Z  |  warped 2026-12-26T13:03:21.536Z (+00:00:00.939)  |  5.0x  |  saved 0.939s  |  real 00:00:00.470  |  modelled 00:00:01.409  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
