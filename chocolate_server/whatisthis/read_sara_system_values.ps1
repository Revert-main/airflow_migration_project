# read_sara_system_values.ps1
# Read-only live reader for whatisthis/Sara system values on this machine.
# Usage:
#   pwsh -File .\read_sara_system_values.ps1
#   pwsh -File .\read_sara_system_values.ps1 -ShowSecrets   # prints secret values (owner/gateway/token values)
#   pwsh -File .\read_sara_system_values.ps1 -Json           # machine-readable JSON output
#
# Read live state only. Do not trust old snapshots.

param(
    [switch]$ShowSecrets,
    [switch]$Json
)

$ErrorActionPreference = 'SilentlyContinue'

function Mask([string]$value) {
    if ($ShowSecrets) { return $value }
    if (-not $value) { return $null }
    if ($value.Length -le 8) { return '***' }
    return $value.Substring(0, 4) + '...' + $value.Substring($value.Length - 4)
}

function Newest-SaraRoot([string]$dirName, [string]$probe) {
    # SARA_MEM_ROOT wins when set; E: wins an exact mtime tie with D: so the
    # preferred root is stable after a merge copies files with preserved times.
    $envRoot = $env:SARA_MEM_ROOT
    if ($envRoot -and (Test-Path (Join-Path $envRoot $probe))) { return $envRoot }
    $best = $null
    $bestTime = [DateTime]::MinValue
    foreach ($letter in 'C','E','D','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z') {
        $candidate = "${letter}:\$dirName\$probe"
        if (Test-Path $candidate) {
            $item = Get-Item $candidate -Force
            if ($item.LastWriteTime -gt $bestTime) {
                $bestTime = $item.LastWriteTime
                $best = Split-Path $candidate -Parent
            }
        }
    }
    return $best
}

function Probe-Http([string]$url, [int]$timeoutSec = 5) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $timeoutSec
        return [pscustomobject]@{ url = $url; ok = $true; status = [int]$r.StatusCode; error = $null }
    } catch {
        $code = 0
        if ($_.Exception.Response) { try { $code = [int]$_.Exception.Response.StatusCode } catch {} }
        $msg = $_.Exception.Message
        if ($msg -and $msg.Length -gt 140) { $msg = $msg.Substring(0, 140) }
        # HTTP response received (even 4xx) means the service is listening/responding.
        $responding = ($code -ge 200 -and $code -lt 500)
        return [pscustomobject]@{ url = $url; ok = $responding; status = $code; error = $msg }
    }
}

$now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss K'
$project = 'C:\Users\User\airflow_migration_project'
$wtProject = Join-Path $project 'chocolate_server\whatisthis'
$wtLive = 'C:\Program Files\whatisthis\app\whatisthis'

# Services / endpoints
$endpoints = @(
    'http://127.0.0.1/tools/health',
    'http://localhost/assistant',
    'http://127.0.0.1:8022/api/status',
    'http://127.0.0.1:5000/status',
    'http://127.0.0.1:4096/',
    'http://127.0.0.1:8192/',
    'http://127.0.0.1:8193/',
    'http://127.0.0.1:8097/'
)
$serviceStatus = @($endpoints | ForEach-Object { Probe-Http $_ 5 })

# Key paths
$paths = @(
    $project,
    $wtProject,
    $wtLive,
    (Join-Path $wtProject 'index.cjs'),
    (Join-Path $wtProject 'model-sets.json'),
    (Join-Path $wtProject 'thiscode\config.json'),
    'C:\Users\User\.config\opencode\opencode.json',
    'C:\Users\User\opencode-portable\env.ps1',
    'C:\ProgramData\whatisthis\wt_index\owner-credentials.json',
    'C:\ProgramData\whatisthis\opencode-gateway.pw'
)
$pathStatus = @($paths | ForEach-Object { [pscustomobject]@{ path = $_; exists = (Test-Path $_) } })

# Model sets
$modelSetsPath = Join-Path $wtProject 'model-sets.json'
$modelSets = $null
if (Test-Path $modelSetsPath) {
    $ms = Get-Content $modelSetsPath -Raw | ConvertFrom-Json
    $sets = @()
    foreach ($name in $ms.sets.PSObject.Properties.Name) {
        $s = $ms.sets.$name
        $sets += [pscustomobject]@{
            name = $name
            default = $s.default
            models = @($s.models)
            aliasCount = if ($s.aliases) { ($s.aliases.PSObject.Properties | Measure-Object).Count } else { 0 }
        }
    }
    $modelSets = [pscustomobject]@{ path = $modelSetsPath; project = $ms.project; sets = $sets }
}

