# probe_npm_opencode.ps1 — what package backs each opencode shim, and npm health.
$ErrorActionPreference = 'SilentlyContinue'

foreach ($d in @('C:\Users\This-Project\AppData\Roaming\npm\node_modules', 'F:\Users\User\AppData\Roaming\npm\node_modules')) {
    Write-Output ('--- ' + $d)
    Get-ChildItem $d -Directory | Where-Object { $_.Name -match 'opencode' } | ForEach-Object {
        $pj = Join-Path $_.FullName 'package.json'
        if (Test-Path $pj) {
            $j = Get-Content $pj -Raw | ConvertFrom-Json
            '   {0}  version={1}' -f $j.name, $j.version
        } else {
            '   ' + $_.Name + '  (no package.json)'
        }
    }
}

Write-Output ''
Write-Output '=== what the PATH shim runs ==='
$shim = 'C:\Users\This-Project\AppData\Roaming\npm\opencode.cmd'
if (Test-Path $shim) { Get-Content $shim -Raw } else { 'no opencode.cmd' }

Write-Output ''
Write-Output '=== npm.cmd present? ==='
$npm = 'C:\Program Files\nodejs\npm.cmd'
'npm.cmd exists = ' + (Test-Path $npm)
if (Test-Path $npm) { & $npm --version 2>&1 | Select-Object -First 1 }

Write-Output ''
Write-Output '=== latest @opencode/cli on the registry ==='
if (Test-Path $npm) {
    & $npm view '@opencode/cli' version 2>&1 | Select-Object -First 3
}

# time: real 2026-11-25T08:34:06.076Z  |  warped 2026-11-25T08:34:51.012Z (+00:00:03.655)  |  5.0x  |  saved 3.655s  |  real 00:00:01.828  |  modelled 00:00:05.483  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
