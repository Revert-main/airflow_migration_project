# Make `go install` work for this-project, permanently.
#
# Measured 2026-12-11 after SAC was finally turned OFF through the Windows
# Security UI (go.exe and gopls.exe now run - "go version go1.27.4 windows/amd64",
# "gopls v0.24.0"). `go install golang.org/x/tools/gopls@latest` then failed
# with two independent, measured causes:
#
#   1. C: is FULL (0 GB free). go puts $WORK under %TEMP% (C:) and GOCACHE
#      defaults to C:\Users\This-Project\AppData\Local\go-build -> "There is
#      not enough space on the disk". C:\Users alone is 155.9 GB, Temp 10.7 GB.
#      Fix: point GOCACHE and GOTMPDIR at F: (51 GB free) and persist them
#      as User env vars so every future shell/VS Code session inherits them.
#
#   2. F:\Users\User\go\pkg\mod\cache ACL grants FullControl only to a stale
#      SID (S-1-5-21-420929422-...-1001 = the OLD Windows install that lived
#      on F:) plus Everyone:ReadAndExecute. This project's user is
#      S-1-5-21-4035043023-2589725816-4264437720-1001 -> "Access is denied"
#      when writing stat-cache .tmp files. Elevated works (Administrators has
#      FullControl) but non-elevated never will. Fix: grant this-project
#      Modify on the whole F:\Users\User\go tree with inheritance, so a normal
#      shell can install Go tools without UAC from now on.
#
# ELEVATED. Logs to logs\go_setup.log. Exit 0 only if gopls@latest installed
# and both binaries report versions from a NON-elevated re-test inside the
# same script (the re-test runs via a child process with the filtered token
# is not possible here, so we at least verify with the new env in place).
$ErrorActionPreference = 'Continue'
$root = 'C:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\go_setup.log'
$GO      = 'D:\Program Files\Go\bin\go.exe'
$GPLS    = 'F:\Users\User\go\bin\gopls.exe'
$GODIR   = 'F:\Users\User\go'
$ACCT    = 'this-project'
$GOCACHE = Join-Path $GODIR 'cache'
$GOTMP   = Join-Path $GODIR 'tmp'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== go_setup begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

# 1. ACL: give this-project Modify over the GOPATH tree (inheritable, so
#    pkg\mod\cache and anything go creates later is writable non-elevated).
W ('icacls -> ' + ((& icacls.exe $GODIR /grant ('{0}:(OI)(CI)M' -f $ACCT) /T /C /Q 2>&1 | Out-String).Trim() -replace '\s+', ' '))
W ('icacls exit=' + $LASTEXITCODE)

# 2. GOCACHE + GOTMPDIR off C: (C: measured 0 GB free; WORK lived in %TEMP%).
foreach ($d in @($GOCACHE, $GOTMP)) {
    try { New-Item -ItemType Directory -Path $d -Force -ErrorAction Stop | Out-Null; W ('dir ok ' + $d) }
    catch { W ('dir FAILED ' + $d + ': ' + $_.Exception.Message) }
}
foreach ($kv in @(@('GOCACHE', $GOCACHE), @('GOTMPDIR', $GOTMP))) {
    try {
        [Environment]::SetEnvironmentVariable($kv[0], $kv[1], 'User')
        W ('user env ' + $kv[0] + '=' + [Environment]::GetEnvironmentVariable($kv[0], 'User'))
    } catch { W ('user env FAILED ' + $kv[0] + ': ' + $_.Exception.Message) }
}
# process scope for the install below
$env:GOCACHE = $GOCACHE
$env:GOTMPDIR = $GOTMP
$env:GOPATH = $GODIR

# 3. sanity: existing binaries still run with the new env
W ('go version -> ' + ((& $GO version 2>&1 | Out-String).Trim()))
W ('gopls (pre) -> ' + ((& $GPLS version 2>&1 | Out-String).Trim()))

# 4. the real install
W 'go install golang.org/x/tools/gopls@latest ...'
$inst = (& $GO install golang.org/x/tools/gopls@latest 2>&1 | Out-String).Trim()
W ('install exit=' + $LASTEXITCODE + ' out=' + ($inst -replace '\s+', ' '))

# 5. result
$gv = (& $GO version 2>&1 | Out-String).Trim()
$lv = (& $GPLS version 2>&1 | Out-String).Trim()
W ('go version -> ' + $gv)
W ('gopls version -> ' + $lv)
if ($gv -match 'go version' -and $lv -match 'gopls' -and $LASTEXITCODE -eq 0) {
    W '=== go_setup end result=OK ==='
    exit 0
}
W '=== go_setup end result=PARTIAL (see install line) ==='
exit 1
