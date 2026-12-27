# Round-2 Wi-Fi repair, with the measured root cause of the 2026-12-11 outage.
#
# Measured (logs/wifi_dhcp_fix.log 07:41:49 -> 07:41:52):
#   after `netsh set address source=dhcp` + renew: dhcp=Enabled, lease
#   192.168.1.44, default gw 192.168.1.1 - internet path healthy.
#   ONE second after `New-NetIPAddress ... 192.168.1.23`: dhcp=Disabled and
#   the default route was gone. So on this Windows build adding the permanent
#   address via New-NetIPAddress is what kills DHCP and the gateway - which is
#   exactly why static-ip-permanent.ps1's heal kept flipping back to
#   "legacy full-static" every run.
#
# This script therefore measures instead of assuming:
#   A. put the adapter on DHCP (the only state that carries a gateway here)
#   B. try to add 192.168.1.23 as a secondary with netsh (legacy path, may
#      behave differently from New-NetIPAddress)
#   C. read back - if DHCP or the default route died, remove .23 again and
#      restore DHCP; identity is the lesser loss compared with no gateway
#   D. last resort only: if no default route at all, install 192.168.1.1
#      statically so the box is never left without a path out
#
# ELEVATED. Logs to logs/wifi_dhcp_fix.log (appends, same file as round 1).
$ErrorActionPreference = 'Continue'
$root = 'C:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\wifi_dhcp_fix.log'
$IF   = 'Wi-Fi'
$IP_PERM = '192.168.1.23'
$MASK = '255.255.255.0'
$FALLBACK_GW = '192.168.1.1'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}
function Get-State {
    $addrs = @(Get-NetIPAddress -InterfaceAlias $IF -AddressFamily IPv4 -ErrorAction SilentlyContinue |
               Where-Object { $_.IPAddress -notlike '169.254.*' })
    $dhcp  = "$((Get-NetIPInterface -InterfaceAlias $IF -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp)"
    $gws   = @(Get-NetRoute -InterfaceAlias $IF -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
               Sort-Object RouteMetric)
    [pscustomobject]@{
        Addrs = (($addrs | ForEach-Object { $_.IPAddress + '/' + $_.PrefixLength + ':' + $_.PrefixOrigin }) -join ',')
        Dhc   = $dhcp
        Gw    = (($gws | ForEach-Object { $_.NextHop }) -join ',')
        HasGw = ($gws.Count -gt 0)
        HasPerm = [bool]($addrs | Where-Object { $_.IPAddress -eq $IP_PERM })
    }
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== wifi_dhcp_fix2 begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

$before = Get-State
W ("A0 before: dhcp={0} gw={1} addrs={2}" -f $before.Dhc, $before.Gw, $before.Addrs)

# A. DHCP is the only state measured to carry a default route on this box.
$null = & netsh interface ipv4 set address name="$IF" source=dhcp
$null = & netsh interface ipv4 set dnsservers name="$IF" source=dhcp
& ipconfig /renew "$IF" | Out-Null
Start-Sleep -Seconds 5
$a = Get-State
W ("A1 after dhcp: dhcp={0} gw={1} addrs={2}" -f $a.Dhc, $a.Gw, $a.Addrs)
if (-not $a.HasGw) {
    W 'A1 NO GATEWAY after dhcp renew - renewing once more'
    & ipconfig /renew "$IF" | Out-Null
    Start-Sleep -Seconds 5
    $a = Get-State
    W ("A2 after renew2: dhcp={0} gw={1} addrs={2}" -f $a.Dhc, $a.Gw, $a.Addrs)
}

if (-not $a.HasGw) {
    W 'A-FAIL: DHCP produced no default route - installing fallback route and stopping'
    try {
        New-NetRoute -InterfaceAlias $IF -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                     -NextHop $FALLBACK_GW -PolicyStore ActiveStore -ErrorAction Stop | Out-Null
        W ('A-fallback route via ' + $FALLBACK_GW + ' installed')
    } catch { W ('A-fallback route FAILED: ' + $_.Exception.Message) }
    W '=== wifi_dhcp_fix2 end result=NO_DHCP_ROUTE ==='
    exit 1
}

# B. Try the permanent identity as a secondary through the legacy netsh path.
if (-not $a.HasPerm) {
    $out = & netsh interface ipv4 add address name="$IF" $IP_PERM $MASK 2>&1
    W ('B netsh add address .23 -> ' + (($out | Out-String).Trim()))
    Start-Sleep -Seconds 3
    $b = Get-State
    W ("B1 after add: dhcp={0} gw={1} addrs={2}" -f $b.Dhc, $b.Gw, $b.Addrs)

    # C. Read back and undo if the secondary cost us DHCP or the gateway.
    if ($b.Dhc -ne 'Enabled' -or -not $b.HasGw) {
        W 'C UNDO: adding .23 broke dhcp or the default route - removing .23 again'
        $out = & netsh interface ipv4 delete address name="$IF" $IP_PERM 2>&1
        W ('C netsh delete .23 -> ' + (($out | Out-String).Trim()))
        Start-Sleep -Seconds 2
        if ($b.Dhc -ne 'Enabled') {
            $null = & netsh interface ipv4 set address name="$IF" source=dhcp
            & ipconfig /renew "$IF" | Out-Null
            Start-Sleep -Seconds 5
        }
        if (-not (Get-State).HasGw) {
            try {
                New-NetRoute -InterfaceAlias $IF -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                             -NextHop $FALLBACK_GW -PolicyStore ActiveStore -ErrorAction Stop | Out-Null
                W ('C fallback route via ' + $FALLBACK_GW + ' installed')
            } catch { W ('C fallback route FAILED: ' + $_.Exception.Message) }
        }
        $final = Get-State
        W ("C final: dhcp={0} gw={1} addrs={2} perm={3}" -f $final.Dhc, $final.Gw, $final.Addrs, $final.HasPerm)
        W '=== wifi_dhcp_fix2 end result=GW_KEPT_IDENTITY_DROPPED ==='
        exit 1
    }
}

$final = Get-State
W ("D final: dhcp={0} gw={1} addrs={2} perm={3}" -f $final.Dhc, $final.Gw, $final.Addrs, $final.HasPerm)
if ($final.Dhc -eq 'Enabled' -and $final.HasGw) {
    W '=== wifi_dhcp_fix2 end result=OK ==='
    exit 0
}
W '=== wifi_dhcp_fix2 end result=UNHEALTHY ==='
exit 1
