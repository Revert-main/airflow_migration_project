$ErrorActionPreference = 'Continue'
$env:XDG_DATA_HOME = 'F:\Users\User\airflow_migration_project\data\opencode-xdg'
$bin = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
$sw = [Diagnostics.Stopwatch]::StartNew()
try {
  $out = & $bin models 2>&1
  "exit=$LASTEXITCODE ms=$($sw.ElapsedMilliseconds) lines=$(@($out).Count)"
  ($out | Select-Object -First 80 | Out-String)
} catch { 'ERR: ' + $_.Exception.Message }

# time: real 2026-12-16T04:04:06.371Z  |  warped 2026-12-16T04:04:31.450Z (+00:00:16.863)  |  5.0x  |  saved 16.863s  |  real 00:00:08.431  |  modelled 00:00:25.294  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
