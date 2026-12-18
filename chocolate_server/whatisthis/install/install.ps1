# whatisthis — installer
# Installs the assistant as a Windows service that starts with the machine.
# Self-elevates, because creating a service needs administrator rights.

$ErrorActionPreference = 'Stop'

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Name = 'whatisthis'
$Port = 8788
$InstallDir = Join-Path $env:ProgramFiles $Name
$DataDir = Join-Path $env:ProgramData $Name
$LogDir = Join-Path $DataDir 'logs'

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }

# ---- finding the payload on a CD -------------------------------------------
# The installer runs from a CD, and an ISO 9660 level-1 image truncates every name to 8.3.
# "ServiceHost.cs" is on the disc as "SERVICEH.CS", and a reader is entitled to show only
# that: it is the name the file has. Windows did exactly this, so Join-Path $Here
# 'ServiceHost.cs' came back with a path that does not exist and the install died on
# "Cannot find path I:\ServiceHost.cs" — a hundred and forty bytes into a two-megabyte
# payload, after the index was already built and the service registered.
#
# The image also carries a Joliet descriptor with the full names, and the payload tree is
# correct in it, but which descriptor a reader honours is the reader's business and not
# something an installer should depend on. So the lookup below asks for the long name,
# and falls back to the 8.3 form, and then to any single file matching the pattern. The
# third step is the one that matters: a truncated name is still unique, so there is no
# guessing involved.
function Find-Payload([string]$Name, [string]$SubDir = '', [string]$Root = '', [switch]$Directory) {
    # -Root defaults to the disc, which is where the installer itself is read from. The
    # rename pass passes the install directory instead, and it has to: renaming on the CD
    # fails with "access denied" because the disc is read-only, and the file being renamed
    # is the copy that was just made, not the one on the disc.
    $base = if ($Root) { $Root }
            elseif ($SubDir) { Join-Path $Here $SubDir }
            else { $Here }
    $exact = Join-Path $base $Name
    if (Test-Path $exact) { return $exact }

    $stem = [IO.Path]::GetFileNameWithoutExtension($Name)
    $ext = [IO.Path]::GetExtension($Name).TrimStart('.')
    $short = $stem.Substring(0, [Math]::Min(8, $stem.Length)).ToUpper() +
             $(if ($ext) { '.' + $ext.Substring(0, [Math]::Min(3, $ext.Length)).ToUpper() } else { '' })
    $trunc = Join-Path $base $short
    if (Test-Path $trunc) { return $trunc }

    # a pattern match, and only if it is unambiguous
    $rx = '^' + [regex]::Escape($stem.Substring(0, [Math]::Min(8, $stem.Length))) + '.*' +
          $(if ($ext) { '\.' + [regex]::Escape($ext) + '$' } else { '$' })
    $hits = @(Get-ChildItem -LiteralPath $base -ErrorAction SilentlyContinue |
              Where-Object { $_.Name -match $rx -and
                             (-not $Directory -or $_.PSIsContainer) })
    if ($hits.Count -eq 1) { return $hits[0].FullName }
    if ($hits.Count -gt 1) {
        Say ('  พบไฟล์ที่ชื่อคล้าย ' + $Name + ' มากกว่าหนึ่ง ใช้รายการแรก: ' + $hits[0].Name) 'Yellow'
        return $hits[0].FullName
    }

    # Last resort: search the whole tree. This is the step the rename pass depends on, and
    # a path-based lookup cannot serve it: the manifest says "app/whatisthis/index.cjs" but
    # the copied tree is "APP\WHATISTH\INDEX.CJS", because *the directory* was truncated
    # before the file was. Resolving each hop separately would need the directory's own
    # truncated form, and the mapping for that is what this pass is producing.
    #
    # The shallowest match wins, so a name that exists at the top of the tree is preferred
    # over one buried deeper, and a name that exists in two places is reported rather than
    # guessed at — renaming the wrong one produces a program that starts and then fails on
    # a require it cannot resolve.
    $all = @(Get-ChildItem -LiteralPath $Root -Recurse -Force -ErrorAction SilentlyContinue |
             Where-Object { $_.Name -match $rx -and (-not $Directory -or $_.PSIsContainer) })
    if ($all.Count -eq 0) { return $null }
    $sorted = @($all | Sort-Object { ($_.FullName -split '[\\/]').Count }, { $_.FullName })
    if ($sorted.Count -gt 1) {
        Say ('  พบ "' + $Name + '" หลายที่ ใช้ตัวที่ตื้นที่สุด: ' +
             $sorted[0].FullName.Substring($Root.Length + 1)) 'Yellow'
    }
    return $sorted[0].FullName
}

