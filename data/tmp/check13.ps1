# check13.ps1 - ตรวจสุขภาพ WSL/Airflow, SMB, Ubuntu VM
$ErrorActionPreference = 'SilentlyContinue'

"=== 1. WSL distros ==="
& 'C:\Windows\System32\wsl.exe' -l -v 2>&1 | ForEach-Object { "  " + ($_ -replace "`0", '') }

"=== 2. WSL systemd + failed units + Airflow ==="
& 'C:\Windows\System32\wsl.exe' -d Ubuntu-26.04 -- bash -lc 'echo whoami=$(whoami) host=$(hostname); echo systemd=$(systemctl is-system-running 2>/dev/null); echo "--- failed units ---"; systemctl list-units --type=service --state=failed --no-pager 2>/dev/null | head -15; echo "--- airflow units ---"; for u in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker postgres; do echo "$u=$(systemctl is-active $u 2>/dev/null)"; done; echo "--- version ---"; /home/this-project/.venvs/airflow-migration-331/bin/airflow version 2>/dev/null | head -2' 2>&1 | ForEach-Object { "  " + ($_ -replace "`0", '') }

"=== 3. Airflow API from Windows (:8091) ==="
try { $r = Invoke-WebRequest 'http://127.0.0.1:8091/api/v2/version' -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop; "  HTTP $($r.StatusCode) body=" + $r.Content.Substring(0, [Math]::Min(120, $r.Content.Length)) }
catch { "  FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(120, $_.Exception.Message.Length)) }

"=== 4. SMB services ==="
foreach ($sn in @('LanmanServer','Workstation','smbsvc')) { $s = Get-Service -Name $sn -ErrorAction SilentlyContinue; if ($s) { "  $sn : $($s.Status) StartType=$($s.StartType)" } else { "  $sn : (not found)" } }

"=== 5. SMB shares via Get-SmbShare ==="
$sh = Get-SmbShare -ErrorAction SilentlyContinue
if ($sh) { $sh | Select-Object -First 10 | ForEach-Object { "  $($_.Name) path=$($_.Path)" } } else { "  (Get-SmbShare unavailable)" }

"=== 6. SMB access test: cmd dir \\localhost\users ==="
$out = & cmd.exe /c 'dir \\localhost\users' 2>&1
"  exit=$LASTEXITCODE"; $out | Select-Object -First 8 | ForEach-Object { "    " + $_.TrimEnd() }

"=== 7. SMB access test: cmd dir \\127.0.0.1\users ==="
$out2 = & cmd.exe /c 'dir \\127.0.0.1\users' 2>&1
"  exit=$LASTEXITCODE"; $out2 | Select-Object -First 6 | ForEach-Object { "    " + $_.TrimEnd() }

"=== 8. Ubuntu VM running + guest alive ==="
$vmrun = 'C:\Program Files\VMware\VMware Workstation\vmrun.exe'
& $vmrun -T ws list 2>$null | ForEach-Object { "  " + $_.TrimEnd() }
& $vmrun -T ws -gu mint -gp Mint1234 runScriptInGuest 'D:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx' /bin/bash 'echo UBUNTU_ALIVE_OK; uptime; df -h / | tail -1' 2>&1 | ForEach-Object { "  guest: " + $_.TrimEnd() }

# time: real 2026-12-16T04:04:06.339Z  |  warped 2026-12-16T04:04:31.354Z (+00:00:16.799)  |  5.0x  |  saved 16.799s  |  real 00:00:08.399  |  modelled 00:00:25.198  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
