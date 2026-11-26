$ErrorActionPreference = 'Continue'
$d = 'F:\Users\User\.local\share\opencode\log'
"dir exists: $(Test-Path $d)"
try {
  if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d -Force -ErrorAction Stop | Out-Null; 'mkdir: OK' }
  $t = Join-Path $d '.wtest'
  Set-Content -Path $t -Value 'x' -ErrorAction Stop
  Remove-Item $t -Force
  'write: OK'
} catch { 'write/mkdir FAIL: ' + $_.Exception.Message }

$xdg = 'F:\Users\User\airflow_migration_project\data\opencode-xdg'
try { if (-not (Test-Path $xdg)) { New-Item -ItemType Directory -Path $xdg -Force -ErrorAction Stop | Out-Null }; 'xdg dir: OK' } catch { 'xdg dir FAIL: ' + $_.Exception.Message }
$env:XDG_DATA_HOME = $xdg
"XDG_DATA_HOME=$env:XDG_DATA_HOME"
$bin = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
"bin exists: $(Test-Path $bin)"
$sw = [Diagnostics.Stopwatch]::StartNew()
try {
  $out = & $bin run --model 'opencode/longcat-2.5-free' --format json 'ping' 2>&1
  "exit=$LASTEXITCODE ms=$($sw.ElapsedMilliseconds)"
  ($out | Out-String).Substring(0, [Math]::Min(600, ($out | Out-String).Length))
} catch { 'RUN ERR: ' + $_.Exception.Message }

# time: real 2026-11-26T11:47:41.535Z  |  warped 2026-11-26T11:47:42.476Z (+00:00:00.765)  |  5.0x  |  saved 0.765s  |  real 00:00:00.383  |  modelled 00:00:01.148  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
