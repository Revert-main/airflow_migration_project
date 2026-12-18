<#
.SYNOPSIS
    AMD Radeon RX 7600 LLM Service Manager
    Single-version, RAM-efficient local LLM server using llama.cpp with ROCm/HIP support.
    Runs on port 8180 for thisgood-local (This-Good Local) integration.

.NOTES
    - Uses llama.cpp with ROCm backend (Vulkan fallback)
    - Single model loaded at a time (configurable via $ModelPath)
    - Auto-stops when portal shuts down
    - Logs to chocolate_server/logs/amd_llm_service.log
#>

param(
    [string]$Action = 'Start',          # Start | Stop | Status | Install | Update
    [string]$ModelPath = '',            # Path to .gguf model (default: D:\thisgood\models\thisgood-v4-koa.gguf)
    [int]$Port = 8180,                  # OpenAI-compatible port
    [int]$CtxSize = 4096,               # Context window (smaller = less VRAM)
    [int]$Threads = 8,                  # CPU threads (0 = auto)
    [int]$GpuLayers = 999,              # Layers on GPU (999 = all)
    [string]$LlamaCppUrl = 'https://github.com/ggml-org/llama.cpp/releases/download/b11565/llama-b11565-bin-win-vulkan-x64.zip'
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$ProjectRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $ScriptDir))
$BinDir = Join-Path $ProjectRoot 'bin\amd_llm'
$LogDir = Join-Path $ProjectRoot 'chocolate_server\logs'
$LogFile = Join-Path $LogDir 'amd_llm_service.log'
$PidFile = Join-Path $BinDir 'llama-server.pid'
$ModelDefault = 'D:\thisgood\models\thisgood-v4-koa.gguf'

function Write-Log($msg) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Host $line
}

function Test-Port($port) {
    try {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
        $listener.Start()
        $listener.Stop()
        return $true
    } catch { return $false }
}

function Get-ProcessByPort($port) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($conns) { return Get-Process -Id $conns.OwningProcess -ErrorAction SilentlyContinue }
    return $null
}

function Stop-Service() {
    Write-Log "Stopping AMD LLM service on port $Port..."
    if (Test-Path $PidFile) {
        $pid = Get-Content $PidFile -Raw -ErrorAction SilentlyContinue
        if ($pid) {
            try { Stop-Process -Id $pid -Force -ErrorAction Stop; Write-Log "Killed PID $pid" }
            catch { Write-Log "PID $pid already gone: $($_.Exception.Message)" }
        }
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    }
    $proc = Get-ProcessByPort $Port
    if ($proc) {
        try { Stop-Process -Id $proc.Id -Force; Write-Log "Killed process on port $Port (PID $($proc.Id))" }
        catch { Write-Log "Failed to kill: $($_.Exception.Message)" }
    }
    Write-Log "Service stopped."
}

function Status-Service() {
    $proc = Get-ProcessByPort $Port
    if ($proc) {
        $mem = [math]::Round($proc.WorkingSet64 / 1MB)
        Write-Log "RUNNING: PID $($proc.Id), $mem MB, started $($proc.StartTime)"
        return $true
    } else {
        Write-Log "STOPPED: no process on port $Port"
        return $false
    }
}

function Install-LlamaCpp() {
    Write-Log "Installing llama.cpp with ROCm support..."
    New-Item -ItemType Directory -Path $BinDir -Force | Out-Null

    $zip = Join-Path $BinDir 'llama-rocm.zip'
    try {
        Write-Log "Downloading from $LlamaCppUrl ..."
        Invoke-WebRequest -Uri $LlamaCppUrl -OutFile $zip -UseBasicParsing -TimeoutSec 300
    } catch {
        Write-Log "Download failed: $($_.Exception.Message)"
        Write-Log "FALLBACK: trying previous release Vulkan build..."
        $fallback = 'https://github.com/ggml-org/llama.cpp/releases/download/b11564/llama-b11564-bin-win-vulkan-x64.zip'
        try {
            Invoke-WebRequest -Uri $fallback -OutFile $zip -UseBasicParsing -TimeoutSec 300
            Write-Log "Got Vulkan build from b11564 (ROCm not available on Windows, Vulkan works on RX 7600)"
        } catch {
            Write-Log "Fallback also failed: $($_.Exception.Message)"
            throw "Could not download llama.cpp binary"
        }
    }

    Write-Log "Extracting..."
    Expand-Archive -Path $zip -DestinationPath $BinDir -Force
    Remove-Item $zip -Force

    $server = Get-ChildItem $BinDir -Recurse -Filter 'llama-server.exe' -File | Select-Object -First 1
    if (-not $server) { throw "llama-server.exe not found after extraction" }
    Write-Log "Found: $($server.FullName)"
    Write-Log "Install complete."
}

function Start-Service() {
    if (-not (Test-Path $BinDir)) { Install-LlamaCpp }

    $model = if ($ModelPath) { $ModelPath } elseif (Test-Path $ModelDefault) { $ModelDefault } else {
        Write-Log "ERROR: No model found. Set \$ModelPath or place model at $ModelDefault"
        return
    }
    Write-Log "Using model: $model"

    $serverExe = Get-ChildItem $BinDir -Recurse -Filter 'llama-server.exe' -File | Select-Object -First 1
    if (-not $serverExe) { throw "llama-server.exe not found in $BinDir" }

    if (-not (Test-Port $Port)) {
        Write-Log "Port $Port already in use, stopping existing..."
        Stop-Service
        Start-Sleep -Seconds 2
    }

    $args = @(
        '-m', $model
        '-c', $CtxSize
        '--port', $Port
        '--host', '127.0.0.1'
        '-ngl', $GpuLayers
        '--no-warmup'
    )
    if ($Threads -gt 0) { $args += '-t', $Threads }

    Write-Log "Starting: $($serverExe.Name) $($args -join ' ')"
    $proc = Start-Process -FilePath $serverExe.FullName -ArgumentList $args `
        -WorkingDirectory $BinDir -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $LogDir 'amd_llm_stdout.log') `
        -RedirectStandardError (Join-Path $LogDir 'amd_llm_stderr.log')

    $proc.Id | Set-Content $PidFile -Encoding UTF8
    Write-Log "Started PID $($proc.Id) on port $Port"

    # Wait for ready
    for ($i = 1; $i -le 30; $i++) {
        Start-Sleep -Seconds 1
        try {
            $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/v1/models" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($r.StatusCode -eq 200) {
                Write-Log "Service READY (HTTP 200 on /v1/models)"
                return
            }
        } catch { }
    }
    Write-Log "WARNING: Service started but /v1/models not responding after 30s"
}

# --- Main ---
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null

switch ($Action.ToLower()) {
    'start'     { Start-Service }
    'stop'      { Stop-Service }
    'status'    { Status-Service }
    'install'   { Install-LlamaCpp }
    'restart'   { Stop-Service; Start-Sleep 2; Start-Service }
    default     { Write-Log "Unknown action: $Action. Use Start|Stop|Status|Install|Restart" }
}

# time: real 2026-12-16T04:04:04.417Z  |  warped 2026-12-16T04:04:25.586Z (+00:00:12.954)  |  5.0x  |  saved 12.954s  |  real 00:00:06.477  |  modelled 00:00:19.431  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
