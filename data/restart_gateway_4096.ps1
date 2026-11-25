# restart_gateway_4096.ps1 — stop the running gateway and bring it up on the new
# binary (2.3.2), with the fixed portable environment loaded first.
#
# Why env first: opencode substitutes {env:WT_*} at start, from the environment of
# the process that starts it (opencode-portable/env.ps1 header, lines 13-19).
# A gateway started without it comes up with empty paths and answers from nowhere.
param(
    [int] $TimeoutSec = 120
)

$ErrorActionPreference = 'Continue'

$exe = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
$proj = 'F:\Users\User\airflow_migration_project'
$envFile = 'F:\Users\User\opencode-portable\env.ps1'

if (-not (Test-Path -LiteralPath $exe)) { Write-Error ('binary missing: ' + $exe); exit 1 }
if (-not (Test-Path -LiteralPath $envFile)) { Write-Error ('env missing: ' + $envFile); exit 1 }

Write-Output '=== loading portable env ==='
. $envFile
Write-Output ('WT_STACK=' + $env:WT_STACK)

Write-Output ''
Write-Output '=== stopping whatever listens on 4096 ==='
$l = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($l) {
    $old = $l.OwningProcess
    $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$old"
    'stopping pid ' + $old + ' : ' + $pr.CommandLine
    Stop-Process -Id $old -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 6
} else {
    'nothing listening on 4096 (starting fresh)'
}

Write-Output ''
Write-Output '=== starting gateway ==='
Start-Process -FilePath $exe `
    -ArgumentList 'serve', '--port', '4096', '--hostname', '0.0.0.0' `
    -WorkingDirectory $proj -WindowStyle Hidden
'started ' + $exe

Write-Output ''
Write-Output '=== waiting for an HTTP answer (up to ' + $TimeoutSec + 's) ==='
$deadline = (Get-Date).AddSeconds($TimeoutSec)
$ok = $false
while ((Get-Date) -lt $deadline) {
    $l2 = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l2) {
        try {
            $r = Invoke-WebRequest 'http://127.0.0.1:4096/app' -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
            if ($r.StatusCode -eq 200) { $ok = $true; break }
        } catch { }
    }
    Start-Sleep -Seconds 3
}

if (-not $ok) { Write-Error 'gateway did not answer in time'; exit 1 }
Write-Output 'HTTP 200 on /app'

$l3 = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue | Select-Object -First 1
$np = Get-CimInstance Win32_Process -Filter "ProcessId=$($l3.OwningProcess)"
Write-Output ('new pid = ' + $np.ProcessId)
Write-Output ('cl      = ' + $np.CommandLine)

Write-Output ''
Write-Output '=== version through the portal proxy ==='
try {
    $h = Invoke-WebRequest 'http://127.0.0.1/opencode-api/global/health' -UseBasicParsing -TimeoutSec 25
    $h.Content
} catch {
    'health failed: ' + $_.Exception.Message
}

Write-Output ''
Write-Output '=== plugin count through the portal proxy ==='
try {
    $p = Invoke-WebRequest 'http://127.0.0.1/opencode-api/api/plugin' -UseBasicParsing -TimeoutSec 25
    $j = $p.Content | ConvertFrom-Json
    'HTTP ' + $p.StatusCode + '  plugins=' + @($j.data).Count + '  bytes=' + $p.Content.Length
} catch {
    'plugin failed: ' + $_.Exception.Message
}

# time: real 2026-11-25T08:34:06.226Z  |  warped 2026-11-25T08:34:51.463Z (+00:00:03.956)  |  5.0x  |  saved 3.956s  |  real 00:00:01.978  |  modelled 00:00:05.934  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
