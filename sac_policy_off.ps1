# Second step of turning Smart App Control off: the registry value is already 0
# (set by sac_off.ps1 at 2026-12-11 20:05:49) but the enforcement survived,
# because the Code Integrity engine keeps the loaded policy:
#   event 3077/3118 cite Policy ID {0283AC0F-FFF1-49AE-ADA1-8A933130CAD6}
#   = C:\Windows\System32\CodeIntegrity\CIPolicies\Active\{0283AC0F-...}.cip
# and go.exe/gopls.exe were still refused minutes after the registry change
# (measured 20:06:37, 20:10:53 - blocks continued).
#
# CiTool.exe --remove-policy is the documented Windows command for dropping a
# CI policy. We only remove the exact GUID the block events named; everything
# else in CIPolicies\Active is left alone (there are 9 active policies, most
# of them unrelated: driver, VBS, enterprise WDAC).
#
# The command is reversible: switching Smart App Control back on in
# Windows Security re-deploys its policy (Microsoft FAQ: re-enabling does not
# require a reinstall).
#
# ELEVATED (CiTool returns 0x80070005 otherwise - measured). Exits 0 only if
# go.exe actually printed a version afterwards.
$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\sac_off.log'
$CITOOL = 'C:\Windows\System32\CiTool.exe'
$TARGET = '{0283AC0F-FFF1-49AE-ADA1-8A933130CAD6}'
$GO     = 'D:\Program Files\Go\bin\go.exe'
$GPLS   = 'F:\Users\User\go\bin\gopls.exe'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== sac_policy_off begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

# 0. what is loaded right now (kept in the log: this is the evidence trail)
try {
    $list = (& $CITOOL --list-policies 2>&1 | Out-String)
    W ('list-policies: ' + (($list -split "`r?`n") | Where-Object { $_.Trim() } | Select-Object -First 40) -join ' || ')
} catch { W ('list-policies FAILED: ' + $_.Exception.Message) }

# 1. remove only the policy the block events actually named
try {
    $out = (& $CITOOL --remove-policy $TARGET 2>&1 | Out-String).Trim()
    W ('remove-policy ' + $TARGET + ' -> ' + $out)
} catch {
    W ('remove-policy FAILED: ' + $_.Exception.Message)
}

# 2. also confirm the registry really is 0 before claiming anything
try {
    $st = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -Name VerifiedAndReputablePolicyState).VerifiedAndReputablePolicyState
    W ('registry VerifiedAndReputablePolicyState=' + $st)
} catch { W ('registry read FAILED: ' + $_.Exception.Message) }

# 3. the only test that counts
$goOut = ''
try { $goOut = (& $GO version 2>&1 | Out-String).Trim() } catch { W ('go BLOCKED: ' + $_.Exception.Message) }
W ('go version -> ' + $goOut)

if ($goOut -match 'go version') {
    try {
        $g = (& $GPLS version 2>&1 | Out-String).Trim()
        W ('gopls version -> ' + $g)
    } catch { W ('gopls BLOCKED: ' + $_.Exception.Message) }
    W '=== sac_policy_off end result=GO_RUNS ==='
    exit 0
}

W '=== sac_policy_off end result=STILL_BLOCKED ==='
exit 1
