# probe_401.ps1 — why do the portal->gateway routes answer 401 now?
$ErrorActionPreference = 'SilentlyContinue'

'=== 5 tries on the two routes ==='
foreach ($u in @('http://127.0.0.1/opencode-api/global/health', 'http://127.0.0.1/opencode-api/api/plugin')) {
    $line = '   ' + $u
    for ($i = 1; $i -le 5; $i++) {
        try {
            $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
            $line += '  ' + $r.StatusCode
        } catch {
            $x = ''
            if ($_.Exception.Response) { $x = [int]$_.Exception.Response.StatusCode }
            if (-not $x) { $x = 'ERR' }
            $line += '  ' + $x
        }
        Start-Sleep -Milliseconds 500
    }
    $line
}

'=== 401 body + headers ==='
try {
    $r = Invoke-WebRequest 'http://127.0.0.1/opencode-api/global/health' -UseBasicParsing -TimeoutSec 12
    '   HTTP ' + $r.StatusCode + '  body=' + $r.Content
} catch {
    $resp = $_.Exception.Response
    if ($resp) {
        '   HTTP ' + [int]$resp.StatusCode
        '   WWW-Authenticate: ' + $resp.Headers['WWW-Authenticate']
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream())
        $body = $sr.ReadToEnd()
        '   body: ' + $body.Substring(0, [math]::Min(400, $body.Length))
    } else { '   ' + $_.Exception.Message }
}

'=== gateway password file ==='
$pw = 'F:\ProgramData\whatisthis\opencode-gateway.pw'
if (Test-Path $pw) {
    $i = Get-Item $pw
    '   {0}  {1} B  mtime={2}' -f $i.FullName, $i.Length, $i.LastWriteTime
} else { '   missing: ' + $pw }

'=== gateway direct with the file password ==='
if (Test-Path $pw) {
    $sec = Get-Content $pw -Raw
    $sec = $sec.Trim()
    $pair = 'opencode:' + $sec
    $b64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($pair))
    try {
        $r = Invoke-WebRequest 'http://127.0.0.1:4096/api/plugin' -UseBasicParsing -TimeoutSec 12 -Headers @{ Authorization = 'Basic ' + $b64 }
        '   direct gateway HTTP ' + $r.StatusCode + ' len=' + $r.Content.Length
    } catch {
        $x = ''
        if ($_.Exception.Response) { $x = [int]$_.Exception.Response.StatusCode }
        if (-not $x) { $x = 'ERR' }
        '   direct gateway ' + $x
    }
}

'=== portal proxy config: how does it read the password? ==='
Select-String -LiteralPath 'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs' -Pattern 'opencode-gateway.pw|GATEWAY_PW|gatewayPw|OPENCODE_GATEWAY_PORT' |
    Select-Object -First 12 | ForEach-Object { '   {0}: {1}' -f $_.LineNumber, $_.Line.Trim() }

# time: real 2026-12-16T04:04:06.051Z  |  warped 2026-12-16T04:04:30.490Z (+00:00:16.223)  |  5.0x  |  saved 16.223s  |  real 00:00:08.111  |  modelled 00:00:24.334  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
