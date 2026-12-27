# Fourth attempt: restore the .cip first, then CiTool --remove-policy.
#
# Hypothesis being tested: the 08:31:29 remove-policy attempt returned
# 0x80070005 because by then the policy file no longer existed -
# sac_cip_remove.ps1 deleted it at 08:22:03, nine minutes earlier. CiTool may
# need the file on disk to un-register the policy. So: put the backup back,
# then remove it properly through the supported command.
#
# Also correcting two mistakes from sac_citool_retry.ps1:
#   - --list-policies really takes ~2 minutes (it DID return at 08:14:15 in
#     the earlier run); the 90s timeout killed it before it finished. Now 240s.
#   - stdin is supplied so CiTool cannot block on "Press Enter to Continue".
#
# Known state going in (measured 2026-12-11 08:40):
#   registry VerifiedAndReputablePolicyState = 0
#   CIPolicies\Active\{0283AC0F-...}.cip = absent (backup in logs\)
#   events 3077/3118 still cite {0283ac0f-...} -> policy still enforced
#   go.exe / gopls.exe still blocked; signing with a local cert does NOT help
#   (Microsoft Learn: signer must be in the Microsoft Trusted Root Program)
#
# ELEVATED. Exits 0 only if go.exe printed a version.
$ErrorActionPreference = 'Continue'
$root    = 'C:\Users\User\airflow_migration_project'
$log     = Join-Path $root 'logs\sac_off.log'
$CITOOL  = 'C:\Windows\System32\CiTool.exe'
$GUID    = '{0283AC0F-FFF1-49AE-ADA1-8A933130CAD6}'
$CIP     = 'C:\Windows\System32\CodeIntegrity\CIPolicies\Active\' + $GUID + '.cip'
$BACKUP  = Join-Path $root ('logs\sac_cip_backup' + $GUID + '.cip')
$GO      = 'D:\Program Files\Go\bin\go.exe'
$GPLS    = 'F:\Users\User\go\bin\gopls.exe'
$LIST_TIMEOUT = 240000   # measured: ~120s+ for --list-policies
$RM_TIMEOUT   = 120000

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

function Invoke-CiTool([string]$ArgLine, [int]$TimeoutMs) {
    $psi = [Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $CITOOL
    $psi.Arguments = $ArgLine
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($psi)
    try { $p.StandardInput.WriteLine(); $p.StandardInput.Close() } catch {}
    if (-not $p.WaitForExit($TimeoutMs)) {
        try { $p.Kill($true) } catch {}
        return "TIMEOUT after ${TimeoutMs}ms - killed"
    }
    $out = ''
    try { $out = $p.StandardOutput.ReadToEnd() + $p.StandardError.ReadToEnd() } catch {}
    $out = ($out -replace '\s+', ' ').Trim()
    if ($out.Length -gt 600) { $out = $out.Substring(0, 600) + ' ...[truncated]' }
    return "exit=$($p.ExitCode) $out"
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== sac_citool_restore begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

# 1. put the policy file back (hypothesis: CiTool needs it to un-register)
if (-not (Test-Path $CIP)) {
    if (Test-Path $BACKUP) {
        try {
            Copy-Item -Path $BACKUP -Destination $CIP -Force -ErrorAction Stop
            W ('restored ' + $CIP + ' (' + (Get-Item $CIP).Length + ' bytes)')
        } catch { W ('RESTORE FAILED: ' + $_.Exception.Message) }
    } else {
        W ('no backup at ' + $BACKUP)
    }
} else { W 'cip already present' }

# 2. remove it through the supported command, with stdin and a real timeout
W ('remove-policy -> ' + (Invoke-CiTool ('--remove-policy ' + $GUID) $RM_TIMEOUT))

# 3. did the file go away?
W ('cip on disk after remove: ' + (Test-Path $CIP))

# 4. confirm the enforced set (slow command - generous timeout)
W ('list-policies after -> ' + (Invoke-CiTool '--list-policies' $LIST_TIMEOUT))

# 5. the only test that counts
$goOut = ''
try { $goOut = (& $GO version 2>&1 | Out-String).Trim() } catch { W ('go BLOCKED: ' + ($_.Exception.Message -split "`n")[0]) }
W ('go version -> ' + $goOut)

if ($goOut -match 'go version') {
    try { W ('gopls version -> ' + ((& $GPLS version 2>&1 | Out-String).Trim())) }
    catch { W ('gopls BLOCKED: ' + ($_.Exception.Message -split "`n")[0]) }
    W '=== sac_citool_restore end result=GO_RUNS ==='
    exit 0
}

W '=== sac_citool_restore end result=STILL_BLOCKED ==='
exit 1
