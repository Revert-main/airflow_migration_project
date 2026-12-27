param([int]$InterfaceIndex = 7)

$ErrorActionPreference = 'Stop'
$log = 'C:\Users\User\airflow_migration_project\logs\dns_quad9.log'
function Log($msg) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
    Add-Content -LiteralPath $log -Value $line
    Write-Output $line
}

try {
    $before = (Get-DnsClientServerAddress -InterfaceIndex $InterfaceIndex -AddressFamily IPv4).ServerAddresses -join ','
    Log "before=$before"
    Set-DnsClientServerAddress -InterfaceIndex $InterfaceIndex -ServerAddresses @('9.9.9.9', '1.1.1.1')
    $after = (Get-DnsClientServerAddress -InterfaceIndex $InterfaceIndex -AddressFamily IPv4).ServerAddresses -join ','
    Log "after=$after"
    if ($after -ne '9.9.9.9,1.1.1.1') { throw "unexpected DNS state: $after" }
    Log 'OK'
    exit 0
} catch {
    Log ('FAIL ' + $_.Exception.Message)
    exit 1
}
