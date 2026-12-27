# Elevated one-shot repair for the two-tier permanent IP (192.168.1.23).
# Root cause measured 2026-12-11: the SYSTEM task whatisthis-static-ip is
# GONE (Get-ScheduledTask -> NOT FOUND), so only the Airflow guard's
# non-privileged ensure runs (WSL user context) -> "ADD FAILED: Access is
# denied" every 5 min in static_ip.log -> .23 absent, guard healthy=false.
# This wrapper: re-register the task (idempotent -Force), run it once via
# Start-ScheduledTask, wait, then dump the resulting adapter state.
$ErrorActionPreference = 'Continue'
$out = 'C:\Users\User\airflow_migration_project\logs\static_ip_repair_result.txt'
function W($m) { Add-Content -Path $out -Value $m }
Set-Content -Path $out -Value "=== static ip repair $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') (elevated) ==="

# 1. re-register the SYSTEM task from the project's own registrer
& 'C:\Users\User\airflow_migration_project\register-static-ip.ps1' 2>&1 | ForEach-Object { W ("register: $_") }

# 2. run the actuator once through the task (SYSTEM = the privileged path)
try {
    Start-ScheduledTask -TaskName 'whatisthis-static-ip' -ErrorAction Stop
    W 'Start-ScheduledTask OK'
} catch { W ("Start-ScheduledTask FAILED: $($_.Exception.Message)") }
Start-Sleep -Seconds 20

# 3. task result + live adapter state (what the next guard run will see)
$ti = Get-ScheduledTaskInfo -TaskName 'whatisthis-static-ip' -ErrorAction SilentlyContinue
if ($ti) { W ("task last={0} result={1}" -f $ti.LastRunTime, $ti.LastTaskResult) }
$addrs = Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
         Where-Object { $_.IPAddress -notlike '169.254.*' }
foreach ($a in $addrs) { W ("addr: {0}/{1} origin={2}" -f $a.IPAddress, $a.PrefixLength, $a.PrefixOrigin) }
$dhcp = (Get-NetIPInterface -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
W "dhcp=$dhcp"
$gws = Get-NetRoute -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue
foreach ($g in $gws) { W ("gw: {0} metric={1}" -f $g.NextHop, $g.RouteMetric) }
W ("ping gw 192.168.1.1: {0}" -f (Test-Connection -ComputerName 192.168.1.1 -Count 2 -Quiet -ErrorAction SilentlyContinue))
W 'DONE'
