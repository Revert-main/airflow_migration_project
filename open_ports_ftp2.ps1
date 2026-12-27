# Remaining LAN-open rules via netsh, because New-NetFirewallRule with a port
# RANGE hangs on this box (measured 2026-12-16: elevated shell sat 14+ min,
# CPU 2s, right after "LAN-open TCP 21" - the next op was the 50000-50100 rule;
# the same hang happened in open_ports_all_machines.ps1 at the same step).
# netsh talks to the firewall service over a different path.
#
# Also kills the still-hanging elevated shell from the previous attempt
# (a non-elevated shell cannot Stop-Process an elevated one - this one can).
#
# Must run elevated. Log: logs\lan_access.log

$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\logs\lan_access.log'

function Log($m) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m
    Add-Content -LiteralPath $log -Value $line
    Write-Output $line
}

# 1. clear the hung sibling (open_ports_ftp.ps1 elevated shell)
foreach ($id in 50228) {
    if (Get-Process -Id $id -ErrorAction SilentlyContinue) {
        Stop-Process -Id $id -Force
        Log "killed hung elevated powershell pid=$id"
    }
}

# 2. create what is missing
$want = @(
    @{ Name = 'LAN-open TCP 2121-2124'; Port = '2121,2122,2123,2124' },
    @{ Name = 'LAN-open TCP 50000-50100'; Port = '50000-50100' }
)

foreach ($r in $want) {
    $shown = (netsh advfirewall firewall show rule name="$($r.Name)") -join "`n"
    if ($shown -and $shown -notmatch 'No rules match') {
        Log "already present: $($r.Name)"
        continue
    }
    $out = netsh advfirewall firewall add rule name="$($r.Name)" dir=in action=allow protocol=TCP localport="$($r.Port)" remoteip=any profile=any
    Log ("netsh add {0} -> {1}" -f $r.Name, (($out | Select-Object -First 1) -join ' '))
}

# 3. verify with one wildcard pass (fast: only LAN-open*)
$check = Get-NetFirewallRule -DisplayName 'LAN-open*' -ErrorAction SilentlyContinue | ForEach-Object {
    $port = (@($_ | Get-NetFirewallPortFilter).LocalPort) -join ','
    "$port=$($_.Enabled)"
}
Log ("final set: " + (($check | Sort-Object) -join ' '))
exit 0
