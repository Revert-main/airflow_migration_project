# check15.ps1 - diagnose :8091 relay + WSL units (short calls) + SMB shares
$ErrorActionPreference = 'SilentlyContinue'
$wsl = 'C:\Windows\System32\wsl.exe'

"=== 1. :8091 listener now? ==="
$c = Get-NetTCPConnection -LocalPort 8091 -State Listen -ErrorAction SilentlyContinue
if ($c) { $c | ForEach-Object { "  listen local=$($_.LocalAddress):8091 PID=$($_.OwningProcess)" } } else { "  (NO LISTENER on 8091)" }

"=== 2. netsh portproxy v4tov4 ==="
& netsh interface portproxy show v4tov4 2>&1 | ForEach-Object { "  " + $_.TrimEnd() }

"=== 3. WSL units (short separate calls) ==="
foreach ($u in @('airflow-api-server','airflow-scheduler','airflow-triggerer','airflow-celery-worker','postgres')) {
  $o = & $wsl -d Ubuntu-26.04 -- systemctl is-active $u 2>&1
  "  $u = " + (($o -join ' ') -replace "`0", '').Trim()
}

"=== 4. WSL api-server own port check (from inside WSL) ==="
$o2 = & $wsl -d Ubuntu-26.04 -- bash -lc 'ss -ltnp | grep 8091 | head -3' 2>&1
"  " + (($o2 -join ' ') -replace "`0", '')

"=== 5. SMB shares (net share) ==="
& net share 2>&1 | Select-Object -First 15 | ForEach-Object { "  " + $_.TrimEnd() }

"=== 6. SMB users share access (cmd dir) ==="
$o3 = & cmd.exe /c 'dir \\localhost\users' 2>&1
"  exit=$LASTEXITCODE"; $o3 | Select-Object -First 8 | ForEach-Object { "    " + $_.TrimEnd() }

"=== 7. SMB loopback via LAN IP 192.168.1.71 ==="
$o4 = & cmd.exe /c 'dir \\192.168.1.71\users' 2>&1
"  exit=$LASTEXITCODE"; $o4 | Select-Object -First 6 | ForEach-Object { "    " + $_.TrimEnd() }

# time: real 2026-12-16T04:04:06.342Z  |  warped 2026-12-16T04:04:31.361Z (+00:00:16.803)  |  5.0x  |  saved 16.803s  |  real 00:00:08.402  |  modelled 00:00:25.205  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
