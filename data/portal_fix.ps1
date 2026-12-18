$dir = "F:\Users\User\airflow_migration_project\chocolate_server"
$pp  = Join-Path $dir "botphotal\prompt.cjs"
$stamp = "F:\Users\User\airflow_migration_project\data\portal_restart_status.txt"

# --- 1. the else-branch in buildPrompt still tells it to stay away from the machine
$lines = Get-Content $pp
$hit = -1
for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match "Right now this is a casual or personal message") { $hit = $i; break } }
if ($hit -ge 0) {
    $end = $hit
    while ($end -lt $lines.Count -and $lines[$end] -notmatch "^\s*\}$") { $end++ }
    Copy-Item $pp "$pp.bak-$(Get-Date -Format yyyyMMddHHmmss)"
    $new = @()
    $new += $lines[0..($hit-1)]
    $new += "        sys += '';"
    $new += "    }"
    $new += $lines[($end+1)..($lines.Count-1)]
    [System.IO.File]::WriteAllLines($pp, $new)
    "patched else-branch: replaced lines $hit..$end"
} else { "else-branch already neutral" }

# --- 2. restart whoever actually holds port 80, not whoever matches a name pattern
$ids = @()
$ids += @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq 80 } | ForEach-Object { $_.OwningProcess })
$ids += @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "node.exe" -and $_.CommandLine -match "server\.cjs" } | ForEach-Object { $_.ProcessId })
$ids = @($ids | Sort-Object -Unique)
foreach ($i in $ids) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue }
Start-Sleep 3
$p = Start-Process -FilePath "C:\Program Files\nodejs\node.exe" -ArgumentList "server.cjs" -WorkingDirectory $dir -RedirectStandardOutput (Join-Path $dir "portal.out.log") -RedirectStandardError (Join-Path $dir "portal.out.log.err") -WindowStyle Hidden -PassThru
Start-Sleep 10
$owner = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq 80 } | ForEach-Object { $_.OwningProcess })
Set-Content -Path $stamp -Value ("killed=" + ($ids -join ",") + " new=" + $p.Id + " port80owner=" + ($owner -join ","))

# time: real 2026-12-16T04:04:06.031Z  |  warped 2026-12-16T04:04:30.429Z (+00:00:16.183)  |  5.0x  |  saved 16.183s  |  real 00:00:08.091  |  modelled 00:00:24.274  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
