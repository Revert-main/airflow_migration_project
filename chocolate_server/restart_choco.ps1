# ---------------------------------------------------------------------------
# restart_choco.ps1 - fast, non-blocking restart of the Chocolate portal (server.cjs, port 80).
#
# Design goals (learned the hard way here):
#   1. FAST. No long Start-Sleep loops. This script must return in a few seconds,
#      otherwise every restart looks like a hang to the caller.
#   2. NO health gate inside. Polling for 20s just delays the shell. Callers that
#      care about readiness should check /api/botphotal/health themselves, afterwards.
#   3. kill -> confirm port free -> Start-Process -> return. Starting before the
#      old instance is dead leaves the new process dying with EADDRINUSE while the
#      OLD build keeps serving port 80, which looks like a successful restart but
#      is running stale code.
#   4. Never use cmd `start /b ... >> log` -- it fails here with
#      "Input redirection is not supported" and silently launches nothing.
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'SilentlyContinue'

$here     = Split-Path -Parent $MyInvocation.MyCommand.Path
$nodeExe  = 'C:\Program Files\nodejs\node.exe'
$serverJs = Join-Path $here 'server.cjs'
$stamp    = Get-Date -Format 'HHmmss'
$logDir   = Join-Path $here 'logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$outLog   = Join-Path $logDir "server-$stamp.out.log"
$errLog   = Join-Path $logDir "server-$stamp.err.log"
$diagLog  = Join-Path $logDir "restart-diag.txt"

# Every Stop-Process below is wrapped in try/catch with SilentlyContinue, which
# is correct for a restart but useless for a restart that silently does nothing.
# So the script also writes what it could SEE and what it could DO. Without this
# the only signal was the caller's exit code, which said "port busy" and nothing
# about whether the kill was even attempted or merely refused.
function Diag($m) {
    $line = '{0} [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $PID, $m
    Add-Content -Path $diagLog -Value $line -Encoding UTF8
    Write-Output $line
}

function Port80Free { -not (Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue) }

Diag '--- restart attempt begin ---'
$who = [Security.Principal.WindowsIdentity]::GetCurrent()
$prin = New-Object Security.Principal.WindowsPrincipal($who)
$elev = $prin.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Diag ('user=' + $env:USERNAME + ' session=' + (Get-Process -Id $PID).SessionId + ' elevation=' + $elev)

# ---- what can this token actually see? ----
$ports = @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)
Diag ('port80 listeners visible: ' + $ports.Count)
foreach ($p in $ports) {
    Diag ('  owner pid=' + $p.OwningProcess + ' addr=' + $p.LocalAddress)
}

$nodes = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue)
$withCl = @($nodes | Where-Object { $_.CommandLine })
$portalMatches = @($nodes | Where-Object { $_.CommandLine -like '*server.cjs*' -and $_.CommandLine -notlike '*ftp_server.cjs*' -and $_.CommandLine -notlike '*Adobe*' })
Diag ('node.exe count=' + $nodes.Count + ' cmdlineVisible=' + $withCl.Count + ' server.cjs matches=' + $portalMatches.Count)
foreach ($n in $portalMatches) {
    Diag ('  match pid=' + $n.ProcessId + ' cl=' + $n.CommandLine)
}

# ---- 1. kill only the portal process (never Adobe / LM Studio node.exe) ----
$killed = 0
foreach ($n in $portalMatches) {
    try {
        Stop-Process -Id $n.ProcessId -Force -ErrorAction Stop
        $killed = $killed + 1
        Diag ('step1 killed pid ' + $n.ProcessId)
    } catch {
        Diag ('step1 REFUSED pid ' + $n.ProcessId + ': ' + $_.Exception.Message)
    }
}
if ($killed -eq 0) { Diag 'step1 killed nothing (no match, or every Stop-Process refused)' }

