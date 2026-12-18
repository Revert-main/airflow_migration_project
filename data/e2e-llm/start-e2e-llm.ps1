# start-e2e-llm.ps1 -- keep ONE local llama.cpp server on 127.0.0.1:8009.
#
# Why this exists (2026-11-14)
# ----------------------------
# The E2E provider in F:\Users\User\.config\opencode\opencode.json used to point
# at the merged gateway on :4098. That gateway depends on an `opencode serve`
# child, flattens tool definitions away, and the process on :4098 was found
# wedged (every path, including /status, timed out). The 4098 merge port is kept
# for botphotal/ops, but the E2E MODEL itself must not ride it.
#
# This script runs llama.cpp directly on the Qwen3.5-2B Q8 GGUF that is already
# in the HuggingFace cache. The server speaks the OpenAI API, supports
# tool_calls (needed for MCP), and is local -- no network, no quota, no cloud.
#
# Idempotent: if something already listens on 8009 it does nothing, so the
# scheduled task can run every 5 minutes forever.
#
# Memory: the old hand-started server used the model's default 262144-token
# context with 4 slots and held 12.6 GB of private commit. This one asks for
# 32768 tokens and 1 slot, which is plenty for the MCP tool list and keeps the
# process small enough that the 16 GB host does not thrash.

$ErrorActionPreference = 'Stop'
$port  = 8009
$bin   = 'F:\Users\User\AppData\Local\Microsoft\WinGet\Packages\ggml.llamacpp_Microsoft.Winget.Source_8wekyb3d8bbwe\llama.exe'
$model = 'F:\Users\User\.cache\huggingface\hub\models--unsloth--Qwen3.5-2B-GGUF\snapshots\f6d5376be1edb4d416d56da11e5397a961aca8ae\Qwen3.5-2B-Q8_0.gguf'
$dir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$logs  = Join-Path (Split-Path -Parent $dir) 'logs'
$log   = Join-Path $logs 'e2e-llm.log'
$err   = Join-Path $logs 'e2e-llm.err.log'
# The guard writes its own file: llama-server holds e2e-llm.log open while it
# runs, so Append-Content on the same path throws "used by another process".
$guard = Join-Path $logs 'e2e-llm-guard.log'
New-Item -ItemType Directory -Force -Path $logs | Out-Null

function Write-GuardLog([string]$msg) {
    Add-Content -Path $guard -Value ('{0} {1}' -f (Get-Date -Format o), $msg)
}

if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
    Write-GuardLog "port $port already up"
    exit 0
}
if (-not (Test-Path $bin))   { Write-GuardLog "missing binary $bin"; exit 1 }
if (-not (Test-Path $model)) { Write-GuardLog "missing model $model"; exit 1 }

# GPU first (RX 7600). If llama-server dies with an allocation error the
# guard's next run retries on CPU, so a driver reset never leaves :8009 empty.
$useCpu = (Test-Path (Join-Path $dir '.force-cpu'))
$ngl = if ($useCpu) { '0' } else { '99' }

$args = @(
    'serve',
    '-m', $model,
    '--alias', 'e2e-qwen',
    '--host', '127.0.0.1',
    '--port', "$port",
    '-c', '49152',
    '-np', '1',
    '-ngl', $ngl,
    '--jinja',
    '--reasoning', 'off',
    '--reasoning-budget', '0',
    '--no-warmup'
)

Write-GuardLog ("starting on :{0} ngl={1} cpu={2}" -f $port, $ngl, $useCpu)
$p = Start-Process -FilePath $bin -ArgumentList $args -WindowStyle Hidden `
        -RedirectStandardOutput $log -RedirectStandardError $err -PassThru
Write-GuardLog ("pid={0}" -f $p.Id)

# Wait up to 90 s for the API to answer, so the guard can fall back to CPU
# in the same run instead of leaving the port empty until the next tick.
$ok = $false
for ($i = 0; $i -lt 45; $i++) {
    Start-Sleep -Seconds 2
    if ($p.HasExited) { break }
    try {
        $r = Invoke-WebRequest "http://127.0.0.1:$port/v1/models" -TimeoutSec 3 -UseBasicParsing
        if ($r.StatusCode -eq 200) { $ok = $true; break }
    } catch { }
}
if ($ok) {
    Write-GuardLog "ready pid=$($p.Id)"
    exit 0
}

Write-GuardLog "did not answer; stopping pid=$($p.Id) and retrying on CPU"
try { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force } } catch { }
Set-Content -Path (Join-Path $dir '.force-cpu') -Value 'gpu start failed' -Encoding ascii
$argsCpu = $args.Clone()
for ($j = 0; $j -lt $argsCpu.Count; $j++) { if ($argsCpu[$j] -eq '-ngl') { $argsCpu[$j + 1] = '0' } }
$p2 = Start-Process -FilePath $bin -ArgumentList $argsCpu -WindowStyle Hidden `
        -RedirectStandardOutput $log -RedirectStandardError $err -PassThru
Write-GuardLog ("cpu retry pid={0}" -f $p2.Id)

# time: real 2026-12-16T04:04:05.381Z  |  warped 2026-12-16T04:04:28.479Z (+00:00:14.882)  |  5.0x  |  saved 14.882s  |  real 00:00:07.441  |  modelled 00:00:22.323  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
