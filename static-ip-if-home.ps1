# SUPERSEDED 2026-12-09 by static-ip-permanent.ps1 (owner order: the address
# must not depend on which router the box joins). Kept for history only -
# do NOT run this file: it reverts 192.168.1.23 to DHCP off the home LAN and
# would undo the permanent address that whatisthis-static-ip now maintains.
#
# Apply 192.168.1.23 static IP only while on the home SKYWORTH LAN
# (gateway 192.168.1.1 whose LAN MAC is 78:53:0D:19:05:80); force DHCP
# everywhere else so the machine never keeps a stale address on another network.
#
# Why the MAC check: "the address looks like 192.168.1.x" cannot tell the home
# router from some other 192.168.1.0/24, and once this adapter is static it
# always reports 192.168.1.23 no matter which network it joined. Pinging the
# gateway alone has the same hole. The router's LAN MAC closes it.
#
# Always remove-then-re-add, never "relabel the lease as Manual": only
# New-NetIPAddress writes a static address into the interface config that
# survives a reboot. Set-NetIPAddress -PrefixOrigin Manual just relabels the
# live object, and with DHCP then disabled the next boot has no address at all.
#
# Variable names are deliberately not $want/$WANT: PowerShell variables are
# case-insensitive, so a second $want silently overwrote $WANT once already and
# made New-NetIPAddress receive a MAC string. It produced APIPA 169.254.x.
#
# VERIFY, THEN TRUST — and never leave the adapter with no address at all.
# The original of this file disabled DHCP and deleted the address *before*
# adding the new one, with $ErrorActionPreference='SilentlyContinue', then
# logged "static applied" unconditionally. On 2026-12-04 11:24 New-NetIPAddress
# failed (error swallowed), the default route was still restored by the
# fallback below, and the log read "DONE: static applied" while the adapter sat
# on APIPA 169.254.194.15 with DHCP off -- no IPv4 at all, unnoticed for hours.
# So: every critical call uses -ErrorAction Stop, the result is read back and
# checked, and any failure reverts to DHCP (which the reserved lease hands back
# as 192.168.1.23 anyway) so the box is always reachable and the next run
# simply retries the static apply.
$ErrorActionPreference = 'Continue'
$LOG      = 'F:\Users\User\airflow_migration_project\static_ip.log'
$HOME_GW  = '192.168.1.1'
$HOME_MAC = '78:53:0D:19:05:80'
$IP_WANT  = '192.168.1.23'

