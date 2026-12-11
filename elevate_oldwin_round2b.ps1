# elevate_oldwin_round2b.ps1 -- retry of the SYSTEM SAM dump only; the BCD
# rename already succeeded in round 2. The round-2 failure was schtasks /tr
# rejecting a value with spaces ("Invalid syntax. Mandatory option 'sc' is
# missing"), so the command now lives in a wrapper .cmd whose path has no
# spaces and needs no quoting. Requires elevation (UAC consent).
$ErrorActionPreference = 'Continue'
$work = 'F:\oldwin_work'
$log = Join-Path $work 'round2b.log'
function W($m) { Add-Content -Path $log -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
Set-Content -Path $log -Value ("round2b start {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("elevated=" + $isAdmin)

$outFile = Join-Path $work 'sam_names_system.txt'
if (Test-Path $outFile) { Remove-Item $outFile -Force }

& schtasks /create /tn 'oldwin_sam_dump' /tr 'F:\oldwin_work\sam_dump.cmd' /sc ONCE /st 00:00 /ru SYSTEM /rl HIGHEST /f 2>&1 | Out-String | ForEach-Object { W ("task create: " + $_.Trim()) }
& schtasks /run /tn 'oldwin_sam_dump' 2>&1 | Out-String | ForEach-Object { W ("task run: " + $_.Trim()) }

$deadline = (Get-Date).AddSeconds(60)
$done = $false
while ((Get-Date) -lt $deadline) {
    if ((Test-Path $outFile) -and ((Get-Content $outFile -Raw -ErrorAction SilentlyContinue) -match 'end')) { $done = $true; break }
    Start-Sleep -Seconds 3
}
W ("sam dump done=" + $done)
& schtasks /delete /tn 'oldwin_sam_dump' /f 2>&1 | Out-String | ForEach-Object { W ("task delete: " + $_.Trim()) }
W 'round2b end'
