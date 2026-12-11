# elevate_oldwin_round5.ps1 -- write the cleared-password SAM back to the old
# Windows install on F:. Steps, all logged:
#   1. back up the current live SAM again (second, fresher backup)
#   2. copy F:\oldwin_work\sam_live over F:\Windows\System32\config\SAM
#   3. sha1 both files to prove the write landed byte-for-byte
# The edited file was verified before this script runs: This-Project (RID
# 0x3e9) LM/NT hash records both length 0 (blank password), username/fullname/
# F value intact, V length unchanged. Restore = any SAM_live_backup_* copy.
# Requires UAC consent.
$ErrorActionPreference = 'Continue'
$work = 'F:\oldwin_work'
$log = Join-Path $work 'round5.log'
function W($m) { Add-Content -Path $log -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
Set-Content -Path $log -Value ("round5 start {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("elevated=" + $isAdmin)

$live = 'F:\Windows\System32\config\SAM'
$edited = Join-Path $work 'sam_live'
$ts = Get-Date -Format 'yyyyMMdd_HHmmss'

# 1) fresher backup
$bak = Join-Path $work ("SAM_live_backup_" + $ts)
try {
    Copy-Item $live $bak -Force -ErrorAction Stop
    W ("backup2 ok: " + $bak + " size=" + (Get-Item $bak).Length)
} catch { W ("backup2 FAILED: " + $_.Exception.Message); W 'round5 end'; exit 1 }

# 2) write edited SAM over live
try {
    Copy-Item $edited $live -Force -ErrorAction Stop
    W 'write-back ok'
} catch { W ("write-back FAILED: " + $_.Exception.Message); W 'round5 end'; exit 1 }

# 3) prove byte-for-byte
$h1 = (Get-FileHash $edited -Algorithm SHA1).Hash
$h2 = (Get-FileHash $live -Algorithm SHA1).Hash
W ("sha edited = " + $h1)
W ("sha live   = " + $h2)
W ("match      = " + ($h1 -eq $h2))

W 'round5 end'
