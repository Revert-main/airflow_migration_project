# check22.ps1 - real state of ubuntu_ps_schedule + stale-plan check + USB sync state
$ErrorActionPreference='SilentlyContinue'

"=== 1. Airflow DAG ubuntu_ps_schedule: latest runs (direct API) ==="
try {
  $u='http://127.0.0.1:8091/api/v2/dags/ubuntu_ps_schedule/runs?limit=5&order_by=-logical_date'
  $r=Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
  $j=$r.Content | ConvertFrom-Json
  "  HTTP $($r.StatusCode) total=$($j.total_entries)"
  foreach($x in $j.dags){ "  run $($x.dag_run_id) state=$($x.state) logical=$($x.logical_date)" }
} catch { "  FAIL: " + $_.Exception.Message.Substring(0,[Math]::Min(120,$_.Exception.Message.Length)) }

"=== 2. Airflow import errors + paused state ==="
try {
  $r=Invoke-WebRequest 'http://127.0.0.1:8091/api/v2/importErrors?limit=5' -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
  "  importErrors HTTP $($r.StatusCode) " + $r.Content.Substring(0,[Math]::Min(150,$r.Content.Length))
} catch { "  FAIL: " + $_.Exception.Message.Substring(0,[Math]::Min(80,$_.Exception.Message.Length)) }
try {
  $r=Invoke-WebRequest 'http://127.0.0.1:8091/api/v2/dags/ubuntu_ps_schedule' -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
  $j=$r.Content | ConvertFrom-Json
  "  dag paused=$($j.is_paused) active=$($j.is_active)"
} catch { "  FAIL: " + $_.Exception.Message.Substring(0,[Math]::Min(80,$_.Exception.Message.Length)) }

"=== 3. ps_schedule.json args (probe_am) ==="
foreach($p in @('F:\Users\User\airflow_migration_project\dags\ps_schedule.json','D:\airflow_migration_project\dags\ps_schedule.json','E:\airflow_migration_project\dags\ps_schedule.json')){
  if(Test-Path $p){
    $c=Get-Content $p -Raw
    "  $p exists size=$($c.Length)"
    if($c -match 'probe_am'){ $m=[regex]::Match($c,'.{0,80}probe_am.{0,160}'); "    " + $m.Value }
  } else { "  $p MISSING" }
}

"=== 4. plan file copies + stale 'REMAIN' lines ==="
foreach($p in @('G:\usb\tododata-plan.md','E:\tododata-plan.md','F:\Users\User\airflow_migration_project\data\tododata-plan.md')){
  if(Test-Path $p){
    $lines=Get-Content $p
    $rline = $lines | Where-Object { $_ -match 'REMAIN|open item' } | Select-Object -First 3
    "  $p mtime=$((Get-Item $p).LastWriteTime.ToString('yyyy-MM-dd HH:mm'))"
    $rline | ForEach-Object { "    " + $_.TrimEnd() }
  } else { "  $p MISSING" }
}

# time: real 2026-12-16T04:04:06.348Z  |  warped 2026-12-16T04:04:31.380Z (+00:00:16.816)  |  5.0x  |  saved 16.816s  |  real 00:00:08.408  |  modelled 00:00:25.224  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
