# check_env_paths.ps1 — verify every path env.ps1 references actually exists.
$ErrorActionPreference = 'SilentlyContinue'

$paths = [ordered]@{
    'C project'        = 'C:\Users\User\airflow_migration_project'
    'F project'        = 'F:\Users\User\airflow_migration_project'
    'C venv python'    = 'C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe'
    'F venv python'    = 'F:\Users\User\airflow_migration_project\.venv\Scripts\python.exe'
    'C npm tree'       = 'C:\Users\User\AppData\Roaming\npm\node_modules'
    'F npm tree'       = 'F:\Users\User\AppData\Roaming\npm\node_modules'
    'C skills'         = 'C:\Users\User\.config\opencode\skills'
    'F skills'         = 'F:\Users\User\.config\opencode\skills'
    'C knowledge'      = 'C:\Users\User\whatisthis-knowledge'
    'F knowledge'      = 'F:\Users\User\whatisthis-knowledge'
    'C ops_mcp'        = 'C:\Users\User\ops_mcp.py'
    'F ops_mcp'        = 'F:\Users\User\ops_mcp.py'
    'C airflow_mcp'    = 'C:\Users\User\airflow_mcp.py'
    'F airflow_mcp'    = 'F:\Users\User\airflow_mcp.py'
    'C win_code_mcp'   = 'C:\Users\User\win_code_mcp.py'
    'F win_code_mcp'   = 'F:\Users\User\win_code_mcp.py'
    'C thiscode mcp'   = 'C:\Users\User\airflow_migration_project\chocolate_server\whatisthis\thiscode\mcp.cjs'
    'C opencode-pwsh'  = 'C:\Users\User\opencode-portable\env.ps1'
    'F opencode-pwsh'  = 'F:\Users\User\opencode-portable\env.ps1'
    'C exe opencode-ai'   = 'C:\Users\User\AppData\Roaming\npm\node_modules\opencode-ai\bin\opencode.exe'
    'F exe opencode-ai'   = 'F:\Users\User\AppData\Roaming\npm\node_modules\opencode-ai\bin\opencode.exe'
    'F exe @opencode/cli' = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
    'C wit-core'       = 'C:\Users\User\wit-core'
    'F wit-core'       = 'F:\Users\User\wit-core'
}

foreach ($k in $paths.Keys) {
    $p = $paths[$k]
    $e = Test-Path -LiteralPath $p
    $isLink = $false
    if ($e) {
        $item = Get-Item -LiteralPath $p -Force
        $isLink = [bool]($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
    }
    '{0,-22} exists={1,-5} link={2,-5}  {3}' -f $k, $e, $isLink, $p
}

Write-Output ''
Write-Output '=== is C:\Users\User a junction? ==='
$u = Get-Item -LiteralPath 'C:\Users\User' -Force -ErrorAction SilentlyContinue
if ($u) {
    'Attributes = ' + $u.Attributes
    'Target     = ' + ($u.Target -join ',')
} else { 'C:\Users\User does not exist' }

Write-Output ''
Write-Output '=== gateway exe actually running (port 4096) ==='
$l = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($l) {
    $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
    'pid  = ' + $pr.ProcessId
    'cl   = ' + $pr.CommandLine
    'cwd-ish start dir = ' + $pr.ExecutablePath
} else { '4096 not listening' }

Write-Output ''
Write-Output '=== 4097 / 4199 ==='
foreach ($port in @(4097, 4199)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        "$port pid=$($l.OwningProcess) cl=$($pr.CommandLine)"
    } else { "$port not listening" }
}

# time: real 2026-12-16T04:04:05.110Z  |  warped 2026-12-16T04:04:27.667Z (+00:00:14.341)  |  5.0x  |  saved 14.341s  |  real 00:00:07.170  |  modelled 00:00:21.511  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
