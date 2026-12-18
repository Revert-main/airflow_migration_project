# check_backlog_state.ps1 — current state of backlog items C, A, E.
$ErrorActionPreference = 'SilentlyContinue'

'=== C. final sweep ==='
$p = Get-Process -Id 226012 -ErrorAction SilentlyContinue
if ($p) { '   PID 226012 ALIVE  CPUsec=' + [math]::Round($p.CPU, 0) + '  start=' + $p.StartTime }
else { '   PID 226012 gone' }
$w = Get-Process -Id 225244 -ErrorAction SilentlyContinue
if ($w) { '   wrapper 225244 ALIVE' } else { '   wrapper 225244 gone' }
$log = 'C:\Users\This-Project\AppData\Local\Temp\opencode\final_sweep.log'
if (Test-Path $log) {
    $i = Get-Item $log
    '   log: ' + $i.Length + ' B  lastWrite=' + $i.LastWriteTime
    Get-Content $log -Tail 6 | ForEach-Object { '      ' + $_ }
} else { '   log missing: ' + $log }

'=== A. oauth_config.json ==='
$oc = 'F:\Users\User\airflow_migration_project\infinity_memory\oauth_config.json'
if (Test-Path $oc) {
    $j = Get-Content $oc -Raw | ConvertFrom-Json
    foreach ($k in @('github', 'google', 'microsoft')) {
        $sec = $j.$k
        if ($sec) {
            $cid = if ($sec.client_id) { 'SET(len=' + $sec.client_id.Length + ')' } else { 'empty' }
            $cs = if ($sec.client_secret) { 'SET' } else { 'empty' }
            '   {0,-12} client_id={1,-12} secret={2}' -f $k, $cid, $cs
        } else { '   ' + $k + ' missing' }
    }
} else { '   missing: ' + $oc }

'=== E. LOCALHOST_MAP.md ==='
Get-ChildItem -Path 'F:\Users\User\airflow_migration_project' -Recurse -Filter 'LOCALHOST_MAP.md' -ErrorAction SilentlyContinue |
    Select-Object -First 5 | ForEach-Object { '   ' + $_.FullName + '  (' + $_.Length + ' B, ' + $_.LastWriteTime + ')' }

'=== F4. model names ==='
$oj = 'F:\Users\User\opencode-portable\opencode.json'
if (Test-Path $oj) {
    $j = Get-Content $oj -Raw | ConvertFrom-Json
    '   opencode.json model = ' + $j.model
}
$ch = 'F:\Users\User\airflow_migration_project\pages\control.html'
$ln = Select-String -LiteralPath $ch -Pattern 'space-bunny|flint-40b' -AllMatches | Select-Object -First 4
foreach ($l in $ln) { '   control.html:{0}  {1}' -f $l.LineNumber, ($l.Line.Trim().Substring(0, [math]::Min(120, $l.Line.Trim().Length))) }
$sv = 'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs'
$ln2 = Select-String -LiteralPath $sv -Pattern 'OPENCODE_MODEL_ID|flint-40b|space-bunny' | Select-Object -First 6
foreach ($l in $ln2) { '   server.cjs:{0}  {1}' -f $l.LineNumber, ($l.Line.Trim().Substring(0, [math]::Min(120, $l.Line.Trim().Length))) }

# time: real 2026-12-16T04:04:04.512Z  |  warped 2026-12-16T04:04:25.872Z (+00:00:13.144)  |  5.0x  |  saved 13.144s  |  real 00:00:06.572  |  modelled 00:00:19.716  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
