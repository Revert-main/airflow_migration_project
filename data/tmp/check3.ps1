# check3.ps1 - 目前端口 + vmmint 路由 + server.cjs 里 vmrun/Mint 路径 + 8778 启动方式
$ErrorActionPreference = 'SilentlyContinue'
function P($label) { Write-Host ("=== {0} ===" -f $label) -ForegroundColor Cyan }

P "1. Listeners on 80 / 8091 / 8778 / 4040 / 8788"
foreach ($port in @(80, 8091, 8778, 4040, 8788)) {
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if ($conn) {
    "  :" + $port + " LISTEN PID=" + $conn.OwningProcess
    $p = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
    if ($p) { "    " + $p.ProcessName + " started=" + $p.StartTime.ToString('yyyy-MM-dd HH:mm') }
  } else { "  :" + $port + " (nothing listening)" }
}

P "2. GET /api/vmmint/status (8091 and :80)"
foreach ($u in @('http://127.0.0.1:8091/api/vmmint/status', 'http://127.0.0.1/api/vmmint/status')) {
  try { $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop; "  GET " + $u + " -> HTTP " + $r.StatusCode; Show($r.Content, 200) }
  catch { "  GET " + $u + " -> " + $_.Exception.Message.Substring(0,[Math]::Min(90,$_.Exception.Message.Length)) }
}

P "3. server.cjs: constants near vmMintA + job route body"
$t = Get-Content -Raw 'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs'
$lines = $t.Split("`n")
Write-Host "  -- vmrun/Mint constants + vmMintA (L4120-4162) --"
for ($j = 4120; $j -le 4162; $j++) {
  $ln = $lines[$j-1].TrimEnd()
  if ($ln.Length -gt 0 -and $ln -match 'VM_MINT|vmrun|vmMintA|8778') { "  L" + $j + ": " + $ln.Substring(0,[Math]::Min(130,$ln.Length)) }
}
Write-Host '  --- /api/vmmint/job route (L4226-4272) ---'
for ($j = 4226; $j -le 4272; $j++) {
  $l = $lines[$j-1].TrimEnd()
  if ($l.Length -gt 0) { "  L" + $j + ": " + $l.Substring(0,[Math]::Min(130,$l.Length)) }
}

P "4. who starts Windows 8778 whatisthis?"
$f = Get-ChildItem -Recurse -File -Filter '*.ps1' -Path 'F:\Users\User\airflow_migration_project\data\tmp' -ErrorAction SilentlyContinue 2>$null | Select-Object -First 20
$f | ForEach-Object { if ($_.Name -match '8778') { "  " + $_.FullName } }
$t2 = Get-Content -Raw 'F:\Users\User\airflow_migration_project\data\make_google_oauth.js' 2>$null
if ($t2 -and $t2.Contains('8778')) { "  data\make_google_oauth.js mentions 8778" }

P "5. server.cjs mentions of 8778 (Windows whatisthis)"
$t.Split("`n") | ForEach-Object { if ($_ -match '8778') { "  " + $_.TrimEnd().Substring(0,130) } }

P "6. dispatcher Windows proof (C:\job_dispatch_proof.txt or glob job_dispatch_proof.txt under C:\)"
$f2 = Get-ChildItem -File -Recurse -Filter 'job_dispatch_proof.txt' -Path 'C:\Users', 'C:\ProgramData' -ErrorAction SilentlyContinue -Depth 6 2>$null | Select-Object -First 5
"  exists C:\job_dispatch_proof.txt = " + (Test-Path 'C:\job_dispatch_proof.txt')
$f2 | ForEach-Object { "  " + $_.FullName + " mtime=" + $_.LastWriteTime.ToString('yyyy-MM-dd HH:mm') }

# time: real 2026-12-16T04:04:06.350Z  |  warped 2026-12-16T04:04:31.387Z (+00:00:16.821)  |  5.0x  |  saved 16.821s  |  real 00:00:08.410  |  modelled 00:00:25.231  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
