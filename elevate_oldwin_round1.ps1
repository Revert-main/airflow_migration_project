# elevate_oldwin_round1.ps1 -- read-only recon for booting the old Windows
# install that lives on F:. Nothing on the system is modified:
#   1. exports the firmware BCD store to a backup file (write = new file only)
#   2. copies SAM/SYSTEM/SFTWARE hives OUT of F:\Windows and loads the COPIES
#      (the originals are never written), lists old account names, machine
#      name and Windows version, then unloads
#   3. records everything to F:\oldwin_work\ for the caller to read
# Requires elevation (UAC consent).
$ErrorActionPreference = 'Continue'
$work = 'F:\oldwin_work'
$log = Join-Path $work 'round1.log'
New-Item -ItemType Directory -Force -Path $work | Out-Null
function W($m) { Add-Content -Path $log -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
Set-Content -Path $log -Value ("round1 start {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("elevated=" + $isAdmin)

# 1) BCD backup (export writes a new file; the live store is untouched)
$bcdBackup = Join-Path $work 'bcd_backup_20261209.bcd'
$bcdOut = & bcdedit /export $bcdBackup 2>&1 | Out-String
W ("bcd export: " + $bcdOut.Trim())
W ("bcd backup exists=" + (Test-Path $bcdBackup))

# 2) record current entries
$bcdEnum = & bcdedit /enum 2>&1 | Out-String
Set-Content -Path (Join-Path $work 'bcd_enum.txt') -Value $bcdEnum
W ("bcd entries recorded=" + ([regex]::Matches($bcdEnum, 'identifier')).Count)

# 3) copy the old hives out, then load the copies read-only
$cfg = 'F:\Windows\System32\config'
foreach ($hive in @('SAM', 'SYSTEM', 'SOFTWARE')) {
    $src = Join-Path $cfg $hive
    $dst = Join-Path $work ('old_' + $hive)
    try {
        Copy-Item $src $dst -Force -ErrorAction Stop
        W ("copy $hive ok size=" + (Get-Item $dst).Length)
    } catch { W ("copy $hive FAILED: " + $_.Exception.Message) }
}

& reg load HKLM\OLDSAM (Join-Path $work 'old_SAM') 2>&1 | Out-String | ForEach-Object { W ("sam load: " + $_.Trim()) }
$names = & reg query 'HKLM\OLDSAM\SAM\Domains\Account\Users\Names' 2>&1 | Out-String
Set-Content -Path (Join-Path $work 'sam_names.txt') -Value $names
W ("sam names lines=" + ($names -split "`n").Count)
& reg unload HKLM\OLDSAM 2>&1 | Out-String | ForEach-Object { W ("sam unload: " + $_.Trim()) }

& reg load HKLM\OLDSYS (Join-Path $work 'old_SYSTEM') 2>&1 | Out-String | ForEach-Object { W ("system load: " + $_.Trim()) }
$sel = & reg query 'HKLM\OLDSYS\Select' 2>&1 | Out-String
Set-Content -Path (Join-Path $work 'old_select.txt') -Value $sel
$cc = & reg query 'HKLM\OLDSYS\ControlSet001\Control\ComputerName\ActiveComputerName' 2>&1 | Out-String
Set-Content -Path (Join-Path $work 'old_computername.txt') -Value $cc
W ("old computername recorded")
& reg unload HKLM\OLDSYS 2>&1 | Out-String | ForEach-Object { W ("system unload: " + $_.Trim()) }

& reg load HKLM\OLDSW (Join-Path $work 'old_SOFTWARE') 2>&1 | Out-String | ForEach-Object { W ("software load: " + $_.Trim()) }
$ver = & reg query 'HKLM\OLDSW\Microsoft\Windows NT\CurrentVersion' /v ProductName 2>&1 | Out-String
$ver2 = & reg query 'HKLM\OLDSW\Microsoft\Windows NT\CurrentVersion' /v CurrentBuild 2>&1 | Out-String
Set-Content -Path (Join-Path $work 'old_version.txt') -Value ($ver + "`r`n" + $ver2)
W ("old version recorded")
& reg unload HKLM\OLDSW 2>&1 | Out-String | ForEach-Object { W ("software unload: " + $_.Trim()) }

# 4) old kernel version from the file itself (no hive needed)
try {
    $v = (Get-Item 'F:\Windows\System32\ntoskrnl.exe').VersionInfo
    W ("old kernel: " + $v.FileVersion + " / " + $v.ProductVersion)
} catch { W ("kernel version unreadable: " + $_.Exception.Message) }

W "round1 end"
