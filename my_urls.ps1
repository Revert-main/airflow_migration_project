# Shows every public URL for this machine, and whether each one answers.
#   .\my_urls.ps1          print the list
#   .\my_urls.ps1 -Check   also test them
param([switch]$Check)

$mem = $PSScriptRoot
$rows = @()

# Chocolate server (port 80) via ngrok - the supervisor writes this file.
try {
    $j = Get-Content (Join-Path $mem 'infinity_memory\ngrok_url.json') -Raw | ConvertFrom-Json
    if ($j.url) { $rows += [pscustomobject]@{ Service = 'chocolate'; Url = $j.url } }
} catch { }

# Airflow via a cloudflared quick tunnel.
try {
    $a = Get-Content (Join-Path $mem 'infinity_memory\airflow_url.json') -Raw | ConvertFrom-Json
    if ($a.url) { $rows += [pscustomobject]@{ Service = 'airflow'; Url = $a.url } }
} catch { }

# Local-only endpoints.
$rows += [pscustomobject]@{ Service = 'airflow (local)'; Url = 'http://localhost:8091' }
$rows += [pscustomobject]@{ Service = 'chocolate (local)'; Url = 'http://127.0.0.1:80' }

$rows | Format-Table -AutoSize | Out-String | Write-Host

if (-not $Check) { exit 0 }

Write-Host ''
foreach ($r in $rows) {
    $target = if ($r.Service -like 'airflow*') { "$($r.Url)/api/v2/monitor/health" } else { $r.Url }
    try {
        $resp = Invoke-WebRequest $target -UseBasicParsing -TimeoutSec 30
        Write-Host ("  {0,-20} {1}" -f $r.Service, "OK (HTTP $($resp.StatusCode))") -ForegroundColor Green
    } catch {
        $code = try { [int]$_.Exception.Response.StatusCode } catch { 'no answer' }
        Write-Host ("  {0,-20} {1}" -f $r.Service, "unreachable ($code)") -ForegroundColor Yellow
    }
}
