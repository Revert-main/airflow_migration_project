# screensys_watch.ps1 - poll :8097 + screensys process, log every change,
# and RESTART a copy that dies while we are watching.
#
# Purpose: catch WHEN screensys dies and whether a pid vanishes cleanly
# (external Stop-Process/taskkill) or the listener drops first. 2026-12-26:
# three silent deaths today with no traceback in err.log, killer unknown.
# The same day the root cause of one death path was found in start_all.ps1
# Start-ServiceProcess: a single failed 30s health probe under RAM thrash made
# it reclaim a healthy, hours-old copy (now fixed with a second-opinion probe).
# This watcher is the safety net for whatever remains.
#
# Restart policy: only for deaths OBSERVED while watching (a copy that is
# already down when the watcher starts stays down -- start_all / the /programs
# toggle own that decision), capped at 5 restarts per rolling hour so a
# crash-looping screensys cannot burn CPU. To stop screensys for good, stop
# this watcher first (pid logged on start), otherwise it will resurrect it.
[CmdletBinding()]
param([int]$IntervalSec = 3)

$ErrorActionPreference = 'SilentlyContinue'
$Log = Join-Path $PSScriptRoot '..\logs\screensys_watch.log'
function Say($m) { Add-Content -Path $Log -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) }

# Same resolution order as start_all.ps1: C: first, F: as the flip-flop fallback
# (measured 2026-12-18: the screensys trio flips C: <-> F: between boots).
$PyExe = @('C:\Python314\python.exe', 'F:\Python314\python.exe') |
         Where-Object { Test-Path $_ } | Select-Object -First 1
$SysDir = @('C:\screensys', 'F:\screensys') |
          Where-Object { Test-Path (Join-Path $_ 'screensys.py') } | Select-Object -First 1

$restarts = @()   # timestamps of restart attempts, pruned to the last hour
Say ("watcher start pid={0} interval={1}s restart={2} py={3} dir={4}" -f `
     $PID, $IntervalSec, [bool]($PyExe -and $SysDir), $PyExe, $SysDir)

$lastPid = $null
$lastPort = $null
while ($true) {
    $py = Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
          Where-Object { $_.CommandLine -match 'screensys\.py' }
    $curPid = if ($py) { ($py | ForEach-Object { $_.ProcessId }) -join ',' } else { '' }
    $owner = (Get-NetTCPConnection -LocalPort 8097 -State Listen -ErrorAction SilentlyContinue |
              Select-Object -ExpandProperty OwningProcess -Unique) -join ','
    if ($curPid -ne $lastPid) {
        if ($lastPid -eq $null -and $curPid -ne '') { Say ("UP   pids={0}" -f $curPid) }
        elseif ($curPid -eq '' -and $lastPid) {
            Say ("DEAD pids were={0} port_owner_was={1}" -f $lastPid, $lastPort)
            # -- observed death: heal it --
            $cutoff = (Get-Date).AddHours(-1)
            $restarts = @($restarts | Where-Object { $_ -gt $cutoff })
            if (-not ($PyExe -and $SysDir)) {
                Say "RESTART skipped: python/screensys dir not found on C: or F:"
            } elseif ($restarts.Count -ge 5) {
                Say ("RESTART cap reached ({0} in the last hour) -- observing only" -f $restarts.Count)
            } else {
                $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
                $out = Join-Path (Split-Path $Log) ("screensys-{0}.out.log" -f $stamp)
                $err = Join-Path (Split-Path $Log) ("screensys-{0}.err.log" -f $stamp)
                Start-Process -FilePath $PyExe -ArgumentList (Join-Path $SysDir 'screensys.py') `
                              -WorkingDirectory $SysDir -WindowStyle Hidden `
                              -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
                $restarts += Get-Date
                Say ("RESTART attempt {0}/5 launched (log screensys-{1})" -f $restarts.Count, $stamp)
            }
        }
        elseif ($curPid) { Say ("PID  {0} -> {1}" -f $lastPid, $curPid) }
        $lastPid = $curPid
    }
    if ($owner -ne $lastPort) {
        Say ("PORT 8097 owner: '{0}' -> '{1}'" -f $lastPort, $owner)
        $lastPort = $owner
    }
    Start-Sleep -Seconds $IntervalSec
}
