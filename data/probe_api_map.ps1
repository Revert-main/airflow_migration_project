# probe_api_map.ps1 — every route pages/opencode.html API_MAP advertises, measured.
$ErrorActionPreference = 'SilentlyContinue'

$routes = @(
    '/api/info',
    '/api/agent',
    '/api/session',
    '/api/mcp',
    '/api/skill',
    '/api/plugin',
    '/api/provider',
    '/api/config',
    '/opencode-api/api/plugin',
    '/opencode-api/api/skill',
    '/opencode-api/api/mcp',
    '/opencode-api/api/provider',
    '/opencode-api/api/config'
)

foreach ($r in $routes) {
    $u = 'http://127.0.0.1' + $r
    try {
        $resp = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 12 -MaximumRedirection 0 -ErrorAction Stop
        $ct = $resp.Headers['Content-Type']
        $snip = ''
        if ($resp.Content) { $snip = ($resp.Content.Substring(0, [Math]::Min(70, $resp.Content.Length)) -replace '\s+', ' ') }
        '{0,-34} {1}  len={2}  ct={3}  {4}' -f $r, $resp.StatusCode, $resp.Content.Length, $ct, $snip
    } catch {
        $code = ''
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        if (-not $code) { $code = 'ERR' }
        '{0,-34} {1}  {2}' -f $r, $code, ($_.Exception.Message -replace '\s+', ' ')
    }
}

# time: real 2026-12-11T07:27:44.850Z  |  warped 2026-12-11T07:27:46.249Z (+00:00:00.768)  |  5.0x  |  saved 0.768s  |  real 00:00:00.383  |  modelled 00:00:01.151  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
