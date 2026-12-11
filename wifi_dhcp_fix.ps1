# One-shot repair: clear the legacy full-static Wi-Fi config (EnableDHCP=0 +
# manual 192.168.1.23 with NO default gateway) and put the adapter back to the
# two-tier end state the project wants: DHCP primary + .23 identity.
#
# Why netsh and not Set-NetIPInterface: measured 2026-12-11 07:37 - the
# elevated run of static-ip-permanent.ps1 did Set-NetIPInterface -Dhcp Enabled
# (no exception, no "Access is denied") yet the read-back seconds later still
# reported dhcp=Disabled, because the interface's address lives in the classic
# registry path (HKLM\...\Tcpip\Parameters\Interfaces\{4fdd03e9-...} with
# EnableDHCP=0, IPAddress=192.168.1.23, DefaultGateway empty).
# `netsh interface ipv4 set address source=dhcp` is the documented way to
# clear that static block so DHCP can install the network's own gateway.
#
# Safety rule honoured from static-ip-permanent.ps1: never leave the box worse
# than we found it. If DHCP does not return a default route within the wait,
# the previous state (static .23/24 + default gw 192.168.1.1) is restored and
# the run exits 1 - a static gateway is the legacy state, but a box with no
# address at all is an outage.
#
# Must run ELEVATED. Logs to logs/wifi_dhcp_fix.log.
$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\wifi_dhcp_fix.log'
$IF   = 'Wi-Fi'
$IP_PERM = '192.168.1.23'
$PREFIX  = 24
$FALLBACK_GW = '192.168.1.1'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}
function Get-State {
    $addrs = @(Get-NetIPAddress -InterfaceAlias $IF -AddressFamily IPv4 -ErrorAction SilentlyContinue |
               Where-Object { $_.IPAddress -notlike '169.254.*' })
    $dhcp  = "$((Get-NetIPInterface -InterfaceAlias $IF -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp)"
    $gw    = @(Get-NetRoute -InterfaceAlias $IF -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
               Sort-Object RouteMetric)
    return @{ Addrs = $addrs; Dhcp = $dhcp; Gw = $gw }
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== wifi_dhcp_fix begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

$before = Get-State
W ('before: dhcp=' + $before.Dhcp + ' addrs=' + (($before.Addrs | ForEach-Object { $_.IPAddress + '/' + $_.PrefixLength + ':' + $_.PrefixOrigin }) -join ',') +
   ' gws=' + (($before.Gw | ForEach-Object { $_.NextHop }) -join ','))

# 1. Clear the static address block; DHCP becomes the source of the address.
W ('netsh set address: ' + ((& netsh interface ipv4 set address name=$IF source=dhcp) -join ' | '))
Start-Sleep -Seconds 1
W ('netsh set dnsservers: ' + ((& netsh interface ipv4 set dnsservers name=$IF source=dhcp) -join ' | '))
& ipconfig /renew $IF | Out-Null
Start-Sleep -Seconds 4

$mid = Get-State
W ('after dhcp-renew: dhcp=' + $mid.Dhcp + ' addrs=' + (($mid.Addrs | ForEach-Object { $_.IPAddress + '/' + $_.PrefixLength + ':' + $_.PrefixOrigin }) -join ',') +
   ' gws=' + (($mid.Gw | ForEach-Object { $_.NextHop }) -join ','))

# 2. Two-tier: keep the .23 identity as a secondary when DHCP did not hand it
#    back (the home router reserves it, other routers will not).
$havePerm = $mid.Addrs | Where-Object { $_.IPAddress -eq $IP_PERM } | Select-Object -First 1
if (-not $havePerm) {
    try {
        New-NetIPAddress -InterfaceAlias $IF -AddressFamily IPv4 -IPAddress $IP_PERM `
                         -PrefixLength $PREFIX -ErrorAction Stop | Out-Null
        W ('re-added permanent ' + $IP_PERM + '/' + $PREFIX + ' as secondary')
    } catch {
        W ('re-add permanent FAILED: ' + $_.Exception.Message)
    }
    Start-Sleep -Seconds 1
}

$after = Get-State
$gwOk  = ($after.Gw.Count -gt 0)
$dhcpOk = ($after.Dhcp -eq 'Enabled')

if ($gwOk -and $dhcpOk) {
    W ('FIXED: dhcp=' + $after.Dhcp + ' gw=' + ($after.Gw | Select-Object -First 1).NextHop +
       ' addrs=' + (($after.Addrs | ForEach-Object { $_.IPAddress + ':' + $_.PrefixOrigin }) -join ','))
    W '=== wifi_dhcp_fix end result=FIXED ==='
    exit 0
}

# 3. Fallback: restore the pre-fix reachability (static .23 + the known
#    gateway) so the repair never costs more than the problem did.
W ('DHCP path did not produce a default route (dhcp=' + $after.Dhcp + ' gwOk=' + $gwOk + ') - restoring previous static state')
$hasPermNow = $after.Addrs | Where-Object { $_.IPAddress -eq $IP_PERM } | Select-Object -First 1
if (-not $hasPermNow) {
    try {
        New-NetIPAddress -InterfaceAlias $IF -AddressFamily IPv4 -IPAddress $IP_PERM `
                         -PrefixLength $PREFIX -ErrorAction Stop | Out-Null
    } catch { W ('restore addr FAILED: ' + $_.Exception.Message) }
}
if (-not $gwOk) {
    try {
        New-NetRoute -InterfaceAlias $IF -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                     -NextHop $FALLBACK_GW -PolicyStore ActiveStore -ErrorAction Stop | Out-Null
        W ('restored default route via ' + $FALLBACK_GW)
    } catch { W ('restore route FAILED: ' + $_.Exception.Message) }
}
$final = Get-State
W ('final: dhcp=' + $final.Dhcp + ' addrs=' + (($final.Addrs | ForEach-Object { $_.IPAddress + ':' + $_.PrefixOrigin }) -join ',') +
   ' gws=' + (($final.Gw | ForEach-Object { $_.NextHop }) -join ','))
W '=== wifi_dhcp_fix end result=PARTIAL ==='
exit 1
