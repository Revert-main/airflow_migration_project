# Retry CiTool --remove-policy properly, after two hangs in this session.
#
# Why it hung before (measured): sac_policy_off.ps1 called
#   & CiTool.exe --list-policies    -> returned at 08:14:15, logged
#   & CiTool.exe --remove-policy X  -> started 08:14:15 (PID 2500), never
#                                       returned; had to be killed at ~08:19.
# Running CiTool without stdin makes it block forever on its
# "Press Enter to Continue" prompt (the non-elevated run printed exactly that
# before exiting 0x80070005). This script supplies stdin and a hard timeout.
#
# Current state going in (measured 08:24):
#   registry VerifiedAndReputablePolicyState = 0
#   CIPolicies\Active\{0283AC0F-...}.cip     = REMOVED (backed up to logs\)
#   events 3077/3118 still cite Policy ID {0283ac0f-...} -> loaded in memory
# So the goal is to get the CI engine to drop the loaded policy without a
# reboot. If it cannot, say so plainly; a reboot is the fallback.
#
# ELEVATED (CiTool returns 0x80070005 otherwise - measured).
$ErrorActionPreference = 'Continue'
$root    = 'C:\Users\User\airflow_migration_project'
$log     = Join-Path $root 'logs\sac_off.log'
$CITOOL  = 'C:\Windows\System32\CiTool.exe'
$TARGET  = '{0283AC0F-FFF1-49AE-ADA1-8A933130CAD6}'
$GO      = 'D:\Program Files\Go\bin\go.exe'
$GPLS    = 'F:\Users\User\go\bin\gopls.exe'
$TIMEOUT = 90000   # ms; list-policies alone took ~2 min last time

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

function Invoke-CiTool([string]$ArgLine) {
    $psi = [Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $CITOOL
    $psi.Arguments = $ArgLine
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($psi)
    # answer the "Press Enter to Continue" prompt so it cannot block
    try { $p.StandardInput.WriteLine(); $p.StandardInput.Close() } catch {}
    $out = ''
    if (-not $p.WaitForExit($TIMEOUT)) {
        try { $p.Kill($true) } catch {}
        return "TIMEOUT after ${TIMEOUT}ms - killed"
    }
    try { $out = $p.StandardOutput.ReadToEnd() + $p.StandardError.ReadToEnd() } catch {}
    $out = ($out -replace '\s+', ' ').Trim()
    if ($out.Length -gt 700) { $out = $out.Substring(0, 700) + ' ...[truncated]' }
    return "exit=$($p.ExitCode) $out"
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== sac_citool_retry begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

# 1. confirm the loaded set before changing anything
W ('list-policies -> ' + (Invoke-CiTool '--list-policies'))

# 2. remove the SAC policy by GUID (file already gone; this asks CI to drop it)
W ('remove-policy ' + $TARGET + ' -> ' + (Invoke-CiTool ('--remove-policy ' + $TARGET)))

# 3. re-read the set: is it still listed as enforced?
W ('list-policies after -> ' + (Invoke-CiTool '--list-policies'))

# 4. the only test that counts
$goOut = ''
try { $goOut = (& $GO version 2>&1 | Out-String).Trim() } catch { W ('go BLOCKED: ' + ($_.Exception.Message -split "`n")[0]) }
W ('go version -> ' + $goOut)

if ($goOut -match 'go version') {
    try { W ('gopls version -> ' + ((& $GPLS version 2>&1 | Out-String).Trim())) }
    catch { W ('gopls BLOCKED: ' + ($_.Exception.Message -split "`n")[0]) }
    W '=== sac_citool_retry end result=GO_RUNS ==='
    exit 0
}

W '=== sac_citool_retry end result=STILL_BLOCKED (in-memory policy survives; reboot required) ==='
exit 1
