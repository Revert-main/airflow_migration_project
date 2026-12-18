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

# time: real 2026-12-16T04:04:05.125Z  |  warped 2026-12-16T04:04:27.712Z (+00:00:14.372)  |  5.0x  |  saved 14.372s  |  real 00:00:07.185  |  modelled 00:00:21.557  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
