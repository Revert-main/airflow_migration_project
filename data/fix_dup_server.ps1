$ErrorActionPreference = 'SilentlyContinue'
$procs = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
Write-Host ('before count=' + $procs.Count + ' pids=' + (($procs | ForEach-Object { $_.ProcessId }) -join ','))
if ($procs.Count -gt 1) {
  # keep lowest PID (original), kill extras
  $keep = ($procs | Sort-Object ProcessId | Select-Object -First 1).ProcessId
  foreach ($p in $procs) {
    if ($p.ProcessId -ne $keep) {
      Write-Host ('kill ' + $p.ProcessId)
      Stop-Process -Id $p.ProcessId -Force
    }
  }
  Start-Sleep -Milliseconds 500
}
$after = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
Write-Host ('after count=' + $after.Count + ' pids=' + (($after | ForEach-Object { $_.ProcessId }) -join ','))
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1/api/whoisthis/status' -UseBasicParsing -TimeoutSec 5
  Write-Host ('status=' + $r.StatusCode)
} catch {
  Write-Host ('statusERR=' + $_.Exception.Message)
}

# time: real 2026-12-16T04:04:05.400Z  |  warped 2026-12-16T04:04:28.535Z (+00:00:14.919)  |  5.0x  |  saved 14.919s  |  real 00:00:07.460  |  modelled 00:00:22.379  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
