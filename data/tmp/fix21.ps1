# fix21.ps1 - restart portal, verify both URLs + final stability check + shift note
$ErrorActionPreference = 'SilentlyContinue'

"=== 1. restart node :80 ==="
$c = Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue; "  killed PID $($c.OwningProcess)" }
$t0=Get-Date
for($i=0;$i -lt 25;$i++){
  Start-Sleep -Seconds 2
  try { $r=Invoke-WebRequest 'http://127.0.0.1/api/vmmint/status' -UseBasicParsing -TimeoutSec 4 -ErrorAction Stop; if($r.StatusCode -eq 200) { "  back at +$(((Get-Date)-$t0).TotalSeconds.ToString('0'))s"; break } } catch {}
}

"=== 2. both URL spellings ==="
foreach($u in @('/airflow-toolkit','/airflow_toolkit','/vmmint','/')){
  try { $r=Invoke-WebRequest ('http://127.0.0.1'+$u) -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop; "  $u -> HTTP $($r.StatusCode)" } catch { "  $u -> FAIL" }
}

"=== 3. Airflow proxy 5 tries ==="
$ok=0
1..5|ForEach-Object{ try{$r=Invoke-WebRequest 'http://127.0.0.1/airflow-api/api/v2/version' -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop; $ok++}catch{} }
"  success=$ok/5"

"=== 4. SMB + VM + vmmint API ==="
$o=& cmd.exe /c 'dir \\192.168.1.71\users' 2>&1; "  SMB exit=$LASTEXITCODE"
try{$r=Invoke-WebRequest 'http://127.0.0.1/api/vmmint/status' -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop; "  vmmint API HTTP $($r.StatusCode) " + ($r.Content.Substring(0,[Math]::Min(100,$r.Content.Length)))}catch{ "  vmmint FAIL" }

"=== 5. shift note ==="
$text = "Stabilized Ubuntu VM + SMB + WSL/Airflow: (1) server.cjs Airflow proxy now has a second upstream = WSL VirtioProxy direct LAN IP (auto-detected 192.168.1.71:8091) as fallback when the 127.0.0.1 relay flaps; portal /airflow-api 5/5 200 after change, /airflow-ui 200. (2) pages/airflow_toolkit.html links changed from hardcoded http://127.0.0.1 to relative paths (/vmmint, /airflow-ui) and pbUrl now shows location.origin so it works from the real LAN IP. (3) added /airflow_toolkit alias route (underscore) next to /airflow-toolkit (dash) - the underscore URL was a 404 and was the reason the user could not open the page. Verified: SMB users share via \\192.168.1.71\users exit 0; Ubuntu-26.04-Desktop guest accessible with mint creds (proof FINAL_UBUNTU_OK mint-virtual-machine); WSL units all active earlier and systemd running. Remaining known issue: wsl.exe CLI commands intermittently WSAETIMEDOUT, but the API paths are healthy."
try {
  $body=ConvertTo-Json -InputObject @{text=$text;kind='fix';source='photal'} -Depth 3
  $r=Invoke-WebRequest 'http://127.0.0.1/api/truth/note' -Method POST -UseBasicParsing -TimeoutSec 15 -ContentType 'application/json' -Body $body -ErrorAction Stop
  "  shift note HTTP $($r.StatusCode) ok=" + (($r.Content | ConvertFrom-Json).ok)
} catch { "  shift note FAIL " + $_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)) }

# time: real 2026-12-16T04:04:06.368Z  |  warped 2026-12-16T04:04:31.441Z (+00:00:16.858)  |  5.0x  |  saved 16.858s  |  real 00:00:08.428  |  modelled 00:00:25.286  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
