# Add 192.168.1.23/24 as a secondary address on the VMware VMnet8 adapter.
#
# Why VMnet8 and not Wi-Fi: measured 2026-12-13, putting .23 on Wi-Fi (the
# internet-carrying adapter, 10.193.147.26 DHCP) reset the DHCP client, broke
# connectivity twice, and Windows dropped the tentative address both times.
# VMnet8 carries no default route, so a second address there cannot affect
# source selection for internet traffic, and the VMs (Mint at 192.168.108.128
# uses this host as its gateway) reach the address by local delivery.
#
# Idempotent. Logs beside this script. Requires elevation.
$ErrorActionPreference = 'Stop'
$TargetIp  = '192.168.1.23'
$PrefixLen = 24
$Iface     = 'VMware Network Adapter VMnet8'
# Log beside this script (derived, not a drive literal: the F: copy died in the
# 2026-12 move and Add-Content to a dead path throws under $ErrorActionPreference=Stop).
$Log       = Join-Path $PSScriptRoot 'add_ip23_vmnet8.log'

function Log([string]$Msg) {
    $line = "$(Get-Date -Format o) $Msg"
    Write-Host $line
    Add-Content -Path $Log -Value $line -Encoding UTF8
}

$identity  = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Log "FAIL not elevated - nothing changed."
    exit 1
}

$existing = Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $Iface -IPAddress $TargetIp -ErrorAction SilentlyContinue
if ($existing -and $existing.PrefixOrigin -eq 'Manual') {
    Log "OK $TargetIp already present on $Iface (state=$($existing.AddressState) skip=$($existing.SkipAsSource)). Nothing changed."
    exit 0
}

try {
    New-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -PrefixLength $PrefixLen `
        -SkipAsSource $true -ErrorAction Stop | Out-Null
    Log "OK alias $TargetIp/$PrefixLen added on $Iface with SkipAsSource=true."
} catch {
    Log "SkipAsSource form failed ($($_.Exception.Message)); retrying plain secondary address."
    New-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -PrefixLength $PrefixLen -ErrorAction Stop | Out-Null
    Log "OK alias $TargetIp/$PrefixLen added on $Iface (plain, no SkipAsSource)."
}

Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $Iface |
    Format-Table IPAddress, PrefixLength, PrefixOrigin, AddressState, SkipAsSource -AutoSize |
    Out-String | ForEach-Object { Log $_ }

# time: real 2026-12-26T13:03:20.116Z  |  warped 2026-12-26T13:03:20.632Z (+00:00:00.336)  |  5.0x  |  saved 0.336s  |  real 00:00:00.168  |  modelled 00:00:00.504  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
