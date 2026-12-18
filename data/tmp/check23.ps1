# check23.ps1 - verify DAG real state (correct endpoint) + find all tododata/plan copies
$ErrorActionPreference='SilentlyContinue'

"=== 1. correct DAG runs endpoint ==="
foreach($u in @(
 'http://127.0.0.1:8091/api/v2/dags/ubuntu_ps_schedule/dagRuns?limit=5&order_by=-logical_date',
 'http://127.0.0.1:8091/api/v2/dags/ubuntu_ps_schedule/runs?limit=5',
 'http://127.0.0.1/airflow-api/dags/ubuntu_ps_schedule/dagRuns?limit=5&order_by=-logical_date'
)){
  try{
    $r=Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
    $j=$r.Content | ConvertFrom-Json
    "  OK $u -> HTTP $($r.StatusCode) total=$($j.total_entries)"
    foreach($x in ($j.dag_runs | Select-Object -First 5)){ "    $($x.dag_run_id) state=$($x.state) logical=$($x.logical_date)" }
  } catch { "  FAIL $u -> " + $_.Exception.Message.Substring(0,[Math]::Min(60,$_.Exception.Message.Length)) }
}

"=== 2. all tododata/plan files across likely drives (depth 5) ==="
$roots=@('G:\usb','C:\memory','C:\knowledge','D:\airflow_migration_project','E:\agent_memory','E:\sara_memory','F:\sara_memory','F:\Users\User\airflow_migration_project','I:\sara_memory','J:\backup','K:\brain','K:\duo_memory','M:\My Drive')
foreach($r in $roots){
  if(-not(Test-Path $r)){continue}
  $hits=Get-ChildItem -LiteralPath $r -File -Recurse -Depth 5 -ErrorAction SilentlyContinue 2>$null | Where-Object { $_.Name -match '(?i)tododata|plan|todo' } | Select-Object -First 8
  if($hits){ "  --- $r ---"; $hits | ForEach-Object { "    $($_.FullName.Substring(0,[Math]::Min(140,$_.FullName.Length))) mtime=$($_.LastWriteTime.ToString('yyyy-MM-dd HH:mm'))" } }
}

"=== 3. search for the open-task key across drives (grep via Select-String, bounded) ==="
foreach($r in @('G:\usb','C:\memory','E:\agent_memory','E:\sara_memory','F:\sara_memory','K:\brain','K:\duo_memory')){
  if(-not(Test-Path $r)){continue}
  $f=Get-ChildItem -LiteralPath $r -File -Recurse -Depth 4 -ErrorAction SilentlyContinue 2>$null | Where-Object { $_.Extension -in '.md','.json','.jsonl','.txt' } | Select-Object -First 400
  foreach($x in $f){
    $m=Select-String -LiteralPath $x.FullName -Pattern 'ubuntu-ps-schedule-gateway-drift' -SimpleMatch -ErrorAction SilentlyContinue | Select-Object -First 1
    if($m){ "  $($x.FullName.Substring(0,[Math]::Min(140,$x.FullName.Length))) L$($m.LineNumber): " + $m.Line.TrimEnd().Substring(0,[Math]::Min(140,$m.Line.TrimEnd().Length)) }
  }
}

# time: real 2026-12-16T04:04:06.349Z  |  warped 2026-12-16T04:04:31.383Z (+00:00:16.818)  |  5.0x  |  saved 16.818s  |  real 00:00:08.409  |  modelled 00:00:25.227  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
