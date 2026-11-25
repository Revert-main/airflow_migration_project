param([switch]$Once)
$ErrorActionPreference = 'SilentlyContinue'
$Project   = 'F:\Users\User\airflow_migration_project'
$Bin       = Join-Path $Project 'bin\cloudflared.exe'
$LogDir    = Join-Path $Project 'logs'
$ErrLog    = Join-Path $LogDir 'cloudflared.err.log'
$OutLog    = Join-Path $LogDir 'cloudflared.out.log'
$Endpoints = Join-Path $Project 'infinity_memory\public_endpoints.json'
$Ledger    = Join-Path $Project 'infinity_memory\cloudflared_ledger.jsonl'
$Target    = 'http://127.0.0.1:8096'
$TempLog   = Join-Path $env:TEMP 'cf_stderr.log'

function Get-Url {
    foreach ($f in @($ErrLog, $TempLog)) {
        if (Test-Path -LiteralPath $f) {
            $m = Select-String -LiteralPath $f -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches | Select-Object -Last 1
            if ($m -and $m.Matches.Count) { return $m.Matches[$m.Matches.Count - 1].Value }
        }
    }
    return $null
}
function Write-Ledger($event, $ok, $detail) {
    $epoch = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $utc   = [DateTime]::UtcNow.ToString('yyyy-MM-dd HH:mm:ss')
    $obj   = [ordered]@{ ts = [ordered]@{ utc = $utc; epoch = $epoch }; bridge = 'cloudflared'; event = $event; ok = $ok; detail = $detail }
    Add-Content -LiteralPath $Ledger -Value ($obj | ConvertTo-Json -Compress -Depth 5)
}

function Write-Aliases($url, $utc, $epoch) {
    # Keep the older endpoint filenames useful instead of leaving them pointing
    # at the quota-blocked ngrok domain. One source of truth: this keeper.
    $mem = Join-Path $Project 'infinity_memory'
    $ts  = [ordered]@{ utc = $utc; epoch = $epoch }
    $old = 'alias of public_endpoints.json - ngrok is quota-blocked (ERR_NGROK_725)'
    $a = [ordered]@{ provider='cloudflared'; web=$url; ts=$ts; ftp=@{}; note=$old }
    $a | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $mem 'ngrok_endpoints.json') -Encoding UTF8
    $b = [ordered]@{ url=$url; urls=@($url); ts=$ts; note=$old }
    $b | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $mem 'ngrok_url.json') -Encoding UTF8
    $c = [ordered]@{ url=$url; source='cloudflared'; ts=$utc; note='alias of public_endpoints.json - ephemeral, changes on tunnel restart' }
    $c | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $mem 'airflow_url.json') -Encoding UTF8
}

if (-not (Test-Path -LiteralPath $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
while ($true) {
    $p = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cloudflared.exe' -and $_.CommandLine -match 'trycloudflare|--url' })
    if ($p.Count -eq 0) {
        # QUIC/UDP to the Cloudflare edge flaps on this Samsung WiFi link
        # (measured 2026-11-22: "no recent network activity", 502/530 from the
        # public URL). Force HTTP/2 over TCP on future tunnel starts. Do NOT
        # restart a live tunnel just to apply this: a quick tunnel's URL is
        # random and the current one is already published in the memory ledger.
        # IPv6 to the Cloudflare edge is unreachable on this Samsung WiFi link
        # (measured 2026-11-23: connectex "unreachable network" on 2606:4700::),
        # while IPv4 :7844 connects. Force IPv4; `auto` kept picking dead AAAA.
        Start-Process -FilePath $Bin -ArgumentList @('tunnel', '--url', $Target, '--protocol', 'http2', '--edge-ip-version', '4') `
            -RedirectStandardError $ErrLog -RedirectStandardOutput $OutLog -WindowStyle Hidden
        Write-Ledger 'START' $true "launched cloudflared -> $Target"
        Start-Sleep -Seconds 12
    }
    $url = Get-Url
    if ($url) {
        $epoch = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
        $utc   = [DateTime]::UtcNow.ToString('yyyy-MM-dd HH:mm:ss')
        $payload = [ordered]@{
            provider = 'cloudflared'; web = $url; target = $Target
            note = 'quick tunnel URL is random and changes on restart; read logs/cloudflared.err.log'
            ts = [ordered]@{ utc = $utc; epoch = $epoch }
        }
        $payload | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Endpoints -Encoding UTF8
        Write-Aliases $url $utc $epoch
        Write-Ledger 'URL' $true $url
    }
    if ($Once) { break }
    Start-Sleep -Seconds 20
}
