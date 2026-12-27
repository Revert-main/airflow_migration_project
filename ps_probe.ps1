# ---------------------------------------------------------------------------
# File        : ps_probe.ps1
# Description : Measure this host and write a machine-readable report.
# Created     : 2026-10-06
# Contract    : argv[0] is the absolute path of the JSON file to write.
#               Exit 0 on success, non-zero if the report could not be written.
#
# This is the script the Airflow task runs. It is read-only against the
# machine: every command below queries state and prints it. Nothing here
# stops, restarts, installs or deletes anything.
# ---------------------------------------------------------------------------
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$OutFile,

    [string]$Label = 'unlabelled'
)

$ErrorActionPreference = 'Stop'
$started = Get-Date

function Try-Value {
    param([scriptblock]$Block, $Fallback = $null)
    try { return (& $Block) } catch { return $Fallback }
}

# --- identity -------------------------------------------------------------
$os = Try-Value { Get-CimInstance Win32_OperatingSystem }
$cs = Try-Value { Get-CimInstance Win32_ComputerSystem }
$cpu = Try-Value { Get-CimInstance Win32_Processor | Select-Object -First 1 }

# --- storage --------------------------------------------------------------
function Get-Drive {
    param([string]$Letter)
    $d = Try-Value { Get-PSDrive -Name $Letter }
    if (-not $d) { return $null }
    $used = $d.Used
    $free = $d.Free
    $total = $used + $free
    [pscustomobject]@{
        drive     = "$Letter`:"
        total_gb  = [math]::Round($total / 1GB, 2)
        free_gb   = [math]::Round($free / 1GB, 2)
        used_pct  = if ($total -gt 0) { [math]::Round(100 * $used / $total, 1) } else { 0 }
    }
}

# --- the things this project actually depends on --------------------------
$project = 'C:\Users\User\airflow_migration_project'
function Measure-Tree {
    param([string]$Path)
    if (-not (Test-Path $Path)) {
        return [pscustomobject]@{ path = $Path; exists = $false; files = 0; mb = 0 }
    }
    $f = Get-ChildItem -LiteralPath $Path -Recurse -File -ErrorAction SilentlyContinue
    [pscustomobject]@{
        path   = $Path
        exists = $true
        files  = $f.Count
        mb     = [math]::Round((($f | Measure-Object Length -Sum).Sum / 1MB), 2)
    }
}

function Test-Listener {
    param([int]$Port)
    $hit = Try-Value {
        Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop |
            Select-Object -First 1
    }
    $procName = $null
    if ($hit) {
        $procName = Try-Value { (Get-Process -Id $hit.OwningProcess -ErrorAction Stop).ProcessName }
    }
    [pscustomobject]@{
        port    = $Port
        open    = [bool]$hit
        process = $procName
    }
}

# --- collect --------------------------------------------------------------
$report = [ordered]@{
    label        = $Label
    probe_id     = [guid]::NewGuid().ToString()
    started_at   = $started.ToString('yyyy-MM-ddTHH:mm:sszzz')
    host         = [ordered]@{
        name       = $env:COMPUTERNAME
        user       = "$env:USERDOMAIN\$env:USERNAME"
        os         = if ($os) { $os.Caption } else { $null }
        os_build   = if ($os) { $os.BuildNumber } else { $null }
        cpu        = if ($cpu) { $cpu.Name.Trim() } else { $null }
        cores      = if ($cpu) { $cpu.NumberOfCores } else { $null }
        logical    = if ($cpu) { $cpu.NumberOfLogicalProcessors } else { $null }
        ram_gb     = if ($cs) { [math]::Round($cs.TotalPhysicalMemory / 1GB, 2) } else { $null }
        pwsh       = $PSVersionTable.PSVersion.ToString()
        screens    = Try-Value { [System.Windows.Forms.Screen]::AllScreens.Count } 1
        boot       = if ($os) { $os.LastBootUpTime.ToString('yyyy-MM-ddTHH:mm:sszzz') } else { $null }
    }
    memory       = [ordered]@{
        free_gb    = if ($os) { [math]::Round($os.FreePhysicalMemory * 1KB / 1GB, 2) } else { $null }
        used_pct   = if ($os -and $cs) {
                        [math]::Round(100 * (1 - ($os.FreePhysicalMemory * 1KB / $cs.TotalPhysicalMemory)), 1)
                    } else { $null }
    }
    drives       = @('C', 'E', 'F') | ForEach-Object { Get-Drive $_ }
    ports        = @(80, 4096, 8022, 8091, 8443) | ForEach-Object { Test-Listener $_ }
    project      = @(
        Measure-Tree "$project\dags"
        Measure-Tree "$project\pages"
        Measure-Tree "$project\chocolate_server"
    )
    node         = [ordered]@{
        version = (Try-Value { (& node -v) -join '' } 'not found')
        npm     = (Try-Value { (& npm -v) -join '' } 'not found')
    }
    python       = (Try-Value { (& python --version 2>&1) -join '' } 'not found')
}

$report['ended_at'] = (Get-Date).ToString('yyyy-MM-ddTHH:mm:sszzz')
$report['duration_ms'] = [int]((Get-Date) - $started).TotalMilliseconds

# --- write ----------------------------------------------------------------
try {
    $dir = Split-Path -Parent $OutFile
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $OutFile -Encoding UTF8
} catch {
    Write-Error "could not write report to $OutFile : $($_.Exception.Message)"
    exit 1
}

Write-Output "probe ok  label=$Label  id=$($report['probe_id'])  ->  $OutFile"
exit 0