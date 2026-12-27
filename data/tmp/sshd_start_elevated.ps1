# sshd_start_elevated.ps1 -- round 3 (2026-12-19): OpenSSH.Server capability
# finished installing (sshd.exe present after Add-WindowsCapability from
# ports_restore2), but that elevated caller died mid-install so the service was
# never started or set to auto. Do just that, then verify :22.
$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\sshd_start.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format o), $m) }

Note '=== sshd_start begin ==='
Note ("elevated=" + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))
try {
    $s = Get-Service sshd -ErrorAction Stop
    if ($s.Status -ne 'Running') { Start-Service sshd -ErrorAction Stop; Note 'Start-Service done' }
    else { Note 'already running' }
    Set-Service sshd -StartupType Automatic -ErrorAction Stop
    # ssh-agent too, the usual companion.
    $a = Get-Service ssh-agent -ErrorAction SilentlyContinue
    if ($a -and $a.StartType -ne 'Automatic') { Set-Service ssh-agent -StartupType Automatic; Note 'ssh-agent set Automatic' }
} catch { Note ("ERROR: " + $_.Exception.Message) }

Start-Sleep -Seconds 3
$s = Get-Service sshd -ErrorAction SilentlyContinue
Note ("sshd state=" + $(if ($s) { $s.Status } else { 'MISSING' }) + " starttype=" + $(if ($s) { $s.StartType } else { '-' }))
$l = Get-NetTCPConnection -LocalPort 22 -State Listen -ErrorAction SilentlyContinue
Note ("verify 22: " + $(if ($l) { 'LISTEN pid=' + $l[0].OwningProcess } else { 'NOT LISTENING' }))
Note '=== sshd_start end ==='

# time: real 2026-12-26T13:03:20.439Z  |  warped 2026-12-26T13:03:21.600Z (+00:00:00.982)  |  5.0x  |  saved 0.982s  |  real 00:00:00.491  |  modelled 00:00:01.473  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
