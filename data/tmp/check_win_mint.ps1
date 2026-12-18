# check_win_mint.ps1 - ตรวจสถานะ Windows services, vmmint API, vmrun, Mints
$ErrorActionPreference = 'SilentlyContinue'
function P($label) { Write-Host ("=== {0} ===" -f $label) -ForegroundColor Cyan }
function Show($s, [int]$n=300) { if ($null -eq $s) { Write-Host ('  (null)') } elseif ($s.Length -gt $n) { Write-Host ('  ' + $s.Substring(0, $n) + '...[len ' + $s.Length + ']') } else { Write-Host ('  ' + $s) } }

P "1. WHATISTHIS WIN 8778"
"service check: Get-Process node containing '8778'"
Get-Process -Name node -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_.CommandLine -and $_.CommandLine.Contains('8778')) {
    "  PID $($_.Id) started $($_.StartTime.ToString('yyyy-MM-dd HH:mm')) :: $(($_.CommandLine -split ' 8778')[0].Substring(0,[Math]::Min(80,$_.CommandLine.Length)))"
  }
}
try {
  $r = Invoke-WebRequest 'http://127.0.0.1:8778/whatisthis' -UseBasicParsing -TimeoutSec 5 -PassThru -ErrorAction Stop
  "GET http://127.0.0.1:8778/whatisthis -> HTTP $($r.StatusCode) bytes=$($r.RawContentLength)"
} catch { "GET 8778/whatisthis FAIL: $($_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)))" }

P "2. VMMINT API 8091"
try {
  $r = Invoke-WebRequest 'http://127.0.0.1:8091/api/vmmint/status' -UseBasicParsing -TimeoutSec 6 -PassThru -ErrorAction Stop
  "GET /api/vmmint/status -> HTTP $($r.StatusCode)"; Show($r.Content, 300)
} catch { "FAIL: $($_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)))" }
try {
  $r = Invoke-WebRequest 'http://127.0.0.1:8091/api/vmmint/jobs' -UseBasicParsing -TimeoutSec 6 -PassThru -ErrorAction Stop
  "GET /api/vmmint/jobs -> HTTP $($r.StatusCode)"; Show($r.Content, 400)
} catch { "FAIL: $($_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)))" }

P "3. VMMINT code in server.cjs"
$t = Get-Content -Raw 'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs'
$t | Select-String -Pattern 'vmmint' | Select-Object -First 20 | ForEach-Object {
  "  L$($_.LineNumber): $($_.Line.TrimEnd().Substring(0,[Math]::Min(150,$_.Line.Length)))"
}

P "4. Dispatcher Windows proof (summary says C:\job_dispatch_proof.txt)"
$proof = 'C:\job_dispatch_proof.txt'
"exists=$(Test-Path $proof)"
if (Test-Path $proof) {
  "mtime=$(Get-Item $proof -ErrorAction SilentlyContinue).LastWriteTime.ToString('yyyy-MM-dd HH:mm')"
  Get-Content $proof -TotalCount 20 | ForEach-Object { "  $_" }
}

P "5. vmrun + Mint VMs"
$vmrun = 'C:\Program Files (x86)\VMware\VMware Workstation\vmrun.exe'
"vmrun exists=$(Test-Path $vmrun)"
if (Test-Path $vmrun) {
  Write-Host '  vmrun version:'; & $vmrun -T ws version 2>$null | Select-Object -First 2 | ForEach-Object { "    $_" }
  Write-Host '  vmrun list:'; $vms = & $vmrun list 2>$null; $vms | ForEach-Object { "    $_" }
  if (-not ($vms -and $vms.Count)) { "    (none)" }
}
"K:\VMware\Mints:"
Get-ChildItem 'K:\VMware\Mints' -Directory -ErrorAction SilentlyContinue | ForEach-Object { "  $($_.FullName) [free $([math]::Round(($_.PSDrive.Free/1GB),1))GB]" }
Get-ChildItem 'K:\VMware\Mints\Mint-2' -File -ErrorAction SilentlyContinue | ForEach-Object { "    $($_.Name) size=$($_.Length)" }
"D:\VMware\VMs:"
Get-ChildItem 'D:\VMware\VMs' -Directory -ErrorAction SilentlyContinue | ForEach-Object { "  $($_.FullName)" }

# time: real 2026-12-16T04:04:06.362Z  |  warped 2026-12-16T04:04:31.421Z (+00:00:16.844)  |  5.0x  |  saved 16.844s  |  real 00:00:08.422  |  modelled 00:00:25.266  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
