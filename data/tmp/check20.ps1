# check20.ps1 - debug page content + Ubuntu guest proof
$ErrorActionPreference = 'SilentlyContinue'

"=== A. GET /airflow_toolkit raw ==="
try {
  $r = Invoke-WebRequest 'http://127.0.0.1/airflow_toolkit' -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
  "  HTTP $($r.StatusCode) bytes=" + $r.RawContentLength
  $c = [string]$r.Content
  "  has href='/vmmint'=" + $c.Contains('href="/vmmint"') + "  has 127.0.0.1/vmmint=" + $c.Contains('http://127.0.0.1/vmmint') + "  has location.origin=" + $c.Contains('location.origin')
  $m = [regex]::Match($c, '.{0,60}pbUrl.{0,100}')
  if ($m.Success) { "  pbUrl ctx: " + $m.Value }
} catch { "  FAIL: " + $_.Exception.Message.Substring(0,[Math]::Min(120,$_.Exception.Message.Length)) }

"=== B. Ubuntu guest proof via file copy ==="
$vmrun='C:\Program Files\VMware\VMware Workstation\vmrun.exe'
$vmx='D:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx'
$dst='C:\Users\This-Project\AppData\Local\Temp\opencode\ubuntu_final_proof.txt'
Remove-Item $dst -ErrorAction SilentlyContinue
& $vmrun -T ws -gu mint -gp Mint1234 runScriptInGuest $vmx /bin/bash 'echo FINAL_UBUNTU_OK $(hostname) > /tmp/ubuntu_final_proof.txt' 2>&1 | ForEach-Object { "  runScript: " + $_.TrimEnd() + " exit=$LASTEXITCODE" }
& $vmrun -T ws -gu mint -gp Mint1234 copyFileFromGuestToHost $vmx '/tmp/ubuntu_final_proof.txt' $dst 2>&1 | ForEach-Object { "  copy: " + $_.TrimEnd() + " exit=$LASTEXITCODE" }
if (Test-Path $dst) { Get-Content $dst | ForEach-Object { "  proof: $_" } } else { "  proof file missing" }

# time: real 2026-12-16T04:04:06.347Z  |  warped 2026-12-16T04:04:31.377Z (+00:00:16.814)  |  5.0x  |  saved 16.814s  |  real 00:00:08.407  |  modelled 00:00:25.221  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
