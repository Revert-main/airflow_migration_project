# Restart VSCODE0_LOCALHOST_UI on 8098.
# Was hardcoded to J:\VSCODE0_LOCALHOST_UI -- the folder's drive letter swaps
# between boots (measured: H: -> L:), so the literal went stale. Delegate to
# vscode0_launch.ps1, which probes every letter the folder has lived on and
# also kills the wedged listener form the old CommandLine filter missed.
$ErrorActionPreference = 'SilentlyContinue'
$port = 8098   # portal relay (server.cjs VSCODE0_UPSTREAM) points at 8098 since 2026-11-25.

# Stop the scheduled task first if present: its action may still name a dead
# drive letter and would fight the launch script for the port.
Stop-ScheduledTask -TaskName 'VSCODE0_LOCALHOST_UI' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1

& (Join-Path $PSScriptRoot 'vscode0_launch.ps1')
$code = $LASTEXITCODE

for ($i = 0; $i -lt 5; $i++) {
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/status" -UseBasicParsing -TimeoutSec 4
        "HTTP=" + $r.StatusCode + " body=" + $r.Content.Substring(0, [Math]::Min(220, $r.Content.Length))
        break
    } catch { Start-Sleep -Seconds 3 }
}
"listeners: " + (((@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')
"launch exit=$code"

# time: real 2026-12-26T13:03:20.358Z  |  warped 2026-12-26T13:03:21.357Z (+00:00:00.820)  |  5.0x  |  saved 0.820s  |  real 00:00:00.410  |  modelled 00:00:01.230  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