# ---- 1b. also kill whoever owns port 80 ----
# Under Task Scheduler's restricted token Win32_Process.CommandLine can come
# back empty, so the filter in step 1 matches nothing and the portal survives
# its own restart (task exit 2, "port 80 still occupied"). The socket owner
# needs no CommandLine to be identified, so kill by port instead as well.
foreach ($p in $ports) {
    $op = $p.OwningProcess
    if ($op -and $op -ne $PID) {
        try {
            Stop-Process -Id $op -Force -ErrorAction Stop
            Diag ('step1b killed port owner ' + $op)
        } catch {
            Diag ('step1b REFUSED port owner ' + $op + ': ' + $_.Exception.Message)
        }
    }
}

# ---- 2. brief wait for the socket to be released (max ~4s) ----
$deadline = (Get-Date).AddSeconds(4)
while ((Get-Date) -lt $deadline -and -not (Port80Free)) { Start-Sleep -Milliseconds 250 }

if (-not (Port80Free)) {
    Diag 'port still busy after 4s; retrying kill by port owner'
    $retry = @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)
    foreach ($p in $retry) {
        $op = $p.OwningProcess
        if ($op -and $op -ne $PID) {
            try {
                Stop-Process -Id $op -Force -ErrorAction Stop
                Diag ('retry killed ' + $op)
            } catch {
                Diag ('retry REFUSED ' + $op + ': ' + $_.Exception.Message)
            }
        }
    }
    Start-Sleep -Milliseconds 800
}

if (-not (Port80Free)) {
    $still = @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)
    foreach ($p in $still) {
        $op = $p.OwningProcess
        $proc = Get-Process -Id $op -ErrorAction SilentlyContinue
        $name = '<gone>'
        $sess = '?'
        if ($proc) { $name = $proc.ProcessName; $sess = $proc.SessionId }
        Diag ('ABORT: pid ' + $op + ' still owns port 80, name=' + $name + ' session=' + $sess)
    }
    Diag 'ABORT: port 80 still occupied'
    exit 2
}

if (-not (Test-Path $nodeExe)) {
    Diag ('ABORT: node missing at ' + $nodeExe)
    exit 3
}

# ---- 3. launch detached, return immediately ----
# Keep the portal pointed at the live gateway port. start_all.ps1 applies the same
# value when the watchdog restarts the portal; a restart here must not silently use the
# default while the working gateway is elsewhere.
$env:OPENCODE_GATEWAY_PORT = '4096'
# /workfiles reads every fixed drive, so it defaults to owner-or-loopback. The
# owner has decided this box is LAN-only and the page should be readable from any
# machine on it, so the anon bypass is switched on here — in BOTH launch paths
# (this file and start_all.ps1), or a restart would silently flip it back.
$env:SARA_WORKFILES_OPEN = '1'
$gwProbe = New-Object System.Net.Sockets.TcpClient
try {
    $gwIar = $gwProbe.BeginConnect('127.0.0.1', 4096, $null, $null)
    if (-not $gwIar.AsyncWaitHandle.WaitOne(700, $false)) { throw 'no listener' }
    $gwProbe.EndConnect($gwIar)
} catch {
    # 4096 is dead here. Blind 4097 pointed the portal at a port nobody listens on
    # and left /api/botphotal/health ok:false (measured 2026-10-15). Use the MANAGED
    # opencode service port instead: it binds dynamic (measured 49374) and is the
    # gateway server.cjs would find itself if OPENCODE_GATEWAY_PORT were unset
    # (openCodeManagedPort). 4097 only survives when neither exists.
    $mp = 0
    # WSL opencode serves from inside the VM: there is no Windows opencode.exe
    # process to find, so the process-name lookup below always misses it and the
    # portal used to fall back to dead 4097 (every botphotal probe then retried
    # forever — measured 2026-11-23). Probe the managed port directly first.
    # 49374 is NOT a gateway port: it is the Mint SMB door (netsh portproxy
    # .1:49374 -> 127.0.0.1:445, held by svchost). "Something listens" proved
    # nothing and pointed the portal at SMB (measured 2026-12-19). Accept the
    # port only when the owning process really is opencode.
    $cand = Get-NetTCPConnection -LocalPort 49374 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cand) {
        $candOwner = Get-Process -Id $cand.OwningProcess -ErrorAction SilentlyContinue
        if ($candOwner -and $candOwner.ProcessName -like 'opencode*') { $mp = 49374 }
    }
    if ($mp -eq 0) {
        $svc = Get-CimInstance Win32_Process -Filter "Name='opencode.exe'" | Where-Object { $_.CommandLine -like '*serve*--service*' }
        if ($svc) {
            $l = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -eq $svc.ProcessId } | Select-Object -First 1
            if ($l) { $mp = $l.LocalPort }
        }
    }
    $env:OPENCODE_GATEWAY_PORT = if ($mp -gt 0) { "$mp" } else { '4097' }
    Diag ('fallback gateway port = ' + $env:OPENCODE_GATEWAY_PORT + ' (managed=' + $mp + ')')
} finally {
    $gwProbe.Close()
}
Diag ('opencode gateway port = ' + $env:OPENCODE_GATEWAY_PORT)
$proc = Start-Process -FilePath $nodeExe -ArgumentList ('"' + $serverJs + '"') `
                      -WorkingDirectory $here -WindowStyle Hidden `
                      -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
