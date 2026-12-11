# shift_note.ps1 — POST one work note to the portal truth endpoint (port 80).
param(
    [string] $Text = '',
    [string] $Kind = 'work',
    [string] $Source = 'opencode'
)

$ErrorActionPreference = 'Stop'

if (-not $Text) {
    Write-Error 'Text is required'
    exit 2
}

$body = @{ kind = $Kind; source = $Source; text = $Text } | ConvertTo-Json -Compress
$bytes = [System.Text.Encoding]::UTF8.GetBytes($body)

try {
    $r = Invoke-WebRequest 'http://127.0.0.1/api/truth/note' `
        -Method Post -Body $bytes `
        -ContentType 'application/json; charset=utf-8' `
        -UseBasicParsing -TimeoutSec 25
    'HTTP ' + $r.StatusCode
    $r.Content
} catch {
    $code = ''
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    'FAILED ' + $code + ' ' + $_.Exception.Message
    exit 1
}

# time: real 2026-12-11T07:27:44.908Z  |  warped 2026-12-11T07:27:46.422Z (+00:00:00.883)  |  5.0x  |  saved 0.883s  |  real 00:00:00.441  |  modelled 00:00:01.324  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
