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

# time: real 2026-11-25T08:34:06.686Z  |  warped 2026-11-25T08:34:52.841Z (+00:00:04.874)  |  5.0x  |  saved 4.874s  |  real 00:00:02.438  |  modelled 00:00:07.312  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
