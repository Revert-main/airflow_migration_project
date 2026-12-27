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

# time: real 2026-12-26T13:03:20.174Z  |  warped 2026-12-26T13:03:20.804Z (+00:00:00.451)  |  5.0x  |  saved 0.451s  |  real 00:00:00.226  |  modelled 00:00:00.677  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
