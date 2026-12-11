# elevate_oldwin_round3.ps1 -- final boot-menu prep, one UAC round:
#   1. make sure the F: entry ("Old Windows (F:) build 29704") is in the
#      boot manager displayorder (addlast, non-destructive)
#   2. set bootmgr timeout to 10s so the menu is visible long enough to
#      pick an entry with arrow keys + Enter (default may be 0 on this box)
#   3. dump the final state to round3_verify.txt for the caller
# The BCD store was exported to F:\oldwin_work\bcd_backup_20261209.bcd in
# round 1 before any change; restore = bcdedit /import that file.
# Requires elevation (UAC consent).
$ErrorActionPreference = 'Continue'
$work = 'F:\oldwin_work'
$log = Join-Path $work 'round3.log'
function W($m) { Add-Content -Path $log -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
Set-Content -Path $log -Value ("round3 start {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("elevated=" + $isAdmin)

$fId = '{c2a2758e-af0a-11f1-8377-fbf1b5c83025}'
$add = & bcdedit /displayorder $fId /addlast 2>&1 | Out-String
W ("displayorder addlast: " + $add.Trim())

$to = & bcdedit /timeout 10 2>&1 | Out-String
W ("timeout: " + $to.Trim())

$verify = & bcdedit /enum all 2>&1 | Out-String
Set-Content -Path (Join-Path $work 'round3_verify.txt') -Value $verify
$mgr = ($verify -split "`n" | Where-Object { $_ -match 'timeout|displayorder' }) -join ' | '
W ("verify: " + $mgr.Trim())

W 'round3 end'
