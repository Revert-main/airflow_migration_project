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

# time: real 2026-11-25T08:34:05.064Z  |  warped 2026-11-25T08:34:47.977Z (+00:00:01.631)  |  5.0x  |  saved 1.631s  |  real 00:00:00.816  |  modelled 00:00:02.448  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
