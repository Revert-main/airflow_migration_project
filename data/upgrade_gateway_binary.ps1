# upgrade_gateway_binary.ps1 — bring the F: npm tree (what start-gateways.ps1 and
# opencode_serve_guard.ps1 point at) from 2.3.0 to 2.3.2, matching the PATH shim.
$ErrorActionPreference = 'Continue'

$npm = 'C:\Program Files\nodejs\npm.cmd'
$fprefix = 'F:\Users\User\AppData\Roaming\npm'

Write-Output '=== F: tree before ==='
$fpkg = Join-Path $fprefix 'node_modules\@opencode\cli\package.json'
if (Test-Path $fpkg) {
    $j = Get-Content $fpkg -Raw | ConvertFrom-Json
    '{0} {1}' -f $j.name, $j.version
} else { 'missing: ' + $fpkg }

Write-Output ''
Write-Output '=== installing @opencode/cli@latest into the F: prefix ==='
& $npm install -g --prefix $fprefix '@opencode/cli@latest' 2>&1 |
    Where-Object { $_ -notmatch 'npm warn' } | Select-Object -Last 6

Write-Output ''
Write-Output '=== F: tree after ==='
if (Test-Path $fpkg) {
    $j = Get-Content $fpkg -Raw | ConvertFrom-Json
    '{0} {1}' -f $j.name, $j.version
} else { 'still missing: ' + $fpkg }

Write-Output ''
Write-Output '=== both binaries ==='
foreach ($b in @(
        'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe',
        'C:\Users\This-Project\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
    )) {
    if (Test-Path $b) {
        $v = (& $b --version 2>&1 | Select-Object -First 1)
        '{0,-6} {1}' -f $v, $b
    } else {
        'MISSING  ' + $b
    }
}

Write-Output ''
Write-Output '=== F: npm prefix shims ==='
foreach ($f in @('opencode.cmd', 'opencode.ps1')) {
    $p = Join-Path $fprefix $f
    '{0,-16} {1}' -f $f, (Test-Path $p)
}

# time: real 2026-12-16T04:04:06.460Z  |  warped 2026-12-16T04:04:31.717Z (+00:00:17.041)  |  5.0x  |  saved 17.041s  |  real 00:00:08.520  |  modelled 00:00:25.561  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
