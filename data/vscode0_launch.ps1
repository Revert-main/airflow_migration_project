# Start VSCODE0_LOCALHOST_UI (portal relay VSCODE0_UPSTREAM = 127.0.0.1:8098).
# The scheduled task's action was "H:\VSCODE0_LOCALHOST_UI\server.js" and the
# folder's drive letter swaps between Windows boots (measured 2026-12-19: H:
# dead, L:\VSCODE0_LOCALHOST_UI live, task last result 2147942667). Probe every
# letter it has lived on, then start node detached so it survives this script.
$ErrorActionPreference = 'SilentlyContinue'
$root = $null
foreach ($d in 'L', 'J', 'H', 'K', 'N', 'I', 'C', 'D', 'E', 'F', 'G', 'M') {
    $p = "${d}:\VSCODE0_LOCALHOST_UI"
    if (Test-Path (Join-Path $p 'server.js')) { $root = $p; break }
}
if (-not $root) { exit 1 }

# Only one copy: the portal's relay needs a single answerer on 8098.
# Kill BOTH shapes of old process: the scheduled-task form (full server.js path
# in CommandLine) and the form this script itself launches (argv is just
# "server.js", folder only in cwd -- measured 2026-12-20: that filter missed a
# wedged copy holding 8098, so the new node never got the port).
$old = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -like '*VSCODE0_LOCALHOST_UI*server.js*' })
$listenerPids = @(Get-NetTCPConnection -LocalPort 8098 -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique)
foreach ($pid2 in $listenerPids) {
    if ($old.ProcessId -notcontains $pid2) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$pid2" -ErrorAction SilentlyContinue
        if ($proc) { $old += $proc }
    }
}
foreach ($p in $old) { taskkill /pid $p.ProcessId /F | Out-Null }
if ($old.Count) { Start-Sleep -Seconds 1 }

# $env:ProgramFiles follows the real node install even on a new Windows.
Start-Process -FilePath (Join-Path $env:ProgramFiles 'nodejs\node.exe') `
    -ArgumentList 'server.js' -WorkingDirectory $root -WindowStyle Hidden

# Listener alone is not readiness (a wedged node still accepts TCP): require an
# HTTP answer on /api/status before reporting up.
$up = $false
for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Seconds 1
    try {
        $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8098/api/status' -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500) { $up = $true; break }
    } catch { }
}
# $PSScriptRoot: this script lives in data\, the log in data\logs -- no
# drive or user name in the path, so a moved project keeps logging.
$logDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$log = Join-Path $logDir 'vscode0-launch.log'
Add-Content -Path $log -Value ("{0} root={1} up={2}" -f (Get-Date -Format o), $root, $up)
if ($up) { exit 0 } else { exit 4 }

# time: real 2026-12-26T13:03:20.521Z  |  warped 2026-12-26T13:03:21.845Z (+00:00:01.145)  |  5.0x  |  saved 1.145s  |  real 00:00:00.573  |  modelled 00:00:01.718  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
