# check17.ps1 - verify relay now + .wslconfig + WSL interfaces
$ErrorActionPreference = 'SilentlyContinue'
$wsl = 'C:\Windows\System32\wsl.exe'

"=== 1. HTTP :8091 right now (3 tries) ==="
1..3 | ForEach-Object {
  try { $r = Invoke-WebRequest 'http://127.0.0.1:8091/api/v2/version' -UseBasicParsing -TimeoutSec 6 -ErrorAction Stop; "  try $_ -> HTTP $($r.StatusCode) " + $r.Content.Substring(0,[Math]::Min(100,$r.Content.Length)) }
  catch { "  try $_ -> FAIL " + $_.Exception.Message.Substring(0,[Math]::Min(80,$_.Exception.Message.Length)) }
}

"=== 2. .wslconfig (live path) ==="
$f = 'C:\Users\This-Project\.wslconfig'
if (Test-Path $f) { Get-Content $f | ForEach-Object { "  " + $_.TrimEnd() } } else { "  MISSING $f" }

"=== 3. old profile .wslconfig ==="
$f2 = 'F:\Users\User\.wslconfig'
if (Test-Path $f2) { Get-Content $f2 | ForEach-Object { "  " + $_.TrimEnd() } } else { "  MISSING $f2" }

"=== 4. WSL network interfaces ==="
$o = & $wsl -d Ubuntu-26.04 -- ip -4 addr show 2>&1
($o -join "`n") -split "`n" | ForEach-Object { if ($_ -match 'inet |^[0-9]+:') { "  " + ($_ -replace "`0", '').TrimEnd() } }

"=== 5. WSL uptime ==="
$o2 = & $wsl -d Ubuntu-26.04 -- uptime 2>&1
"  " + (($o2 -join ' ') -replace "`0", '').Trim()

# time: real 2026-12-16T04:04:06.343Z  |  warped 2026-12-16T04:04:31.366Z (+00:00:16.808)  |  5.0x  |  saved 16.808s  |  real 00:00:08.403  |  modelled 00:00:25.211  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
