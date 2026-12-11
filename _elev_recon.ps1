# One elevated trip: see the tasks a filtered token cannot read, re-register the
# guard (a fresh registration clears a stuck Running state), apply 192.168.1.23,
# then prove the SYSTEM task actually runs. Everything lands in _elev_recon.txt
# so the non-elevated caller can read it back without a second UAC prompt.
#
# Why this file exists (measured 2026-12-09 17:00-17:11):
#   * Get-ScheduledTask / schtasks for whatisthis-static-ip answer "Access is
#     denied" from THIS-DEKE\This-Project - the SYSTEM-owned DACL blocks a
#     filtered token, so the task's real state is invisible without elevation
#     (the same artifact recorded in 30-knowledge/next-steps.md:390);
#   * static_ip.log last wrote 17:00:02 while the task should fire every 5 min -
#     no entries at 17:05 or 17:10, so the guard is not running;
#   * the elevated run at 16:59 recorded lastResult=0x800710E0 =
#     "The operator or administrator has refused the request" (net helpmsg 4320),
#     which is what MultipleInstancesPolicy=IgnoreNew answers when an instance
#     is already Running - i.e. a stuck run blocks every later one;
#   * New-NetIPAddress from a non-elevated shell answers "Access is denied", so
#     .23 can only be restored from here.
$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
$out  = Join-Path $root '_elev_recon.txt'

function O([string]$m) { Add-Content -Path $out -Value $m -Encoding utf8 }

Set-Content -Path $out -Value ("=== recon begin {0} ===" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -Encoding utf8

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
O ("elevated=" + $elev)
if (-not $elev) { O 'NOT ELEVATED - aborting without touching anything'; exit 1 }

# --- 1. what the filtered token could not see --------------------------------
O ''
O '--- all scheduled tasks (name | state | principal | lastRun | lastResult) ---'
Get-ScheduledTask -ErrorAction SilentlyContinue | ForEach-Object {
    $i = $_ | Get-ScheduledTaskInfo -ErrorAction SilentlyContinue
    O ("{0}{1} | {2} | {3} | {4} | {5}" -f $_.TaskPath, $_.TaskName, $_.State,
       $_.Principal.UserId, $i.LastRunTime, ('0x{0:X8}' -f $i.LastTaskResult))
}

O ''
O '--- whatisthis-static-ip detail ---'
$t = Get-ScheduledTask -TaskName 'whatisthis-static-ip' -ErrorAction SilentlyContinue
if ($t) {
    O ("state={0} principal={1} runlevel={2} instances={3}" -f $t.State, $t.Principal.UserId,
       $t.Principal.RunLevel, $t.Settings.MultipleInstancesPolicy)
    O ("timeLimit={0} enabled={1}" -f $t.Settings.ExecutionTimeLimit, $t.Settings.Enabled)
    foreach ($tr in $t.Triggers) { O ("trigger={0} enabled={1}" -f $tr.CimClass.CimClassName, $tr.Enabled) }
    foreach ($a in $t.Actions)   { O ("action={0} {1}" -f $a.Execute, $a.Arguments) }
    $i = $t | Get-ScheduledTaskInfo -ErrorAction SilentlyContinue
    O ("lastRun={0} lastResult={1} nextRun={2} missed={3}" -f $i.LastRunTime,
       ('0x{0:X8}' -f $i.LastTaskResult), $i.NextRunTime, $i.NumberOfMissedRuns)
} else { O 'TASK NOT FOUND (even elevated - it really is missing)' }

# --- 2. re-register: a fresh registration clears a stuck Running instance -----
O ''
O '--- register ---'
try {
    $r = & (Join-Path $root 'register-static-ip.ps1') 2>&1 | Out-String
    $r -split "`r?`n" | Where-Object { $_.Trim() } | ForEach-Object { O ('register: ' + $_.Trim()) }
} catch { O ('register FAILED: ' + $_.Exception.Message) }

# --- 3. apply the permanent address ------------------------------------------
O ''
O '--- apply ---'
$before = (Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
           ForEach-Object { $_.IPAddress + '/' + $_.PrefixLength + '(' + $_.PrefixOrigin + ')' }) -join ' '
O ('before: ' + $before)
try {
    & (Join-Path $root 'static-ip-permanent.ps1') | ForEach-Object { O ('apply: ' + $_) }
    O ('apply exit=' + $LASTEXITCODE)
} catch { O ('apply FAILED: ' + $_.Exception.Message) }

# --- 4. prove the SYSTEM task itself runs (a silent task looks like a dead one)
O ''
O '--- task run proof ---'
try {
    Start-ScheduledTask -TaskName 'whatisthis-static-ip' -ErrorAction Stop
    O 'task-start: OK'
    Start-Sleep -Seconds 25
    $i = Get-ScheduledTaskInfo -TaskName 'whatisthis-static-ip' -ErrorAction SilentlyContinue
    if ($i) { O ('task-start: lastRun={0} lastResult={1}' -f $i.LastRunTime, ('0x{0:X8}' -f $i.LastTaskResult)) }
} catch { O ('task-start FAILED: ' + $_.Exception.Message) }

# --- 5. record what is actually there ----------------------------------------
O ''
O '--- final state ---'
Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    ForEach-Object { O ('addr ip=' + $_.IPAddress + '/' + $_.PrefixLength + ' origin=' + $_.PrefixOrigin + ' state=' + $_.AddressState) }
O ('dhcp=' + (Get-NetIPInterface -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp)
Get-NetRoute -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
    ForEach-Object { O ('default-gw=' + $_.NextHop + ' metric=' + $_.RouteMetric) }
$t2 = Get-ScheduledTask -TaskName 'whatisthis-static-ip' -ErrorAction SilentlyContinue
if ($t2) { O ('task state after=' + $t2.State) }
O ('ssid=' + ((netsh wlan show interfaces | Select-String '^\s+SSID\s+:\s+(.+)$') -replace '.*SSID\s+:\s*', '').Trim())

O ("=== recon end {0} ===" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
exit 0
