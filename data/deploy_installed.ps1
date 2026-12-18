# Deploy the whatisthis module to the installed copy, open the LAN token to the
# operator, and restart the service as SYSTEM.
#
# Everything here needs an administrator token: C:\Program Files is not writable by
# the user, the token file's ACL is SYSTEM-only, and the Scheduled Task that owns
# :8788 runs as S-1-5-18, which a non-elevated session cannot see or start.
#
# Run elevated:  pwsh -File data\deploy_installed.ps1
# It writes everything it does to F:\ProgramData\whatisthis\logs\deploy-<stamp>.log

$ErrorActionPreference = 'Continue'

$Mod = 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis'
$App = 'F:\Program Files\whatisthis\app'
$Dst = Join-Path $App 'whatisthis'
$Index = 'F:\ProgramData\whatisthis\wt_index'
$Token = Join-Path $Index 'lan.token'
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Log = "F:\ProgramData\whatisthis\logs\deploy-$Stamp.log"
New-Item -ItemType Directory -Path (Split-Path -Parent $Log) -Force | Out-Null

function L($m) {
    $s = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss') + '  ' + $m
    Add-Content -Path $Log -Value $s
    Write-Host $s
}

L '=== deploy whatisthis to the installed copy ==='

# 1. Back up what is installed now. The previous deploys left
#    whatisthis.bak-20261022-003625 and -003955 behind, which is how two deploys
#    were found to have happened; this one is dated and kept in one place.
$bak = "F:\ProgramData\whatisthis\deploy-backup-$Stamp"
New-Item -ItemType Directory -Path $bak -Force | Out-Null
Copy-Item $Dst (Join-Path $bak 'whatisthis') -Recurse -Force
Copy-Item (Join-Path $App 'This-Project.txt') (Join-Path $bak 'This-Project.txt') -Force -ErrorAction SilentlyContinue
L "backup -> $bak"

# 2. Copy the module. The list is the one in data\build_iso.ps1: the installed
#    program is the ISO payload, so the two cannot be different things.
# status_probe.cjs and notification_settings.cjs were added to index.cjs's require
# graph but not here: the ISO list (build_iso.ps1) had them and this one did not, so
# the installed copy came up with MODULE_NOT_FOUND on :8788 and the watchdog restarted
# it every cycle without ever binding (measured 2026-12-09).
$top = @('standalone.cjs', 'index.cjs', 'knowledge.cjs', 'sources.cjs', 'brain.cjs',
    'answer.cjs', 'build_index.cjs', 'write_config.cjs', 'memory.cjs', 'registry.cjs',
    'websearch.cjs', 'studio.cjs', 'root.cjs', 'attach.cjs', 'terminal.cjs',
    'status_probe.cjs', 'notification_settings.cjs',
    'assistant_browser_boot.html', 'assistant_localhtml_boot.html', 'assistant_extensions_boot.html',
    'whatisthis.js', 'model-sets.json', 'launcher.js', 'studio.js', 'setup.js')
$pages = @('wt-assistant.html', 'wt-welcome.html', 'wt-setup.html', 'thai-text.css', 'thai-text.js', 'localhtml.html')
$tcTop = @('config.json', 'server.cjs')
$tcLib = @('core.cjs', 'knowledge.cjs', 'references.cjs', 'sessions.cjs', 'time.cjs',
    'binary.cjs', 'keys.cjs', 'amd_service.cjs', 'tools_memory.cjs',
    'stimming_display.cjs', 'opencode_config.cjs')

New-Item -ItemType Directory -Path (Join-Path $Dst 'pages') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Dst 'thiscode\lib') -Force | Out-Null

