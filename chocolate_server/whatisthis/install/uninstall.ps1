# whatisthis — uninstall
$ErrorActionPreference = 'Continue'

$Name = 'whatisthis'
$InstallDir = Join-Path $env:ProgramFiles $Name
$DataDir = Join-Path $env:ProgramData $Name

$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host 'ต้องใช้สิทธิ์ผู้ดูแลระบบ กำลังเปิดใหม่ให้อัตโนมัติ...' -ForegroundColor Yellow
    Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $MyInvocation.MyCommand.Path), '-KeepData'
    )
    exit 0
}

$keepData = $args -contains '-KeepData'
Write-Host ''
Write-Host '=== ถอนการติดตั้ง whatisthis ===' -ForegroundColor Cyan

$task = Get-ScheduledTask -TaskName $Name -ErrorAction SilentlyContinue
if ($task) {
    Write-Host '  หยุด scheduled task...' -ForegroundColor Gray
    Stop-ScheduledTask -TaskName $Name -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $Name -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host '  ลบ scheduled task แล้ว' -ForegroundColor Gray
}

$svc = Get-Service -Name $Name -ErrorAction SilentlyContinue
if ($svc) {
    Write-Host '  หยุด service...' -ForegroundColor Gray
    Stop-Service -Name $Name -Force -ErrorAction SilentlyContinue
    sc.exe delete $Name | Out-Null
    Start-Sleep -Seconds 2
    Write-Host '  ลบ service แล้ว' -ForegroundColor Gray
} else {
    Write-Host '  ไม่พบ service' -ForegroundColor Gray
}

if (Test-Path $InstallDir) {
    Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host ('  ลบ ' + $InstallDir) -ForegroundColor Gray
}

if ($keepData) {
    Write-Host ('  เก็บข้อมูลไว้ที่ ' + $DataDir) -ForegroundColor Yellow
} elseif (Test-Path $DataDir) {
    Remove-Item $DataDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host ('  ลบ ' + $DataDir) -ForegroundColor Gray
}

Write-Host ''
Write-Host 'ถอนการติดตั้งเรียบร้อย' -ForegroundColor Green
Write-Host ''

# time: real 2026-12-16T04:04:03.248Z  |  warped 2026-12-16T04:04:22.079Z (+00:00:10.615)  |  5.0x  |  saved 10.615s  |  real 00:00:05.308  |  modelled 00:00:15.923  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
