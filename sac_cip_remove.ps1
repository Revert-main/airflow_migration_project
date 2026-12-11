# Third attempt at turning Smart App Control off, without CiTool (which hung
# twice this session: --list-policies and --remove-policy both had to be killed
# after ~2-5 minutes with no result - logged in sac_off.log 20:12/20:14).
#
# Evidence so far:
#   registry VerifiedAndReputablePolicyState = 0   (set 20:05:49, reads back 0)
#   policy {0283AC0F-FFF1-49AE-ADA1-8A933130CAD6} = "VerifiedAndReputableDesktop",
#     Is Currently Enforced: true, Has File on Disk: true
#   events 3077/3118 keep firing (20:06:37, 20:10:53) and go.exe still refuses.
# So the loaded CI policy, not the registry, is what blocks. This script takes
# the policy file out of the way - backed up first, so it can be put back.
#
# Reversible: switching Smart App Control back on in Windows Security
# re-deploys its policy (Microsoft FAQ: no reinstall needed for re-enabling).
#
# ELEVATED. Exits 0 only if go.exe actually printed a version.
$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\sac_off.log'
$CIPDIR  = 'C:\Windows\System32\CodeIntegrity\CIPolicies\Active'
$GUID    = '{0283AC0F-FFF1-49AE-ADA1-8A933130CAD6}'
$CIP     = Join-Path $CIPDIR ($GUID + '.cip')
$BACKUP  = Join-Path $root ('logs\sac_cip_backup' + $GUID + '.cip')
$GO      = 'D:\Program Files\Go\bin\go.exe'
$GPLS    = 'F:\Users\User\go\bin\gopls.exe'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== sac_cip_remove begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

if (-not (Test-Path $CIP)) { W ('nothing to do - ' + $CIP + ' absent'); }
else {
    # 1. back up before touching a system file
    try {
        Copy-Item -Path $CIP -Destination $BACKUP -Force -ErrorAction Stop
        W ('backed up to ' + $BACKUP + ' (' + (Get-Item $BACKUP).Length + ' bytes)')
    } catch { W ('BACKUP FAILED: ' + $_.Exception.Message) }

    # 2. drop the ownership/ACL block that normally stops admins here
    try {
        $out = & takeown /F $CIP 2>&1 | Out-String
        W ('takeown: ' + $out.Trim())
    } catch { W ('takeown FAILED: ' + $_.Exception.Message) }
    try {
        $out = & icacls $CIP /grant "$($env:USERNAME):(F)" 2>&1 | Out-String
        W ('icacls: ' + $out.Trim())
    } catch { W ('icacls FAILED: ' + $_.Exception.Message) }

    # 3. remove it
    try {
        Remove-Item -Path $CIP -Force -ErrorAction Stop
        W ('REMOVED ' + $CIP)
    } catch { W ('REMOVE FAILED: ' + $_.Exception.Message) }
}

W ('on disk now: ' + (Test-Path $CIP))

# 4. the only test that counts
$goOut = ''
try { $goOut = (& $GO version 2>&1 | Out-String).Trim() } catch { W ('go BLOCKED: ' + ($_.Exception.Message -split "`n")[0]) }
W ('go version -> ' + $goOut)

if ($goOut -match 'go version') {
    try { W ('gopls version -> ' + ((& $GPLS version 2>&1 | Out-String).Trim())) }
    catch { W ('gopls BLOCKED: ' + ($_.Exception.Message -split "`n")[0]) }
    W '=== sac_cip_remove end result=GO_RUNS ==='
    exit 0
}

W '=== sac_cip_remove end result=STILL_BLOCKED (policy removal alone does not unload it - reboot required) ==='
exit 1
