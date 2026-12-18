# verify_opencode_deploy.ps1 — prove the fixed ps1 files actually load the right build.
$ErrorActionPreference = 'SilentlyContinue'

Write-Output '=== 1. dot-source env.ps1 (the fixed one) ==='
$before = $env:WT_STACK
. 'F:\Users\User\opencode-portable\env.ps1'
Write-Output ('WT_STACK     = ' + $env:WT_STACK)
Write-Output ('WT_PY        = ' + $env:WT_PY)
Write-Output ('WT_KB        = ' + $env:WT_KB)
Write-Output ('WT_SKILLS    = ' + $env:WT_SKILLS)
Write-Output ('WT_THISCODE  = ' + $env:WT_THISCODE)
Write-Output ('WT_BOXSTATE  = ' + $env:WT_BOXSTATE)
Write-Output ('WT_SHELL     = ' + $env:WT_SHELL)
Write-Output ('WT_NODE      = ' + $env:WT_NODE)

Write-Output ''
Write-Output '=== 2. every WT_ path the config consumes must exist ==='
$must = @{
    'WT_PY'       = $env:WT_PY
    'WT_KB'       = $env:WT_KB
    'WT_SKILLS'   = $env:WT_SKILLS
    'WT_THISCODE' = $env:WT_THISCODE
    'WT_VM_MCP'   = $env:WT_VM_MCP
    'WT_BOXSTATE' = $env:WT_BOXSTATE
    'WT_DOTFILES' = $env:WT_DOTFILES
    'WT_WINCODE'  = $env:WT_WINCODE
    'WT_WINEXEC'  = $env:WT_WINEXEC
    'WT_WINFILES' = $env:WT_WINFILES
    'WT_WORKFIND' = $env:WT_WORKFIND
    'WT_AIRFLOW'  = $env:WT_AIRFLOW
    'WT_PYRIGHT'  = $env:WT_PYRIGHT
    'WT_BLS'      = $env:WT_BLS
    'WT_TSLS'     = $env:WT_TSLS
    'WT_NODE'     = $env:WT_NODE
    'WT_SHELL'    = $env:WT_SHELL
}
$bad = 0
foreach ($k in $must.Keys | Sort-Object) {
    $p = $must[$k]
    $ok = if ($p) { Test-Path -LiteralPath ($p -replace '/', '\') } else { $false }
    if (-not $ok) { $bad++ }
    '{0,-12} exists={1,-5} {2}' -f $k, $ok, $p
}
Write-Output ('missing = ' + $bad)

Write-Output ''
Write-Output '=== 3. start-gateways.ps1 -Status (read-only) ==='
& 'F:\Users\User\opencode-portable\start-gateways.ps1' -Status

Write-Output ''
Write-Output '=== 4. re-probe the two routes that failed oddly ==='
foreach ($r in @('/api/info', '/api/agent', '/api/plugin')) {
    try {
        $resp = Invoke-WebRequest ('http://127.0.0.1' + $r) -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
        '{0,-14} {1} len={2}' -f $r, $resp.StatusCode, $resp.Content.Length
    } catch {
        $code = ''
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        if (-not $code) { $code = 'ERR' }
        '{0,-14} {1} {2}' -f $r, $code, ($_.Exception.Message -replace '\s+', ' ')
    }
}

# time: real 2026-12-16T04:04:06.550Z  |  warped 2026-12-16T04:04:31.985Z (+00:00:17.219)  |  5.0x  |  saved 17.219s  |  real 00:00:08.610  |  modelled 00:00:25.829  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
