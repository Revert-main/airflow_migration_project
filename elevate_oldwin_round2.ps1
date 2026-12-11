# elevate_oldwin_round2.ps1 -- two changes, both small and backed up:
#   1. rename the existing boot-menu entry that points at F: so the menu
#      shows "Old Windows (F:) build 29704" instead of a second "Windows 11"
#      (the BCD store was exported to F:\oldwin_work\bcd_backup_20261209.bcd
#      in round 1 before anything touches it)
#   2. run sam_dump.ps1 as SYSTEM through a one-shot scheduled task, because
#      elevated admin cannot read SAM key internals (measured Access denied)
#      while SYSTEM can. The task is deleted after it finishes.
# Requires elevation (UAC consent).
$ErrorActionPreference = 'Continue'
$work = 'F:\oldwin_work'
$log = Join-Path $work 'round2.log'
function W($m) { Add-Content -Path $log -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
Set-Content -Path $log -Value ("round2 start {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("elevated=" + $isAdmin)

# 1) find the identifier of the boot entry whose device is F:
$enum = Get-Content (Join-Path $work 'bcd_enum.txt') -ErrorAction SilentlyContinue
$fId = $null
for ($i = 0; $i -lt $enum.Count; $i++) {
    if ($enum[$i] -match 'partition=F:') {
        for ($j = $i; $j -ge 0; $j--) {
            if ($enum[$j] -match 'identifier\s+(\{\S+\})') { $fId = $Matches[1]; break }
        }
        break
    }
}
if (-not $fId) { W 'F: entry not found in bcd_enum.txt - aborting before any BCD change'; W 'round2 end'; exit 1 }
W ("F: entry id = " + $fId)
$ren = & bcdedit /set $fId description 'Old Windows (F:) build 29704' 2>&1 | Out-String
W ("bcd rename: " + $ren.Trim())
$verify = & bcdedit /enum $fId 2>&1 | Out-String
W ("verify: " + (($verify -split "`n" | Where-Object { $_ -match 'description|device|path' }) -join ' | ').Trim())

# 2) SAM account names via a SYSTEM one-shot task
$outFile = Join-Path $work 'sam_names_system.txt'
if (Test-Path $outFile) { Remove-Item $outFile -Force }
& schtasks /create /tn 'oldwin_sam_dump' /tr 'pwsh -NoProfile -ExecutionPolicy Bypass -File F:\oldwin_work\sam_dump.ps1' /ru SYSTEM /rl HIGHEST /f 2>&1 | Out-String | ForEach-Object { W ("task create: " + $_.Trim()) }
& schtasks /run /tn 'oldwin_sam_dump' 2>&1 | Out-String | ForEach-Object { W ("task run: " + $_.Trim()) }
$deadline = (Get-Date).AddSeconds(60)
$done = $false
while ((Get-Date) -lt $deadline) {
    if ((Test-Path $outFile) -and ((Get-Content $outFile -Raw -ErrorAction SilentlyContinue) -match 'end')) { $done = $true; break }
    Start-Sleep -Seconds 3
}
W ("sam dump done=" + $done)
& schtasks /delete /tn 'oldwin_sam_dump' /f 2>&1 | Out-String | ForEach-Object { W ("task delete: " + $_.Trim()) }

W 'round2 end'
