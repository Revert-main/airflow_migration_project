# check18.ps1 - เปรียบเทียบ stability: 127.0.0.1 relay vs 192.168.1.71 direct
$ErrorActionPreference = 'SilentlyContinue'

foreach ($hostPort in @('127.0.0.1:8091','192.168.1.71:8091')) {
  "=== $hostPort (5 tries) ==="
  $ok = 0
  1..5 | ForEach-Object {
    try {
      $r = Invoke-WebRequest "http://$hostPort/api/v2/version" -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
      "  try $_ -> HTTP $($r.StatusCode)"; $ok++
    } catch { "  try $_ -> FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(60, $_.Exception.Message.Length)) }
    Start-Sleep -Milliseconds 300
  }
  "  success=$ok/5"
}

"=== portal /airflow-api proxy (uses 127.0.0.1:8091 inside) ==="
try { $r = Invoke-WebRequest 'http://127.0.0.1/airflow-api/api/v2/version' -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop; "  HTTP $($r.StatusCode) body=" + $r.Content.Substring(0,[Math]::Min(120,$r.Content.Length)) }
catch { "  FAIL: " + $_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)) }

"=== Airflow UI relay :80/airflow-ui ==="
try { $r = Invoke-WebRequest 'http://127.0.0.1/airflow-ui' -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop; "  HTTP $($r.StatusCode)" }
catch { "  FAIL: " + $_.Exception.Message.Substring(0,[Math]::Min(100,$_.Exception.Message.Length)) }

# time: real 2026-11-25T08:34:06.714Z  |  warped 2026-11-25T08:34:52.926Z (+00:00:04.930)  |  5.0x  |  saved 4.930s  |  real 00:00:02.466  |  modelled 00:00:07.396  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
