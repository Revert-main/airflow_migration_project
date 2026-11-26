$ErrorActionPreference = 'Continue'
$env:XDG_DATA_HOME = 'F:\Users\User\airflow_migration_project\data\opencode-xdg'
$bin = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
$sw = [Diagnostics.Stopwatch]::StartNew()
try {
  $out = & $bin models 2>&1
  "exit=$LASTEXITCODE ms=$($sw.ElapsedMilliseconds) lines=$(@($out).Count)"
  ($out | Select-Object -First 80 | Out-String)
} catch { 'ERR: ' + $_.Exception.Message }

# time: real 2026-11-26T11:47:41.529Z  |  warped 2026-11-26T11:47:42.457Z (+00:00:00.753)  |  5.0x  |  saved 0.753s  |  real 00:00:00.377  |  modelled 00:00:01.130  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
