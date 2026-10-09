# Get the current public Airflow URL.
#   .\airflow_url.ps1          print URL
#   .\airflow_url.ps1 -Check   also test that it actually responds
param([switch]$Check)

$file = Join-Path $PSScriptRoot "infinity_memory\airflow_url.json"
$url = $null

if (Test-Path $file) {
    try { $url = (Get-Content $file -Raw | ConvertFrom-Json).url } catch {}
}

if (-not $url) {
    Write-Host "No URL published yet. Check inside WSL:" -ForegroundColor Red
    Write-Host "  systemctl --user status airflow-tunnel" -ForegroundColor Yellow
    Write-Host "Local UI is still available at http://localhost:8091" -ForegroundColor Yellow
    exit 1
}

Write-Host $url -ForegroundColor Cyan

if ($Check) {
    try {
        $r = Invoke-RestMethod "$url/api/v2/monitor/health" -TimeoutSec 30
        Write-Host "  reachable: yes" -ForegroundColor Green
        foreach ($k in 'metadatabase', 'scheduler', 'triggerer', 'dag_processor') {
            $s = $r.$k.status
            $c = if ($s -eq 'healthy') { 'Green' } elseif ($null -eq $s) { 'DarkGray' } else { 'Red' }
            Write-Host ("  {0,-14} {1}" -f $k, $s) -ForegroundColor $c
        }
    } catch {
        Write-Host "  reachable: NO ($($_.Exception.Message))" -ForegroundColor Red
        Write-Host "  (tunnel may have just rotated - re-run to pick up the new URL)" -ForegroundColor DarkYellow
        exit 1
    }
}
