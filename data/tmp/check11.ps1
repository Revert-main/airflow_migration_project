# check11.ps1 - ตรวจว่าเว็บขึ้นไหม + VM Mint/Ubuntu เปิดอยู่ไหม + ลองเข้า guest จริง
$ErrorActionPreference = 'SilentlyContinue'
$vmrun = 'C:\Program Files\VMware\VMware Workstation\vmrun.exe'

"== A. web portal status =="
foreach ($port in @(80, 8091, 8788)) {
  $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  "  :$port listen=" + [bool]$c
}
try { $r = Invoke-WebRequest "http://127.0.0.1/" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop; "  GET / -> HTTP $($r.StatusCode)" } catch { "  GET / FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(100, $_.Exception.Message.Length)) }

"== B. vmrun -T ws list =="
$out = & $vmrun -T ws list 2>$null
if ($out) { $out.Split("`n") | ForEach-Object { "  " + $_.TrimEnd() } } else { "  (no running VMs)" }

"== C. VMware vmx processes =="
Get-Process -Name 'vmware-vmx' -ErrorAction SilentlyContinue | ForEach-Object {
  "  PID $($_.Id) started=$($_.StartTime.ToString('yyyy-MM-dd HH:mm')) path=$($_.Path)"
}

"== D. vmx files =="
foreach ($f in @('K:\VMware\Mints\Mint-2\Mint-2.vmx', 'D:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx')) {
  $i = Get-Item $f -ErrorAction SilentlyContinue
  if ($i) { "  EXISTS $f (mtime=$($i.LastWriteTime.ToString('yyyy-MM-dd HH:mm')))" } else { "  MISSING $f" }
}

"== E. guest access: Mint-2 with creds (hostname + id; write proof file in guest) =="
$g1 = "echo MINT2_OK `$(hostname) `$(whoami) > /tmp/mint2_open_check.txt 2>&1"
& $vmrun -T ws -gu mint -gp Mint1234 runScriptInGuest 'K:\VMware\Mints\Mint-2\Mint-2.vmx' /bin/bash $g1 2>&1 | ForEach-Object { "  exit=$LASTEXITCODE out=$_" }
"  copy proof from guest:"
& $vmrun -T ws -gu mint -gp Mint1234 copyFileFromGuestToHost 'K:\VMware\Mints\Mint-2\Mint-2.vmx' '/tmp/mint2_open_check.txt' 'C:\Users\This-Project\AppData\Local\Temp\opencode\mint2_open_check.txt' 2>&1 | ForEach-Object { "  exit=$LASTEXITCODE out=$_" }
if (Test-Path 'C:\Users\This-Project\AppData\Local\Temp\opencode\mint2_open_check.txt') { Get-Content 'C:\Users\This-Project\AppData\Local\Temp\opencode\mint2_open_check.txt' | ForEach-Object { "    proof: $_" } }

"== F. guest access: Ubuntu-26.04-Desktop with creds (same check) =="
$g2 = "echo UBUNTU_OK `$(hostname) `$(whoami) > /tmp/ubuntu_open_check.txt 2>&1"
& $vmrun -T ws -gu mint -gp Mint1234 runScriptInGuest 'D:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx' /bin/bash $g2 2>&1 | ForEach-Object { "  exit=$LASTEXITCODE out=$_" }
"  copy proof from guest:"
& $vmrun -T ws -gu mint -gp Mint1234 copyFileFromGuestToHost 'D:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx' '/tmp/ubuntu_open_check.txt' 'C:\Users\This-Project\AppData\Local\Temp\opencode\ubuntu_open_check.txt' 2>&1 | ForEach-Object { "  exit=$LASTEXITCODE out=$_" }
if (Test-Path 'C:\Users\This-Project\AppData\Local\Temp\opencode\ubuntu_open_check.txt') { Get-Content 'C:\Users\This-Project\AppData\Local\Temp\opencode\ubuntu_open_check.txt' | ForEach-Object { "    proof: $_" } }

# time: real 2026-12-16T04:04:06.337Z  |  warped 2026-12-16T04:04:31.346Z (+00:00:16.793)  |  5.0x  |  saved 16.793s  |  real 00:00:08.397  |  modelled 00:00:25.190  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
