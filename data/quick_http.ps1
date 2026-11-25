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

# time: real 2026-11-25T08:34:06.165Z  |  warped 2026-11-25T08:34:51.280Z (+00:00:03.834)  |  5.0x  |  saved 3.834s  |  real 00:00:01.917  |  modelled 00:00:05.751  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
