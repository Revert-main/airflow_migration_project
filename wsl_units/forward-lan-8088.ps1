# Puts the page-fix proxy in front of the LAN.
#
# Why a portproxy and not just a firewall rule: measured 2026-10-07, WSL's
# 0.0.0.0:8081 appears on the Windows host as `dllhost` listening on both
# 127.0.0.1:8081 and 0.0.0.0:8081, but a request to the LAN address
# 192.168.1.10:8081 still timed out after the firewall rule was in place
# (192.168.1.10 as measured 2026-11-06; the address was 192.168.1.23 on
# 2026-10-07 when this measurement was taken).
# networkingMode=VirtioProxy mirrors loopback only; the 0.0.0.0 bind is real but
# nothing forwards non-loopback traffic into the distro. A firewall rule alone
# therefore cannot do this job, which is the whole reason this script exists.
#
# Port 8088, not 80: the portal (`node`, pid 18908) owns 80 on every interface,
# and taking it would mean moving the product off its own port. Not 8081 either
# -- dllhost already binds it, so a listener there would fail to bind. 8080 was
# rejected because AGENTS.md's port table already claims it for LM Studio, and
# two things claiming one port is exactly the ambiguity this project keeps
# paying for.
#
# Scoped to LocalSubnet. This host also carries Tailscale (100.70.176.124) and
# an ngrok tunnel publishing the portal; a rule open to Any would put the proxy
# on those as well. 8092 (localsync) is never forwarded: its POST /sync accepts
# an unauthenticated write while LOCALSYNC_TOKEN is unset.

$ErrorActionPreference = 'Stop'

$listenPort = 8088
$connectPort = 8081
$connectAddr = '127.0.0.1'
$fwName = 'WSL portal-proxy forward 8088 (LAN -> 127.0.0.1:8081, LAN only)'

Write-Output '--- portproxy ---'
# `netsh interface portproxy show v4tov4list` does not exist on this host's
# netsh: it answers "The following command was not found". `show all` does, and
# an empty table is not an error. Verified 2026-10-07, so do not "fix" the
# earlier attempt's use of v4tov4list -- the `add` form with v4tov4 is correct.
$before = netsh interface portproxy show all
if ($before -match ('^\s*0\.0\.0\.0\s+' + $listenPort + '\s')) {
    Write-Output "REMOVING existing listener on $listenPort"
    netsh interface portproxy delete v4tov4 listenport=$listenPort listenaddress=0.0.0.0 | Out-Null
}

netsh interface portproxy add v4tov4 `
    listenport=$listenPort listenaddress=0.0.0.0 `
    connectport=$connectPort connectaddress=$connectAddr
if ($LASTEXITCODE -ne 0) { throw "netsh portproxy add failed, exit $LASTEXITCODE" }
Write-Output "ADDED 0.0.0.0:$listenPort -> ${connectAddr}:$connectPort"

Write-Output '--- firewall ---'
$rule = Get-NetFirewallRule -DisplayName $fwName -ErrorAction SilentlyContinue
if ($rule) {
    Write-Output "REMOVING existing rule"
    $rule | Remove-NetFirewallRule
}
New-NetFirewallRule `
    -DisplayName $fwName `
    -Description 'LAN clients reach the WSL portal proxy that injects the page fixes. Created 2026-10-07. Idempotent: re-running replaces it.' `
    -Direction Inbound -Action Allow -Protocol TCP `
    -LocalPort $listenPort -RemoteAddress LocalSubnet -Profile Any | Out-Null
Write-Output "ADDED inbound TCP $listenPort, RemoteAddress=LocalSubnet"

Write-Output '--- verify ---'
netsh interface portproxy show all
$r = Get-NetFirewallRule -DisplayName $fwName
Write-Output ("firewall enabled={0} action={1} localport={2} remote={3}" -f `
    $r.Enabled, $r.Action,
    ($r | Get-NetFirewallPortFilter).LocalPort,
    ($r | Get-NetFirewallAddressFilter).RemoteAddress -join ',')

$bad = Get-NetFirewallRule -ErrorAction SilentlyContinue |
       Get-NetFirewallPortFilter -ErrorAction SilentlyContinue |
       Where-Object { $_.LocalPort -eq '8092' }
if ($bad) { Write-Output "WARNING: a firewall rule references 8092 ($($bad.Count))" }
else { Write-Output 'OK: nothing opens 8092' }