Diag ('launched pid ' + $proc.Id + ' log=' + $outLog)
Diag '--- restart attempt end ---'
# --- firewall for the mint subnet (added 2026-11-10) ---
# mint reached this host's gateway on 4096 only because the allow rule
# "SARA-lan-gateway" matches "LocalSubnet", and mint's 192.168.196.0/24 is a
# local subnet only while this host still holds 192.168.196.1 (VMnet8). When
# VMnet8 goes away the gateway stops answering and /engine.json goes quiet --
# measured 2026-11-10, when /ops.json timed out at 61 s for exactly that
# reason. This rule names the subnet instead of relying on the adapter.
# It runs here because this script is the one place that already has an
# elevated token (the choco-restart task runs RunLevel=Highest).
try {
    $existing = Get-NetFirewallRule -DisplayName 'SARA-mint-vmnet' -ErrorAction SilentlyContinue
    if (-not $existing) {
        # Do NOT log "created" straight after New-NetFirewallRule. This file sets
        # $ErrorActionPreference='SilentlyContinue' at the top, so a denied call
        # is a NON-terminating error: it prints "Access is denied", does not
        # throw, the catch below never runs, and the old code still logged
        # "created". Measured 2026-12-17 08:24 -- the rule was ABSENT afterwards.
        # Re-query instead of trusting the command.
        $created = $false
        try {
            New-NetFirewallRule -DisplayName 'SARA-mint-vmnet' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 4096 -RemoteAddress '192.168.196.0/24' -Profile Any -ErrorAction Stop | Out-Null
            $created = $true
        } catch {
            Diag ('firewall rule SARA-mint-vmnet CREATE FAILED: ' + $_.Exception.Message)
        }
        $verify = Get-NetFirewallRule -DisplayName 'SARA-mint-vmnet' -ErrorAction SilentlyContinue
        if ($verify) {
            Diag 'firewall rule SARA-mint-vmnet created (4096 from 192.168.196.0/24)'
        } elseif ($created) {
            Diag 'firewall rule SARA-mint-vmnet: New-NetFirewallRule returned but the rule is not queryable'
        } else {
            # The task runs RunLevel=Highest; a refusal here means the token is
            # not elevated after all, and mint will lose :4096 until it is fixed.
            Diag 'firewall rule SARA-mint-vmnet NOT created (denied or not elevated) - mint :4096 will fail'
        }
    } else {
        Diag 'firewall rule SARA-mint-vmnet already present'
    }
} catch {
    Diag ('firewall rule step failed: ' + $_.Exception.Message)
}

