$ErrorActionPreference = 'Stop'
$log = 'F:\Users\User\airflow_migration_project\logs\lan_access.log'
function Log($m) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m
    Add-Content -LiteralPath $log -Value $line
    Write-Output $line
}

try {
    # Explicit inbound allow for the portal on Private networks so other LAN
    # devices can reach the portal at its live LAN address (measured below -
    # never a literal: the address moves with the network).
    $name = 'SARA-portal-80-LAN'
    $existing = Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue
    if (-not $existing) {
        New-NetFirewallRule -DisplayName $name -Direction Inbound -Action Allow `
            -Protocol TCP -LocalPort 80 -Profile Private -ErrorAction Stop | Out-Null
        Log "created firewall rule $name"
    } else {
        Log "firewall rule $name already present"
    }

    # Make sure the active Wi-Fi is Private, not Public (Public blocks inbound).
    $idx = (Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Select-Object -First 1).InterfaceIndex
    $alias = (Get-NetAdapter -InterfaceIndex $idx).Name
    $profile = (Get-NetConnectionProfile -InterfaceIndex $idx).NetworkCategory
    Log "active adapter=$alias idx=$idx profile=$profile"
    if ($profile -ne 'Private') {
        Set-NetConnectionProfile -InterfaceIndex $idx -NetworkCategory Private
        Log "set $alias profile to Private"
    }

    # Clear cached DNS so the new 9.9.9.9 resolver is used immediately.
    Clear-DnsClientCache
    Log 'DNS cache flushed'

    # Verify what Windows itself sees - through the live LAN address from the
    # default route, the same source every portal page uses.
    $lan = (Invoke-RestMethod 'http://127.0.0.1/api/system/lan-ip').value.ip
    $r = Invoke-WebRequest "http://$lan/tools/health" -UseBasicParsing -TimeoutSec 12
    Log "LAN self-check via $lan status=$($r.StatusCode) bytes=$($r.RawContentLength)"
    exit 0
} catch {
    Log ('FAIL ' + $_.Exception.Message)
    exit 1
}