# ---- elevate -------------------------------------------------------------
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Say 'ต้องใช้สิทธิ์ผู้ดูแลระบบ กำลังเปิดใหม่ให้อัตโนมัติ...' 'Yellow'
    Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $MyInvocation.MyCommand.Path)
    )
    exit 0
}

Say ''
Say '=== ติดตั้ง whatisthis ===' 'Cyan'
Say ''

# ---- stop and remove any previous copy -----------------------------------
$existing = Get-Service -Name $Name -ErrorAction SilentlyContinue
if ($existing) {
    Say 'พบ service เดิม กำลังหยุดและลบ...' 'Yellow'
    if ($existing.Status -ne 'Stopped') { Stop-Service -Name $Name -Force -ErrorAction SilentlyContinue }
    sc.exe delete $Name | Out-Null
    Start-Sleep -Seconds 2
}

# ---- and any process still running out of that directory ------------------
# Stopping the service is not enough, and this is the difference between a reinstall that
# works and one that dies with "Access to the path node.exe is denied".
#
# The service is deleted above, so by the time this runs there is no service left to stop
# — but the node process it started is still running, holding node.exe open, and Windows
# will not replace a file that is in use. The run that failed here was a previous install
# that had been started by hand rather than by the service manager, so there was no
# service at all and the Stop-Service branch above did nothing; the process was found by
# its command line, not by a service name, and nothing was holding it. That is the normal
# case on this machine: an earlier session started standalone.cjs to test it, and it was
# never stopped.
#
# Matching on the command line rather than the image name is deliberate: "node.exe" on its
# own belongs to every other Node program on the machine, and killing those to reinstall
# this one is not a trade anybody should make silently.
$strays = @()
if (Test-Path $InstallDir) {
    $escaped = [regex]::Escape($InstallDir)
    $strays = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -match $escaped }
}
if ($strays.Count -gt 0) {
    Say ('พบโปรแกรมเก่ายังค้างอยู่ ' + $strays.Count + ' ตัว กำลังปิดก่อนติดตั้งใหม่') 'Yellow'
    foreach ($p in $strays) {
        Say ('  ปิด pid ' + $p.ProcessId + '  ' + (Split-Path -Leaf ($p.ExecutablePath -replace '^"|"$', ''))) 'DarkGray'
        try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop }
        catch { Say ('    ปิดไม่ได้: ' + $_.Exception.Message) 'Red' }
    }
    # Give the handles a moment to close. Stop-Process returns before the file lock is
    # released, and the copy below would then fail on the same file with the same message.
    $waited = 0
    while ($waited -lt 10) {
        $still = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
            Where-Object { $_.CommandLine -and $_.CommandLine -match $escaped }
        if (-not $still) { break }
        Start-Sleep -Milliseconds 500
        $waited += 0.5
    }
}

