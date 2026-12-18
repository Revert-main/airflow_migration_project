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

# time: real 2026-12-16T04:04:06.384Z  |  warped 2026-12-16T04:04:31.490Z (+00:00:16.890)  |  5.0x  |  saved 16.890s  |  real 00:00:08.444  |  modelled 00:00:25.334  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
