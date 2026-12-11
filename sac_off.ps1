# Turn Smart App Control OFF, then prove it by running the real Go binary.
#
# Decision (session 2026-12-11, owner handed the call to the bot): go the SAC
# route rather than installing Go inside WSL, because the owner's request was
# Go in LOCAL vscode ("F:\Users\User\go setup ลงใน vscode local"). WSL Go would
# satisfy neither GOPATH=F:\Users\User\go nor a local gopls.
#
# Why the registry and not the Settings UI: measured this session that
# HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy\VerifiedAndReputablePolicyState
# = 1 is the enforced state blocking every unsigned binary (go.exe on D:,
# gopls.exe on F:, and a fresh official go1.27.4 from go.dev - with and without
# a Zone.Identifier mark). The Settings toggle writes this same value; doing it
# here means one UAC prompt instead of a navigation the owner already skipped
# once. Microsoft's own FAQ states Smart App Control can be re-enabled without
# reinstalling Windows, so this is reversible - that claim is why this file
# exists at all (the older "once off, never again" belief was wrong).
#
# The old value is appended to logs/sac_off.log before it is changed, so the
# previous state can be restored by hand if ever needed.
#
# ELEVATED. Exits 0 only if go.exe actually printed a version.
$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\sac_off.log'
$CI   = 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy'
$GO   = 'D:\Program Files\Go\bin\go.exe'
$GPLS = 'F:\Users\User\go\bin\gopls.exe'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== sac_off begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

# 0. record the state we are changing (the restore path if this is ever undone)
try {
    $cur = (Get-ItemProperty -Path $CI -Name VerifiedAndReputablePolicyState -ErrorAction Stop).VerifiedAndReputablePolicyState
    W ('before: VerifiedAndReputablePolicyState=' + $cur)
} catch {
    W ('before: value not present (' + $_.Exception.Message + ')')
    $cur = $null
}

# 1. disable enforcement. 0 = off, 1 = on (enforcement), 2 = evaluation.
try {
    if (-not (Test-Path $CI)) { New-Item -Path $CI -Force | Out-Null }
    Set-ItemProperty -Path $CI -Name VerifiedAndReputablePolicyState -Value 0 -Type DWord -ErrorAction Stop
    $back = (Get-ItemProperty -Path $CI -Name VerifiedAndReputablePolicyState).VerifiedAndReputablePolicyState
    W ('set -> read back VerifiedAndReputablePolicyState=' + $back)
} catch {
    W ('SET FAILED: ' + $_.Exception.Message)
    W '=== sac_off end result=SET_FAILED ==='
    exit 1
}

# 2. prove it: the same binary that failed seconds ago must now run. If the
#    CI policy is cached for the boot this will still be blocked - say so
#    plainly instead of claiming success from the registry alone.
$goOut = ''
try {
    $goOut = (& $GO version 2>&1 | Out-String).Trim()
    W ('go version -> ' + $goOut)
} catch {
    W ('go version BLOCKED after set: ' + $_.Exception.Message)
}

if ($goOut -match 'go version') {
    try {
        $gplOut = (& $GPLS version 2>&1 | Out-String).Trim()
        W ('gopls version -> ' + $gplOut)
    } catch {
        W ('gopls BLOCKED: ' + $_.Exception.Message)
    }
    W '=== sac_off end result=GO_RUNS ==='
    exit 0
}

W '=== sac_off end result=STILL_BLOCKED (registry off but binary refused - reboot likely needed) ==='
exit 1
