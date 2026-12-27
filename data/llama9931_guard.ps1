# Guard: llama.cpp on 127.0.0.1:9931 -- the portal registry calls it
# "llama.cpp (HF LlamaApp)" (server.cjs TOOLS_PORT_CHECKS) and /stack's chip
# calls it "llama". Measured 2026-12-19: nothing on this box starts 9931 --
# no scheduled task action, no Run key, no Start Menu shortcut, no script in
# the project references the port, and the knowledge base already recorded it
# down (next-steps.md:1881: "not running; ollama (:11434) is up instead").
# So this guard starts the project's own Vulkan llama-server (bin\amd_llm,
# the same binary the ThisGoodModel task uses for :8181) on the one thisgood
# GGUF that exists this boot -- the drive letter swaps between boots
# (measured 2026-12-19: J:\thisgood\models has the file, D: is empty).
# Idempotent: a listener on 9931 is the goal, and the listener is the test.
$ErrorActionPreference = 'SilentlyContinue'

if (Get-NetTCPConnection -State Listen -LocalPort 9931 -ErrorAction SilentlyContinue) {
    exit 0
}

# The project tree lives on F: now; the C: copy was left behind empty when the
# tree moved, so a C:-only path here exits 2 on a healthy box (measured
# 2026-12-19: guard exit=2 while F:\...\bin\amd_llm\llama-server.exe exists).
# Search the drives instead -- same shape as the model loop below.
$server = $null
foreach ($r in 'F', 'C', 'D', 'E', 'K') {
    $p = "${r}:\Users\User\airflow_migration_project\bin\amd_llm\llama-server.exe"
    if (Test-Path $p) { $server = $p; break }
}
if (-not $server) { exit 2 }

$model = $null
foreach ($d in 'J', 'D', 'N', 'I', 'E', 'C', 'F', 'K', 'L', 'M', 'G', 'H') {
    $p = "${d}:\thisgood\models\thisgood-v2-q4.gguf"
    if (Test-Path $p) { $model = $p; break }
}
if (-not $model) { exit 3 }

# Same flags as ThisGoodModel (CPU-only, 4k context) but loopback: the portal
# probes 127.0.0.1, and a LAN-reachable model server has no auth.
Start-Process -FilePath $server -ArgumentList @(
    '-m', $model, '--alias', 'This-good-v2',
    '--host', '127.0.0.1', '--port', '9931',
    '-ngl', '0', '-c', '4096', '--no-warmup'
) -WindowStyle Hidden

for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 2
    if (Get-NetTCPConnection -State Listen -LocalPort 9931 -ErrorAction SilentlyContinue) {
        $log = Join-Path 'C:\Users\User\airflow_migration_project\data\logs' 'llama9931-guard.log'
        Add-Content -Path $log -Value ("{0} started llama-server on 9931 with {1}" -f (Get-Date -Format o), $model)
        exit 0
    }
}
exit 4

# time: real 2026-12-26T13:03:20.277Z  |  warped 2026-12-26T13:03:21.113Z (+00:00:00.657)  |  5.0x  |  saved 0.657s  |  real 00:00:00.329  |  modelled 00:00:00.986  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
