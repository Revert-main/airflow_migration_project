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

# time: real 2026-12-16T04:04:06.022Z  |  warped 2026-12-16T04:04:30.404Z (+00:00:16.166)  |  5.0x  |  saved 16.166s  |  real 00:00:08.082  |  modelled 00:00:24.248  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