# --- DISABLED 2026-11-23: 8095 is the portal /vscode management page --------
# The old raw portproxy 0.0.0.0:8095 -> 127.0.0.1:8090 made both ports show
# the editor and exposed code-server without the portal's auth. 8095 is now
# served by vscode_page_8095_proxy.cjs (portal :80 /vscode); code-server stays
# local only on 127.0.0.1:8090. The old block is kept below as history but is
# guarded off so a restart cannot silently re-add the portproxy.
if ($false) {
try {
    $pf = (netsh interface portproxy show v4tov4) -join "`n"
    if ($pf -match '0\.0\.0\.0\s+8095\s+127\.0\.0\.1\s+8090') {
        Diag 'portproxy 0.0.0.0:8095 -> 127.0.0.1:8090 already present'
    } else {
        if ($pf -match '\b8095\b') {
            netsh interface portproxy delete v4tov4 listenport=8095 listenaddress=0.0.0.0 | Out-Null
            Diag 'portproxy stale 8095 entry deleted'
        }
        netsh interface portproxy add v4tov4 listenport=8095 listenaddress=0.0.0.0 connectport=8090 connectaddress=127.0.0.1 | Out-Null
        $pf2 = (netsh interface portproxy show v4tov4) -join "`n"
        if ($pf2 -match '0\.0\.0\.0\s+8095\s+127\.0\.0\.1\s+8090') {
            Diag 'portproxy 0.0.0.0:8095 -> 127.0.0.1:8090 created'
        } else {
            Diag 'portproxy add FAILED - re-read the table manually (netsh interface portproxy show v4tov4)'
        }
    }
} catch {
    Diag ('portproxy step failed: ' + $_.Exception.Message)
}
# The portproxy listener is a raw TCP pipe and answers as soon as something
# listens on 8090 inside WSL, so probing it here (loopback) confirms the door
# end-to-end without touching code-server itself.
try {
    $pp = Test-NetConnection -ComputerName 127.0.0.1 -Port 8095 -WarningAction SilentlyContinue -InformationLevel Quiet
    Diag ('portproxy 8095 probe from Windows: ' + $pp)
} catch {
    Diag ('portproxy probe failed: ' + $_.Exception.Message)
}
try {
    $fw8095 = Get-NetFirewallRule -DisplayName 'SARA-vscode-8095' -ErrorAction SilentlyContinue
    if (-not $fw8095) {
        New-NetFirewallRule -DisplayName 'SARA-vscode-8095' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8095 -RemoteAddress 'LocalSubnet' -Profile Any | Out-Null
        $fwOk = Get-NetFirewallRule -DisplayName 'SARA-vscode-8095' -ErrorAction SilentlyContinue
        if ($fwOk) { Diag 'firewall rule SARA-vscode-8095 created (8095/tcp from LocalSubnet)' }
        else { Diag 'firewall rule SARA-vscode-8095 FAILED to create' }
    } else {
        Diag 'firewall rule SARA-vscode-8095 already present'
    }
} catch {
    Diag ('firewall rule 8095 step failed: ' + $_.Exception.Message)
}
} # end disabled 8095 portproxy block

