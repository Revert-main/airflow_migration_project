# bridge_keeper.ps1 - keep public_bridge.cjs alive.
# Launched detached (win-exec Start-Process). Task Scheduler's InteractiveToken
# tasks hang on this box when the desktop session is disconnected, so the keeper
# is the reliable supervisor. Checks the port every 15 s and relaunches if down.
$ErrorActionPreference = 'SilentlyContinue'
$node   = 'C:\Program Files\nodejs\node.exe'
$script = 'F:\Users\User\airflow_migration_project\chocolate_server\public_bridge.cjs'
$dir    = Split-Path $script

while ($true) {
    $up = $false
    $c = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $c.BeginConnect('127.0.0.1', 8096, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(800, $false)) { $c.EndConnect($iar); $up = $true }
    } catch { } finally { $c.Close() }
    if (-not $up) {
        Start-Process -FilePath $node -ArgumentList ('"' + $script + '"') -WorkingDirectory $dir -WindowStyle Hidden
    }
    Start-Sleep -Seconds 15
}
