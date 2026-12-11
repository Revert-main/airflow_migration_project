# elevate_oldwin_round4.ps1 -- read-only: back up the LIVE old-Windows SAM and
# copy it out to F:\oldwin_work\sam_live so the caller can inspect the CURRENT
# state (the round-1 copy predates the user's boot attempt). Nothing on the
# system is modified; only new files are created. Requires UAC consent.
$ErrorActionPreference = 'Continue'
$work = 'F:\oldwin_work'
$log = Join-Path $work 'round4.log'
function W($m) { Add-Content -Path $log -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
Set-Content -Path $log -Value ("round4 start {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("elevated=" + $isAdmin)

$live = 'F:\Windows\System32\config\SAM'
$ts = Get-Date -Format 'yyyyMMdd_HHmmss'
$bak = Join-Path $work ("SAM_live_backup_" + $ts)
try {
    Copy-Item $live $bak -Force -ErrorAction Stop
    W ("backup ok: " + $bak + " size=" + (Get-Item $bak).Length)
} catch { W ("backup FAILED: " + $_.Exception.Message) }

$out = Join-Path $work 'sam_live'
try {
    Copy-Item $live $out -Force -ErrorAction Stop
    W ("copy-out ok size=" + (Get-Item $out).Length)
} catch { W ("copy-out FAILED: " + $_.Exception.Message) }

W 'round4 end'
