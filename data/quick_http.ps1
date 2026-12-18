param([string]$Url)
$ErrorActionPreference = 'SilentlyContinue'
try {
    $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 12
    $body = ''
    if ($r.Content) { $body = $r.Content }
    $snippet = $body
    if ($body.Length -gt 1200) { $snippet = $body.Substring(0,1200) }
    Write-Output ('HTTP ' + $r.StatusCode)
    Write-Output ('LEN ' + $body.Length)
    Write-Output $snippet
} catch {
    $code = 'ERR'
    $resp = $_.Exception.Response
    if ($resp -and $resp.StatusCode) { $code = [int]$resp.StatusCode }
    Write-Output ('HTTP ' + $code)
    Write-Output ('MSG ' + $_.Exception.Message)
}

# time: real 2026-12-16T04:04:06.081Z  |  warped 2026-12-16T04:04:30.578Z (+00:00:16.282)  |  5.0x  |  saved 16.282s  |  real 00:00:08.141  |  modelled 00:00:24.423  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
