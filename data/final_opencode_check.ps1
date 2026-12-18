# final_opencode_check.ps1 — confirm the upgraded gateway really reports 2.3.2.
$ErrorActionPreference = 'SilentlyContinue'

'=== gateway health (through portal proxy) ==='
try {
    $h = Invoke-WebRequest 'http://127.0.0.1/opencode-api/global/health' -UseBasicParsing -TimeoutSec 25
    $h.Content
} catch { 'health failed: ' + $_.Exception.Message }

''
'=== plugin list ==='
try {
    $p = Invoke-WebRequest 'http://127.0.0.1/opencode-api/api/plugin' -UseBasicParsing -TimeoutSec 25
    $j = $p.Content | ConvertFrom-Json
    'HTTP ' + $p.StatusCode + '  plugins=' + @($j.data).Count + '  nonBuiltin=' +
        @($j.data | Where-Object { $_.source.type -ne 'builtin' }).Count +
        '  inactive=' + @($j.data | Where-Object { $_.state.status -ne 'active' }).Count
    'gk-hooks present = ' + [bool]($j.data | Where-Object { $_.id -eq 'gk-hooks' })
} catch { 'plugin failed: ' + $_.Exception.Message }

''
'=== skills / agents / commands still served ==='
foreach ($r in @('/opencode-api/api/skill', '/opencode-api/api/agent', '/opencode-api/api/command', '/opencode-api/api/mcp')) {
    try {
        $x = Invoke-WebRequest ('http://127.0.0.1' + $r) -UseBasicParsing -TimeoutSec 25
        $j = $x.Content | ConvertFrom-Json
        '{0,-30} {1}  count={2}  bytes={3}' -f $r, $x.StatusCode, @($j.data).Count, $x.Content.Length
    } catch {
        $c = ''
        if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
        if (-not $c) { $c = 'ERR' }
        '{0,-30} {1}' -f $r, $c
    }
}

''
'=== CLI versions ==='
'PATH shim : ' + (& 'C:\Users\This-Project\AppData\Roaming\npm\opencode.cmd' --version 2>&1 | Select-Object -First 1)
'F: binary : ' + (& 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe' --version 2>&1 | Select-Object -First 1)

''
'=== gateway process ==='
$l = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue | Select-Object -First 1
$pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
'pid=' + $pr.ProcessId + '  started=' + $pr.CreationDate
'cl =' + $pr.CommandLine

# time: real 2026-12-16T04:04:05.394Z  |  warped 2026-12-16T04:04:28.519Z (+00:00:14.909)  |  5.0x  |  saved 14.909s  |  real 00:00:07.454  |  modelled 00:00:22.363  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