# --- give the host its memory back (added 2026-11-10) ---
# Windows had 0.55-1.1 GB free of 15.8 while 1.2-1.7 GB sat in Memory
# Compression and the standby list. The PowerShell schedule on this host
# declares 1.5 GB free as the floor below which its celery worker starts
# losing tasks, and below that the Airflow DAGs fail with E_OUTOFMEMORY
# (0x8007000E) -- the fault the ps DAGs kept reporting as a failed job.
#
# Trimming the standby list is the cheapest way to get there: those pages
# are cached but not in use, and they come back from disk when something
# asks for them. It needs SeIncreaseQuotaPrivilege, which is why it lives
# here: the choco-restart task runs this script with RunLevel=Highest, and
# under a normal token the call answers 0xC0000061 (privilege not held).
try {
    $before = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
    if (-not ("TrimStandby" -as [type])) {
        Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TrimStandby {
    [DllImport("ntdll.dll")]
    public static extern int NtSetSystemInformation(int classOfInformation,
        IntPtr systemInformation, int systemInformationLength, out uint previousState);
    public static int Purge() {
        int SYSTEM_MEMORY_LIST_INFORMATION = 0x50;
        int MEMORY_PURGE_STANDBY_LIST = 4;
        IntPtr p = IntPtr.Zero;
        try {
            int size = sizeof(int);
            p = Marshal.AllocHGlobal(size);
            Marshal.WriteInt32(p, MEMORY_PURGE_STANDBY_LIST);
            uint previousState;
            return NtSetSystemInformation(SYSTEM_MEMORY_LIST_INFORMATION, p, size, out previousState);
        } finally { if (p != IntPtr.Zero) Marshal.FreeHGlobal(p); }
    }
}
"@
    }
    # The purge needs SeIncreaseQuotaPrivilege. An admin token normally has
    # it, but this task's token does not carry it enabled, so the call
    # answered 0xC0000061 (privilege not held) on the first try. Enabling it
    # in the token explicitly is what makes this work from the task.
    $priv = New-Object System.Security.Principal.WindowsPrincipal(
        [Security.Principal.WindowsIdentity]::GetCurrent())
    $tok = [System.Diagnostics.Process]::GetCurrentProcess().Handle
    if (-not ("AdjustToken" -as [type])) {
        Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class AdjustToken {
    [DllImport("kernel32.dll")] public static extern bool OpenProcessToken(IntPtr h, uint a, out IntPtr t);
    [DllImport("advapi32.dll", SetLastError=true)] public static extern bool AdjustTokenPrivileges(IntPtr t, bool d, ref TOKEN_PRIVILEGES l, uint n, IntPtr p, IntPtr r);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
    [DllImport("advapi32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool LookupPrivilegeValue(string s, string n, out LUID l);
    [StructLayout(LayoutKind.Sequential)] public struct LUID { public uint LowPart; public int HighPart; }
    [StructLayout(LayoutKind.Sequential)] public struct TOKEN_PRIVILEGES { public int PrivilegeCount; public LUID Luid; public int Attributes; }
    public static bool Enable(string name) {
        IntPtr h = IntPtr.Zero;
        try {
            if (!OpenProcessToken(System.Diagnostics.Process.GetCurrentProcess().Handle, 0x20 | 0x8, out h)) return false;
            LUID luid; if (!LookupPrivilegeValue(null, name, out luid)) return false;
            TOKEN_PRIVILEGES tp = new TOKEN_PRIVILEGES();
            tp.PrivilegeCount = 1; tp.Luid = luid; tp.Attributes = 2;
            return AdjustTokenPrivileges(h, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero);
        } finally { if (h != IntPtr.Zero) CloseHandle(h); }
    }
}
"@
    }
    [AdjustToken]::Enable("SeIncreaseQuotaPrivilege") | Out-Null
    $rc = [TrimStandby]::Purge()
    Start-Sleep -Seconds 3
    $after = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
    Diag ('standby list purged rc=' + $rc + '  free ' + [math]::Round($before,2) + ' GB -> ' + [math]::Round($after,2) + ' GB')
} catch {
    Diag ('standby purge failed: ' + $_.Exception.Message)
    # The outer message of an Add-Type failure is 'Cannot add type. Compilation
    # errors occurred.' and the real compiler errors are inside it. A step that
    # fails with only that line is a step nobody can fix.
    if ($_.Exception.InnerException) {
        foreach ($ce in $_.Exception.InnerException.Exceptions) {
            Diag ('  compile error line ' + $ce.Line + ': ' + $ce.Message)
        }
    }
}

exit 0

# time: real 2026-10-26T15:11:19.072Z  |  warped 2026-10-26T15:13:02.464Z (+00:01:43.393)  |  5.0x  |  saved 103.393s  |  real 00:00:51.696  |  modelled 00:02:35.089  |  timesession: saved by the session that wrote it
