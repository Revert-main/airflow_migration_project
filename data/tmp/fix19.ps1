# fix19.ps1 - restart portal + verify WSL/SMB/VM stability after fix
$ErrorActionPreference = 'SilentlyContinue'

"=== 1. restart node :80 (keeper auto-respawn) ==="
$conn = Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) { "  killing node PID=$($conn.OwningProcess)"; Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue }
$t0 = Get-Date
for ($i=0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  try { $r = Invoke-WebRequest 'http://127.0.0.1/api/vmmint/status' -UseBasicParsing -TimeoutSec 4 -ErrorAction Stop; if ($r.StatusCode -eq 200) { "  :80 back at +$(((Get-Date)-$t0).TotalSeconds.ToString('0'))s"; break } } catch {}
}

"=== 2. Airflow proxy through portal (5 tries) ==="
$ok=0
1..5 | ForEach-Object {
  try { $r = Invoke-WebRequest 'http://127.0.0.1/airflow-api/api/v2/version' -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop; "  try $_ -> HTTP $($r.StatusCode)"; $ok++ }
  catch { "  try $_ -> FAIL " + $_.Exception.Message.Substring(0,[Math]::Min(70,$_.Exception.Message.Length)) }
}
"  success=$ok/5"

"=== 3. Airflow UI + version direct ==="
foreach ($u in @('http://127.0.0.1/airflow-ui','http://127.0.0.1:8091/api/v2/version','http://192.168.1.71:8091/api/v2/version')) {
  try { $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop; "  $u -> HTTP $($r.StatusCode)" } catch { "  $u FAIL" }
}

"=== 4. page links are real-IP friendly (relative) ==="
try {
  $r = Invoke-WebRequest 'http://127.0.0.1/airflow_toolkit' -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
  $c = $r.Content
  "  HTTP $($r.StatusCode) contains href='/vmmint'=" + $c.Contains('href="/vmmint"') + " contains pbUrl origin=" + $c.Contains('location.origin')
} catch { "  FAIL" }

"=== 5. SMB users share ==="
$o = & cmd.exe /c 'dir \\192.168.1.71\users' 2>&1
"  exit=$LASTEXITCODE lines=$(($o | Measure-Object).Count)"

"=== 6. Ubuntu VM alive ==="
$vmrun = 'C:\Program Files\VMware\VMware Workstation\vmrun.exe'
$o2 = & $vmrun -T ws -gu mint -gp Mint1234 runScriptInGuest 'D:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx' /bin/bash 'echo FINAL_UBUNTU_OK' 2>&1
"  " + (($o2 -join ' ') -replace "`0", '').Trim()

"=== 7. WSL systemd + units ==="
$wsl='C:\Windows\System32\wsl.exe'
$o3 = & $wsl -d Ubuntu-26.04 -- systemctl is-system-running 2>&1
"  systemd=" + (($o3 -join ' ') -replace "`0", '').Trim()
foreach ($u in @('airflow-api-server','postgres')) {
  $o4 = & $wsl -d Ubuntu-26.04 -- systemctl is-active $u 2>&1
  "  $u=" + (($o4 -join ' ') -replace "`0", '').Trim()
}

# time: real 2026-12-16T04:04:06.367Z  |  warped 2026-12-16T04:04:31.437Z (+00:00:16.854)  |  5.0x  |  saved 16.854s  |  real 00:00:08.427  |  modelled 00:00:25.281  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
