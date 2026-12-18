# Agent Memory Helper (D:\)
# ใช้โดย: thisgood, whatisthis, tglocal
# วิธีใช้: powershell -File memory_helper.ps1 -Agent thisgood -Action read

param(
    [Parameter(Mandatory=$true)]
    [ValidateSet("thisgood", "whatisthis", "tglocal", "shared")]
    [string]$Agent,

    [Parameter(Mandatory=$true)]
    [ValidateSet("read", "append", "list")]
    [string]$Action,

    [string]$Message = ""
)

$memoryDir = "F:\Users\User\airflow_migration_project\data\agent_memory"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$utf8Bom = New-Object System.Text.UTF8Encoding($true)

function Read-Memory {
    param([string]$name)
    $path = Join-Path $memoryDir "$name.md"
    if (Test-Path $path) {
        Write-Output "=== Memory: $name ==="
        [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
    } else {
        Write-Output "NOT FOUND: $path"
    }
}

function Append-Memory {
    param([string]$name, [string]$msg)
    $path = Join-Path $memoryDir "$name.md"
    $stamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $entry = "`n## [$stamp]`n$msg`n"
    [System.IO.File]::AppendAllText($path, $entry, $utf8Bom)
    Write-Output "OK: appended to $name.md"
}

switch ($Action) {
    "read" { Read-Memory -name $Agent }
    "append" {
        if (-not $Message) {
            Write-Output "ERROR: -Message required for append"
            exit 1
        }
        Append-Memory -name $Agent -msg $Message
    }
    "list" {
        Get-ChildItem $memoryDir | Select-Object Name, Length, LastWriteTime
    }
}

# time: real 2026-12-16T04:04:04.456Z  |  warped 2026-12-16T04:04:25.704Z (+00:00:13.032)  |  5.0x  |  saved 13.032s  |  real 00:00:06.516  |  modelled 00:00:19.548  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
