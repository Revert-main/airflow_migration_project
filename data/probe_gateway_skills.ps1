# probe_gateway_skills.ps1 — read the skill/agent/command values off the live gateway.
$ErrorActionPreference = 'SilentlyContinue'

function Get-Json($url) {
    try {
        $r = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 25 -ErrorAction Stop
        return @{ code = $r.StatusCode; len = $r.Content.Length; json = ($r.Content | ConvertFrom-Json) }
    } catch {
        $c = ''
        if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
        if (-not $c) { $c = 'ERR' }
        return @{ code = $c; len = 0; json = $null; err = $_.Exception.Message }
    }
}

$h = Get-Json 'http://127.0.0.1/opencode-api/global/health'
'health: ' + $h.code + '  version=' + $h.json.version + '  model=' + $h.json.model

$s = Get-Json 'http://127.0.0.1/opencode-api/api/skill'
if ($s.json) {
    $skills = @($s.json.data)
    'skills: ' + $s.code + '  count=' + $skills.Count + '  bytes=' + $s.len
    '   with description : ' + @($skills | Where-Object { $_.description }).Count
    '   with path        : ' + @($skills | Where-Object { $_.path }).Count
    '   first 15 names   : ' + (($skills | Select-Object -First 15 | ForEach-Object { $_.name }) -join ', ')
    '   longest desc     : ' + (($skills | Sort-Object { $_.description.Length } -Descending | Select-Object -First 1).description.Length)
} else { 'skills failed: ' + $s.code + ' ' + $s.err }

$a = Get-Json 'http://127.0.0.1/opencode-api/api/agent'
if ($a.json) {
    $agents = @($a.json.data)
    'agents: ' + $a.code + '  count=' + $agents.Count
    $agents | ForEach-Object { '   - ' + $_.id + '  mode=' + $_.mode + '  perms=' + (@($_.permissions).Count) }
} else { 'agents failed: ' + $a.code }

$c = Get-Json 'http://127.0.0.1/opencode-api/api/command'
if ($c.json) { 'commands: ' + $c.code + '  count=' + @($c.json.data).Count } else { 'commands failed: ' + $c.code }

$m = Get-Json 'http://127.0.0.1/opencode-api/api/mcp'
if ($m.json) {
    $mcps = @($m.json.data)
    'mcp: ' + $m.code + '  count=' + $mcps.Count
    $mcps | ForEach-Object { '   - ' + $_.id + '  enabled=' + $_.enabled + '  status=' + $_.state.status }
} else { 'mcp failed: ' + $m.code }

# time: real 2026-12-16T04:04:06.058Z  |  warped 2026-12-16T04:04:30.511Z (+00:00:16.238)  |  5.0x  |  saved 16.238s  |  real 00:00:08.118  |  modelled 00:00:24.356  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
