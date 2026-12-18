# ngrok_live.ps1 — what tunnel is actually up, and which live files carry an old URL?
$ErrorActionPreference = 'SilentlyContinue'

'=== ngrok inspector: live tunnels ==='
try {
    $r = Invoke-WebRequest 'http://127.0.0.1:4040/api/tunnels' -UseBasicParsing -TimeoutSec 10
    $j = $r.Content | ConvertFrom-Json
    '   tunnels=' + @($j.tunnels).Count
    foreach ($t in $j.tunnels) {
        '   {0}  {1}  -> {2}' -f $t.name, $t.public_url, $t.config.addr
    }
} catch { '   inspector failed: ' + $_.Exception.Message }

'=== ngrok_url.json (what the portal believes) ==='
Get-Content 'F:\Users\User\airflow_migration_project\infinity_memory\ngrok_url.json' -Raw

'=== live files still carrying an old *.ngrok-free.dev URL ==='
$live = @(
    'F:\Users\User\airflow_migration_project\ngrok_tunnel.py',
    'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs',
    'F:\Users\User\airflow_migration_project\chocolate_server\mint\index.cjs',
    'F:\Users\User\airflow_migration_project\sara_infinity.py',
    'F:\Users\User\airflow_migration_project\RUNBOOK.md',
    'F:\Users\User\airflow_migration_project\AI_SESSION_STATE.json'
)
foreach ($f in $live) {
    if (Test-Path $f) {
        $hits = Select-String -LiteralPath $f -Pattern 'ngrok-free\.dev' -AllMatches
        if ($hits) {
            '   ' + (Split-Path $f -Leaf) + ':'
            foreach ($h in $hits) {
                $m = [regex]::Match($h.Line, 'https?://[A-Za-z0-9.\-]+')
                if ($m.Success) { '      line {0}: {1}' -f $h.LineNumber, $m.Value }
            }
        } else { '   ' + (Split-Path $f -Leaf) + ': (no ngrok URL)' }
    } else { '   missing: ' + $f }
}

'=== ngrok_tunnel.py: how it picks the URL ==='
$nt = 'F:\Users\User\airflow_migration_project\ngrok_tunnel.py'
if (Test-Path $nt) {
    Select-String -LiteralPath $nt -Pattern 'ngrok_url|fallback|FALLBACK|authtoken|url' |
        Select-Object -First 15 | ForEach-Object { '   {0}: {1}' -f $_.LineNumber, $_.Line.Trim() }
}

# time: real 2026-12-16T04:04:06.008Z  |  warped 2026-12-16T04:04:30.362Z (+00:00:16.138)  |  5.0x  |  saved 16.138s  |  real 00:00:08.068  |  modelled 00:00:24.206  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
