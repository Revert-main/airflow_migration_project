# Runs whatisthis-static-ip and records what happened, for an elevated caller.
# Every step appends to the log as it happens: if the IP change drops our own
# connection halfway through, the lines written so far still survive.
$LOG = 'F:\Users\User\airflow_migration_project\static_ip_task.log'
$SL  = 'F:\Users\User\airflow_migration_project\static_ip.log'

function W([string]$m) {
    try { Add-Content -Path $LOG -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

W '=== run-static-ip-task.ps1 begin ==='

$t = Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like '*static*' }
if ($t) { foreach ($x in $t) { W ("found {0}{1} state={2}" -f $x.TaskPath, $x.TaskName, $x.State) } }
else     { W 'NOT FOUND by Get-ScheduledTask' }

$q = (& schtasks /query /tn '\whatisthis-static-ip' /fo LIST 2>&1) -join ' | '
W ("schtasks: {0}" -f $q)

try   { Start-ScheduledTask -TaskName 'whatisthis-static-ip'; W 'Start-ScheduledTask OK' }
catch { W ("Start FAILED: {0}" -f $_.Exception.Message) }

Start-Sleep -Seconds 12
$ti = Get-ScheduledTask -TaskName 'whatisthis-static-ip' -ErrorAction SilentlyContinue |
      Get-ScheduledTaskInfo -ErrorAction SilentlyContinue
if ($ti) { W ("lastResult={0} lastRun={1}" -f $ti.LastTaskResult, $ti.LastRunTime) }

W '--- static_ip.log tail ---'
if (Test-Path $SL) { Get-Content $SL -Tail 5 | ForEach-Object { W ("  " + $_) } } else { W '  no static_ip.log' }

W '--- address ---'
Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    ForEach-Object { W ("  ip={0}/{1} origin={2} state={3}" -f $_.IPAddress, $_.PrefixLength, $_.PrefixOrigin, $_.AddressState) }
Get-NetIPInterface -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    ForEach-Object { W ("  dhcp={0} conn={1}" -f $_.Dhcp, $_.ConnectionState) }
Get-DnsClientServerAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    ForEach-Object { W ("  dns={0}" -f ($_.ServerAddresses -join ',')) }
$gw = (Get-NetRoute -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
       Select-Object -First 1).NextHop
W ("  default gw={0}" -f $gw)
W '=== run-static-ip-task.ps1 end ==='
exit 0
