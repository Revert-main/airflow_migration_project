# One-shot C: cleanup, approved 2026-12-03.
# Removes only regenerable caches and diagnostics. Deliberately NOT touched:
#   Temp\<guid>\swap.vhdx      — the two WSL swap files of the distros still running
#   AppData\Local\Docker       — Docker Desktop's WSL data (removing it breaks docker-desktop)
#   Temp\DiagOutputDir         is kept as a directory, only its contents go
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File data\cleanup_c.ps1

$ErrorActionPreference = 'SilentlyContinue'

$targets = @(
    'C:\Users\This-Project\AppData\Local\Temp\DiagOutputDir',   # RDP client auto-trace ETL
    'C:\Users\This-Project\AppData\Local\Temp\vscode-stable-user-x64', # VS Code installer
    'C:\Users\This-Project\AppData\Local\Temp\vsch',            # vscode-server tarball cache
    'C:\Users\This-Project\AppData\Local\npm-cache'             # npm download cache
)

function Get-DirSize([string]$p) {
    if (-not (Test-Path $p)) { return 0 }
    $s = 0
    Get-ChildItem $p -Recurse -File -Force -ErrorAction SilentlyContinue |
        ForEach-Object { $s += $_.Length }
    return $s
}

$before = (Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace
$freed = 0

foreach ($t in $targets) {
    $sz = Get-DirSize $t
    if ($sz -le 0) {
        Write-Output ("skip     (missing)  {0}" -f $t)
        continue
    }
    $kept = 0
    Get-ChildItem $t -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try {
            if ($_.PSIsContainer) {
                Remove-Item $_.FullName -Recurse -Force -ErrorAction Stop
            } else {
                Remove-Item $_.FullName -Force -ErrorAction Stop
            }
        } catch {
            $kept += 1
            Write-Output ("  locked, kept: {0}" -f $_.FullName)
        }
    }
    $left = Get-DirSize $t
    $gone = $sz - $left
    $script:freed += $gone
    Write-Output ("cleaned {0,8:N1} MB  {1}  ({2} locked entries kept)" -f ($gone / 1MB), $t, $kept)
}

$after = (Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace
Write-Output ("C: free {0:N2} GB -> {1:N2} GB   (freed {2:N2} GB)" -f ($before / 1GB), ($after / 1GB), ($freed / 1GB))

# time: real 2026-12-16T04:04:05.179Z  |  warped 2026-12-16T04:04:27.872Z (+00:00:14.477)  |  5.0x  |  saved 14.477s  |  real 00:00:07.239  |  modelled 00:00:21.716  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
