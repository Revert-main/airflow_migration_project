# Pin this Windows host's Wi-Fi to 192.168.1.23 as the standard address.
# Owner request 2026-12-09. Mint pins sara_host/windows_share to
# 192.168.1.23 (~/whatisthis/hosts.json on Mint) and shows it first on
# every page; this script makes the Windows side actually hold that IP
# permanently instead of borrowing it as a DHCP lease.
#
# Why v2: v1 only added a secondary alias and no-oped when a DHCP lease
# already had 192.168.1.23, so the address stayed Dhcp-origin and moved
# the moment the Wi-Fi/router changed. Measured 2026-12-09: Wi-Fi on
# SSID Kruaphinai5_5t, gateway 192.168.1.1, 192.168.1.23 PrefixOrigin=Dhcp.
#
# Modes:
#   Static (default)  Disable DHCP on Wi-Fi, set 192.168.1.23/24,
#                     gateway + DNS from the current lease (router).
#                     The IP is then 192.168.1.23 on every boot on this
#                     router. Trade-off: on a DIFFERENT Wi-Fi network this
#                     adapter gets no lease and no internet gateway until
#                     you switch back (see -Mode Dhcp). Mint still reaches
#                     this host meanwhile via VMnet8 192.168.108.1 (Manual,
#                     unchanged) and discovery updates alongside it.
#   Alias             Keep DHCP, add 192.168.1.23 as secondary static
#                     (SkipAsSource). For hotspot/other-subnet use.
#   Dhcp              Undo Static: remove the manual address, re-enable
#                     DHCP on Wi-Fi.
#
# Run once, elevated (the portal exec runner is not admin):
#   pwsh -NoProfile -ExecutionPolicy Bypass -File C:\Users\User\airflow_migration_project\set_windows_192.168.1.23.ps1
#   pwsh -NoProfile -ExecutionPolicy Bypass -File C:\Users\User\airflow_migration_project\set_windows_192.168.1.23.ps1 -Mode Dhcp
#
# Idempotent. Logs to set_windows_192.168.1.23.log beside this script.

param([ValidateSet('Static','Alias','Dhcp')][string]$Mode = 'Static')

$ErrorActionPreference = 'Stop'
$TargetIp  = '192.168.1.23'
$PrefixLen = 24
$Iface     = 'Wi-Fi'
$Log       = Join-Path $PSScriptRoot 'set_windows_192.168.1.23.log'

function Log([string]$Msg) {
    $line = "$(Get-Date -Format o) [$Mode] $Msg"
    Write-Host $line
    Add-Content -Path $Log -Value $line -Encoding UTF8
}

$identity  = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Log "FAIL not elevated - re-run from an elevated PowerShell. Nothing changed."
    exit 1
}

function Show-Wifi {
    Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $Iface -ErrorAction SilentlyContinue |
        Format-Table InterfaceAlias, IPAddress, PrefixLength, PrefixOrigin, AddressState, SkipAsSource -AutoSize |
        Out-String | ForEach-Object { Log $_ }
}

if ($Mode -eq 'Dhcp') {
    Get-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -ErrorAction SilentlyContinue |
        Where-Object { $_.PrefixOrigin -eq 'Manual' } |
        ForEach-Object { Remove-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -Confirm:$false }
    Set-NetIPInterface -InterfaceAlias $Iface -Dhcp Enabled
    Log "OK DHCP re-enabled on $Iface; restart the adapter or reconnect Wi-Fi to take a lease."
    Show-Wifi
    exit 0
}

# Static is only safe on the home 192.168.1.0/24 LAN. A pinned
# 192.168.1.23/24 with a 192.168.1.1 gateway has no route out on any other
# network: measured 2026-12-10 02:12-02:14 on the whatisTH A55 hotspot the
# adapter sat at dhcp=Disabled, gw=192.168.1.1/empty with a Manual
# 192.168.1.23 - no lease, no gateway, internet dead (the "net down" the
# owner reported). So Static refuses itself off the home LAN and degrades
# to Alias: the DHCP primary keeps following the network (internet lives)
# and 192.168.1.23 rides along as a permanent Manual secondary - the
# two-tier design that static-ip-permanent.ps1 maintains.
if ($Mode -eq 'Static') {
    $gwNow = (Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
        Where-Object { $_.InterfaceAlias -eq $Iface } | Select-Object -First 1).NextHop
    if ($gwNow -notlike '192.168.1.*') {
        Log "STATIC REFUSED: default gateway '$gwNow' is not on the home 192.168.1.0/24 LAN - pinning $TargetIp/$PrefixLen here would kill the network. Falling back to Alias mode (DHCP primary kept, $TargetIp secondary)."
        $Mode = 'Alias'
    }
}

if ($Mode -eq 'Alias') {
    $existing = Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $Iface -IPAddress $TargetIp -ErrorAction SilentlyContinue |
        Where-Object { $_.PrefixOrigin -eq 'Manual' }
    if ($existing) { Log "OK $TargetIp already a manual alias on $Iface. Nothing changed."; Show-Wifi; exit 0 }
    try {
        New-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -PrefixLength $PrefixLen `
            -SkipAsSource $true -ErrorAction Stop | Out-Null
    } catch {
        Log "SkipAsSource form failed ($($_.Exception.Message)); retrying plain secondary address."
        New-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -PrefixLength $PrefixLen -ErrorAction Stop | Out-Null
    }
    Log "OK alias $TargetIp/$PrefixLen added to $Iface (DHCP primary kept)."
    Show-Wifi
    exit 0
}

# Static (default): convert Wi-Fi itself to manual 192.168.1.23/24.
$current = Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $Iface -IPAddress $TargetIp -ErrorAction SilentlyContinue
if ($current -and $current.PrefixOrigin -eq 'Manual') {
    Log "OK $TargetIp already static (Manual) on $Iface. Nothing changed."
    Show-Wifi
    exit 0
}

$gateway = (Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
    Where-Object { $_.InterfaceAlias -eq $Iface } | Select-Object -First 1).NextHop
if (-not $gateway) { $gateway = '192.168.1.1' }
$dns = (Get-DnsClientServerAddress -InterfaceAlias $Iface -AddressFamily IPv4 -ErrorAction SilentlyContinue).ServerAddresses |
    Where-Object { $_ }
if (-not $dns) { $dns = @('192.168.1.1') }
# ${Iface}: not $Iface: -- PowerShell reads `$Iface:` as a scope modifier and
# fails the whole script at parse time (measured 2026-12-13, line 117).
Log "Converting ${Iface}: removing DHCP lease $TargetIp, setting static $TargetIp/$PrefixLen gw=$gateway dns=$($dns -join ',')."

if ($current) {
    Remove-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -Confirm:$false -ErrorAction Stop
}
Set-NetIPInterface -InterfaceAlias $Iface -Dhcp Disabled -ErrorAction Stop
New-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -PrefixLength $PrefixLen `
    -DefaultGateway $gateway -ErrorAction Stop | Out-Null
Set-DnsClientServerAddress -InterfaceAlias $Iface -ServerAddresses $dns -ErrorAction Stop
Log "OK static $TargetIp/$PrefixLen on $Iface (gateway $gateway). VMnet8 192.168.108.1 untouched."
Show-Wifi
Log "Verify from Mint: python3 ~/whatisthis/hosts.py check"
