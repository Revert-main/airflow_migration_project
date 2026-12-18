$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
Set-Location $root

Write-Host '=== RESTART ===' -ForegroundColor Cyan
powershell -NoProfile -ExecutionPolicy Bypass -File "$root\data\restart_server.ps1"

Write-Host '=== WAIT HEALTH :80 ===' -ForegroundColor Cyan
$ok = $false
foreach ($i in 1..30) {
  try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1:80/tools/health' -UseBasicParsing -TimeoutSec 3
    if ($r.StatusCode -eq 200) { $ok = $true; break }
  } catch {}
  Start-Sleep -Milliseconds 500
}
if (-not $ok) { Write-Host 'HEALTH_FAIL' -ForegroundColor Red; exit 1 }
Write-Host 'HEALTH_OK' -ForegroundColor Green

Write-Host '=== SYNTAX + HTML CHECK ===' -ForegroundColor Cyan
node --check chocolate_server/server.cjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node --check chocolate_server/whoisthis.cjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node --check chocolate_server/helpbot_knowledge.cjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node --check pages/helpbot.js; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node data/check_estore_html.js;          if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node data/check_tododata_html.js;        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node data/check_who_html_js.js;          if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node data/check_time_html.js;            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '=== VERIFY (sequential) ===' -ForegroundColor Cyan
$tests = @(
  'data\verify_estore.js',
  'data\verify_timestamp.js',
  'data\verify_time.js',
  'data\verify_tododata.js',
  'data\verify_memory_e.js',
  'data\verify_yt12.js',
  'data\verify_similar.js',
  'data\verify_roll.js',
  'data\verify_playlist.js',
  'data\verify_all.js',
  'data\verify_helpbot.js'
)
$fail = 0
foreach ($t in $tests) {
  Write-Host "--- $t ---" -ForegroundColor Yellow
  node $t
  if ($LASTEXITCODE -ne 0) { $fail++; Write-Host "FAIL $t" -ForegroundColor Red }
}
node data/auto_fix_bugs.js

if ($fail -eq 0) {
  Write-Host 'ALL_DONE · EVERYTHING_OK' -ForegroundColor Green
  exit 0
} else {
  Write-Host "ALL_DONE · FAILED=$fail" -ForegroundColor Red
  exit 1
}

# time: real 2026-12-16T04:04:06.105Z  |  warped 2026-12-16T04:04:30.650Z (+00:00:16.329)  |  5.0x  |  saved 16.329s  |  real 00:00:08.165  |  modelled 00:00:24.494  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
