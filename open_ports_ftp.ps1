# Finish the remaining LAN-open rules: FTP passive range + SaraInfinity FTP ports.
# Separate from open_ports_all_machines.ps1 because that script hung (measured
# 2026-12-16: 37 min idle inside Get-NetFirewallRule on a not-yet-existing
# DisplayName - the store lookup for a missing rule full-enumerates and stalls).
# This version enumerates the LAN-open* set ONCE and only creates what is absent.
#
# Must run elevated. Log: logs\lan_access.log

$ErrorActionPreference = 'Stop'
$log = 'C:\Users\User\airflow_migration_project\logs\lan_access.log'

function Log($m) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m
    Add-Content -LiteralPath $log -Value $line
    Write-Output $line
}

$want = @('50000-50100', '2121', '2122', '2123', '2124')

$have = @{}
Get-NetFirewallRule -DisplayName 'LAN-open*' -ErrorAction SilentlyContinue | ForEach-Object {
    $port = (@($_ | Get-NetFirewallPortFilter).LocalPort) -join ','
    $have[$port] = $_.DisplayName
}
Log ("existing LAN-open ports: " + (($have.Keys | Sort-Object) -join ' '))

foreach ($spec in $want) {
    if ($have.ContainsKey($spec)) {
        Log "already present: $spec ($($have[$spec]))"
        continue
    }
    $name = "LAN-open TCP $spec"
    New-NetFirewallRule -DisplayName $name -Direction Inbound -Action Allow `
        -Protocol TCP -LocalPort $spec -RemoteAddress 'Any' -Profile Any | Out-Null
    Log "created firewall rule '$name' (RemoteAddress=Any, all profiles)"
}

Log 'done (ftp ports pass)'
exit 0