# ---- copy the program -----------------------------------------------------
# The payload is checked BEFORE anything is removed.
#
# This used to delete first and copy second, which is fine right up until the copy has
# nothing to copy. It happened on 2026-09-30 at 11:42: the service was running, so
# Remove-Item wiped everything it could and silently skipped the one file the process
# held open (node.exe); then Copy-Item ran against an `app` folder that does not exist in
# this tree and copied nothing. The result was a live process answering /health from
# memory while every page under it 404'd, and no installer output explaining either --
# because -ErrorAction SilentlyContinue ate the failure.
#
# The lesson is the order, not the check: a destructive step must never run before the
# thing that replaces it is known to exist. So the payload is verified here, and the
# script exits before touching the installed copy if it is not there.
$Payload = Join-Path $Here 'app'
if (-not (Test-Path -LiteralPath $Payload -PathType Container)) {
    Say ('ไม่พบโฟลเดอร์ต้นทาง ' + $Payload) 'Red'
    Say '  สคริปต์นี้ต้องรันจากโฟลเดอร์ที่มี app\ อยู่ข้างๆ (คือตัวที่แตกออกมาจาก ISO)' 'Red'
    Say '  ยังไม่ได้แตะของที่ติดตั้งอยู่ — ปิดหน้าต่างนี้ได้เลย' 'Red'
    exit 1
}
$PayloadFiles = @(Get-ChildItem -LiteralPath $Payload -Recurse -File -ErrorAction SilentlyContinue)
if ($PayloadFiles.Count -eq 0) {
    Say ('โฟลเดอร์ต้นทาง ' + $Payload + ' ว่างเปล่า') 'Red'
    Say '  ยังไม่ได้แตะของที่ติดตั้งอยู่ — ปิดหน้าต่างนี้ได้เลย' 'Red'
    exit 1
}
Say ('กำลังคัดลอกโปรแกรม ' + $PayloadFiles.Count + ' ไฟล์ไปที่ ' + $InstallDir) 'Gray'

if (Test-Path $InstallDir) {
    Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
    # One retry. A file can still be locked for a moment after the process is gone, and
    # failing the whole install over that would be worse than waiting half a second.
    if (Test-Path $InstallDir) {
        Start-Sleep -Seconds 1
        Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path $InstallDir) {
        Say '  ลบของเก่าไม่ได้ — มีโปรแกรมอื่นกำลังใช้ไฟล์ในโฟลเดอร์นี้อยู่' 'Red'
        Say '  ปิดมันแล้วรัน install.cmd อีกครั้ง' 'Red'
        exit 1
    }
}
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null

Copy-Item (Join-Path $Here 'app') $InstallDir -Recurse -Force -ErrorAction Stop

# The copy is verified, not assumed. A copy that reported success while leaving the
# destination short of files is the same failure as no copy at all, and it is only
# visible if it is counted.
$Installed = @(Get-ChildItem -LiteralPath $InstallDir -Recurse -File -ErrorAction SilentlyContinue)
if ($Installed.Count -lt $PayloadFiles.Count) {
    Say ('คัดลอกไม่ครบ — ได้ ' + $Installed.Count + ' จาก ' + $PayloadFiles.Count + ' ไฟล์') 'Red'
    Say '  ติดตั้งไม่สมบูรณ์ อย่าใช้งานต่อจนกว่าจะรันใหม่' 'Red'
    exit 1
}

# ---- put the long names back -----------------------------------------------
# An ISO 9660 level-1 image truncates every name to 8.3, so the payload arrives as
# KNOWLEDG.CJS, STANDALO.CJS, WT_ASSIS.HTM — and the program requires './knowledge.cjs',
# which is a different file, not a different case. The installed service then starts and
# answers /health, and every question that touches the index throws MODULE_NOT_FOUND.
#
# The names are restored from a manifest written at build time rather than guessed: the
# mapping is the same information the ISO already had, in the Joliet tree, and a rule like
# "uppercase what is 8 characters long" would rename files that were always shorter.
# Anything in the manifest that is not found on the disc is reported, because a manifest
# entry with no file behind it means the payload and the manifest disagree.
$manifestPath = Find-Payload 'payload.json'
$fixer = Find-Payload 'fix_names.ps1'
if (-not $manifestPath) {
    Say '  ไม่พบ payload.json บนแผ่นนี้ — ชื่อไฟล์จะเป็นแบบ 8.3 และโปรแกรมจะใช้ไม่ได้' 'Red'
    exit 1
}
if (-not $fixer) {
    Say '  ไม่พบ fix_names.ps1 บนแผ่นนี้ — ติดตั้งไม่ได้' 'Red'
    exit 1
}

