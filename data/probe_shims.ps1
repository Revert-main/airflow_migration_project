# probe_shims.ps1 — which opencode CLI is the user's, and what version each is.
$ErrorActionPreference = 'SilentlyContinue'

Write-Output '=== shims in both npm prefixes ==='
foreach ($d in @('C:\Users\This-Project\AppData\Roaming\npm', 'F:\Users\User\AppData\Roaming\npm')) {
    $cmd = Test-Path (Join-Path $d 'opencode.cmd')
    $ps1 = Test-Path (Join-Path $d 'opencode.ps1')
    $exe = Test-Path (Join-Path $d 'opencode.exe')
    '{0}  cmd={1} ps1={2} exe={3}' -f $d, $cmd, $ps1, $exe
}

Write-Output ''
Write-Output '=== version: shim on PATH (This-Project prefix) ==='
$v1 = & 'C:\Users\This-Project\AppData\Roaming\npm\opencode.cmd' --version 2>&1
$v1 | Select-Object -First 2

Write-Output '=== version: F: @opencode/cli binary (the gateway) ==='
$v2 = & 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe' --version 2>&1
$v2 | Select-Object -First 2

Write-Output ''
Write-Output '=== gk-hooks local plugin ==='
$gk = 'C:\Users\This-Project\.config\opencode\plugins\gk-hooks'
if (Test-Path $gk) {
    Get-ChildItem $gk -Recurse | Select-Object -First 12 FullName, Length |
        Format-Table -AutoSize | Out-String -Width 170
    $pkg = Join-Path $gk 'package.json'
    if (Test-Path $pkg) { '--- package.json ---'; Get-Content $pkg -Raw }
} else { 'gk-hooks folder missing' }

Write-Output ''
Write-Output '=== opencode gateway on 4096: still the F: binary? ==='
$l = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($l) {
    $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
    'pid=' + $pr.ProcessId + '  started=' + $pr.CreationDate
    'cl =' + $pr.CommandLine
} else { '4096 NOT listening' }

Write-Output ''
Write-Output '=== scheduled tasks mentioning serve/guard ==='
Get-ScheduledTask | Where-Object { ($_.TaskName + $_.TaskPath) -match 'serve|guard|choco|sara' } |
    ForEach-Object { '{0}{1}  {2}' -f $_.TaskPath, $_.TaskName, $_.State }

# time: real 2026-12-16T04:04:06.067Z  |  warped 2026-12-16T04:04:30.538Z (+00:00:16.256)  |  5.0x  |  saved 16.256s  |  real 00:00:08.127  |  modelled 00:00:24.383  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
