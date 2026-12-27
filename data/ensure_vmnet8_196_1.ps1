# Ensure 192.168.196.1/24 exists on VMware VMnet8 (VMware NAT host address).
# Why: Mint/Ubuntu VMs on 192.168.196.0/24 (NAT) are unreachable from host when
# VMnet8 loses 196.1 and keeps only the 192.168.1.23 alias. Symptom: ping/ssh to
# 192.168.196.128 times out; VMnet8 shows no 196.1. Idempotent. Requires elevation.
$ErrorActionPreference = 'Stop'
$TargetIp  = '192.168.196.1'
$PrefixLen = 24
$Iface     = 'VMware Network Adapter VMnet8'
$Log       = Join-Path $PSScriptRoot 'ensure_vmnet8_196_1.log'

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
if ($existing) {
    Log "OK $TargetIp already present on $Iface (state=$($existing.AddressState) skip=$($existing.SkipAsSource) origin=$($existing.PrefixOrigin)). Nothing changed."
    exit 0
}

New-NetIPAddress -InterfaceAlias $Iface -IPAddress $TargetIp -PrefixLength $PrefixLen -ErrorAction Stop | Out-Null
Log "OK $TargetIp/$PrefixLen added on $Iface."

Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $Iface |
    Format-Table IPAddress, PrefixLength, PrefixOrigin, AddressState, SkipAsSource -AutoSize |
    Out-String | ForEach-Object { Log $_ }

# time: real 2026-12-26T13:03:20.208Z  |  warped 2026-12-26T13:03:20.908Z (+00:00:00.521)  |  5.0x  |  saved 0.521s  |  real 00:00:00.260  |  modelled 00:00:00.781  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
