param([ValidateSet('alive','healthy')][string]$Mode = 'healthy')

# 'alive' only checks that the localtunnel node process exists.
# 'healthy' also checks that the fixed public hostname actually serves the
# portal. localtunnel can leave a half-open connection: node.exe stays alive,
# the keeper logs "up", but the public URL answers 502/408. Only a real HTTP
# probe catches that state.
$ErrorActionPreference = 'SilentlyContinue'
$p = Get-CimInstance Win32_Process |
    Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*lt.js*' } |
    Select-Object -First 1
if (-not $p) { exit 1 }
if ($Mode -eq 'alive') { exit 0 }

$url = 'https://wtassistant2.loca.lt/tools/health?token=sara-04f3ca8a8203678865b38390db3a3649'
try {
    $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 15
    if ([int]$r.StatusCode -ge 200 -and [int]$r.StatusCode -lt 400) { exit 0 }
} catch {
    # 408 / 502 / timeout all mean the tunnel is not usable right now.
}
exit 1
