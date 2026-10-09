# ============================================================================
#  reap_orphans.ps1 - kill llama-server processes whose parent is gone.
#
#  Why this exists. On 2026-09-30 two ollama llama-server processes were holding 12 GB
#  of RAM between them, doing nothing. Their parent (`ollama serve`) had been killed, so
#  nothing owned them any more, and they were each holding a 40,960-token KV cache for a
#  4.87 GB model. Two of them, for nothing.
#
#  They got there by being orphaned: stopping `ollama serve` does not stop the runner it
#  spawned. So every restart left another 6 GB behind, and the box got slower each time
#  for a reason that looked like "the machine is heavy" and was not.
#
#  The rule is deliberately narrow, because the alternative is killing the model server
#  out from under the assistant:
#
#   - only processes named llama-server
#   - only when the parent PID no longer exists
#   - only when nothing is connected to their port
#   - never the one whose parent is alive (LM Studio's server is a real backend)
#
#  Anything else is left alone and reported, so a genuine problem is visible instead of
#  being deleted.
#
#  Usage:
#     .\reap_orphans.ps1           # reap and report
#     .\reap_orphans.ps1 -Quiet    # only if it actually reaped something
# ============================================================================

[CmdletBinding()]
param([switch]$Quiet)

$ErrorActionPreference = 'Continue'

function Say($msg) { if (-not $Quiet) { Write-Host $msg } }

function Get-Connections([int]$port) {
    @(Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue |
        Where-Object { $_.State -eq 'Established' }).Count
}

$reaped = 0
$kept = @()
$examined = 0

foreach ($proc in @(Get-CimInstance Win32_Process -Filter "Name LIKE '%llama-server%'" -ErrorAction SilentlyContinue)) {
    $examined++
    $live = Get-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue
    if (-not $live) { continue }

    $parentAlive = [bool](Get-Process -Id $proc.ParentProcessId -ErrorAction SilentlyContinue)
    $portM = [regex]::Match($proc.CommandLine, '--port\s+(\d+)')
    $port = if ($portM.Success) { [int]$portM.Groups[1].Value } else { 0 }
    $privGB = [math]::Round($live.PrivateMemorySize64 / 1GB, 2)

    if ($parentAlive) {
        $kept += "PID $($proc.ProcessId)  ${privGB}GB  parent $($proc.ParentProcessId) alive  in use"
        continue
    }

    if ($port -gt 0 -and (Get-Connections $port) -gt 0) {
        # Orphaned but busy. Something is still talking to it, so killing it would break a
        # live request. Left alone deliberately -- the next pass will find it idle.
        $kept += "PID $($proc.ProcessId)  ${privGB}GB  orphaned BUT has a client connected -- left alone"
        continue
    }

    Say ("  reaping PID {0}  {1} GB  parent {2} is gone, no client on :{3}" -f $proc.ProcessId, $privGB, $proc.ParentProcessId, $port)
    try {
        Stop-Process -Id $proc.ProcessId -Force -ErrorAction Stop
        $reaped++
    } catch {
        $kept += "PID $($proc.ProcessId)  ${privGB}GB  could not be killed: $($_.Exception.Message)"
    }
}

if ($examined -eq 0) { Say '  no llama-server processes running' }

if ($Quiet -and $reaped -gt 0) {
    Write-Host ("reaped {0} orphaned llama-server process(es)" -f $reaped) -ForegroundColor Yellow
}

foreach ($k in $kept) { Write-Host ("  kept    " + $k) -ForegroundColor DarkGray }

exit ($(if ($reaped -gt 0) { 0 } else { 0 }))
