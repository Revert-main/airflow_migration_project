# Reminder dialog fired by Scheduled Task `whatisthis-page-update-reminder`.
# Owner-facing UI text is Thai on purpose (same convention as server.cjs replies).
param(
    [Parameter()][string]$Page    = 'pages/whoisthis.html',
    [Parameter()][string]$StartAt = '2026-11-17 09:00',
    [Parameter()][switch]$Test
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

$prefix = ''
if ($Test) { $prefix = "[TEST] reminder system check - the real one fires at start date`n`n" }

$text = $prefix + @"
📋 Page update reminder

page to update : $Page
start date     : $StartAt (machine local time, UTC+7)
mode           : basic mode (default)

Rules:
- work beyond basic mode -> note it in the knowledge base
- whole page updated     -> notify the owner immediately
"@

[System.Windows.Forms.MessageBox]::Show($text, 'WhoisThis - page update reminder', 'OK', 'Information') | Out-Null

# time: real 2026-12-11T07:27:44.833Z  |  warped 2026-12-11T07:27:46.196Z (+00:00:00.732)  |  5.0x  |  saved 0.732s  |  real 00:00:00.366  |  modelled 00:00:01.098  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
