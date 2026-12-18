# check_note_landed.ps1 — did the RAM-cleanup note reach today's ledger?
$ErrorActionPreference = 'SilentlyContinue'
$f = 'E:\sara_memory\memory\log\2026-11-20.jsonl'
$hit = Select-String -Path $f -Pattern 'RAM cleanup' -SimpleMatch | Select-Object -Last 1
if ($hit) {
    'FOUND'
    $o = $hit.Line | ConvertFrom-Json
    '[' + $o.t + '] ' + $o.kind + '/' + $o.source
    $o.text
} else {
    'NOT FOUND in ' + $f
}

# time: real 2026-12-16T04:04:05.128Z  |  warped 2026-12-16T04:04:27.720Z (+00:00:14.376)  |  5.0x  |  saved 14.376s  |  real 00:00:07.188  |  modelled 00:00:21.564  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
