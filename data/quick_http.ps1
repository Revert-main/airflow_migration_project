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

# time: real 2026-12-26T13:03:20.347Z  |  warped 2026-12-26T13:03:21.323Z (+00:00:00.796)  |  5.0x  |  saved 0.796s  |  real 00:00:00.399  |  modelled 00:00:01.196  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
