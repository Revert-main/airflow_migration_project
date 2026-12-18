# upgrade_opencode_cli.ps1 — put the v2 CLI on PATH (option 1 of the user's choice).
#
# Rollback, recorded before anything runs:
#     npm.cmd uninstall -g @opencode/cli
#     npm.cmd install -g opencode-ai@1.19.6
#
# Why: `opencode` on PATH resolves to the legacy opencode-ai 1.19.6 package while
# every live surface (gateway :4096, portal proxy, docs) is v2.
$ErrorActionPreference = 'Continue'

$npm = 'C:\Program Files\nodejs\npm.cmd'

Write-Output '=== npm prefix (where -g installs land) ==='
$prefix = & $npm config get prefix 2>&1
$prefix | Select-Object -First 2

Write-Output ''
Write-Output '=== before ==='
Get-ChildItem (Join-Path $prefix 'node_modules') -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'opencode' } | ForEach-Object {
        $pj = Join-Path $_.FullName 'package.json'
        if (Test-Path $pj) {
            $j = Get-Content $pj -Raw | ConvertFrom-Json
            '   {0}  {1}' -f $j.name, $j.version
        } else { '   ' + $_.Name + ' (no package.json)' }
    }

Write-Output ''
Write-Output '=== uninstall legacy opencode-ai ==='
& $npm uninstall -g opencode-ai 2>&1 | Select-Object -Last 6

Write-Output ''
Write-Output '=== install @opencode/cli@latest ==='
& $npm install -g '@opencode/cli@latest' 2>&1 | Select-Object -Last 8

Write-Output ''
Write-Output '=== after ==='
Get-ChildItem (Join-Path $prefix 'node_modules') -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'opencode' } | ForEach-Object {
        $pj = Join-Path $_.FullName 'package.json'
        if (Test-Path $pj) {
            $j = Get-Content $pj -Raw | ConvertFrom-Json
            '   {0}  {1}' -f $j.name, $j.version
        } else { '   ' + $_.Name + ' (no package.json)' }
    }

Write-Output ''
Write-Output '=== shims now ==='
foreach ($f in @('opencode.cmd', 'opencode.ps1', 'opencode2.cmd')) {
    $p = Join-Path $prefix $f
    '{0,-16} {1}' -f $f, (Test-Path $p)
}

Write-Output ''
Write-Output '=== version through the PATH shim ==='
$shim = Join-Path $prefix 'opencode.cmd'
if (Test-Path $shim) { & $shim --version 2>&1 | Select-Object -First 2 } else { 'no opencode.cmd' }

Write-Output ''
Write-Output '=== version of the binary start-gateways.ps1 points at ==='
$g = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
if (Test-Path $g) { & $g --version 2>&1 | Select-Object -First 2 } else { 'gateway binary missing' }

# time: real 2026-12-16T04:04:06.461Z  |  warped 2026-12-16T04:04:31.720Z (+00:00:17.043)  |  5.0x  |  saved 17.043s  |  real 00:00:08.521  |  modelled 00:00:25.564  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
