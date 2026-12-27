# launch_bridge.ps1 - idempotent launcher for public_bridge.cjs.
$ErrorActionPreference = 'Continue'
$log    = 'C:\Users\User\airflow_migration_project\launch_bridge.trace.log'
$node   = 'C:\Program Files\nodejs\node.exe'
$script = 'C:\Users\User\airflow_migration_project\chocolate_server\public_bridge.cjs'
$dir    = Split-Path $script
function T($m){ Add-Content -Path $log -Value ((Get-Date -Format 'HH:mm:ss') + ' ' + $m) -ErrorAction SilentlyContinue }

T 'launcher start'
$up = $false
$c = New-Object System.Net.Sockets.TcpClient
try {
    $iar = $c.BeginConnect('127.0.0.1', 8096, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(800, $false)) { $c.EndConnect($iar); $up = $true }
} catch { } finally { $c.Close() }
T ('port check done up=' + $up)
if ($up) { T 'already up, exit'; exit 0 }

T 'before Start-Process'
Start-Process -FilePath $node -ArgumentList ('"' + $script + '"') -WorkingDirectory $dir -WindowStyle Hidden
T 'after Start-Process'
