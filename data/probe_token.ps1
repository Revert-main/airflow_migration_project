$ErrorActionPreference = 'SilentlyContinue'
# token comes from the env or ../.secrets.local.json (gitignored), never from source
$secFile = Join-Path $PSScriptRoot '..\.secrets.local.json'
$apiToken = $env:SARA_API_TOKEN
if (-not $apiToken -and (Test-Path $secFile)) {
  $apiToken = ((Get-Content $secFile -Raw | ConvertFrom-Json).apiToken)
}
function Probe($path, $method, $body) {
  try {
    if ($method -eq 'POST') {
      $r = Invoke-WebRequest -Uri ('http://127.0.0.1' + $path) -Method POST -ContentType 'application/json' -Body $body -UseBasicParsing -TimeoutSec 8
    } else {
      $r = Invoke-WebRequest -Uri ('http://127.0.0.1' + $path) -UseBasicParsing -TimeoutSec 8
    }
    $bodyStr = ''
    if ($r.Content) { $bodyStr = [System.Text.Encoding]::UTF8.GetString($r.Content) }
    if ($bodyStr.Length -gt 220) { $bodyStr = $bodyStr.Substring(0, 220) }
    Write-Host ('OK ' + $method + ' ' + $path + ' => ' + $r.StatusCode + ' ' + $bodyStr)
  } catch {
    $st = ''
    if ($_.Exception.Response) { $st = [int]$_.Exception.Response.StatusCode }
    Write-Host ('ERR ' + $method + ' ' + $path + ' status=' + $st + ' ' + $_.Exception.Message)
  }
}
Probe '/create-token' 'GET' $null
Probe '/token/list' 'GET' $null
Probe '/token/new' 'POST' '{"name":"probe-real"}'
Probe ('/token/check?t=' + $apiToken) 'GET' $null
Probe '/hub' 'GET' $null
Probe '/tools' 'GET' $null

# time: real 2026-12-16T04:04:06.070Z  |  warped 2026-12-16T04:04:30.547Z (+00:00:16.261)  |  5.0x  |  saved 16.261s  |  real 00:00:08.130  |  modelled 00:00:24.391  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