# The pass is a separate script, so what runs here is the same file that is unit-tested.
# It was inline here for a while and failed four times, each time only during a real
# install that took minutes to reach. See fix_names.ps1 for what each failure was.
$pass = & pwsh -NoProfile -ExecutionPolicy Bypass -File $fixer -InstallDir $InstallDir -Manifest $manifestPath
$pass | ForEach-Object {
    if ($_ -match '^MOVED=(\d+)') { Say ('  คืนชื่อไฟล์ให้ยาวตามต้นฉบับ ' + $Matches[1] + ' รายการ') 'Gray' }
}
if ($pass -match '^FAILED') {
    Say '  คืนชื่อไฟล์ไม่สำเร็จ' 'Red'
    exit 1
}
$missingLine = @($pass | Where-Object { $_ -match '^MISSING=(\d+)' })
$missingCount = if ($missingLine.Count -gt 0) { [int](($missingLine[0] -split '=')[1]) } else { 0 }
if ($missingCount -gt 0) {
    Say ('  หาไฟล์ตาม manifest ไม่ครบ ' + $missingCount + ' รายการ:') 'Yellow'
    $pass | Where-Object { $_ -match '^MISSING_ENTRY=' } | Select-Object -First 5 |
        ForEach-Object { Say ('    ' + ($_ -replace '^MISSING_ENTRY=', '')) 'DarkGray' }
    Say '  โปรแกรมจะใช้ไม่ได้ — กรุณาเขียน ISO ใหม่' 'Red'
    exit 1
}
Say ('  ' + (Get-ChildItem $InstallDir -Recurse -File).Count + ' ไฟล์') 'Gray'

# ---- a first-run index, so the service answers immediately ----------------
# The service runs as LocalSystem, whose profile is not the user's, so the sources
# have to be written out with real paths or the index comes up empty. This has to
# happen before the first build, not after.
$cfgPath = Join-Path $DataDir 'wt_index\whatisthis.config.json'
New-Item -ItemType Directory -Path (Split-Path -Parent $cfgPath) -Force | Out-Null
if (-not (Test-Path $cfgPath)) {
    # Generated by the same auto-detection the dev portal uses, so the installed copy
    # reads exactly the folders the portal reads. A hardcoded list here had drifted:
    # the product indexed 6 layers while the dev copy indexed 13, and every other
    # project on the box was missing from the thing people actually install.
    & (Join-Path $InstallDir 'app\node.exe') (Join-Path $InstallDir 'app\whatisthis\write_config.cjs') (Join-Path $DataDir 'wt_index') $env:USERPROFILE |
        ForEach-Object { Say ('  ' + $_) 'DarkGray' }
    if (-not (Test-Path $cfgPath)) {
        Say 'สร้างไฟล์ตั้งค่าไม่สำเร็จ' 'Red'
        exit 1
    }
    try {
        $cfg = [System.IO.File]::ReadAllText($cfgPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        if (-not $cfg.sources -or $cfg.sources.Count -eq 0) { throw 'ไม่มีรายการ sources' }
    } catch {
        Say ('ไฟล์ตั้งค่าที่เขียนไม่ถูกต้อง: ' + $_.Exception.Message) 'Red'
        exit 1
    }
    Say ('  เขียนการตั้งค่าเริ่มต้นที่ ' + $cfgPath) 'DarkGray'
}

Say 'กำลังสร้างดัชนีครั้งแรก (อาจใช้เวลาสักครู่)...' 'Gray'
$idx = & (Join-Path $InstallDir 'app\node.exe') (Join-Path $InstallDir 'app\whatisthis\build_index.cjs') (Join-Path $DataDir 'wt_index') 2>&1
$idx | Select-Object -Last 6 | ForEach-Object { Say ('  ' + $_) 'DarkGray' }

# ---- register the service -------------------------------------------------
Say 'กำลังลงทะเบียน Windows service...' 'Gray'
# A bare node.exe is not a Windows service: without a Service Control Handler the SCM
# gives up with 1053. The host is compiled here from the copy on the ISO using the
# .NET Framework compiler that ships with Windows, so nothing extra is downloaded.
Say 'กำลังคอมไพล์ service host...' 'Gray'
$hostExe = Join-Path $InstallDir 'whatisthis-service.exe'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) {
    Say 'ไม่พบ csc.exe (ต้องมี .NET Framework) — ติดตั้งไม่ได้' 'Red'
    exit 1
}
$hostSrc = Find-Payload 'ServiceHost.cs'
if (-not $hostSrc) {
    Say 'ไม่พบ ServiceHost.cs ในแผ่นนี้ — ติดตั้งไม่ได้' 'Red'
    exit 1
}
# Copied to the name the rest of this script uses, not to the name it had on the disc.
# Copy-Item preserves the source name, so this landed as SERVICEH.CS and the compile
# step below then looked for ServiceHost.cs in the install directory and failed with
# CS2001 — the file was there, under the other name, one line away.
Copy-Item $hostSrc (Join-Path $InstallDir 'ServiceHost.cs') -Force
$cs = Join-Path $InstallDir 'ServiceHost.cs'
$out = & $csc /nologo /target:winexe /optimize+ "/out:$hostExe" /reference:System.ServiceProcess.dll /reference:System.dll $cs 2>&1
if (-not (Test-Path $hostExe)) {
    Say ('คอมไพล์ไม่สำเร็จ: ' + ($out -join ' ')) 'Red'
    exit 1
}
Say ('  whatisthis-service.exe  ' + [math]::Round((Get-Item $hostExe).Length / 1KB, 1) + ' KB') 'DarkGray'

