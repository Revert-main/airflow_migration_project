$ErrorActionPreference = 'Continue'
$env:XDG_DATA_HOME = 'C:\Users\User\airflow_migration_project\data\opencode-xdg'
$bin = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
$sw = [Diagnostics.Stopwatch]::StartNew()
try {
  $out = & $bin models 2>&1
  "exit=$LASTEXITCODE ms=$($sw.ElapsedMilliseconds) lines=$(@($out).Count)"
  ($out | Select-Object -First 80 | Out-String)
} catch { 'ERR: ' + $_.Exception.Message }

# time: real 2026-12-26T13:03:20.434Z  |  warped 2026-12-26T13:03:21.585Z (+00:00:00.971)  |  5.0x  |  saved 0.971s  |  real 00:00:00.486  |  modelled 00:00:01.457  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
