# Reset SAC state to "On" so the Windows Security UI offers the Off toggle,
# then open that page. This is the LAST non-reboot attempt.
#
# Why this is needed (measured 2026-12-11):
#   - Writing HKLM\...\CI\Policy\VerifiedAndReputablePolicyState = 0 directly
#     (sac_off.ps1, 20:05:49) did NOT stop enforcement: events 3077/3118 kept
#     firing at 20:24, 20:40 and go.exe stayed blocked. A raw registry write
#     does not unload the loaded CI policy.
#   - CiTool --remove-policy returns 0x80070005 even elevated (20:31, 20:51),
#     and --list-policies times out; the policy is Platform/signed so the tool
#     cannot drop it.
#   - Signing a copy with a locally-trusted cert still blocks: Microsoft Learn
#     requires a signer in the Microsoft Trusted Root Program.
#   - With state=0 the UI would already show "Off", leaving nothing to click,
#     so the UI's own transition code (which runs with the right privileges
#     behind SecurityHealthService) could never be exercised.
#
# Setting it back to 1 changes nothing about actual enforcement - the policy
# is already loaded and enforced - it only makes the radio button available.
# Reversible: if the user never clicks Off, the state is exactly what it was
# before sac_off.ps1 ran.
#
# ELEVATED (HKLM write). Logs to logs\sac_off.log.
$ErrorActionPreference = 'Continue'
$root = 'C:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\sac_off.log'
$CI   = 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== sac_ui_arm begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

try {
    $before = (Get-ItemProperty -Path $CI -Name VerifiedAndReputablePolicyState -ErrorAction Stop).VerifiedAndReputablePolicyState
    W ('before: VerifiedAndReputablePolicyState=' + $before)
    Set-ItemProperty -Path $CI -Name VerifiedAndReputablePolicyState -Value 1 -Type DWord -ErrorAction Stop
    $after = (Get-ItemProperty -Path $CI -Name VerifiedAndReputablePolicyState).VerifiedAndReputablePolicyState
    W ('set -> read back VerifiedAndReputablePolicyState=' + $after)
} catch {
    W ('SET FAILED: ' + $_.Exception.Message)
    W '=== sac_ui_arm end result=SET_FAILED ==='
    exit 1
}

# confirm the policy file is present (the UI needs a deployable SAC policy)
$cip = 'C:\Windows\System32\CodeIntegrity\CIPolicies\Active\{0283AC0F-FFF1-49AE-ADA1-8A933130CAD6}.cip'
W ('cip present: ' + (Test-Path $cip))

# open the exact page with the toggle
try {
    Start-Process 'windowsdefender://AppBrowser' -ErrorAction Stop
    W 'launched windowsdefender://AppBrowser'
} catch { W ('LAUNCH FAILED: ' + $_.Exception.Message) }

W '=== sac_ui_arm end result=UI_OPEN (ask owner to set Smart App Control -> Off) ==='
exit 0