# thiscode config (masked secrets)
$thiscodePath = Join-Path $wtProject 'thiscode\config.json'
$thiscode = $null
if (Test-Path $thiscodePath) {
    $tc = Get-Content $thiscodePath -Raw | ConvertFrom-Json
    $sources = @($tc.sources | ForEach-Object {
        [pscustomobject]@{
            id = $_.id
            host = $_.host
            port = $_.port
            enabled = $_.enabled
            type = $_.type
            hasApiKey = [bool]$_.apiKey
            apiKey = if ($_.apiKey) { Mask ([string]$_.apiKey) } else { $null }
        }
    })
    $thiscode = [pscustomobject]@{
        path = $thiscodePath
        listen = "$($tc.listen.host):$($tc.listen.port)"
        defaultModel = $tc.defaults.model
        allowShell = $tc.allowShell
        sources = $sources
    }
}

# Sara memory roots (newest by users.json, same idea as server.cjs resolveDataDir)
$memRoot = Newest-SaraRoot 'sara_memory' 'users.json'
$mem = $null
if ($memRoot) {
    $usersPath = Join-Path $memRoot 'users.json'
    $tokensPath = Join-Path $memRoot 'web_tokens.json'
    $providerPath = Join-Path $memRoot 'provider_tokens.json'
    $users = @()
    if (Test-Path $usersPath) {
        $uj = Get-Content $usersPath -Raw | ConvertFrom-Json
        $users = @($uj.users | ForEach-Object {
            [pscustomobject]@{ email = $_.email; role = $_.role; last_login = $_.last_login }
        })
    }
    $tokenSummary = $null
    if (Test-Path $tokensPath) {
        $tj = Get-Content $tokensPath -Raw | ConvertFrom-Json
        $arr = @($tj)
        $tokenSummary = [pscustomobject]@{
            path = $tokensPath
            count = $arr.Count
            rootCount = @($arr | Where-Object { $_.root -eq $true }).Count
            names = @($arr | ForEach-Object { $_.name })
        }
    }
    $providerSummary = $null
    if (Test-Path $providerPath) {
        $pj = Get-Content $providerPath -Raw | ConvertFrom-Json
        $providerSummary = [pscustomobject]@{
            path = $providerPath
            count = @($pj).Count
            providers = @($pj | ForEach-Object { $_.provider })
        }
    }
    $mem = [pscustomobject]@{
        root = $memRoot
        users = $users
        webTokens = $tokenSummary
        providers = $providerSummary
    }
}

# Owner credential presence (masked)
$ownerPath = 'C:\ProgramData\whatisthis\wt_index\owner-credentials.json'
$owner = $null
if (Test-Path $ownerPath) {
    $oc = Get-Content $ownerPath -Raw | ConvertFrom-Json
    $owner = [pscustomobject]@{
        path = $ownerPath
        exists = $true
        owner_id = if ($ShowSecrets) { $oc.owner_id } else { Mask ([string]$oc.owner_id) }
        hasPassword = [bool]$oc.owner_password
    }
} else {
    $owner = [pscustomobject]@{ path = $ownerPath; exists = $false }
}

# Gateway password presence (masked)
$gwPath = 'C:\ProgramData\whatisthis\opencode-gateway.pw'
$gateway = $null
if (Test-Path $gwPath) {
    $gwVal = (Get-Content $gwPath -Raw).Trim()
    $gateway = [pscustomobject]@{
        path = $gwPath
        exists = $true
        user = 'opencode'
        port = 4096
        password = Mask $gwVal
    }
} else {
    $gateway = [pscustomobject]@{ path = $gwPath; exists = $false }
}

# opencode config summary
$opencodeCfgPath = 'C:\Users\User\.config\opencode\opencode.json'
$opencodeCfg = $null
if (Test-Path $opencodeCfgPath) {
    $oj = Get-Content $opencodeCfgPath -Raw | ConvertFrom-Json
    $mcpCount = 0
    $mcpNames = @()
    if ($oj.mcp.servers) {
        $mcpNames = @($oj.mcp.servers.PSObject.Properties.Name)
        $mcpCount = $mcpNames.Count
    }
    $opencodeCfg = [pscustomobject]@{
        path = $opencodeCfgPath
        hasSchema = [bool]$oj.'$schema'
        shell = $oj.shell
        mcpServerCount = $mcpCount
        mcpServerNames = $mcpNames
    }
}

