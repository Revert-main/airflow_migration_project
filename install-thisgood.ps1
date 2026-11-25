# install-thisgood.ps1 v1.2 -- setup / verify the whatisTHis program on Windows (D: first).
#
# Read-only by default: checks everything, prints PASS/FAIL, changes nothing.
# With -Fix it also repairs what is safe: creates D:\thisgood folders,
# (re)starts the This-good v3 GPU server if it is down. It never deletes.
param([switch]$Fix)
$pass = 0; $fail = 0
function Ok($n) { $script:pass++; Write-Host "PASS  $n" }
function Bad($n) { $script:fail++; Write-Host "FAIL  $n" }
function Have($cmd) { $null -ne (Get-Command $cmd -ErrorAction SilentlyContinue) }

# 1. runtimes (all free)
if ($PSVersionTable.PSVersion.Major -ge 7) { Ok('pwsh 7') } else { Bad('pwsh 7 (install PowerShell 7)') }
if (Have 'python') { Ok('python') } else { Bad('python (winget install Python.Python.3)') }
if (Have 'node') { Ok('node') } else { Bad('node (nodejs.org)') }

# 2. data home (D: primary, E: mirror)
$okHome = $true
foreach ($d in @('D:\thisgood', 'D:\thisgood\distill', 'D:\thisgood\exports',
                 'D:\thisgood\memory', 'D:\thisgood\models', 'D:\thisgood\bin',
                 'D:\thisgood\bin\llama-vulkan')) {
  if (-not (Test-Path $d)) {
    $okHome = $false
    if ($Fix) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
  }
}
if ($okHome) { Ok('D:\thisgood home') }
elseif ($Fix -and (Test-Path 'D:\thisgood\bin')) { Ok('D:\thisgood home (fixed)') }
else { Bad('D:\thisgood home (run with -Fix)') }

# 3. our binaries (D: first, E: fallback)
if (Test-Path 'D:\thisgood\bin\ThisGood.dll') { Ok('ThisGood.dll (D:)') }
elseif (Test-Path 'E:\thisgood\bin\ThisGood.dll') { Ok('ThisGood.dll (E: mirror)') }
else { Bad('ThisGood.dll missing in D:\thisgood\bin') }
if (Test-Path 'D:\thisgood\bin\thisgood-v1.iso') { Ok('thisgood-v1.iso (D:)') }
elseif (Test-Path 'E:\thisgood\bin\thisgood-v1.iso') { Ok('thisgood-v1.iso (E: mirror)') }
else { Bad('thisgood-v1.iso missing in D:\thisgood\bin') }
if (Test-Path 'D:\thisgood\models\thisgood-v4-koa.gguf') { Ok('v4 model (D:, source-fixed)') } elseif (Test-Path 'D:\thisgood\models\thisgood-v3-q4.gguf') { Ok('v3 model (D: fallback)') } else { Bad('no model in D:\thisgood\models') }
if (Test-Path 'D:\thisgood\bin\llama-vulkan\llama-server.exe') { Ok('llama-server.exe (D:)') } else { Bad('llama-server.exe missing in D:\thisgood\bin\llama-vulkan') }

# 3b. standard web (index + dags + preview)
if ((Test-Path 'D:\thisgood\web\index.html') -and (Test-Path 'D:\thisgood\web\dags.html') -and (Test-Path 'D:\thisgood\web\preview.html')) { Ok('web standard (D:)') } else { Bad('web standard missing in D:\thisgood\web') }

# 3c. jobs runner (DAGs .4\"Hจริง)
if ((Test-Path 'D:\thisgood\bin\thisgood-run.ps1') -and (Test-Path 'D:\thisgood\jobs\v3-smoke.json') -and (Test-Path 'D:\thisgood\web\runs.html')) { Ok('jobs runner (D:)') } else { Bad('jobs runner missing in D:\thisgood') }

# 3d. sources (own origin)
if ((Test-Path 'D:\thisgood\bin\tpl_patch.py') -and (Test-Path 'D:\thisgood\distill\seed3.jsonl')) { Ok('sources (D:)') } else { Bad('sources missing in D:\thisgood') }

# 3e. pcb demo (gerber+drill+kicad)
if ((Test-Path 'D:\thisgood\bin\pcb_gen.py') -and (Test-Path 'D:\thisgood\exports\pcb\THISGOOD-01\THISGOOD-01-F_Cu.gtl') -and (Test-Path 'D:\thisgood\exports\pcb\THISGOOD-01\THISGOOD-01.drl')) { Ok('pcb demo (D:)') } else { Bad('pcb demo missing in D:\thisgood\exports\pcb') }

# 4. GPU model server (RX 7600) + firewall + autostart task
$proc = Get-Process llama-server -ErrorAction SilentlyContinue | Select-Object -First 1
if ($proc) { Ok('v3 server running') }
elseif ($Fix) {
  $exe = 'D:\thisgood\bin\llama-vulkan\llama-server.exe'
  if (-not (Test-Path $exe)) { $exe = 'F:\Users\User\airflow_migration_project\bot_vscode_sim\workspace\llama-vulkan\llama-server.exe' }
  $model = 'D:\thisgood\models\thisgood-v3-q4.gguf'
  if (Test-Path $exe -and Test-Path $model) {
    Start-Process -FilePath $exe -ArgumentList @('-m', $model, '--alias', 'This-good-v3', '--host', '0.0.0.0', '--port', '8181', '-ngl', '99', '-c', '32768', '--threads', '16') -WindowStyle Hidden
    Start-Sleep 30
    if (Get-Process llama-server -ErrorAction SilentlyContinue) { Ok('v3 server (fixed)') } else { Bad('v3 server would not start (read llama-gpu.log.err)') }
  } else { Bad('v3 server files missing') }
}
else { Bad('v3 server down (run with -Fix)') }
$fw = Get-NetFirewallRule -DisplayName 'llama-gpu 8181' -ErrorAction SilentlyContinue
if ($fw) { Ok('firewall 8181') } else { Bad('firewall 8181 (run elevated: New-NetFirewallRule -DisplayName ... -LocalPort 8181)') }
$task = schtasks /query /tn 'ThisGoodGPU' 2>$null
if ($LASTEXITCODE -eq 0) { Ok('task ThisGoodGPU') } else { Bad('task ThisGoodGPU missing') }

# 5. portal + drives with room
try { (Invoke-WebRequest 'http://127.0.0.1/tools/health' -TimeoutSec 8).StatusCode | Out-Null; Ok('portal :80') }
catch { Bad('portal :80 down (Start-ScheduledTask choco-restart)') }
foreach ($d in @('C', 'D', 'E')) {
  $v = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$d`:'"
  $free = [math]::Round($v.FreeSpace / 1GB, 1)
  if ($free -gt 10) { Ok("drive $d ${free}GB free") } else { Bad("drive $d only ${free}GB free") }
}
Write-Host "---- $pass passed, $fail failed ----"
if ($fail -eq 0) { exit 0 } else { exit 1 }
if ($fail -eq 0) { exit 0 } else { exit 1 }
