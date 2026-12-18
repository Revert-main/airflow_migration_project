# check4.ps1 - ตรวจ scheduled task whatisthis + โครงสร้าง F:\Program Files\whatisthis + ผู้ควบคุมงานที่หาย
$ErrorActionPreference = 'SilentlyContinue'
function P($label) { Write-Host ("=== {0} ===" -f $label) -ForegroundColor Cyan }

P "1. schtasks - query 'whatisthis'"
& 'C:\Windows\System32\schtasks.exe' /Query /TN 'whatisthis' /V /FO LIST 2>$null | ForEach-Object { "  " + $_.TrimEnd() }
"  exit=" + $LASTEXITCODE

P "2. All tasks with 'whatisthis' in name (all users)"
$st = 'whatisthis'
& 'C:\Windows\System32\schtasks.exe' /Query /FO LIST /V 2>$null | ForEach-Object { if ($_ -imatch $st) { "  " + $_.TrimEnd().Substring(0,[Math]::Min(140,$_.TrimEnd().Length)) } }

P "3. node processes related to whatisthis/8778 (all ports)"
Get-Process -Name node -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_.Path -and ($_.Path -match 'whatisthis' -or $_.Path -match 'F:\\Users\\User')) {
    "  PID $($_.Id) started=$($_.StartTime.ToString('yyyy-MM-dd HH:mm')) $($_.Path)"
    $c = $_.CommandLine
    if ($c) { "      " + $c.Substring(0,[Math]::Min(130,$c.Length)) }
  }
}

P "4. F:\Program Files\whatisthis layout"
Get-ChildItem -Path 'F:\Program Files\whatisthis' -ErrorAction SilentlyContinue | ForEach-Object {
  "  " + $_.Name + "  ($($_.LastWriteTime.ToString('yyyy-MM-dd HH:mm')))"
  if ($_.PSIsContainer -and $_.Name -eq 'app') {
    Get-ChildItem -Path $_.FullName -Depth 2 -ErrorAction SilentlyContinue | Select-Object -First 8 | ForEach-Object { "      " + $_.Name + "  ($($_.Length))" }
  }
}

P "5. service.log tail (F:\ProgramData\whatisthis\logs\service.log)"
$sl = 'F:\ProgramData\whatisthis\logs\service.log'
if (Test-Path $sl) { Get-Content $sl -Tail 25 -ErrorAction SilentlyContinue | ForEach-Object { "  " + $_.TrimEnd() } } else { "  (no service.log)" }

# time: real 2026-12-16T04:04:06.351Z  |  warped 2026-12-16T04:04:31.390Z (+00:00:16.823)  |  5.0x  |  saved 16.823s  |  real 00:00:08.411  |  modelled 00:00:25.234  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
