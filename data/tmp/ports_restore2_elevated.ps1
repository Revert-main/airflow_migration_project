# ports_restore2_elevated.ps1 -- round 2 (2026-12-19): two items the first run
# left behind, measured:
#   - RDP: TermService is Running/Automatic (round 1 fixed that) but
#     fDenyTSConnections=1 at HKLM:\SYSTEM\CurrentControlSet\Control\Terminal
#     Server, so no listener appears on :3389. Open it the standard way.
#   - sshd: round 1 logged "sshd capability state=NotPresent" then ended with no
#     error line, so Add-WindowsCapability either died silently or was killed
#     mid-install. Retry with explicit try/catch + result logging.
# Idempotent. Needs elevation (UAC).
$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\ports_restore2.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format o), $m) }

Note '=== ports_restore2 begin ==='
Note ("elevated=" + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))

# 1. RDP on.
if ((Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server' -Name fDenyTSConnections).fDenyTSConnections -ne 0) {
    Set-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server' -Name fDenyTSConnections -Value 0
    Note 'fDenyTSConnections set to 0'
} else { Note 'fDenyTSConnections already 0' }
Enable-NetFirewallRule -DisplayGroup 'Remote Desktop' -ErrorAction SilentlyContinue
Note ("firewall RemoteDesktop group rules enabled exit=$LASTEXITCODE")

# 2. OpenSSH Server, with every failure path logged.
try {
    $cap = Get-WindowsCapability -Online -Name OpenSSH.Server* -ErrorAction Stop
    Note ("sshd capability state=" + $cap.State)
    if ($cap.State -ne 'Installed') {
        Note 'calling Add-WindowsCapability...'
        $r = Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 -ErrorAction Stop
        Note ("sshd install done restart=$($r.RestartNeeded) result=$($r.ResultType)")
    }
} catch { Note ("sshd capability ERROR: " + $_.Exception.Message) }

try {
    $sshd = Get-Service sshd -ErrorAction Stop
    if ($sshd.Status -ne 'Running') { Start-Service sshd -ErrorAction Stop; Note "sshd started exit=$LASTEXITCODE" }
    else { Note 'sshd already running' }
    Set-Service sshd -StartupType Automatic -ErrorAction Stop
    Note ("sshd state=" + (Get-Service sshd).Status + " starttype=" + (Get-Service sshd).StartType)
} catch { Note ("sshd service ERROR: " + $_.Exception.Message) }

# 3. Verify.
Start-Sleep -Seconds 2
foreach ($p in 3389, 22) {
    $l = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    Note ("verify {0}: {1}" -f $p, $(if ($l) { 'LISTEN pid=' + $l[0].OwningProcess } else { 'NOT LISTENING' }))
}
Note '=== ports_restore2 end ==='

# time: real 2026-12-26T13:03:20.435Z  |  warped 2026-12-26T13:03:21.588Z (+00:00:00.974)  |  5.0x  |  saved 0.974s  |  real 00:00:00.487  |  modelled 00:00:01.461  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