$copied = 0
foreach ($f in $top) {
    $s = Join-Path $Mod $f
    if (-not (Test-Path $s)) { L "MISSING in the project: $f"; continue }
    Copy-Item $s (Join-Path $Dst $f) -Force
    $copied++
}
foreach ($f in $pages) {
    $s = Join-Path $Mod "pages\$f"
    if (-not (Test-Path $s)) { L "MISSING in the project: pages\$f"; continue }
    Copy-Item $s (Join-Path $Dst "pages\$f") -Force
    $copied++
}
foreach ($f in $tcTop) {
    Copy-Item (Join-Path $Mod "thiscode\$f") (Join-Path $Dst "thiscode\$f") -Force
    $copied++
}
foreach ($f in $tcLib) {
    Copy-Item (Join-Path $Mod "thiscode\lib\$f") (Join-Path $Dst "thiscode\lib\$f") -Force
    $copied++
}
$tp = 'F:\Users\User\airflow_migration_project\This-Project.txt'
if (Test-Path $tp) { Copy-Item $tp (Join-Path $App 'This-Project.txt') -Force; $copied++ }
L "copied $copied files"

# 2b. Every local require the entry points pull must resolve inside the installed
#     copy. The two lists above drifted once already (status_probe.cjs was missing
#     and :8788 never bound), so the closure is walked here rather than trusted.
$seen = New-Object System.Collections.Generic.HashSet[string]
$queue = New-Object System.Collections.Generic.Queue[string]
$queue.Enqueue('standalone.cjs'); $queue.Enqueue('index.cjs')
$broken = @()
while ($queue.Count -gt 0) {
    $f = $queue.Dequeue()
    if (-not $seen.Add($f)) { continue }
    $src = Join-Path $Mod ($f -replace '/', '\')
    if (-not (Test-Path $src)) { continue }   # missing in project: copy loop reported it
    $base = Split-Path -Parent $f
    foreach ($mt in (Select-String -Path $src -Pattern "require\(\s*['\`"]\./([^'\`"]+)['\`"]\s*\)" -AllMatches)) {
        foreach ($m in $mt.Matches) {
            $rel = $m.Groups[1].Value -replace '\\', '/'
            $full = if ($base) { "$base/$rel" } else { $rel }
            # normalise a/b/../c
            $parts = @()
            foreach ($seg in $full.Split('/')) {
                if ($seg -eq '..') { if ($parts.Count) { $parts = $parts[0..($parts.Count - 2)] } }
                elseif ($seg -ne '.' -and $seg -ne '') { $parts += $seg }
            }
            $norm = $parts -join '/'
            if (-not $seen.Contains($norm)) { $queue.Enqueue($norm) }
        }
    }
}
foreach ($f in $seen) {
    # lib/ and thiscode/ paths live under thiscode\ in the installed copy
    $cand = Join-Path $Dst $f
    if (-not (Test-Path $cand)) { $broken += $f }
}
if ($broken) { L ("BROKEN require closure, missing: " + ($broken -join ', ')) }
else { L ("require closure ok (" + $seen.Count + " files)") }

# 3. The LAN token. It was readable by SYSTEM and Administrators only, and the
#    service was running as the interactive user, so it could not read it either:
#    LAN_TOKEN stayed empty and every non-loopback request was refused with 403.
#    The operator has to be able to read it as well -- it is the credential a
#    second device presents, and it is the credential the status sweep sends.
$op = "$env:USERDOMAIN\$env:USERNAME"
L "operator account: $op"
if (Test-Path $Token) {
    L ('acl before: ' + ((icacls $Token) -join ' | '))
    & takeown.exe /f $Token /a | Out-Null
    & icacls.exe $Token /reset | Out-Null
    & icacls.exe $Token /inheritance:r | Out-Null
    & icacls.exe $Token /grant:r 'NT AUTHORITY\SYSTEM:(F)' 'BUILTIN\Administrators:(F)' "$op`:(R)" | Out-Null
    L ('acl after:  ' + ((icacls $Token) -join ' | '))
    $t = (Get-Content $Token -Raw).Trim()
    L ("token readable here: " + ($t.Length -gt 0) + " (len " + $t.Length + ")")
} else {
    L 'NO lan.token -- the LAN stays closed'
}

# 3b. The memory folder. The service runs as this user now, and it writes two
#     things there: the model preference (model-preference.json) and the day's
#     session log (<date>.jsonl). Both were created by SYSTEM, so they carried
#     BUILTIN\Users:(RX) and the service could not write them: the preference
#     route answered "ok:false, applied:false" and every turn's log was lost.
#     The folder itself was writable, which is why it looked fine -- creating a
#     file needs write on the directory, writing INTO it needs write on the file.
#     The same treatment wt_index and logs already got: Modify for the account
#     that operates the box, and the existing files reset so they inherit it.
$mem = 'F:\ProgramData\whatisthis\memory'
if (Test-Path $mem) {
    L ('acl before: ' + ((icacls $mem) -join ' | '))
    & icacls.exe $mem /grant "$op`:(OI)(CI)(M)" | Out-Null
    & icacls.exe (Join-Path $mem '*') /reset /T | Out-Null
    L ('acl after:  ' + ((icacls $mem) -join ' | '))
    foreach ($f in @('model-preference.json', (Get-Date -Format 'yyyy-MM-dd') + '.jsonl')) {
        $p = Join-Path $mem $f
        if (Test-Path $p) { L ('  ' + $f + ': ' + ((icacls $p) -join ' | ')) }
    }
    # The write itself, as this account, because an ACL that says M is a claim
    # until something has actually written through it.
    $probe = Join-Path $mem '.__deploy_write_probe'
    try {
        Set-Content -Path $probe -Value 'probe' -ErrorAction Stop
        Remove-Item $probe -Force -ErrorAction SilentlyContinue
        L '  write probe: ok'
    } catch { L ('  write probe: FAILED ' + $_.Exception.Message) }
} else {
    L "no $mem yet -- the service creates it on first run"
}

# 4. The stale listener. Stop-ScheduledTask does not kill the node it started, so
#    the old process keeps :8788 and the task's own start fails with EADDRINUSE.
$conn = Get-NetTCPConnection -State Listen -LocalPort 8788 -ErrorAction SilentlyContinue
foreach ($c in $conn) {
    L "killing the process on :8788 (pid $($c.OwningProcess))"
    Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 2

# 4b. End the old task if it is still registered. The task's action was a cmd.exe
#     that ran node in the foreground, so killing node leaves the wrapper alive and
#     the task still reports "running" -- and a task with MultipleInstancesPolicy=
#     IgnoreNew refuses to start a second instance. The result is a task that says
#     it is running, a port with nothing on it, and a start that is reported as
#     SUCCESS while nothing happens. The task is not the launcher any more; the
#     watchdog is. It is ended and deleted so it cannot start a second copy.
& schtasks.exe /end /tn whatisthis 2>&1 | ForEach-Object { L ("  schtasks /end: " + $_) }
& schtasks.exe /delete /tn whatisthis /f 2>&1 | ForEach-Object { L ("  schtasks /delete: " + $_) }
Start-Sleep -Seconds 3
$still = Get-NetTCPConnection -State Listen -LocalPort 8788 -ErrorAction SilentlyContinue
foreach ($c in $still) {
    L "a listener survived the task end (pid $($c.OwningProcess)) - killing it"
    Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
}

# 5. Start the service. The same way the watchdog starts it
#    (ngrok_tunnel.py ensure_whatisthis): as this user, with WT_HOST=0.0.0.0, from
#    the program's own directory, and the wait is for the port rather than for a
#    process. The Scheduled Task that used to do this was deleted on 2026-10-22 --
#    as SYSTEM the service took over four minutes to get past its module load and
#    then hung, and from the task as the interactive user it never bound at all,
#    while the same program run by hand as the user listened in 12 seconds.
#
#    The watchdog is asked first, because starting a second copy at the same time
#    is how one of them ends up on EADDRINUSE: both bind :8788 and the loser dies
#    with a FATAL line in the log for no reason a reader can see.
$watchdog = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'ngrok_tunnel\.py' }
if ($watchdog) {
    L "the watchdog is running (pid $($watchdog[0].ProcessId)) - letting it start the service"
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 2
        if (Get-NetTCPConnection -State Listen -LocalPort 8788 -ErrorAction SilentlyContinue) { break }
    }
}
if (-not (Get-NetTCPConnection -State Listen -LocalPort 8788 -ErrorAction SilentlyContinue)) {
    $env:WT_HOST = '0.0.0.0'
    $wtNode = Join-Path $App 'node.exe'
    $wtScript = Join-Path $Dst 'standalone.cjs'
    $proc = Start-Process -FilePath $wtNode -ArgumentList "`"$wtScript`"" -WorkingDirectory $App `
        -PassThru -WindowStyle Hidden
    L "no watchdog and nothing on :8788 - started the service (pid $($proc.Id)) with WT_HOST=0.0.0.0"
}
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    $c = Get-NetTCPConnection -State Listen -LocalPort 8788 -ErrorAction SilentlyContinue
    if ($c) {
        L "listening on :8788 (pid $($c[0].OwningProcess)) after $($i * 2 + 2)s"
        $ok = $true
        break
    }
}
if (-not $ok) { L 'the service did not come up on :8788' }

# 6. Wait for the service to listen, then say what it bound to.
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    $c = Get-NetTCPConnection -State Listen -LocalPort 8788 -ErrorAction SilentlyContinue
    if ($c) {
        L "listening on :8788 (pid $($c[0].OwningProcess)) after $($i * 2 + 2)s"
        $ok = $true
        break
    }
}
if (-not $ok) { L 'the service did not come up on :8788' }

$tail = Get-Content 'F:\ProgramData\whatisthis\logs\service.log' -Tail 6 -ErrorAction SilentlyContinue
foreach ($t in $tail) { L ("  service.log: " + $t) }

# 7. The two checks that matter: loopback without a token, and the LAN with one.
try {
    $r = Invoke-WebRequest 'http://127.0.0.1:8788/api/wt/health' -UseBasicParsing -TimeoutSec 20
    L "loopback /api/wt/health -> $($r.StatusCode)"
} catch { L "loopback /api/wt/health -> FAILED $($_.Exception.Message)" }
if (Test-Path $Token) {
    $tok = (Get-Content $Token -Raw).Trim()
    try {
        # Resolve the LAN address at run time. 192.168.1.10 was measured here on
        # 2026-10-28, but on 2026-11-23 it belongs to another device and this
        # host is 192.168.1.71. Hardcoding either address breaks the deploy check
        # the next time the router moves the lease.
        $lanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
                  Where-Object { $_.AddressState -eq 'Preferred' -and
                                 $_.IPAddress -notlike '127.*' -and
                                 $_.IPAddress -notlike '169.254.*' -and
                                 $_.IPAddress -notlike '192.168.108.*' -and
                                 $_.IPAddress -notlike '192.168.82.*' } |
                  Select-Object -First 1).IPAddress
        if (-not $lanIp) { $lanIp = '127.0.0.1' }
        $r2 = Invoke-WebRequest "http://${lanIp}:8788/api/wt/health" -UseBasicParsing -TimeoutSec 20 -Headers @{ 'X-Whatisthis-Token' = $tok }
        L "LAN ($lanIp) /api/wt/health with the token -> $($r2.StatusCode)"
    } catch { L "LAN /api/wt/health with the token -> FAILED $($_.Exception.Message)" }
}

L '=== deploy done ==='
exit 0

# time: real 2026-12-16T04:04:05.190Z  |  warped 2026-12-16T04:04:27.905Z (+00:00:14.499)  |  5.0x  |  saved 14.499s  |  real 00:00:07.250  |  modelled 00:00:21.749  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
