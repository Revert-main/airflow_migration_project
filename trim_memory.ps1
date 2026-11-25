# ============================================================================
#  trim_memory.ps1 - give the Windows host room when it is short on memory.
#
#  Why this exists (measured 2026-11-10):
#   * The box ran at 93-98% RAM with only 0.3-0.9 GB free, and \Memory\Pages/sec
#     at 1158-7975 -- pages being written to the pagefile and read back
#     continuously. That is the state where services flap: a spawn that needs
#     memory fails, the watchdog calls it a crash, and it restarts.
#   * The auto_supervisor's own memory check reads /proc/meminfo INSIDE WSL.
#     The pressure that matters is on the Windows side of the boundary, so the
#     supervisor was watching one machine while the alarm came from another.
#   * Most of the resident memory was in idle desktop applications: fourteen
#     Firefox processes, Steam's web helper, the phone companion, the wallpaper
#     app, the graphics control panels. None of them were working.
#
#  What this does:
#   * Trims the working set of idle desktop processes. EmptyWorkingSet moves a
#     process's cold pages to the standby list, where they can be reused. It
#     does NOT close anything, does NOT save or discard anything, and does NOT
#     lose data: the pages are still on disk and come back the moment the
#     process touches them. The measured effect on this box: 0.92 GB free
#     became 1.48 GB, with every window still open and working.
#   * Leaves our own services alone. The portal, the assistant, mode-chat, the
#     infinity api, the FTP server and the tunnel keeper are the things this
#     box is FOR, and trimming them would make them slower to answer for no
#     reason: their working sets are small and they are in use.
#   * Never touches the model backend (llama-server): it is a deliberate
#     service with a parent that is alive, and its pages are the model.
#
#  Usage:
#     .\trim_memory.ps1              # trim and report
#     .\trim_memory.ps1 -Quiet       # only report when something was freed
#     .\trim_memory.ps1 -DryRun      # report what would be trimmed
# ============================================================================

[CmdletBinding()]
param(
    [switch]$Quiet,
    [switch]$DryRun,
    # How much free memory the host should have before this does anything.
    [int]$MinFreeMB = 1500
)

$ErrorActionPreference = 'Continue'

function Say($msg) { if (-not $Quiet) { Write-Host $msg } }

# Our own processes: never trimmed. They are the product.
$OURS = @(
    'node', 'python', 'pwsh', 'powershell', 'llama-server', 'ollama',
    'MsMpEng', 'MsMpEngHelper', 'SearchIndexer', 'System'
)

# Idle desktop applications. These are the ones that hold memory they are not
# using, and trimming them is free: the pages go to the standby list and come
# back on demand.
$TRIMMABLE = @(
    'firefox', 'steamwebhelper', 'PhoneExperienceHost', 'BingWallpaper',
    'RadeonSoftware', 'IntelGraphicsSoftware', 'TextInputHost', 'ApplicationFrameHost',
    'Widgets', 'CrossDeviceResume', 'WidgetsTaskbarHost', 'StartMenuExperienceHost'
)

if (-not ('Win32.F' -as [type])) {
    Add-Type -Namespace Win32 -Name F -MemberDefinition @'
[DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr h);
'@ -EA SilentlyContinue
}

$os = Get-CimInstance Win32_OperatingSystem
# AVAILABLE, not FREE. Trimming moves a process's cold pages into the standby
# list, where the OS can hand them out again the moment something asks. Those
# pages are counted as available but NOT as free, so measuring "free" here
# reported the trim as doing nothing when it had freed 700 MB. Measured
# 2026-11-10: free went 1110 -> 1237 MB while the trimmed working sets gave
# up 737 MB.
$availMB = 0
try {
    $c = Get-Counter '\Memory\Available MBytes' -ErrorAction Stop
    $availMB = [int]$c.CounterSamples[0].CookedValue
} catch {
    $availMB = [int]($os.FreePhysicalMemory / 1KB)
}
$freeMB = [int]($os.FreePhysicalMemory / 1KB)
$totalMB = [int]($os.TotalVisibleMemorySize / 1KB)
Say ("available {0} MB (free {1} MB) of {2} MB" -f $availMB, $freeMB, $totalMB)

if ($availMB -ge $MinFreeMB) {
    Say ("enough available memory ({0} MB >= {1} MB) -- nothing trimmed" -f $availMB, $MinFreeMB)
    exit 0
}

$candidates = @()
foreach ($p in @(Get-Process -EA SilentlyContinue)) {
    if ($TRIMMABLE -notcontains $p.Name) { continue }
    if ($p.WorkingSet64 -lt 20MB) { continue }
    $candidates += $p
}
if (-not $candidates.Count) {
    Say "no idle desktop process holds enough memory to be worth trimming"
    exit 0
}

$before = 0
foreach ($p in $candidates) { $before += $p.WorkingSet64 }
Say ("candidates: {0}" -f (($candidates | ForEach-Object { "$($_.Name)($($_.Id))=$([int]($_.WorkingSet64/1MB))MB" }) -join ', '))

if ($DryRun) {
    Say "dry run -- nothing was trimmed"
    exit 0
}

$freed = 0
$trimmed = @()
foreach ($p in $candidates) {
    try {
        $ws = $p.WorkingSet64
        if ([Win32.F]::EmptyWorkingSet($p.Handle)) {
            $after = 0
            try { $after = (Get-Process -Id $p.Id -EA SilentlyContinue).WorkingSet64 } catch { $after = 0 }
            $freed += ($ws - $after)
            $trimmed += "$($p.Name)($($p.Id))"
        }
    } catch { }
}
Start-Sleep -Seconds 2
$os2 = Get-CimInstance Win32_OperatingSystem
$avail2 = 0
try {
    $c2 = Get-Counter '\Memory\Available MBytes' -ErrorAction Stop
    $avail2 = [int]$c2.CounterSamples[0].CookedValue
} catch {
    $avail2 = [int]($os2.FreePhysicalMemory / 1KB)
}
$free2 = [int]($os2.FreePhysicalMemory / 1KB)
Say ("trimmed {0} process(es); available memory {1} MB -> {2} MB (free {3} MB)" -f `
    $trimmed.Count, $availMB, $avail2, $free2)
if ($trimmed.Count) {
    Write-Output ("trimmed={0} avail_before_mb={1} avail_after_mb={2} ws_freed_mb={3}" -f `
        ($trimmed -join ','), $availMB, $avail2, [int]($freed / 1MB))
}
exit 0
