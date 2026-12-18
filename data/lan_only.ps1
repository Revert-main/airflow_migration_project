# lan_only.ps1 - switch the public tunnel on or off, in one command.
#
#   .\data\lan_only.ps1            -> status
#   .\data\lan_only.ps1 -On        -> the tunnel stays closed
#   .\data\lan_only.ps1 -Off       -> the tunnel may open again
#
# The tunnel is opened by ngrok_tunnel.py, which reads infinity_memory\lan_only
# (or SARA_LAN_ONLY) every time it starts. Turning the mode off means removing
# the flag and restarting the keeper; turning it on means writing the flag,
# killing the tunnel and restarting the keeper.

param(
    [switch]$On,
    [switch]$Off,
    [switch]$Status
)

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$mem = Join-Path $root 'infinity_memory'
$flag = Join-Path $mem 'lan_only'
$keeper = Join-Path $root 'ngrok_tunnel.py'
$python = Join-Path $root '.venv\Scripts\python.exe'

function Get-Mode {
    if (Test-Path $flag) { return 'LAN only (tunnel closed)' }
    if ([Environment]::GetEnvironmentVariable('SARA_LAN_ONLY', 'User')) { return 'LAN only (tunnel closed)' }
    return 'public tunnel allowed'
}

function Get-TunnelState {
    $p = Get-Process ngrok -ErrorAction SilentlyContinue
    if ($p) { return "ngrok is running (pid $($p.Id -join ','))" }
    try {
        $t = Invoke-RestMethod 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 4
        if ($t.tunnels.Count) { return "a tunnel is open: $(($t.tunnels | ForEach-Object { $_.public_url }) -join ', ')" }
    } catch {}
    return 'no tunnel'
}

function Restart-Keeper {
    Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match 'ngrok_tunnel\.py' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Get-Process ngrok -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 2
    if (Test-Path $python) {
        Start-Process -FilePath $python -ArgumentList $keeper -WorkingDirectory $root -WindowStyle Hidden | Out-Null
        Start-Sleep -Seconds 8
    }
}

if ($On) {
    [IO.File]::WriteAllText($flag, "LAN only: the public tunnel stays closed.`n")
    [Environment]::SetEnvironmentVariable('SARA_LAN_ONLY', '1', 'User')
    $env:SARA_LAN_ONLY = '1'
    Restart-Keeper
    Write-Host "mode: $(Get-Mode)"
    Write-Host "tunnel: $(Get-TunnelState)"
    exit 0
}

if ($Off) {
    Remove-Item $flag -ErrorAction SilentlyContinue
    [Environment]::SetEnvironmentVariable('SARA_LAN_ONLY', '', 'User')
    Remove-Item Env:\SARA_LAN_ONLY -ErrorAction SilentlyContinue
    Restart-Keeper
    Write-Host "mode: $(Get-Mode)"
    Write-Host "tunnel: $(Get-TunnelState)"
    exit 0
}

Write-Host "mode: $(Get-Mode)"
Write-Host "tunnel: $(Get-TunnelState)"
Write-Host "flag: $flag"
try {
    $u = Get-Content (Join-Path $mem 'ngrok_url.json') -Raw -ErrorAction Stop
    Write-Host "ngrok_url.json: $($u.Trim())"
} catch {}

# time: real 2026-12-16T04:04:05.969Z  |  warped 2026-12-16T04:04:30.243Z (+00:00:16.058)  |  5.0x  |  saved 16.058s  |  real 00:00:08.029  |  modelled 00:00:24.087  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
