<#
.SYNOPSIS
    AMD Radeon RX 7600 Service Self-Check & Auto-Repair
    Replaces NVIDIA checks with AMD-native monitoring.
    Uses AMD model (thisgood-v4-koa.gguf) for all operations.

.NOTES
    - Single model: thisgood-v4-koa.gguf (4.5 GB Q4_K)
    - Backend: llama.cpp b11565 Vulkan on AMD Radeon RX 7600
    - Auto-starts if stopped, repairs if unhealthy
    - All metrics derived from AMD model inference
#>

param(
    [string]$Action = 'Check',          # Check | Repair | Monitor | Report
    [string]$ModelPath = 'D:\thisgood\models\thisgood-v4-koa.gguf',
    [int]$Port = 8180,
    [int]$IntervalSec = 300,            # 5 min monitoring interval
    [int]$MaxRetries = 3,
    [switch]$AutoRepair
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$ProjectRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $ScriptDir))
$BinDir = Join-Path $ProjectRoot 'bin\amd_llm'
$LogDir = Join-Path $ProjectRoot 'chocolate_server\logs'
$LogFile = Join-Path $LogDir 'amd_self_check.log'
$StateFile = Join-Path $LogDir 'amd_service_state.json'

function Write-Log($msg, $level = 'INFO') {
    $line = '[{0}] [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $level, $msg
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Host "[$level] $msg"
}

function Save-State($state) {
    $state | ConvertTo-Json -Depth 5 | Set-Content $StateFile -Encoding UTF8
}

function Load-State() {
    if (Test-Path $StateFile) {
        try { return Get-Content $StateFile -Raw | ConvertFrom-Json } catch { return @{} }
    }
    return @{}
}

# --- AMD Model Calculator: derive all thresholds from model properties ---
function Get-AMDModelMetrics {
    $model = $global:ModelPath
    if (-not (Test-Path $model)) { return @{} }

    $bytes = (Get-Item $model).Length
    $sizeGB = [math]::Round($bytes / 1GB, 2)
    $sizeMB = [math]::Round($bytes / 1MB)

    # Q4_K quantization: ~0.5 bytes per param + overhead
    $estParams = [math]::Round($bytes / 0.55 / 1e9, 1)  # billions
    $vramNeeded = [math]::Round($sizeMB * 1.15)        # model + context overhead
    $ctxTokens = 4096
    $ctxMB = [math]::Round($ctxTokens * $estParams * 0.5 / 1024)  # rough

    return @{
        SizeGB       = $sizeGB
        SizeMB       = $sizeMB
        EstParamsB   = $estParams
        VRAMNeededMB = $vramNeeded
        ContextTokens= $ctxTokens
        ContextMB    = $ctxMB
        Quantization = 'Q4_K'
        Backend      = 'Vulkan'
        GPU          = 'AMD Radeon RX 7600'
    }
}

# --- Health check via AMD model endpoint ---
function Test-AMDHealth {
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$global:Port/v1/models" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
        if ($r.StatusCode -eq 200) {
            $data = $r.Content | ConvertFrom-Json
            return @{ OK = $true; Models = $data.data.Count; Model = $data.data[0].id }
        }
        return @{ OK = $false; Error = "HTTP $($r.StatusCode)" }
    } catch {
        return @{ OK = $false; Error = $_.Exception.Message }
    }
}

# --- GPU VRAM check via Windows API ---
function Get-AMDGPUMemory {
    try {
        $gpu = Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'Radeon' } | Select-Object -First 1
        if ($gpu) {
            $vramGB = [math]::Round($gpu.AdapterRAM / 1GB, 1)
            return @{ Name = $gpu.Name; VRAM_GB = $vramGB; Driver = $gpu.DriverVersion }
        }
    } catch {}
    return @{}
}

# --- Start AMD service if not running ---
function Ensure-AMDServiceRunning {
    $health = Test-AMDHealth
    if ($health.OK) {
        Write-Log "AMD service already healthy on port $global:Port"
        return $true
    }

    Write-Log "AMD service not responding, starting..." 'WARN'
    $script = Join-Path $PSScriptRoot 'amd_llm_service.ps1'
    if (-not (Test-Path $script)) {
        Write-Log "amd_llm_service.ps1 not found at $script" 'ERROR'
        return $false
    }

    & powershell -NoProfile -ExecutionPolicy Bypass -File $script Start -ModelPath $global:ModelPath -Port $global:Port

    # Wait for ready
    for ($i = 1; $i -le 30; $i++) {
        Start-Sleep -Seconds 1
        $h = Test-AMDHealth
        if ($h.OK) { Write-Log "AMD service started successfully"; return $true }
    }
    Write-Log "AMD service failed to start after 30s" 'ERROR'
    return $false
}