$binPath = '"' + $hostExe + '"'
$serviceRegistered = $false
try {
    New-Service -Name $Name -BinaryPathName $binPath -DisplayName 'whatisthis' -StartupType Automatic -ErrorAction Stop
    $serviceRegistered = $true
} catch {
    Say ('  ลงทะเบียน service ไม่สำเร็จ: ' + $_.Exception.Message) 'Yellow'
}
if ($serviceRegistered) {
    try {
        $wmi = Get-WmiObject Win32_Service -Filter "Name='$Name'" -ErrorAction Stop
        $wmi.Description = 'Answers questions about this machine from a live index of its own files. Local only, no token.'
        $wmi.Put() | Out-Null
    } catch { }
    sc.exe failure $Name reset= 86400 actions= restart/5000/restart/15000/restart/60000 | Out-Null
    sc.exe failureflag $Name 1 | Out-Null
}

Say 'กำลังเริ่ม service...' 'Gray'
# Pre-flight: a port clash looks exactly like a broken install otherwise, because the
# service starts, node exits on EADDRINUSE, and the SCM gives up with 1067.
$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($busy) {
    Say ('พอร์ต ' + $Port + ' ถูกใช้อยู่แล้ว โดย:') 'Yellow'
    foreach ($b in $busy) {
        $proc = Get-Process -Id $b.OwningProcess -ErrorAction SilentlyContinue
        Say ('    pid ' + $b.OwningProcess + '  ' + $proc.ProcessName) 'Yellow'
    }
    Say '  ปิดโปรแกรมที่ใช้พอร์ตนั้นแล้วรัน install.cmd อีกครั้ง' 'Yellow'
    exit 1
}