function Log([string]$m) {
    try { Add-Content -Path $LOG -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}
function Norm([string]$s) { ($s -replace '[-:\s]', '').ToUpper() }

# Put the adapter back on DHCP: address, default route and DNS all come back
# from the lease. Used both when we are off the home LAN and when a static
# apply fails -- a working DHCP address beats a broken static one, and the
# reserved lease returns 192.168.1.23 on the home LAN regardless.
function Revert-ToDhcp([int]$ifIdx, [string]$why) {
    try {
        Set-NetIPInterface -InterfaceIndex $ifIdx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction Stop
        Remove-NetRoute -InterfaceIndex $ifIdx -AddressFamily IPv4 `
                        -DestinationPrefix '0.0.0.0/0' -Confirm:$false -ErrorAction SilentlyContinue
        Set-DnsClientServerAddress -InterfaceIndex $ifIdx -ResetServerAddresses -ErrorAction SilentlyContinue
        ipconfig /renew 'Wi-Fi' | Out-Null
        $a = Get-NetIPAddress -InterfaceIndex $ifIdx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
             Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
        $g = (Get-NetRoute -InterfaceIndex $ifIdx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
              -ErrorAction SilentlyContinue | Select-Object -First 1).NextHop
        Log ("reverted to DHCP ({0}): ip={1} gw={2}" -f $why, $a.IPAddress, $g)
    } catch {
        Log ("REVERT TO DHCP FAILED ({0}): {1}" -f $why, $_.Exception.Message)
    }
}

$adapter = Get-NetAdapter -Name 'Wi-Fi'
if (-not $adapter -or $adapter.Status -ne 'Up') { exit 0 }
$idx = $adapter.ifIndex

# --- home-LAN test: gateway answers AND it is our router -------------------
$ping = New-Object System.Net.NetworkInformation.Ping
$reached = $false
try { $reached = ($ping.Send($HOME_GW, 800).Status -eq 'Success') } catch {}
$gwMac = ''
if ($reached) {
    try { $gwMac = (Get-NetNeighbor -IPAddress $HOME_GW -ErrorAction Stop | Select-Object -First 1).LinkLayerAddress } catch {}
}
# An unreadable ARP entry falls back to the ping result alone.
$gwMacN   = Norm $gwMac
$homeMacN = Norm $HOME_MAC
$homeLan  = $reached -and (($gwMacN -eq '') -or ($gwMacN -eq $homeMacN))

$addr = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 |
        Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
$ip   = $addr.IPAddress
$org  = $addr.PrefixOrigin
$dhcp = (Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4).Dhcp
$gw   = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' |
         Select-Object -First 1).NextHop

if (-not $homeLan) {
    # Off the home LAN. Anything static here is stale by definition.
    if ($dhcp -ne 'Enabled' -or $org -eq 'Manual') {
        Revert-ToDhcp $idx ("not home LAN, gwmac=" + $gwMac)
    }
    exit 0
}

if ($ip -eq $IP_WANT -and $org -eq 'Manual' -and $dhcp -eq 'Disabled' -and $gw -eq $HOME_GW) {
    exit 0                                                                     # already right
}

# --- home LAN: apply the static address ------------------------------------
# Each call is -ErrorAction Stop so a failure aborts into the catch instead of
# being swallowed; the adapter still has its old address at that point because
# nothing has been removed yet.
try {
    Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Disabled -ErrorAction Stop
    # 2026-12-08: these removals must tolerate "nothing to remove".
    # Remove-NetRoute with -ErrorAction Stop throws a CIM no-matching-object
    # error when the interface currently has no IPv4 route (e.g. only the
    # IPv6 default), which aborted the apply after DHCP was disabled and
    # looped static<->DHCP every network-profile event until the adapter
    # was left on APIPA with DHCP off. Remove only what exists, per item.
    Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        ForEach-Object { Remove-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 `
            -DestinationPrefix $_.DestinationPrefix -Confirm:$false -ErrorAction SilentlyContinue }
    Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        ForEach-Object { Remove-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 `
            -IPAddress $_.IPAddress -Confirm:$false -ErrorAction SilentlyContinue }
    New-NetIPAddress    -InterfaceIndex $idx -AddressFamily IPv4 -IPAddress $IP_WANT `
                        -PrefixLength 24 -DefaultGateway $HOME_GW -ErrorAction Stop | Out-Null

    if (-not (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue)) {
        New-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                     -NextHop $HOME_GW -ErrorAction Stop | Out-Null
    }
    Set-DnsClientServerAddress -InterfaceIndex $idx -ServerAddresses @($HOME_GW, '8.8.8.8') -ErrorAction Stop
} catch {
    # The static apply broke partway. Restore DHCP rather than leave the
    # adapter with no address -- that is the state this script used to create.
    Log ("STATIC APPLY FAILED: {0}" -f $_.Exception.Message)
    Revert-ToDhcp $idx 'static apply failed'
    exit 0
}

# --- read back and check, instead of assuming ------------------------------
$a2   = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
$g2   = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
         -ErrorAction SilentlyContinue | Select-Object -First 1).NextHop
$okIp = ($a2.IPAddress -eq $IP_WANT)
$okOg = ($a2.PrefixOrigin -eq 'Manual')
$okDh = ((Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4).Dhcp -eq 'Disabled')
$okGw = ($g2 -eq $HOME_GW)

if ($okIp -and $okOg -and $okDh -and $okGw) {
    Log ("static {0} verified (origin={1} dhcp={2} gw={3} gwmac={4}; was ip={5} origin={6} dhcp={7} gw={8})" -f `
         $IP_WANT, $a2.PrefixOrigin, (Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4).Dhcp, $g2, $gwMac,
         $ip, $org, $dhcp, $gw)
} else {
    # Report what is actually there, not what was requested.
    Log ("STATIC NOT VERIFIED: want ip={0}/Manual/dhcp=Disabled/gw={1} but got ip={2} origin={3} dhcp={4} gw={5} -- reverting" -f `
         $IP_WANT, $HOME_GW, $a2.IPAddress, $a2.PrefixOrigin,
         (Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4).Dhcp, $g2)
    Revert-ToDhcp $idx 'verification failed'
}
exit 0
