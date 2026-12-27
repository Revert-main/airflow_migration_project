# Keep code-server (port 8090) reachable through a Cloudflare quick tunnel.
# A quick tunnel gets a NEW random hostname on every restart, so the keeper
# republishes the current one to logs\cloudflared_url.txt each time it is up.
# Right after a tunnel is created, its hostname needs a minute or two to
# propagate in DNS, so failures during the settle window must NOT restart it.
$ErrorActionPreference = 'SilentlyContinue'

# $PSScriptRoot, not a literal: measured 2026-12-17 the hardcoded F:\ root pointed
# at a copy with no logs dir the user can write, so the keeper logged nowhere.
$dir       = $PSScriptRoot
$exe       = Join-Path $dir 'cloudflared.exe'
if (-not (Test-Path $exe)) {
    $installed = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
    if (Test-Path $installed) { $exe = $installed }
    else {
        $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
        if ($cmd) { $exe = $cmd.Source }
    }
}
$log       = Join-Path $dir 'logs\cloudflared_quick.log'
$keeperLog = Join-Path $dir 'logs\cloudflared_keeper.log'
$urlFile   = Join-Path $dir 'logs\cloudflared_url.txt'
$target    = 'http://localhost:8090'

$settleSeconds  = 300   # grace after a new URL before failures count
$maxBad         = 8     # consecutive failed probes after settle -> restart

function Log([string]$m) {
    Add-Content -Path $keeperLog -Value ("[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m)
}

function Stop-Tunnel {
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 5
}

function Test-Url([string]$u) {
    # $true when the tunnel forwards something (any HTTP answer), $false on
    # DNS failure / timeout / 530 (tunnel not connected yet).
    try {
        $null = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 20
        return $true
    } catch {
        if ($_.Exception.Response) {
            $code = [int]$_.Exception.Response.StatusCode
            if ($code -eq 530 -or $code -eq 502 -or $code -eq 504) { return $false }
            return $true   # 302 / 401 / 200 ... tunnel is forwarding
        }
        return $false
    }
}

while ($true) {
    Stop-Tunnel
    Remove-Item $log -Force -ErrorAction SilentlyContinue
    Log "starting cloudflared -> $target"
    $p = Start-Process -FilePath $exe -ArgumentList @('tunnel', '--url', $target, '--logfile', $log, '--loglevel', 'info') -WindowStyle Hidden -PassThru

    # Wait for the quick-tunnel URL to appear in the log.
    $url = $null
    $deadline = (Get-Date).AddSeconds(120)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 3
        if (Test-Path $log) {
            $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
            if ($m) { $url = [regex]::Match($m.Line, 'https://[a-z0-9-]+\.trycloudflare\.com').Value; break }
        }
        if ($p.HasExited) { break }
    }
    if (-not $url) {
        Log "no URL after wait, restarting"
        Stop-Tunnel
        continue
    }
    $url | Set-Content -Path $urlFile
    Log "up $url (settling up to ${settleSeconds}s before failures count)"

    $started = Get-Date
    $bad = 0
    $seenOk = $false
    while ($true) {
        Start-Sleep -Seconds 15
        if ($p.HasExited) { Log "cloudflared exited"; break }
        if (Test-Url $url) {
            if (-not $seenOk) { Log "reachable $url" }
            $seenOk = $true
            $bad = 0
            continue
        }
        $inSettle = ((Get-Date) - $started).TotalSeconds -lt $settleSeconds
        if ($inSettle) { continue }   # DNS still propagating: do not count
        $bad++
        Log "probe failed ($bad/$maxBad)"
        if ($bad -ge $maxBad) { Log "tunnel unhealthy, restarting"; break }
    }
}
