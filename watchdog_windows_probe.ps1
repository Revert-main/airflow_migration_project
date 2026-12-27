# One probe for everything the watchdog needs to know about the Windows host.
#
# The watchdog used to ask the Windows host several separate questions, each
# one an exec-gate call: how much memory is free, is the interop channel
# alive, is the portal up. Every call costs a process on the other machine
# and a round trip, and two of them could disagree because they were taken
# at different moments. This asks once and answers everything.
#
# The output is one JSON object on one line. The watchdog reads it from the
# job's stdout and uses it for four checks: memory, disk, the host's
# services, and the WSL interop.
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem

$disks = @()
foreach ($d in (Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3")) {
  $disks += @{
    drive = $d.DeviceID
    label = $d.VolumeName
    free_gb = [math]::Round($d.FreeSpace / 1GB, 1)
    total_gb = [math]::Round($d.Size / 1GB, 1)
    used_pct = [math]::Round(100 - ($d.FreeSpace / $d.Size * 100), 1)
  }
}

# The services the stack expects on this host. A port with no listener is a
# service that is down; the repair starts what is missing through
# start_all.ps1, which is the launcher the stack already uses.
$wanted = @{
  "80"   = "chocolate portal"
  "2121" = "ftp server"
  "8022" = "mode-chat"
  "5000" = "infinity api"
  "4096" = "opencode gateway"
  "8181" = "this-good model (llama-server)"
  "4040" = "ngrok agent api"
}
# 4040 belongs to the ngrok AGENT, not to the keeper. The owner turned on
# LAN-only on 2026-10-22 (infinity_memory\lan_only) and in that mode
# ngrok_tunnel.py deliberately never starts the agent, so there is no
# listener BY DESIGN. Listing it as wanted made the watchdog report
# "windows services not listening: ngrok agent api" for 1 d 16 h while the
# keeper (ngrok_tunnel.py) was alive and doing its job -- measured
# 2026-11-13. Same reason start_all.ps1 Test-Ready was patched the same day.
if (Test-Path 'C:\Users\User\airflow_migration_project\infinity_memory\lan_only') {
  $wanted.Remove('4040')
}
$ports = @{}
foreach ($p in $wanted.Keys) {
  $ports[$p] = [bool](Get-NetTCPConnection -State Listen -LocalPort ([int]$p) -ErrorAction SilentlyContinue)
}

$interop = "no"
$interop_ms = 0
$sw = [Diagnostics.Stopwatch]::StartNew()
try {
  $out = (wsl.exe -d Ubuntu-26.04 -u this-project -- echo interop-ok 2>&1 | Out-String)
  $interop_ms = [int]$sw.ElapsedMilliseconds
  if ($out -match "interop-ok") { $interop = "ok" }
  elseif ($sw.Elapsed.TotalSeconds -gt 25) { $interop = "hung" }
} catch {
  $interop = "error"
  $interop_ms = [int]$sw.ElapsedMilliseconds
}

[pscustomobject]@{
  hostname = $env:COMPUTERNAME
  mem_free_gb = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
  mem_total_gb = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
  disks = $disks
  # A cloud drive mounted as a letter (Google Drive) has no real capacity:
  # its free space is a sync cache, and "3 GB free" there is not a disk
  # that is about to fill up.
  services = $wanted
  ports = $ports
  interop = $interop
  interop_ms = $interop_ms
} | ConvertTo-Json -Depth 5 -Compress
