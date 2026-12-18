# check2.ps1 - แก้: ${i} escaping, WebClient แทน -PassThru
$ErrorActionPreference = 'SilentlyContinue'
function P($label) { Write-Host ("=== {0} ===" -f $label) -ForegroundColor Cyan }
function Show($s, [int]$n=300) { if ($null -eq $s) { Write-Host ('  (null)') } elseif ($s.Length -gt $n) { Write-Host ('  ' + $s.Substring(0, $n) + '...[len ' + $s.Length + ']') } else { Write-Host ('  ' + $s) } }

P "1. WHATISTHIS WIN 8778 - listener + GET"
Get-NetTCPConnection -LocalPort 8778 -State Listen -ErrorAction SilentlyContinue | ForEach-Object {
  "  listener port=$($_.LocalPort) PID=$($_.OwningProcess)"
  $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
  if ($p) { "    proc: $($p.ProcessName) started=$($p.StartTime.ToString('yyyy-MM-dd HH:mm')) exe=$($p.Path)" }
}
function Get8778($u) {
  try { $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop; "  GET $u -> HTTP $($r.StatusCode)"; Show($r.Content, 240) }
  catch { "  GET $u FAIL: $($_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)))" }
}
Get8778 'http://127.0.0.1:8778/whatisthis'
Get8778 'http://127.0.0.1:8778/api/health'

P "2. VMMINT API 8091 - GET status/jobs"
function Get9091($u) {
  try { $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 6 -ErrorAction Stop; "  GET $u -> HTTP $($r.StatusCode)"; Show($r.Content, 400) }
  catch { "  GET $u FAIL: $($_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)))" }
}
Get9091 'http://127.0.0.1:8091/api/vmmint/status'
Get9091 'http://127.0.0.1:8091/api/vmmint/jobs'

P "3. server.cjs vmmint refs (proper grep)"
$t = Get-Content -Raw 'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs'
if ($t) {
  $lines = $t.Split("`n")
  $i = 1
  foreach ($ln in $lines) {
    if ($ln -match 'vmmint') { "  L${i}: " + $ln.TrimEnd().Substring(0,[Math]::Min(140,$ln.TrimEnd().Length)); $i = $i + 1 }
    else { $i = $i + 1 }
  }
}

P "4. Dispatcher Windows proof - find file anywhere"
Get-ChildItem -Recurse -Filter 'job_dispatch_proof.txt' -ErrorAction SilentlyContinue -Path 'C:\Users', 'C:\' 2>$null | ForEach-Object { "  $($_.FullName)" } | Select-Object -First 5
"  C:\job_dispatch_proof.txt exists=$(Test-Path 'C:\job_dispatch_proof.txt')"

P "5. vmrun search"
$cands = @(
  'C:\Program Files (x86)\VMware\VMware Workstation\vmrun.exe',
  'C:\Program Files\VMware\VMware Workstation\vmrun.exe',
  'C:\Program Files\VMware\VMware Player\vmrun.exe',
  'C:\Program Files (x86)\VMware\VMware Workstation Pro\vmrun.exe'
)
"  Fixed-path checks:"
$cands | ForEach-Object { "    $($_): $(Test-Path $_)" }
$found = Get-ChildItem -Path 'C:\Program Files*\VMware' -Recurse -Filter 'vmrun.exe' -ErrorAction SilentlyContinue | Select-Object -First 3
"  Recursive find:"
if ($found.Count -eq 0) { "    (none found)" } else { $found | ForEach-Object { "    $($_.FullName)" } }

P "6. K:\VMware\Mints top-level files"
Get-ChildItem 'K:\VMware\Mints' -ErrorAction SilentlyContinue | Select-Object -First 20 | ForEach-Object { "  $($_.Name) ($($_.Length)b)" }

# time: real 2026-12-16T04:04:06.346Z  |  warped 2026-12-16T04:04:31.373Z (+00:00:16.812)  |  5.0x  |  saved 16.812s  |  real 00:00:08.406  |  modelled 00:00:25.218  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