$result = [pscustomobject]@{
    generatedAt = $now
    machine = $env:COMPUTERNAME
    user = $env:USERNAME
    services = $serviceStatus
    paths = $pathStatus
    opencode = $opencodeCfg
    modelSets = $modelSets
    thiscode = $thiscode
    saraMemory = $mem
    ownerCredential = $owner
    gateway = $gateway
    note = 'Read-only. Secrets masked unless -ShowSecrets is passed.'
}

if ($Json) {
    $result | ConvertTo-Json -Depth 8
    exit 0
}

Write-Output "=== whatisthis/Sara system values (live) ==="
Write-Output "generatedAt: $now"
Write-Output "machine: $($env:COMPUTERNAME) user: $($env:USERNAME)"
Write-Output ""
Write-Output "--- services ---"
foreach ($s in $serviceStatus) {
    $flag = if ($s.ok) { 'OK' } else { 'BAD' }
    $err = if ($s.error) { " err=$($s.error)" } else { '' }
    Write-Output ("[{0}] {1} status={2}{3}" -f $flag, $s.url, $s.status, $err)
}
Write-Output ""
Write-Output "--- key paths ---"
foreach ($p in $pathStatus) {
    $flag = if ($p.exists) { 'OK' } else { 'MISS' }
    Write-Output ("[{0}] {1}" -f $flag, $p.path)
}
Write-Output ""
Write-Output "--- opencode config ---"
if ($opencodeCfg) {
    Write-Output "path: $($opencodeCfg.path)"
    Write-Output "shell: $($opencodeCfg.shell)"
    Write-Output "mcpServerCount: $($opencodeCfg.mcpServerCount)"
    Write-Output "mcpServers: $($opencodeCfg.mcpServerNames -join ', ')"
} else {
    Write-Output "(missing opencode config)"
}
Write-Output ""
Write-Output "--- model sets ---"
if ($modelSets) {
    Write-Output "path: $($modelSets.path)"
    Write-Output "project: $($modelSets.project)"
    foreach ($s in $modelSets.sets) {
        Write-Output ("set={0} default={1} models={2} aliases={3}" -f $s.name, $s.default, ($s.models -join ','), $s.aliasCount)
    }
} else {
    Write-Output "(missing model-sets.json)"
}
Write-Output ""
Write-Output "--- thiscode ---"
if ($thiscode) {
    Write-Output "path: $($thiscode.path)"
    Write-Output "listen: $($thiscode.listen)"
    Write-Output "defaultModel: $($thiscode.defaultModel)"
    Write-Output "allowShell: $($thiscode.allowShell)"
    foreach ($src in $thiscode.sources) {
        Write-Output ("source={0} {1}:{2} enabled={3} type={4} apiKey={5}" -f $src.id, $src.host, $src.port, $src.enabled, $src.type, $src.apiKey)
    }
} else {
    Write-Output "(missing thiscode config)"
}
Write-Output ""
Write-Output "--- sara memory (newest users.json root) ---"
if ($mem) {
    Write-Output "root: $($mem.root)"
    foreach ($u in $mem.users) {
        Write-Output ("user={0} role={1} last_login={2}" -f $u.email, $u.role, $u.last_login)
    }
    if ($mem.webTokens) {
        Write-Output ("webTokens: count={0} rootCount={1} path={2}" -f $mem.webTokens.count, $mem.webTokens.rootCount, $mem.webTokens.path)
        Write-Output ("webTokenNames: {0}" -f ($mem.webTokens.names -join ', '))
    }
    if ($mem.providers) {
        Write-Output ("providers: count={0} providers={1} path={2}" -f $mem.providers.count, ($mem.providers.providers -join ', '), $mem.providers.path)
    }
} else {
    Write-Output "(no sara_memory root found)"
}
Write-Output ""
Write-Output "--- owner/gateway ---"
Write-Output ("ownerCredential: exists={0} path={1} owner_id={2} hasPassword={3}" -f $owner.exists, $owner.path, $owner.owner_id, $owner.hasPassword)
Write-Output ("gateway: exists={0} path={1} user={2} port={3} password={4}" -f $gateway.exists, $gateway.path, $gateway.user, $gateway.port, $gateway.password)
Write-Output ""
Write-Output "note: read-only; secrets masked unless -ShowSecrets is passed"

# time: real 2026-12-26T13:03:20.083Z  |  warped 2026-12-26T13:03:20.533Z (+00:00:00.270)  |  5.0x  |  saved 0.270s  |  real 00:00:00.135  |  modelled 00:00:00.405  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