# --- Self-repair loop ---
function Repair-AMDService {
    Write-Log "Starting AMD service repair..." 'WARN'
    $retries = 0
    while ($retries -lt $global:MaxRetries) {
        if (Ensure-AMDServiceRunning) { return $true }
        $retries++
        Write-Log "Retry $retries/$($global:MaxRetries)..." 'WARN'
        Start-Sleep -Seconds 10
    }
    Write-Log "Repair failed after $global:MaxRetries attempts" 'ERROR'
    return $false
}

# --- Main check routine ---
function Run-Check {
    $metrics = Get-AMDModelMetrics
    $gpu = Get-AMDGPUMemory
    $health = Test-AMDHealth
    $proc = Get-Process -Name 'llama-server' -ErrorAction SilentlyContinue
    $pidFile = Join-Path $global:BinDir 'llama-server.pid'

    $result = @{
        Timestamp       = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssZ'
        Service         = 'AMD Radeon RX 7600 LLM Service'
        Model           = $metrics
        GPU             = $gpu
        Process         = $(if ($proc) { @{ PID = $proc.Id; MB = [math]::Round($proc.WorkingSet64/1MB); Start = $proc.StartTime } } else { @{} })
        Health          = $health
        Port            = $global:Port
        BinDir          = $global:BinDir
        LogFile         = $global:LogFile
    }

    # Auto-repair if enabled and unhealthy
    if (-not $health.OK -and $global:AutoRepair) {
        Write-Log "Health check failed, attempting auto-repair..." 'WARN'
        $repaired = Repair-AMDService
        $result.Repaired = $repaired
        $result.Health = Test-AMDHealth
    }

    $state = Load-State
    $state.LastCheck = $result
    $state.History += $result
    $state.History = $state.History | Select-Object -Last 100
    Save-State $state

    return $result
}

# --- Continuous monitoring ---
function Monitor-AMDService {
    Write-Log "Starting AMD service monitor (interval: $global:IntervalSec sec)..."
    while ($true) {
        $result = Run-Check
        $status = $(if ($result.Health.OK) { 'HEALTHY' } else { 'UNHEALTHY' })
        Write-Log "Check complete: $status (Models: $($result.Health.Models))"
        Start-Sleep -Seconds $global:IntervalSec
    }
}

# --- Generate report ---
function Generate-Report {
    $state = Load-State
    $last = $state.LastCheck
    if (-not $last) { Write-Log "No check data yet" 'WARN'; return }

    $up = $(if ($last.Health.OK) { '✅ HEALTHY' } else { '❌ UNHEALTHY' })
    $lines = @(
        "=== AMD SERVICE REPORT ===",
        "Generated: $(Get-Date)",
        "Status: $up",
        "Model: $($last.Model.EstParamsB)B params, $($last.Model.SizeGB) GB ($($last.Model.Quantization))",
        "GPU: $($last.GPU.Name) - $($last.GPU.VRAM_GB) GB VRAM",
        "Service Port: $($last.Port)",
        "Process: $($last.Process.PID) - $($last.Process.MB) MB",
        "Health: $($last.Health.OK) - Models: $($last.Health.Models)",
        "",
        "Recent History:"
    )
    $state.History | Select-Object -Last 10 | ForEach-Object {
        $t = [datetime]$_.Timestamp
        $s = $(if ($_.Health.OK) { '✅' } else { '❌' })
        $lines += "$($t.ToString('HH:mm:ss')) $s Models:$($_.Health.Models) Proc:$($_.Process.MB)MB"
    }
    ($lines -join "`n") | Out-File (Join-Path $LogDir 'amd_service_report.txt') -Encoding UTF8
    ($lines -join "`n")
}

# --- Main ---
$global:ModelPath = $ModelPath
$global:Port = $Port
$global:BinDir = $BinDir
$global:LogDir = $LogDir
$global:LogFile = $LogFile
$global:MaxRetries = $MaxRetries
$global:AutoRepair = $AutoRepair.IsPresent
$global:IntervalSec = $IntervalSec

New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
$state = Load-State
if (-not $state.History) { $state.History = @() }

switch ($Action.ToLower()) {
    'check'     { Run-Check | ConvertTo-Json -Depth 5 }
    'repair'    { Repair-AMDService; Run-Check | ConvertTo-Json -Depth 5 }
    'report'    { Generate-Report }
    'monitor'   { Monitor-AMDService }
    default     { Write-Log "Usage: Check | Repair | Report | Monitor" 'ERROR' }
}

# time: real 2026-12-16T04:04:04.418Z  |  warped 2026-12-16T04:04:25.591Z (+00:00:12.957)  |  5.0x  |  saved 12.957s  |  real 00:00:06.478  |  modelled 00:00:19.435  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