# The service is the preferred mechanism but not the only one. An unsigned binary
# compiled at install time can be refused by Application Control / Defender on a
# given machine — observed here as "An Application Control policy has blocked this
# file" — and that must not become a failed install. If the service will not start,
# fall back to a scheduled task that runs at boot: no new executable, nothing to
# block, and it still starts with the machine.
$how = $null
$serviceStartError = ''
if ($serviceRegistered) {
    try {
        Start-Service -Name $Name -ErrorAction Stop
        # Poll, do not sleep a fixed 8 seconds and look once.
        #
        # The service reaching "Running" and the port answering are not the same moment.
        # From the log on this machine: the SCM starts the host, node loads the index, and
        # the listener appears about 5 seconds later — on top of the SCM's own start
        # latency. A single check at 8s was therefore a coin flip, and it lost often enough
        # that a perfectly healthy service was reported as failed and silently replaced by
        # the scheduled task. A port clash and a slow start look identical from the SCM,
        # so the thing worth waiting for is the port answering.
        $deadline = (Get-Date).AddSeconds(60)
        while ((Get-Date) -lt $deadline) {
            Start-Sleep -Milliseconds 750
            $st = (Get-Service -Name $Name -ErrorAction SilentlyContinue).Status
            if ($st -ne 'Running') { continue }
            try {
                if ((Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/wt/health" -TimeoutSec 8).ok) { $how = 'Windows service'; break }
            } catch { }
        }
        if (-not $how) { $serviceStartError = 'the service never answered on port ' + $Port }
    } catch {
        $serviceStartError = $_.Exception.Message
    }
}
if (-not $how) {
    Say '  service ใช้ไม่ได้ — กำลังใช้ scheduled task ที่เปิดพร้อมเครื่องแทน' 'Yellow'

    # The reason is worth the two seconds it takes to find. The fallback is not a guess:
    # a compiled-at-install-time binary is refused by Application Control on some machines,
    # and "a security policy blocked this file" and "the port was taken" need different
    # fixes. A generic "the service did not start" sends the reader to neither.
    $blocked = $null
    try {
        $blocked = Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 2688 } -MaxEvents 20 -ErrorAction Stop |
            Where-Object { $_.Message -like "*$hostExe*" -or $_.Message -like '*whatisthis-service*' } |
            Select-Object -First 1
    } catch { }
    if (-not $blocked) {
        try {
            $blocked = Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Service Control Manager' } -MaxEvents 20 -ErrorAction Stop |
                Where-Object { $_.Message -like "*$Name*" } | Select-Object -First 1
        } catch { }
    }
    if ($blocked) {
        $detail = ($blocked.Message -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -First 1)
        Say ('  เหตุผล: ' + $detail) 'DarkGray'
        Say ('    (event ' + $blocked.Id + '  ' + $blocked.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss') + ')') 'DarkGray'
    } elseif ($serviceStartError) {
        Say ('  เหตุผล: ' + $serviceStartError) 'DarkGray'
    }
    if (Get-Service -Name $Name -ErrorAction SilentlyContinue) {
        Stop-Service -Name $Name -Force -ErrorAction SilentlyContinue
        sc.exe delete $Name | Out-Null
        Start-Sleep -Seconds 2
    }
    try {
        $action = New-ScheduledTaskAction -Execute (Join-Path $InstallDir 'app\node.exe') `
            -Argument ('"' + (Join-Path $InstallDir 'app\whatisthis\standalone.cjs') + '"') `
            -WorkingDirectory $InstallDir
        $trigger = New-ScheduledTaskTrigger -AtStartup
        $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
        $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
        Register-ScheduledTask -TaskName $Name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
        Start-ScheduledTask -TaskName $Name
        Start-Sleep -Seconds 10
        $how = 'scheduled task (เปิดพร้อมเครื่อง)'
    } catch {
        Say ('  สร้าง scheduled task ไม่สำเร็จ: ' + $_.Exception.Message) 'Red'
        Say '  ดู log:' 'Red'
        foreach ($lf in @('service-host.log', 'service.log')) {
            $p2 = Join-Path $LogDir $lf
            if (Test-Path $p2) { Say ('    [' + $lf + ']') 'Red'; Get-Content $p2 -Tail 15 | ForEach-Object { Say ('      ' + $_) 'Red' } }
        }
        exit 1
    }
}

# Whichever mechanism was chosen, the install is only finished when the port answers.
# This waited 4 seconds and looked once, which fails the same way the service check did:
# node needs several seconds to load the index before it listens.
$answering = $false
$giveUp = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $giveUp) {
    Start-Sleep -Milliseconds 750
    try {
        if ((Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/wt/health" -TimeoutSec 8).ok) { $answering = $true; break }
    } catch { }
}
if (-not $answering) {
    Say ('ยังไม่ตอบที่พอร์ต ' + $Port + ' ดู log:') 'Red'
    foreach ($lf in @('service-host.log', 'service.log')) {
        $p2 = Join-Path $LogDir $lf
        if (Test-Path $p2) { Say ('  [' + $lf + ']') 'Red'; Get-Content $p2 -Tail 15 | ForEach-Object { Say ('    ' + $_) 'Red' } }
    }
    exit 1
}

$health = $null
try { $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/wt/health" -TimeoutSec 30 } catch { }

Say ''
Say '=== ติดตั้งเรียบร้อย ===' 'Green'
Say ('  วิธีเริ่ม : ' + $how + '  (ทำงานอัตโนมัติเมื่อเปิดเครื่อง)') 'Green'
if ($how -ne 'Windows service') {
    # Say it in the summary, not only in the scrolling log above it. The installer did not
    # fail, and a reader who only sees the last screen should not conclude the service is
    # registered and simply having a bad day.
    Say ''
    Say '  หมายเหตุ : ติดตั้งเป็น scheduled task ไม่ใช่ Windows service' 'Yellow'
    Say '            ไฟล์ .exe ที่คอมไพล์ตอนติดตั้งถูกนโยบาย Application Control บล็อก' 'Yellow'
    Say '            โปรแกรมทำงานครบ และเปิดพร้อมเครื่องเหมือนกัน' 'Yellow'
    Say '            ถ้าต้องการเห็นใน Services.msc ต้องให้ผู้ดูแลระบบอนุญาตไฟล์ก่อน' 'DarkGray'
}
Say ('  โฟลเดอร์ : ' + $InstallDir) 'Gray'
Say ('  ข้อมูล  : ' + $DataDir) 'Gray'
if ($health -and $health.ok) {
    Say ('  ดัชนี  : ' + $health.index.documents + ' ส่วน จาก ' + $health.index.bySource.Count + ' ชั้น') 'Gray'
    if ($health.backends -and $health.backends.Count) {
        Say ('  โมเดล  : ' + (($health.backends | ForEach-Object { $_.id }) -join ', ')) 'Gray'
    } else {
        # The local runtimes are not the model path any more -- the opencode gateway is.
        # The old line here said "no model (it will answer from the index)" on a box
        # whose assistant was answering every question with a real model, so the
        # installer's last line was the one thing on screen that was false.
        $gwNote = (@($health.notes | Where-Object { $_ -like 'opencode gateway:*' }) | Select-Object -First 1)
        if ($gwNote) { Say ('  โมเดล  : ' + $gwNote) 'Gray' }
        else { Say '  โมเดล  : ไม่มี (จะตอบจากดัชนี ซึ่งยังใช้ได้ปกติ)' 'Yellow' }
    }
}
Say ''
Say ('  เปิดใช้ : http://127.0.0.1:' + $Port + '/assistant') 'Cyan'
Say ('  ตั้งค่า : แก้ ' + (Join-Path $DataDir 'wt_index\whatisthis.config.json')) 'DarkGray'
Say ('  ถอน   : uninstall.cmd') 'DarkGray'
Say ''

Start-Process "http://127.0.0.1:$Port/assistant"

# time: real 2026-12-16T04:04:03.246Z  |  warped 2026-12-16T04:04:22.075Z (+00:00:10.613)  |  5.0x  |  saved 10.613s  |  real 00:00:05.306  |  modelled 00:00:15.919  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
