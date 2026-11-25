# Lets LAN clients reach the page-fix proxy on :8081.
#
# Why this exists: `networkingMode=VirtioProxy` already puts the WSL proxy's
# 0.0.0.0:8081 on the Windows host as 0.0.0.0:8081 (measured: dllhost pid
# 24384 owns 127.0.0.1:8081 AND 0.0.0.0:8081). Nothing is missing on the
# listener side -- a request to http://192.168.1.10:8081/whoisthis from Windows
# (the address measured 2026-11-06; it was 192.168.1.23 when this rule was
# written) timed out because the Public firewall profile drops it. So this is a
# firewall rule, not a portproxy, and adding a portproxy would have been the
# wrong fix.
#
# Scoped to LocalSubnet on purpose. This host also has Tailscale (100.70.176.124)
# and an ngrok tunnel publishing the portal, so a rule open to Any would put the
# proxy on the internet as well as the LAN.
#
# 8092 (localsync) is deliberately NOT opened: its POST /sync and /dagdeploy
# accept an unauthenticated write when LOCALSYNC_TOKEN is unset, and it is
# already bound to 0.0.0.0 on the Windows host by the same relay.

$ErrorActionPreference = 'Stop'
$name  = 'WSL portal-proxy 8081 (localsync page fixes, LAN only)'
$proto = 'TCP'
$port  = 8081

$existing = Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue
if ($existing) {
    Write-Output "REMOVING existing rule(s): $($existing.Count)"
    $existing | Remove-NetFirewallRule
}

New-NetFirewallRule `
    -DisplayName $name `
    -Description 'Allows LAN clients to reach the WSL portal proxy that injects the page fixes. Created 2026-07. Idempotent: re-running replaces the rule.' `
    -Direction Inbound `
    -Action Allow `
    -Protocol $proto `
    -LocalPort $port `
    -RemoteAddress LocalSubnet `
    -Profile Any `
    | Out-Null

Write-Output "ADDED inbound $proto $port, RemoteAddress=LocalSubnet"

$rule = Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue
$pf   = $rule | Get-NetFirewallPortFilter
$af   = $rule | Get-NetFirewallAddressFilter
Write-Output ("VERIFY enabled={0} action={1} port={2} remote={3}" -f `
    $rule.Enabled, $rule.Action, $pf.LocalPort, ($af.RemoteAddress -join ','))

# 8092 must stay closed. Report it rather than assume it.
$probe = Get-NetFirewallRule -ErrorAction SilentlyContinue |
    Get-NetFirewallPortFilter -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -eq '8092' }
if ($probe) {
    Write-Output "WARNING: a firewall rule references 8092: $($probe.Count)"
} else {
    Write-Output "OK: no firewall rule opens 8092"
}