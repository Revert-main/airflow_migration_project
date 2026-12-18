# Patch env.ps1: NIPIP_WINDOWS follows the live default route instead of a pinned literal.
# env.ps1 sits behind an ACL (Everyone RX, owner Administrators) that denies WSL and
# non-elevated writes, so this runs Windows-side with elevation (UAC consent route,
# documented working route for this box).
# Owner-approved 2026-12-04: same rule as data/lan_ip.cjs - measure, never pin.

$ErrorActionPreference = 'Stop'
$p = 'F:\Users\User\opencode-portable\env.ps1'
$log = 'F:\Users\User\airflow_migration_project\logs\nipip_patch.log'

function Log([string]$m) { Add-Content -Path $log -Value $m -Encoding utf8 }

try { Log ("start " + (Get-Date -Format o) + " elevated=" + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) } catch { }

try {
    $text = [IO.File]::ReadAllText($p)
} catch { Log ("read failed: " + $_.Exception.Message); exit 3 }

# Detect the file's line ending style; the patch must keep it.
$nl = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }

$lines = $text -split "`r`n|`n"
$startIdx = -1; $endIdx = -1
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($startIdx -lt 0 -and $lines[$i] -like '# --- nip.io addresses*') { $startIdx = $i }
    if ($lines[$i] -like '$env:NIPIP_MINT_HOST*') { $endIdx = $i }
}
if ($startIdx -lt 0 -or $endIdx -lt 0 -or $endIdx -lt $startIdx) {
    Log ("BLOCK NOT FOUND start=$startIdx end=$endIdx - file unchanged"); exit 2
}

$newBlock = @'
# --- nip.io addresses, fixed by the owner 2026-11-30, made live 2026-12-04 ---
# One pair: Windows is the portal host and 192.168.108.1 is the VMware NAT
# gateway the Mint VM uses to reach it. Hostnames are derived from the IPs so
# the literal address is never written twice.
# 2026-12-03/04: the host network moved again (192.168.1.10 -> 192.168.1.23 ->
# 10.153.59.212, measured from the default route, gateway 10.153.59.135). A
# pinned literal is exactly what made 192.168.1.10.nip.io answer on a foreign
# DHCP device, so the Windows side is read from the default route every time this
# file is sourced; 192.168.108.1 (VMnet8 NAT, answers :80/:445 measured
# 2026-12-16) is only the fallback when no route can be read. 192.168.1.23 was
# the old fallback but it is down since 2026-12-16 (network moved to
# 10.221.57.231), so a route-less shell must not pin a dead address.
function Get-LanIpForNip {
    try {
        $route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop |
            Sort-Object RouteMetric | Select-Object -First 1
        if ($route) {
            $addr = Get-NetIPAddress -InterfaceIndex $route.InterfaceIndex -AddressFamily IPv4 -ErrorAction Stop |
                Select-Object -First 1
            if ($addr -and $addr.IPAddress -notlike '127.*') { return $addr.IPAddress }
        }
    } catch { }
    return $null
}
$__lanip = Get-LanIpForNip
$env:NIPIP_WINDOWS = if ($__lanip) { $__lanip } else { '192.168.108.1' }
Remove-Variable __lanip -ErrorAction SilentlyContinue
$env:NIPIP_MINT    = '192.168.108.1'
'@ -split "`r`n|`n"

$result = @()
$result += $lines[0..($startIdx - 1)]
$result += $newBlock
$result += $lines[($endIdx + 1)..($lines.Count - 1)]
$newText = ($result -join $nl)

try {
    [IO.File]::WriteAllText($p, $newText, [Text.UTF8Encoding]::new($false))
} catch { Log ("write failed: " + $_.Exception.Message); exit 4 }

Log ("patched lines $startIdx..$endIdx; " + $lines.Count + " -> " + $result.Count + " lines")
'patched'

# time: real 2026-12-16T04:04:06.012Z  |  warped 2026-12-16T04:04:30.372Z (+00:00:16.145)  |  5.0x  |  saved 16.145s  |  real 00:00:08.072  |  modelled 00:00:24.217  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
