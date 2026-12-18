# Open the service ports to EVERY machine on the local networks.
#
# Why this exists (measured 2026-12-16):
#   - Wi-Fi adapter is category Public -> the Public firewall profile is the
#     only one filtering traffic on 10.62.88.0/24, and its default inbound is block.
#   - Domain/Private profiles are Disabled (firewall off) so VMnet paths
#     (Mint -> 192.168.108.1) were already wide open; the gap was the Wi-Fi LAN.
#   - Rule "SARA-portal-80-LAN" is Profile=Private -> inactive while Wi-Fi is Public.
#   - No allow rule existed at all for 5000 / 8022 / 8788 / 8091, and 4096 was
#     scoped to 192.168.108.0/24 only (SARA-mint-vmnet).
#
# Remote scope: the owner explicitly authorized internet-wide exposure
# (2026-12-16: "อนุญาตให้เปิดอินเทอร์เน็ตทั้งหมด รวมถึงทุกเครื่องเครือข่าย
# ท้องถิ่น"), so RemoteAddress = Any. Note this box sits behind NAT
# (gateway 10.62.88.217): inbound from the internet only lands here if the
# router also port-forwards; LAN machines reach these ports directly either way.
#
# Must run elevated. Log: logs\lan_access.log

$ErrorActionPreference = 'Stop'
$log = 'F:\Users\User\airflow_migration_project\logs\lan_access.log'

function Log($m) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m
    Add-Content -LiteralPath $log -Value $line
    Write-Output $line
}

# Service ports measured listening on 0.0.0.0 (portal, https, opencode gateway,
# infinity-api, mode-chat, whatisthis, WSL Airflow via VirtioProxy relay,
# code-server :8090 + its doors :8095/:8088/:8096/:8443).
# 8090/8095/8088/8096/8443 = code-server + its doors; 21 + 50000-50100 = the
# owner's LAN FTP (ftp_server/ftp_server.py); 2121-2124 = existing SaraInfinity
# FTP/FTPS (chocolate_server/ftp_server.cjs) which had no inbound rule at all.
$ports = 80, 443, 4096, 5000, 8022, 8788, 8091, 8090, 8095, 8088, 8096, 8443, 21, '50000-50100', 2121, 2122, 2123, 2124

$created = @()
$skipped = @()
foreach ($p in $ports) {
    $name = "LAN-open TCP $p"
    $existing = Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue
    if (-not $existing) {
        New-NetFirewallRule -DisplayName $name -Direction Inbound -Action Allow `
            -Protocol TCP -LocalPort $p -RemoteAddress 'Any' `
            -Profile Any -ErrorAction Stop | Out-Null
        Log "created firewall rule '$name' (TCP $p, RemoteAddress=Any, all profiles)"
        $created += $name
    } else {
        $disabled = -not $existing.Enabled
        if ($disabled) { Enable-NetFirewallRule -DisplayName $name; Log "re-enabled '$name'" }
        $remote = @(($existing | Get-NetFirewallAddressFilter).RemoteAddress) -join ','
        if ($remote -ne 'Any') {
            Set-NetFirewallRule -DisplayName $name -RemoteAddress 'Any'
            Log "'$name' RemoteAddress $remote -> Any"
        }
        $skipped += $name
    }
}

# The old portal rule was Private-only; make it match the live profile set too.
$portal = Get-NetFirewallRule -DisplayName 'SARA-portal-80-LAN' -ErrorAction SilentlyContinue
if ($portal -and $portal.Profile -ne 'Any') {
    Set-NetFirewallRule -DisplayName 'SARA-portal-80-LAN' -Profile Any
    Log "SARA-portal-80-LAN profile -> Any (was: $($portal.Profile))"
}

# Report the effective allow set for the ports we care about.
Write-Output '--- effective rules for service ports ---'
Get-NetFirewallRule -Direction Inbound -Enabled True -Action Allow |
    Where-Object { ($_ | Get-NetFirewallPortFilter -ErrorAction SilentlyContinue).LocalPort } |
    ForEach-Object {
        $pf = $_ | Get-NetFirewallPortFilter
        $af = $_ | Get-NetFirewallAddressFilter
        foreach ($lp in @($pf.LocalPort)) {
            if ([string]$lp -in @($ports | ForEach-Object { $_.ToString() })) {
                [pscustomobject]@{
                    Port    = $lp
                    Name    = $_.DisplayName
                    Profile = [string]$_.Profile
                    Remote  = (@($af.RemoteAddress) -join ',')
                }
            }
        }
    } | Sort-Object Port -Unique | Format-Table -AutoSize | Out-String | Write-Output

Log ("done. created={0} existing={1}" -f $created.Count, $skipped.Count)
exit 0
