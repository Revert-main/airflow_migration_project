# ---------------------------------------------------------------------------
# restart_choco.ps1 - fast, non-blocking restart of the Chocolate portal (server.cjs, port 80).
#
# Design goals (learned the hard way here):
#   1. FAST. No long Start-Sleep loops. This script must return in a few seconds,
#      otherwise every restart looks like a hang to the caller.
#   2. NO health gate inside. Polling for 20s just delays the shell. Callers that
#      care about readiness should check /api/botjoy/health themselves, afterwards.
#   3. kill -> confirm port free -> Start-Process -> return. Starting before the
#      old instance is dead leaves the new process dying with EADDRINUSE while the
#      OLD build keeps serving port 80, which looks like a successful restart but
#      is running stale code.
#   4. Never use cmd `start /b ... >> log` — it fails here with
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

function Port80Free { -not (Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue) }

# ---- 1. kill only the portal process (never Adobe / LM Studio node.exe) ----
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.CommandLine -like '*server.cjs*' -and $_.CommandLine -notlike '*Adobe*' } |
    ForEach-Object {
        try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch { }
    }

# ---- 2. brief wait for the socket to be released (max ~4s) ----
$deadline = (Get-Date).AddSeconds(4)
while ((Get-Date) -lt $deadline -and -not (Port80Free)) { Start-Sleep -Milliseconds 250 }

if (-not (Port80Free)) {
    Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object {
            if ($_ -and $_ -ne $PID) { try { Stop-Process -Id $_ -Force -ErrorAction Stop } catch { } }
        }
    Start-Sleep -Milliseconds 800
}

if (-not (Port80Free)) { Write-Output 'ABORT: port 80 still occupied'; exit 2 }
if (-not (Test-Path $nodeExe)) { Write-Output ('ABORT: node missing at ' + $nodeExe); exit 3 }

# ---- 3. launch detached, return immediately ----
# Keep the portal pointed at the live gateway port. start_all.ps1 applies the same
# value when the watchdog restarts the portal; a restart here must not silently use the
# default while the working gateway is elsewhere.
$env:OPENCODE_GATEWAY_PORT = '4097'
$proc = Start-Process -FilePath $nodeExe -ArgumentList ('"' + $serverJs + '"') `
                      -WorkingDirectory $here -WindowStyle Hidden `
                      -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
Write-Output ("launched pid " + $proc.Id + ' log=' + $outLog)
exit 0
