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

# time: real 2026-12-26T13:03:20.220Z  |  warped 2026-12-26T13:03:20.942Z (+00:00:00.543)  |  5.0x  |  saved 0.543s  |  real 00:00:00.272  |  modelled 00:00:00.815  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
