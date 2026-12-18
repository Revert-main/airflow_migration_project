# gateway_start_capture.ps1 - start opencode serve v2.3.2 on 4096 and capture
# the per-start generated password from its stdout log (v2.3.2 ignores
# OPENCODE_SERVER_PASSWORD). Syncs it to every credential store clients read:
# opencode-gateway.current (primary), legacy pw files, and service.json
# (the managed-service registry the portal prefers when its port is 4096).
# Startup logs contain the password in plaintext: removed after capture.
param([int]$Port = 4096)
$ErrorActionPreference = 'Continue'
$exe = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
$proj = 'F:\Users\User\airflow_migration_project'
$log = 'F:\Users\User\airflow_migration_project\data\tmp\gateway4096.log'
$loge = 'F:\Users\User\airflow_migration_project\data\tmp\gateway4096.err.log'
Remove-Item $log,$loge -Force -ErrorAction SilentlyContinue
$c = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Output "stopped $($c.OwningProcess)"; Start-Sleep -Seconds 4 }
$proc = Start-Process -FilePath $exe -ArgumentList 'serve','--hostname','0.0.0.0','--port',"$Port" -WorkingDirectory $proj -RedirectStandardOutput $log -RedirectStandardError $loge -WindowStyle Hidden -PassThru
Write-Output "started pid=$($proc.Id)"
Start-Sleep -Seconds 6
$all = ''
if (Test-Path $log) { $all += Get-Content $log -Raw }
if (Test-Path $loge) { $all += Get-Content $loge -Raw }
$m = [regex]::Match($all, 'server password\s+([A-Za-z0-9_\-]{8,80})')
if (-not $m.Success) { Write-Output 'NO_CAPTURE: no server password line in startup log'; exit 2 }
$cand = $m.Groups[1].Value.Trim()
Write-Output "captured len=$($cand.Length)"
foreach ($dest in @('F:\Users\User\airflow_migration_project\data\opencode-gateway.current','F:\Users\User\airflow_migration_project\data\opencode-gateway.pw','F:\ProgramData\whatisthis\opencode-gateway.pw')) {
    try { [IO.File]::WriteAllText($dest,$cand,[Text.Encoding]::ASCII); Write-Output "wrote $dest" } catch { Write-Output "write FAIL $dest" }
}
foreach ($sj in @('C:\Users\This-Project\.local\state\opencode\service.json','F:\Users\User\.local\state\opencode\service.json')) {
    if (Test-Path $sj) { try { $j=Get-Content $sj -Raw | ConvertFrom-Json; $j.password=$cand; [IO.File]::WriteAllText($sj,($j | ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false)); Write-Output "synced $sj" } catch { Write-Output "sync FAIL $sj" } }
}
Remove-Item $log,$loge -Force -ErrorAction SilentlyContinue
Write-Output 'startup logs removed'
try { $h=@{Authorization='Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('opencode:'+$cand))}; $resp=Invoke-WebRequest "http://127.0.0.1:$Port/api/info" -Headers $h -UseBasicParsing -TimeoutSec 12; Write-Output "info -> $($resp.StatusCode)" } catch { Write-Output 'info -> FAIL' }

# time: real 2026-12-16T04:04:05.921Z  |  warped 2026-12-16T04:04:30.100Z (+00:00:15.963)  |  5.0x  |  saved 15.963s  |  real 00:00:07.981  |  modelled 00:00:23.944  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
