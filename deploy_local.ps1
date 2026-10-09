# ============================================
# Sara local-web · local deploy (PowerShell 7.x)
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File deploy_local.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File deploy_local.ps1 -SkipVerify
# ============================================
param(
  [switch]$SkipVerify,
  [switch]$SkipRestart
)

$ErrorActionPreference = 'Stop'
$root = 'C:\Users\User\airflow_migration_project'
Set-Location $root

function Write-Step($msg) { Write-Host "`n=== $msg ===" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host $msg -ForegroundColor Green }
function Write-Fail($msg) { Write-Host $msg -ForegroundColor Red }
function Wait-Health {
  foreach ($i in 1..30) {
    try {
      $r = Invoke-WebRequest -Uri 'http://127.0.0.1:80/tools/health' -UseBasicParsing -TimeoutSec 3
      if ($r.StatusCode -eq 200) { return $true }
    } catch {}
    Start-Sleep -Milliseconds 500
  }
  return $false
}

# ---- 1) syntax ----
Write-Step '1/5 SYNTAX CHECK'
node --check chocolate_server/server.cjs
if ($LASTEXITCODE -ne 0) { Write-Fail 'server.cjs syntax FAIL'; exit 1 }
Write-Ok 'SYNTAX_OK'

# ---- 2) html/js checks ----
Write-Step '2/5 HTML/JS CHECKS'
$checks = @(
  'data/check_estore_html.js',
  'data/check_tododata_html.js',
  'data/check_who_html_js.js',
  'data/check_time_html.js'
)
$fail = 0
foreach ($c in $checks) {
  Write-Host "--- $c ---" -ForegroundColor Yellow
  node $c
  if ($LASTEXITCODE -ne 0) { $fail++; Write-Fail "FAIL $c" }
}
if ($fail -gt 0) { Write-Fail "CHECKS_FAILED=$fail"; exit 1 }
Write-Ok 'HTML_JS_OK'

# ---- 3) restart server ----
if (-not $SkipRestart) {
  Write-Step '3/5 RESTART SERVER'
  powershell -NoProfile -ExecutionPolicy Bypass -File "$root\data\restart_server.ps1"
  if (-not (Wait-Health)) { Write-Fail 'HEALTH FAIL'; exit 1 }
  Write-Ok 'HEALTH_OK · status=200'
} else {
  Write-Step '3/5 RESTART SKIPPED'
  if (-not (Wait-Health)) { Write-Fail 'HEALTH FAIL (server not running)'; exit 1 }
  Write-Ok 'HEALTH_OK (existing)'
}

# ---- 4) verify ----
if (-not $SkipVerify) {
  Write-Step '4/5 VERIFY (sequential)'
  $tests = @(
    'data/verify_estore.js',
    'data/verify_timestamp.js',
    'data/verify_time.js',
    'data/verify_tododata.js',
    'data/verify_memory_e.js',
    'data/verify_yt12.js',
    'data/verify_similar.js',
    'data/verify_roll.js',
    'data/verify_playlist.js',
    'data/verify_all.js'
  )
  $vfail = 0
  foreach ($t in $tests) {
    Write-Host "--- $t ---" -ForegroundColor Yellow
    node $t
    if ($LASTEXITCODE -ne 0) { $vfail++; Write-Fail "FAIL $t" }
  }
  node data/auto_fix_bugs.js
  if ($vfail -gt 0) { Write-Fail "VERIFY_FAILED=$vfail"; exit 1 }
  Write-Ok 'VERIFY_OK'
} else {
  Write-Step '4/5 VERIFY SKIPPED'
}

# ---- 5) summary ----
Write-Step '5/5 DEPLOY SUMMARY'
try {
  $s = Invoke-WebRequest -Uri 'http://127.0.0.1/api/whoisthis/status' -UseBasicParsing -TimeoutSec 3
  Write-Ok ("whoisthis status=" + $s.StatusCode)
} catch { Write-Fail 'whoisthis status FAIL' }
try {
  $p = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
  Write-Ok ("PID=" + (($p | ForEach-Object { $_.ProcessId }) -join ',') + " count=" + $p.Count)
} catch {}

Write-Ok 'DEPLOY_DONE · LOCAL_OK'
exit 0
