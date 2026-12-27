# add_dot10_round2_elevated.ps1 -- round 2 (2026-12-21).
# Round 1 (add_dot10_elevated.ps1) added .10 successfully but then restored the
# Dhcp flag, and on THIS build Set-NetIPInterface -Dhcp Enabled flushes the
# just-added Manual address (documented at static-ip-permanent.ps1:289) -
# measured: Wi-Fi ended on APIPA with .10 gone and internet down.
# Round 2 order, per the lessons in static-ip-permanent.ps1:
#   1. renew FIRST (get the DHCP primary + default route back),
#   2. capture the gateway, add .10 Manual (addition only),
#   3. read back; if the default route was dropped by the flag flip, re-add the
#      CAPTURED route - never Set-NetIPInterface after the add, the flipped
#      flag is the accepted state (healer's converged guard now counts .10,
#      edited 2026-12-21, backup static-ip-permanent.ps1.bak-dot10-20261221),
#   4. verify by ping/HTTP.
# Needs elevation (UAC). Log: data/tmp/dot10_add.log (appends).
$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\dot10_add.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format o), $m) }

Note '=== dot10 round2 begin ==='
Note ("elevated=" + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))

$IP = '192.168.1.10'
$adapter = Get-NetAdapter -Name 'Wi-Fi' -ErrorAction SilentlyContinue
if (-not $adapter -or $adapter.Status -ne 'Up') { Note 'Wi-Fi not up - abort'; exit 1 }
$idx = $adapter.ifIndex

# 1. Lease + default route back first.
$dhcp = (Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
$lease = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
         Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne $IP }
if (-not $lease) {
    Note "no lease (dhcp=$dhcp) - renewing"
    if ($dhcp -ne 'Enabled') { try { Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction Stop } catch { Note ("Dhcp enable FAILED: " + $_.Exception.Message) } }
    & ipconfig /renew 'Wi-Fi' | Out-Null
    for ($i = 1; $i -le 6; $i++) {
        Start-Sleep -Seconds 5
        $lease = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
                 Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne $IP }
        if ($lease) { break }
    }
}
Note ("lease: " + $(if ($lease) { ($lease.IPAddress -join ',') } else { 'STILL NONE' }))

$gwBefore = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
             Sort-Object RouteMetric | Select-Object -First 1).NextHop
if (-not $gwBefore) {
    # No route yet (APIPA state): the renew may need a moment; try once more.
    & ipconfig /renew 'Wi-Fi' | Out-Null; Start-Sleep -Seconds 5
    $gwBefore = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
                 Sort-Object RouteMetric | Select-Object -First 1).NextHop
}
Note ("gw captured: " + $(if ($gwBefore) { $gwBefore } else { 'NONE - abort (cannot add .10 without a route to restore)' }))
if (-not $gwBefore) { exit 1 }

# 2. Already there?
$have = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -eq $IP }
if ($have) {
    Note ("{0} already present - ensuring route only" -f $IP)
} else {
    # Conflict guard.
    $neigh = Get-NetNeighbor -IPAddress $IP -ErrorAction SilentlyContinue |
             Where-Object { $_.State -in @('Reachable', 'Stale', 'Delay', 'Probe') -and $_.LinkLayerAddress -and $_.LinkLayerAddress -ne '00-00-00-00-00-00' } |
             Select-Object -First 1
    if ($neigh) { Note ("CONFLICT: another device answers {0} (mac={1}) - not adding" -f $IP, $neigh.LinkLayerAddress); exit 1 }
    try {
        New-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -IPAddress $IP -PrefixLength 24 -ErrorAction Stop | Out-Null
        Note 'New-NetIPAddress OK'
    } catch {
        if ($_.Exception.Message -match 'already exists') { Note 'already exists (race) - verifying' }
        else { Note ("ADD FAILED: " + $_.Exception.Message); exit 1 }
    }
}

# 3. Read back; restore ONLY the route if the flip dropped it. Never touch the
#    Dhcp flag here - that is what flushed round 1.
$after = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
         Where-Object { $_.IPAddress -eq $IP }
if (-not $after) { Note 'READBACK: .10 missing after add - abort'; exit 1 }
$gwAfter = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
            Sort-Object RouteMetric | Select-Object -First 1).NextHop
$dhcpAfter = (Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
if (-not $gwAfter) {
    New-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                 -NextHop $gwBefore -RouteMetric 1 -ErrorAction SilentlyContinue | Out-Null
    Start-Sleep -Seconds 2
    $gwAfter = (Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
                Sort-Object RouteMetric | Select-Object -First 1).NextHop
    Note ("default route re-added: " + $(if ($gwAfter) { $gwAfter } else { 'FAILED' }))
}
Note ("state after add: .10=yes dhcp=$dhcpAfter gw=$gwAfter")

# 4. Verify: .10 answers, gateway answers, :80 via .10 answers, internet alive.
Start-Sleep -Seconds 2
Note ("ping 192.168.1.10: " + (Test-Connection -ComputerName $IP -Count 2 -Quiet -ErrorAction SilentlyContinue))
Note ("ping gw: " + (Test-Connection -ComputerName $gwBefore -Count 2 -Quiet -ErrorAction SilentlyContinue))
Note ("ping 8.8.8.8: " + (Test-Connection -ComputerName '8.8.8.8' -Count 2 -Quiet -ErrorAction SilentlyContinue))
try {
    $r = Invoke-WebRequest -Uri ('http://{0}:80/' -f $IP) -TimeoutSec 6 -UseBasicParsing -ErrorAction Stop
    Note ("http :80 via .10 -> HTTP " + $r.StatusCode)
} catch { Note ("http :80 via .10 -> " + $_.Exception.Message.Substring(0, [Math]::Min(90, $_.Exception.Message.Length))) }
$final = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
         Select-Object -ExpandProperty IPAddress
Note ("final addrs: " + ($final -join ', '))
Note '=== dot10 round2 end ==='

# time: real 2026-12-26T13:03:20.412Z  |  warped 2026-12-26T13:03:21.518Z (+00:00:00.927)  |  5.0x  |  saved 0.927s  |  real 00:00:00.464  |  modelled 00:00:01.391  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
