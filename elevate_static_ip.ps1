# One-time elevated apply - the UAC consent route (the documented elevation
# route for this box, see data/nipip_live.ps1). Registers the
# whatisthis-static-ip task and applies the permanent address once, then
# records everything to logs/static_ip_elevate.log where the non-elevated
# caller reads it back (the elevated console closes itself).
#
# Launch:
#   Start-Process powershell.exe -Verb RunAs -ArgumentList `
#     '-NoProfile','-ExecutionPolicy','Bypass','-File',<this file>
# Idempotent: safe to run again after any router or task change.
$ErrorActionPreference = 'Continue'
$root = 'C:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\static_ip_elevate.log'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== elevate begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting without touching anything'; exit 1 }

# 1. register (or refresh) the SYSTEM task that maintains the address.
try {
    $out = & (Join-Path $root 'register-static-ip.ps1') 2>&1 | Out-String
    $out -split "`r?`n" | Where-Object { $_.Trim() } | ForEach-Object { W ('register: ' + $_.Trim()) }
} catch {
    W ('register FAILED: ' + $_.Exception.Message)
}

# 2. apply the permanent address once right now (the task would do it within
#    5 minutes anyway - doing it here makes the elevated trip count).
try {
    & (Join-Path $root 'static-ip-permanent.ps1') | ForEach-Object { W ('apply: ' + $_) }
    W ('apply exit=' + $LASTEXITCODE)
} catch {
    W ('apply FAILED: ' + $_.Exception.Message)
}

# 3. record the actual state for the caller.
Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    ForEach-Object { W ('addr ip=' + $_.IPAddress + '/' + $_.PrefixLength + ' origin=' + $_.PrefixOrigin) }
$dhcp = (Get-NetIPInterface -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
$gw   = (Get-NetRoute -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
         Select-Object -First 1).NextHop
W ('dhcp=' + $dhcp + ' default-gw=' + $gw)
$task = Get-ScheduledTask -TaskName 'whatisthis-static-ip' -ErrorAction SilentlyContinue
if ($task) { W ('task state=' + $task.State) } else { W 'task NOT REGISTERED' }
# 4. prove the SYSTEM task itself runs the script: start it on demand and
#    record the result (a silent every-5-minutes task is indistinguishable
#    from a dead one without this).
try {
    Start-ScheduledTask -TaskName 'whatisthis-static-ip' -ErrorAction Stop
    W 'task-start: Start-ScheduledTask OK'
    Start-Sleep -Seconds 20
    $ti = Get-ScheduledTaskInfo -TaskName 'whatisthis-static-ip' -ErrorAction SilentlyContinue
    if ($ti) { W ('task-start: lastRun=' + $ti.LastRunTime + ' lastResult=' + $ti.LastTaskResult) }
    Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        ForEach-Object { W ('task-start addr ip=' + $_.IPAddress + '/' + $_.PrefixLength + ' origin=' + $_.PrefixOrigin) }
} catch {
    W ('task-start FAILED: ' + $_.Exception.Message)
}
W '=== elevate end ==='
exit 0
