# Keep 192.168.1.23 as a PERMANENT address on Wi-Fi - two-tier design,
# owner order 2026-12-09: "changing the Wi-Fi router must not move the
# address; commit the measured IP to the permanent one."
#
#   tier 1 (follows the network): the DHCP lease stays the PRIMARY address,
#          so internet and the current LAN keep working on any router.
#   tier 2 (never moves): 192.168.1.23/24 is added as a PERSISTENT secondary
#          address - it survives reboots, router swaps and DHCP changes, and
#          is what links, the Mint side and the docs treat as "the" address.
#
# Supersedes static-ip-if-home.ps1 (conditional: static only on the home
# LAN, revert to DHCP everywhere else). That churn is exactly what the owner
# wants gone. This file never sets a static gateway and never touches DNS,
# except in the legacy heal below where the old script's leftovers are
# removed so DHCP can install the current network's own route.
#
# Rules carried over from that file (measured failures 2026-12-04/08):
#   * the critical call uses -ErrorAction Stop and the result is read back
#     and checked - a swallowed New-NetIPAddress error once left the adapter
#     on APIPA with DHCP off for hours;
#   * a failure logs what is actually there and exits without touching the
#     primary address: a missing secondary is inert, a broken primary is an
#     outage;
#   * silent when already right - the whatisthis-static-ip task runs every
#     5 minutes and must not spam the log.
#
# Legacy heal (added 2026-12-09 after the first elevate measured
# "dhcp=Disabled gw=192.168.1.1" - the old script's full-static state left
# on the adapter): DHCP Disabled on Wi-Fi is NEVER the intended end state
# under two-tier, whoever left it there. Heal = enable DHCP, drop the
# stored default routes, renew; .23 is kept, and if the lease itself
# returns .23 (the home reserved lease) the Manual duplicate is removed
# and the Dhcp form counts as permanent.
#
# Lease acquisition (measured 2026-12-09 on the home 5_5T SSID): DHCP can be
# Enabled yet lease-less for minutes when the reserved lease IS .23 - the
# client declines its own offer while a Manual .23 exists. Renew first; if
# still lease-less and 192.168.1.1 answers, swap: drop the Manual .23,
# renew, and let the reserved Dhcp .23 come back (a Dhcp-origin .23 counts
# as permanent). If the lease returns a different address, the normal add
# path below re-adds .23 as secondary; if nothing returns, the Manual .23
# is restored before exiting so the identity is never lost.
#
# Single-instance lock: the SYSTEM task and a manual elevated run must not
# apply at the same instant (measured 2026-12-09 02:06 during a Wi-Fi
# switch - interleaved applies left DHCP Disabled with the dead gateway).
# The lock is an OS file handle held until process exit; the task's 2-minute
# execution limit bounds a hung instance.
#
# Runs as SYSTEM via the whatisthis-static-ip task (boot + network-profile
# event + every 5 min), or elevated once through elevate_static_ip.ps1.
$ErrorActionPreference = 'Continue'
$LOG     = 'C:\Users\User\airflow_migration_project\static_ip.log'
$IP_PERM = '192.168.1.23'
# Second permanent address, owner choice 2026-12-21: work on this LAN still
# dials the old DHCP address .10 (knowledge 20-work.md:32,349) which the router
# no longer leases (.56 measured 2026-12-19/21), so .10 is committed as a
# Manual secondary too. Same rules as .23: addition only, never the gateway.
$IP_10 = '192.168.1.10'
$PREFIX = 24

