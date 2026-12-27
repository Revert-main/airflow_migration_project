# add_dot10_elevated.ps1 -- make 192.168.1.10 answer again on this box.
# Measured 2026-12-19/21: the host's old DHCP address 192.168.1.10 (knowledge
# 20-work.md:32,349) is gone -- the router now leases .56, and no device on the
# LAN holds .10 (ping -> unreachable/100% loss, no arp entry). Work that still
# dials .10 fails, so the owner chose: add .10/24 as a permanent Manual
# secondary on Wi-Fi, same pattern as the .23 permanent address.
# Rules copied from static-ip-permanent.ps1 (measured failures there):
#   * addition only -- never touch the DHCP primary, never set gateway/DNS;
#   * on this build adding a Manual secondary can flip Dhcp to Disabled and
#     drop the default route, so read back and repair if that happens;
#   * conflict guard: if another device already answers .10, do nothing;
#   * idempotent: .10 already present -> exit silently.
# Needs elevation (UAC). Log: data/tmp/dot10_add.log
$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\dot10_add.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format o), $m) }

Note '=== dot10 add begin ==='
Note ("elevated=" + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))

$IP = '192.168.1.10'
$adapter = Get-NetAdapter -Name 'Wi-Fi' -ErrorAction SilentlyContinue
if (-not $adapter -or $adapter.Status -ne 'Up') { Note 'Wi-Fi not up - abort'; exit 1 }
$idx = $adapter.ifIndex

# Already there?
$have = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -eq $IP }
if ($have) { Note ("{0} already present origin={1} - done" -f $IP, $have.PrefixOrigin); exit 0 }

# Capture state before touching anything.
$dhcpBefore = (Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
$gwBefore = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
             Sort-Object RouteMetric | Select-Object -First 1).NextHop
Note ("before: dhcp={0} gw={1}" -f $dhcpBefore, $gwBefore)

# Conflict guard: someone else already owns .10 on this LAN -> stop.
$neigh = Get-NetNeighbor -IPAddress $IP -ErrorAction SilentlyContinue |
         Where-Object { $_.State -in @('Reachable', 'Stale', 'Delay', 'Probe') -and $_.LinkLayerAddress -and $_.LinkLayerAddress -ne '00-00-00-00-00-00' } |
         Select-Object -First 1
if ($neigh) {
    Note ("CONFLICT: another device answers {0} (mac={1}) - not adding" -f $IP, $neigh.LinkLayerAddress)
    exit 1
}

# Add (addition only).
try {
    New-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -IPAddress $IP -PrefixLength 24 -ErrorAction Stop | Out-Null
    Note 'New-NetIPAddress OK'
} catch {
    if ($_.Exception.Message -match 'already exists') { Note 'already exists (race) - verifying' }
    else { Note ("ADD FAILED: " + $_.Exception.Message); exit 1 }
}

# Read back + repair the documented flip (dhcp Disabled / route dropped).
$after = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
         Where-Object { $_.IPAddress -eq $IP }
$dhcpAfter = (Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
$gwAfter = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
            Sort-Object RouteMetric | Select-Object -First 1).NextHop
Note ("after add: present={0} dhcp={1} gw={2}" -f [bool]$after, $dhcpAfter, $gwAfter)

if ($dhcpAfter -ne $dhcpBefore -or ($gwBefore -and -not $gwAfter)) {
    Note 'flip detected - restoring'
    if ($gwBefore -and -not $gwAfter) {
        New-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                     -NextHop $gwBefore -RouteMetric 1 -ErrorAction SilentlyContinue | Out-Null
    }
    if ($dhcpBefore -eq 'Enabled' -and $dhcpAfter -ne 'Enabled') {
        try { Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction Stop; Note 'Set-NetIPInterface Dhcp Enabled OK' }
        catch { Note ("Dhcp restore FAILED: " + $_.Exception.Message) }
    }
    Start-Sleep -Seconds 2
}

# Final verify: .10 present, primary/gateway intact, .10 answers a ping,
# and .10:80 (the LAN door) answers HTTP.
Start-Sleep -Seconds 2
$final = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
         Select-Object -ExpandProperty IPAddress
Note ("final addrs on Wi-Fi: " + ($final -join ', '))
Note ("ping 192.168.1.10: " + (Test-Connection -ComputerName $IP -Count 2 -Quiet -ErrorAction SilentlyContinue))
Note ("ping gw 192.168.1.1: " + (Test-Connection -ComputerName '192.168.1.1' -Count 2 -Quiet -ErrorAction SilentlyContinue))
try {
    $r = Invoke-WebRequest -Uri ('http://{0}:80/' -f $IP) -TimeoutSec 6 -UseBasicParsing -ErrorAction Stop
    Note ("http :80 -> HTTP " + $r.StatusCode)
} catch { Note ("http :80 -> " + $_.Exception.Message.Substring(0, [Math]::Min(90, $_.Exception.Message.Length))) }
Note '=== dot10 add end ==='

# time: real 2026-12-26T13:03:20.411Z  |  warped 2026-12-26T13:03:21.515Z (+00:00:00.925)  |  5.0x  |  saved 0.925s  |  real 00:00:00.463  |  modelled 00:00:01.388  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
