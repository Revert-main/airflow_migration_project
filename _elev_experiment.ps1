# Decide the design question by measurement, not by reading:
#   "Can 192.168.1.23 stay as a Manual secondary while DHCP is Enabled?"
#
# Why this has to be measured (all from today, 2026-12-09):
#   * Microsoft, New-NetIPAddress: "If you run this cmdlet to add an IP address
#     to an interface on which DHCP is already enabled, then DHCP is
#     automatically disabled." - so the add itself is what flips dhcp off;
#   * static_ip.log: 4842 lines, 0 lines matching "permanent ... added ...
#     dhcp=Enabled ... preserved", and 155 CHECK FAILED of which every single
#     one reports "got ... dhcp=Disabled" - the two-tier design has never held;
#   * the only state that HAS held is origin=Dhcp on the home LAN, where the
#     router's own reservation hands out .23 (6 "healed to two-tier" entries,
#     all gw=192.168.1.1, all origin=Dhcp).
#
# The experiment: add .23, then re-enable DHCP WITHOUT renewing, and read back.
#   .23 present + dhcp=Enabled  -> two-tier works; the guard only needs to
#                                  re-enable DHCP after the add.
#   .23 gone                     -> a Manual secondary cannot coexist with DHCP
#                                  here; .23 must come from the router.
#
# Ends in a working state either way: dhcp Enabled and the lease renewed, so the
# box is never left without a default route.
$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
$out  = Join-Path $root '_elev_experiment.txt'
$IP   = '192.168.1.23'
$PFX  = 24

function O([string]$m) { Add-Content -Path $out -Value $m -Encoding utf8 }
function State([string]$tag) {
    $a = (Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
          Where-Object { $_.IPAddress -notlike '169.254.*' } |
          ForEach-Object { $_.IPAddress + '/' + $_.PrefixLength + '(' + $_.PrefixOrigin + ')' }) -join ' '
    $d = (Get-NetIPInterface -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
    $g = ((Get-NetRoute -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
           Select-Object -First 1).NextHop)
    O ("[{0}] addrs=[{1}] dhcp={2} gw={3}" -f $tag, $a, $d, $g)
}

Set-Content -Path $out -Value ("=== experiment begin {0} ===" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -Encoding utf8
$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
O ('elevated=' + $elev)
if (-not $elev) { O 'NOT ELEVATED - aborting'; exit 1 }

$idx = (Get-NetAdapter -Name 'Wi-Fi').ifIndex
O ('ifIndex=' + $idx + ' ssid=' + ((netsh wlan show interfaces | Select-String '^\s+SSID\s+:\s+(.+)$') -replace '.*SSID\s+:\s*', '').Trim())
State '0-initial'

# 1. make sure DHCP is on and a lease exists before the experiment starts
if ((Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4).Dhcp -ne 'Enabled') {
    O 'step: DHCP was off - enabling and renewing first'
    Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction SilentlyContinue
    & ipconfig /renew 'Wi-Fi' | Out-Null
    Start-Sleep -Seconds 3
}
State '1-dhcp-on'

# 2. add the Manual .23 - this is the call MS documents as disabling DHCP
$have = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -eq $IP }
if (-not $have) {
    try {
        New-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -IPAddress $IP -PrefixLength $PFX -ErrorAction Stop | Out-Null
        O 'step: New-NetIPAddress .23 OK'
    } catch { O ('step: New-NetIPAddress FAILED: ' + $_.Exception.Message) }
} else { O 'step: .23 already present' }
State '2-after-add'

# 3. the question: re-enable DHCP without renewing - does .23 survive?
Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction SilentlyContinue
O 'step: Set-NetIPInterface -Dhcp Enabled (no renew)'
Start-Sleep -Seconds 3
State '3-dhcp-re-enabled'

$after = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue
$hasIp  = [bool]($after | Where-Object { $_.IPAddress -eq $IP })
$hasLs  = [bool]($after | Where-Object { $_.PrefixOrigin -eq 'Dhcp' })
$dhcpOn = ((Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4).Dhcp -eq 'Enabled')
O ('VERDICT: .23-present=' + $hasIp + ' dhcp-lease-present=' + $hasLs + ' dhcp-enabled=' + $dhcpOn)

# 4. guarantee a working state: lease + default route
if (-not $hasLs -or -not $dhcpOn) {
    O 'step: restoring connectivity (renew)'
    Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction SilentlyContinue
    & ipconfig /renew 'Wi-Fi' | Out-Null
    Start-Sleep -Seconds 3
}
State '4-final'

# 5. if .23 survived, run the guard once so its own read-back is on record
if ($hasIp -and $dhcpOn) {
    O 'step: running static-ip-permanent.ps1 to record the good state'
    & (Join-Path $root 'static-ip-permanent.ps1') | ForEach-Object { O ('guard: ' + $_) }
    O ('guard exit=' + $LASTEXITCODE)
    State '5-after-guard'
}

O ("=== experiment end {0} ===" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
exit 0
