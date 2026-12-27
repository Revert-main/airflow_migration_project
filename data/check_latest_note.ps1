# check_latest_note.ps1 — print only the newest truth-note entries.
$ErrorActionPreference = 'SilentlyContinue'
try {
    $r = Invoke-WebRequest 'http://127.0.0.1/api/truth/note' -UseBasicParsing -TimeoutSec 20
    $j = $r.Content | ConvertFrom-Json
    $notes = @($j.notes)
    if (-not $notes) { $notes = @($j) }
    'total=' + $notes.Count
    $notes | Select-Object -Last 3 | ForEach-Object {
        $t = $_.text
        if ($t.Length -gt 220) { $t = $t.Substring(0, 220) + '...' }
        '[' + $_.t + '] kind=' + $_.kind + ' source=' + $_.source + ' :: ' + $t
    }
} catch {
    'FAILED ' + $_.Exception.Message
}

# time: real 2026-12-26T13:03:20.173Z  |  warped 2026-12-26T13:03:20.802Z (+00:00:00.450)  |  5.0x  |  saved 0.450s  |  real 00:00:00.225  |  modelled 00:00:00.675  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
