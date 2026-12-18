# check_ledger_tail.ps1 — show the newest entries in today's truth ledger.
$ErrorActionPreference = 'SilentlyContinue'

$f = 'E:\sara_memory\memory\log\2026-11-20.jsonl'
if (-not (Test-Path $f)) {
    'missing: ' + $f
    # fall back to wherever truth/index.cjs actually writes
    exit 0
}

$lines = Get-Content $f -Tail 6
foreach ($ln in $lines) {
    $o = $ln | ConvertFrom-Json
    $t = [string]$o.text
    if ($t.Length -gt 200) { $t = $t.Substring(0, 200) + '...' }
    '[' + $o.t + '] ' + $o.kind + '/' + $o.source + ' :: ' + $t
}

# time: real 2026-12-16T04:04:05.127Z  |  warped 2026-12-16T04:04:27.716Z (+00:00:14.373)  |  5.0x  |  saved 14.373s  |  real 00:00:07.187  |  modelled 00:00:21.560  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