function Log([string]$m) {
    try { Add-Content -Path $LOG -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

# --- single-instance lock ----------------------------------------------------
# Lock file lives in the project ROOT, not logs\: SYSTEM writes static_ip.log
# there (proven by the Dec-08 task history) - a logs\ lock that SYSTEM cannot
# open would silently disable the task forever on some ACLs (suspected in the
# 2026-12-09 03:06 no-add after the SSID switch back).
$lockPath = 'C:\Users\User\airflow_migration_project\static_ip_permanent.lock'
$lockStream = $null
try {
    $lockStream = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
} catch [System.UnauthorizedAccessException] {
    # Cannot lock (ACL): applying unlocked beats never applying - the race
    # window is seconds and the read-back check catches any interleaving.
    Log ('LOCK OPEN FAILED (unauthorized) - proceeding unlocked: ' + $_.Exception.Message)
} catch {
    exit 0   # another instance is already applying; this run has nothing to add
}

$adapter = Get-NetAdapter -Name 'Wi-Fi' -ErrorAction SilentlyContinue
if (-not $adapter -or $adapter.Status -ne 'Up') { exit 0 }   # no Wi-Fi: nothing to commit to
$idx = $adapter.ifIndex

# --- cooldown: the SYSTEM task also fires on NetworkProfile event 10000 and
# THIS script's own Set-NetIPInterface/ipconfig calls fire that event too.
# Measured 2026-12-10 01:59-02:14: log entries 4-19 seconds apart, each one
# renewing the lease again while the adapter sat half-configured - the churn
# that kept flipping dhcp back to Disabled. A run that passed this point less
# than 45s ago has nothing to add; skip it instead of touching the link.
$stampPath = 'C:\Users\User\airflow_migration_project\static_ip_last_apply.stamp'
try {
    $stampTicks = [int64]::Parse((Get-Content -Path $stampPath -Raw -ErrorAction Stop).Trim())
    $ageSec = ((Get-Date).Ticks - $stampTicks) / [TimeSpan]::TicksPerSecond
    if ($ageSec -ge 0 -and $ageSec -lt 45) { exit 0 }
} catch { }   # no/unreadable stamp: first run, apply
try { Set-Content -Path $stampPath -Value ([int64](Get-Date).Ticks) } catch { }

function Get-WifiState([int]$i) {
    $addrs = @(Get-NetIPAddress -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue |
               Where-Object { $_.IPAddress -notlike '169.254.*' })
    $have = $addrs | Where-Object { $_.IPAddress -eq $IP_PERM } | Select-Object -First 1
    $have10 = $addrs | Where-Object { $_.IPAddress -eq $IP_10 } | Select-Object -First 1
    # primary = the DHCP lease when there is one, else any other address
    $primary = ($addrs | Where-Object { $_.PrefixOrigin -eq 'Dhcp' -and $_.IPAddress -ne $IP_PERM } |
                Select-Object -First 1)
    if (-not $primary) {
        $primary = $addrs | Where-Object { $_.IPAddress -ne $IP_PERM } | Select-Object -First 1
    }
    $dhcp = (Get-NetIPInterface -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp
    $gw   = (Get-NetRoute -InterfaceIndex $i -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
             Sort-Object RouteMetric | Select-Object -First 1).NextHop
    return @{ Addrs = $addrs; Have = $have; Have10 = $have10; Primary = $primary; Dhcp = $dhcp; Gw = $gw }
}

$st = Get-WifiState $idx

# --- .10 guard (2026-12-21): nothing below may run when the second permanent
# address is present with a live default route. Measured the same day: the
# legacy heal flushed .10 just 19s after it was added (05:43:55, primary was
# reported as 192.168.1.10) and the CHECK FAILED path re-flips Dhcp. The
# gateway ping retries: measured transient false-negative right after the
# source address changes (round2 ping 05:43:41 alive, healer 05:43:55 dead,
# alive again minutes later) - a single 800ms probe there destroyed .10.
# Off-home (gateway genuinely dead) the heal below still runs and flushes .10,
# which is correct: .10 is a home-LAN address.
if ($st.Have10 -and $st.Gw) {
    $p2 = New-Object System.Net.NetworkInformation.Ping
    $alive2 = $false
    foreach ($try in 1..3) {
        try { $alive2 = ($p2.Send($st.Gw, 1000).Status -eq 'Success') } catch {}
        if ($alive2) { break }
        Start-Sleep -Seconds 2
    }
    if ($alive2) { exit 0 }
    Log (".10 present but gateway {0} not answering after 3 tries - healing (flushing .10 is intended off-home)" -f $st.Gw)
}

# --- converged two-address state (2026-12-11 v2) -----------------------------
# Adding the Manual .23 flips the Dhcp flag to Disabled on this build;
# the lease address may or may not survive the flip (measured 2026-12-12
# 00:02: only .23 remained). Re-adding the captured default route
# restores reachability without touching DHCP mode. .23 + a live gateway
# is converged either way - exit silently instead of healing it back
# into the churn loop. The gateway ping is the liveness proof: on a
# different network (phone hotspot) the old gateway does not answer and
# the heal below runs. 2026-12-21: .10 (the second Manual permanent,
# $IP_10) counts the same as .23 here - the heal below would flush it.
if ($st.Dhcp -eq 'Disabled' -and ($st.Have -or $st.Have10) -and $st.Gw) {
    $ping = New-Object System.Net.NetworkInformation.Ping
    $gwAlive = $false
    try { $gwAlive = ($ping.Send($st.Gw, 800).Status -eq 'Success') } catch {}
    if ($gwAlive) { exit 0 }
    Log ("two-address state present but gateway {0} not answering - healing" -f $st.Gw)
}

# --- legacy heal: full-static leftover (DHCP Disabled) -----------------------
if ($st.Dhcp -eq 'Disabled') {
    Log ("legacy full-static detected (permanent-present={0} primary={1} gw={2}) - healing to two-tier (DHCP on, renew, keep {3})" -f `
         [bool]$st.Have, $st.Primary.IPAddress, $st.Gw, $IP_PERM)
    # Up to three attempts: measured 2026-12-10 02:13:02 and 02:14:46 the Set
    # returned OK yet the read-back seconds later still said dhcp=Disabled, so
    # one shot is not enough - each attempt re-resolves the adapter by name
    # (the ifIndex captured before a Wi-Fi bounce may no longer be the live
    # one) and only stops when the read-back actually reports Enabled.
    $healed = $false
    for ($h = 1; $h -le 3 -and -not $healed; $h++) {
        $idx = (Get-NetAdapter -Name 'Wi-Fi' -ErrorAction SilentlyContinue).ifIndex
        if (-not $idx) { Log 'HEAL FAILED: Wi-Fi adapter disappeared mid-heal'; exit 1 }
        try {
            Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction Stop
            # Drop stored default routes so the renew installs THIS network's
            # gateway (pattern proven by Revert-ToDhcp in the superseded script).
            Get-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
                ForEach-Object { Remove-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 `
                                 -DestinationPrefix '0.0.0.0/0' -Confirm:$false -ErrorAction SilentlyContinue }
            & ipconfig /renew 'Wi-Fi' | Out-Null
            Start-Sleep -Seconds 2
        } catch {
            Log ("HEAL FAILED attempt {0}/3 (permanent-present={1} gw={2}): {3}" -f `
                 $h, [bool]$st.Have, $st.Gw, $_.Exception.Message)
            exit 1
        }
        $st = Get-WifiState $idx
        $healed = ($st.Dhcp -eq 'Enabled')
        if (-not $healed) { Log ("heal attempt {0}/3 read back dhcp={1} - retrying" -f $h, $st.Dhcp) }
    }
    $st = Get-WifiState $idx
    # Lease returned .23 itself (home reserved lease): remove the Manual
    # duplicate, a Dhcp-origin .23 is permanent enough there.
    $haveDhcp = $st.Addrs | Where-Object { $_.IPAddress -eq $IP_PERM -and $_.PrefixOrigin -eq 'Dhcp' } | Select-Object -First 1
    $haveMan  = $st.Addrs | Where-Object { $_.IPAddress -eq $IP_PERM -and $_.PrefixOrigin -eq 'Manual' } | Select-Object -First 1
    if ($haveDhcp -and $haveMan) {
        $haveMan | Remove-NetIPAddress -Confirm:$false -ErrorAction SilentlyContinue
        $st = Get-WifiState $idx
    }
    $leaseNow = $st.Addrs | Where-Object { $_.PrefixOrigin -eq 'Dhcp' } | Select-Object -First 1
    if ($st.Have -and $st.Dhcp -eq 'Enabled' -and $leaseNow) {
        Log ("healed to two-tier (primary={0} dhcp=Enabled gw={1} permanent={2} origin={3})" -f `
             $st.Primary.IPAddress, $st.Gw, $IP_PERM, $st.Have.PrefixOrigin)
        exit 0
    }
    # Healed DHCP but no lease yet (the renew declined while Manual .23 sits
    # on the home subnet) or .23 absent off-home: fall through - the lease
    # block below renews/swaps, the add path installs .23 as secondary.
}

# --- lease acquisition: DHCP on but no lease address -------------------------
$st = Get-WifiState $idx
$lease = $st.Addrs | Where-Object { $_.PrefixOrigin -eq 'Dhcp' } | Select-Object -First 1
if ($st.Dhcp -eq 'Enabled' -and -not $lease) {
    Log ("no DHCP lease (permanent-present={0} gw={1}) - renewing" -f [bool]$st.Have, $st.Gw)
    try { & ipconfig /renew 'Wi-Fi' | Out-Null; Start-Sleep -Seconds 3 } catch {}
    $st = Get-WifiState $idx
    $lease = $st.Addrs | Where-Object { $_.PrefixOrigin -eq 'Dhcp' } | Select-Object -First 1

    $swappedManual = $false
    if (-not $lease -and $st.Have -and $st.Have.PrefixOrigin -eq 'Manual') {
        $ping = New-Object System.Net.NetworkInformation.Ping
        $gwAlive = $false
        try { $gwAlive = ($ping.Send('192.168.1.1', 800).Status -eq 'Success') } catch {}
        if ($gwAlive) {
            Log "lease still absent with live 192.168.1.1 - swapping Manual .23 for the reserved lease"
            $st.Have | Remove-NetIPAddress -Confirm:$false -ErrorAction SilentlyContinue
            $swappedManual = $true
            try { & ipconfig /renew 'Wi-Fi' | Out-Null; Start-Sleep -Seconds 3 } catch {}
            $st = Get-WifiState $idx
            $lease = $st.Addrs | Where-Object { $_.PrefixOrigin -eq 'Dhcp' } | Select-Object -First 1
        }
    }

    if (-not $lease) {
        if ($swappedManual -and -not $st.Have) {
            # Restore the identity we just gave up - a missing lease is an
            # alert, a missing .23 as well would be an outage of identity.
            try {
                New-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -IPAddress $IP_PERM `
                                 -PrefixLength $PREFIX -ErrorAction Stop | Out-Null
                Log "Manual .23 restored after swap-renew returned no lease"
            } catch {
                Log ("RESTORE FAILED after swap: {0}" -f $_.Exception.Message)
            }
        }
        Log ("LEASE MISSING after renew (permanent-present={0} gw={1}) - retrying next run" -f `
             [bool](Get-WifiState $idx).Have, $st.Gw)
        exit 1
    }
    # lease present: fall through - the already-correct check exits when
    # .23 is here, otherwise the add path installs it as secondary.
}

# Already two-tier correct: permanent present (either origin) + DHCP Enabled.
$st = Get-WifiState $idx
if ($st.Have -and $st.Dhcp -eq 'Enabled') { exit 0 }

# Conflict guard: only meaningful when the primary network itself is
# 192.168.1.0/24 (a foreign router in that range could own .23 already).
# Off that range the neighbor query returns nothing and we proceed - which
# is the common case (measured 2026-12-09: current LAN is 10.204.95.0/24).
$primary = $st.Primary
if ($primary -and $primary.IPAddress -like '192.168.1.*') {
    $neigh = Get-NetNeighbor -IPAddress $IP_PERM -ErrorAction SilentlyContinue |
             Where-Object { $_.State -in @('Reachable', 'Stale', 'Delay', 'Probe') } |
             Select-Object -First 1
    if ($neigh) {
        Log ("SKIPPED: another device answers {0} on this 192.168.1.x network (mac={1}); primary={2}" -f `
             $IP_PERM, $neigh.LinkLayerAddress, $primary.IPAddress)
        exit 0
    }
}

# --- apply the permanent address (addition only, no gateway, no DNS) ---------
try {
    New-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -IPAddress $IP_PERM `
                     -PrefixLength $PREFIX -ErrorAction Stop | Out-Null
} catch {
    if ($_.Exception.Message -match 'already exists') {
        # Lost a race with a concurrent instance that added .23 first
        # (measured 2026-12-09 03:08:17: task + manual elevate overlapped
        # across the lock-file move). Present is present - verify below.
        Log ("permanent {0} already present at add time (concurrent instance won the race) - verifying" -f $IP_PERM)
    } else {
        Log ("ADD FAILED (primary={0} dhcp={1} gw={2}): {3}" -f `
             $primary.IPAddress, $st.Dhcp, $st.Gw, $_.Exception.Message)
        exit 1
    }
}

# --- read back and check, instead of assuming ------------------------------
$after = Get-WifiState $idx
$back  = $after.Have

$okIp  = ($back -and $back.PrefixLength -eq $PREFIX -and $back.PrefixOrigin -in @('Manual', 'Dhcp'))
$okDh  = ($after.Dhcp -eq 'Enabled')                 # two-tier invariant: DHCP stays on
$okGw  = ($after.Gw -eq $st.Gw)                      # default route must be untouched

if ($okIp -and $okDh -and $okGw) {
    Log ("permanent {0}/{1} added (primary={2} dhcp=Enabled gw={3} preserved)" -f `
         $IP_PERM, $PREFIX, $primary.IPAddress, $after.Gw)
} else {
    # Report what is actually there, not what was requested. The secondary
    # address alone is inert even if origin/length look odd; DHCP or gateway
    # drift is the part that needs a human.
    Log ("CHECK FAILED: want {0}/{1}+dhcp=Enabled+gw={2} but got ip={3} origin={4} len={5} dhcp={6} gw={7}" -f `
         $IP_PERM, $PREFIX, $st.Gw, $back.IPAddress, $back.PrefixOrigin, $back.PrefixLength,
         $after.Dhcp, $after.Gw)
    # Repair in the same run (2026-12-11): on this build adding the Manual
    # secondary can flip DHCP to Disabled and drop the default route (log
    # loop 2026-12-11 23:xx). Exiting here left the primary broken and the
    # next heal churned it again - a missing secondary is inert, a broken
    # primary is an outage. Restore DHCP + the gateway captured before the
    # add (that gateway is THIS network's own - home 192.168.1.1 or a phone
    # hotspot's - never a hard-coded one), then re-check.
    $gwBefore = $st.Gw
    # Route first, DHCP mode untouched: Set-NetIPInterface -Dhcp Enabled
    # flushes the just-added Manual address on this build (measured
    # 2026-12-11 23:31 repair read-back: Have gone). Re-adding the
    # captured gateway restores reachability with both addresses kept.
    if ($gwBefore) {
        New-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                     -NextHop $gwBefore -RouteMetric 1 -ErrorAction SilentlyContinue | Out-Null
        Start-Sleep -Seconds 2
    }
    $after2 = Get-WifiState $idx
    if ($after2.Have -and $after2.Gw) {
        Log ("permanent {0} added (primary={1} gw={2} preserved; dhcp flag={3})" -f `
             $IP_PERM, $primary.IPAddress, $after2.Gw, $after2.Dhcp)
        exit 0
    }
    # Addresses did not survive the flip: fall back to DHCP mode + route.
    try {
        Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled -ErrorAction Stop
        if ($gwBefore) {
            New-NetRoute -InterfaceIndex $idx -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' `
                         -NextHop $gwBefore -RouteMetric 1 -ErrorAction SilentlyContinue | Out-Null
        }
        Start-Sleep -Seconds 2
    } catch {
        Log ("REPAIR FAILED after add: {0}" -f $_.Exception.Message)
    }
    $after2 = Get-WifiState $idx
    if ($after2.Have -and $after2.Dhcp -eq 'Enabled' -and $after2.Gw) {
        Log ("repaired after add (primary={0} dhcp=Enabled gw={1} permanent={2} preserved)" -f `
             $primary.IPAddress, $after2.Gw, $IP_PERM)
        exit 0
    }
    # Repair did not hold: roll back only the Manual secondary this run
    # added and keep the primary working; the next run retries cleanly.
    if ($back -and $back.PrefixOrigin -eq 'Manual') {
        $back | Remove-NetIPAddress -Confirm:$false -ErrorAction SilentlyContinue
        Log ("rolled back Manual {0} (primary preserved; repair read-back dhcp={1} gw={2})" -f `
             $IP_PERM, $after2.Dhcp, $after2.Gw)
    }
    exit 1
}
exit 0
