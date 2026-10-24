# Restarts the AMD ROCm llama-server on port 8180
# Uses the model at D:\thisgood\models\thisgood-v4-koa.gguf

$ErrorActionPreference = 'Stop'

Write-Host "=== Restarting llama-server (AMD LLM) ==="

# Kill existing llama-server processes
$llamaProcesses = Get-CimInstance Win32_Process -Filter "Name LIKE '%llama-server%'"
if ($llamaProcesses) {
    foreach ($proc in $llamaProcesses) {
        Write-Host "Killing llama-server PID $($proc.ProcessId)..."
        Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Seconds 2
}

# Start new llama-server
$modelPath = "D:\thisgood\models\thisgood-v4-koa.gguf"
$exePath = "C:\Users\User\airflow_migration_project\bin\amd_llm\llama-server.exe"
$args = "-m `"$modelPath`" -c 4096 --port 8180 --host 127.0.0.1 -ngl 999 --no-warmup -t 8"

if (-not (Test-Path $exePath)) {
    Write-Error "llama-server.exe not found at $exePath"
    exit 1
}
if (-not (Test-Path $modelPath)) {
    Write-Error "Model not found at $modelPath"
    exit 1
}

Write-Host "Starting: $exePath $args"
$proc = Start-Process -FilePath $exePath -ArgumentList $args -WindowStyle Hidden -PassThru
Write-Host "Started llama-server PID $($proc.Id)"

# Wait for it to be ready
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8180/health" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
        if ($resp.StatusCode -eq 200) {
            $ready = $true
            break
        }
    } catch { }
}
if ($ready) {
    Write-Host "llama-server is READY on port 8180"
    exit 0
} else {
    Write-Warning "llama-server did not become ready in time"
    exit 1
}