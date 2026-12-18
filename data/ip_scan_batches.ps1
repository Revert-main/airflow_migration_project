# ip_scan_batches.ps1 - remaining drive batches for data/ip_scan.cjs.
# Launched detached (Start-Process) so a portal restart or a closed shell does
# not kill the walk; restart_choco.ps1 only kills processes whose command line
# matches *server.cjs*, which these node invocations do not.
#
# Batch results land in data/ip_inventory.json (scanner OUT) and are copied to
# a named file after each batch. ipmap.cjs dedupes copies by the scan's own
# `at` timestamp, so the plain + named pair never double-counts.
#
# G: is deliberately excluded: it is a Google Drive streaming mount, and a
# full walk enumerates (downloads) cloud files. Its partial result from the
# 2026-12-11 DEGHN pass is kept in ip_inventory_DEGHN.json.
$ErrorActionPreference = 'Continue'
$root  = 'F:\Users\User\airflow_migration_project'
$node  = 'C:\Program Files\nodejs\node.exe'
$scan  = Join-Path $root 'data\ip_scan.cjs'
$inv   = Join-Path $root 'data\ip_inventory.json'
Set-Location $root

function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m" }

function Run-Batch([string]$label, [string[]]$drives, [int]$budgetSec, [string]$copyTo) {
    Log "batch $label start: $($drives -join ' ') budget=${budgetSec}s"
    & $node $scan @drives '--budget' "$budgetSec"
    if ($LASTEXITCODE -ne 0) { Log "batch $label node exit=$LASTEXITCODE (report may still be written)" }
    if (Test-Path $inv) {
        Copy-Item $inv $copyTo -Force
        Log "batch $label copied -> $copyTo ($( (Get-Item $copyTo).Length) bytes)"
    } else {
        Log "batch $label NO inventory written"
    }
}

Run-Batch 'N'    @('N:\')                                         1200 (Join-Path $root 'data\ip_inventory_N.json')
Run-Batch 'big'  @('I:\','J:\','K:\','L:\','H:\','M:\')           1800 (Join-Path $root 'data\ip_inventory_big.json')
Run-Batch 'C'    @('C:\')                                         1200 (Join-Path $root 'data\ip_inventory_C.json')
Log 'all batches done'

# time: real 2026-12-16T04:04:05.955Z  |  warped 2026-12-16T04:04:30.202Z (+00:00:16.032)  |  5.0x  |  saved 16.032s  |  real 00:00:08.015  |  modelled 00:00:24.047  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
