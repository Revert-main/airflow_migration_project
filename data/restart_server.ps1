$ErrorActionPreference = 'SilentlyContinue'
function Get-Choco {
  @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
}
function Kill-Choco {
  Get-Choco | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}
for ($i = 0; $i -lt 4; $i++) {
  Kill-Choco
  Start-Sleep -Milliseconds 400
}
# hard wait until zero processes + port closed
for ($i = 0; $i -lt 30; $i++) {
  $n = (Get-Choco).Count
  if ($n -eq 0) {
    $c = New-Object Net.Sockets.TcpClient
    try { $c.Connect('127.0.0.1', 80); $c.Close(); Start-Sleep -Milliseconds 200 }
    catch { break }
  } else {
    Kill-Choco
    Start-Sleep -Milliseconds 300
  }
}
$proj = 'F:\Users\User\airflow_migration_project'
Start-Process -FilePath 'node' -ArgumentList @("$proj\chocolate_server\server.cjs") -WorkingDirectory "$proj\chocolate_server" -WindowStyle Hidden
$status = 'down'
for ($i = 0; $i -lt 50; $i++) {
  Start-Sleep -Milliseconds 300
  try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1/api/whoisthis/status' -UseBasicParsing -TimeoutSec 2
    if ($r.StatusCode -eq 200) { $status = '200'; break }
  } catch { }
}
# if duplicates appeared, keep only the one that answers (kill others)
$p = Get-Choco
if ($p.Count -gt 1 -and $status -eq '200') {
  # try kill extras except most recent PID
  $keep = ($p | Sort-Object ProcessId -Descending | Select-Object -First 1).ProcessId
  foreach ($x in $p) { if ($x.ProcessId -ne $keep) { Stop-Process -Id $x.ProcessId -Force } }
  Start-Sleep -Milliseconds 400
  try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1/api/whoisthis/status' -UseBasicParsing -TimeoutSec 3
    if ($r.StatusCode -ne 200) {
      # kept wrong one — restart single
      Kill-Choco
      Start-Sleep -Milliseconds 500
      Start-Process -FilePath 'node' -ArgumentList @("$proj\chocolate_server\server.cjs") -WorkingDirectory "$proj\chocolate_server" -WindowStyle Hidden
      Start-Sleep -Seconds 2
      $status = 'restarted'
    }
  } catch {
    Kill-Choco
    Start-Sleep -Milliseconds 500
    Start-Process -FilePath 'node' -ArgumentList @("$proj\chocolate_server\server.cjs") -WorkingDirectory "$proj\chocolate_server" -WindowStyle Hidden
    Start-Sleep -Seconds 2
    $status = 'restarted'
  }
}
$p = @(Get-Choco)
Write-Output ("PID=" + (($p | ForEach-Object { $_.ProcessId }) -join ',') + " count=" + $p.Count + " status=" + $status)

# time: real 2026-12-16T04:04:06.098Z  |  warped 2026-12-16T04:04:30.630Z (+00:00:16.316)  |  5.0x  |  saved 16.316s  |  real 00:00:08.158  |  modelled 00:00:24.474  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
