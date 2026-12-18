# port_check.ps1 -- standard baseline port check for THIS-DEKE (Windows + WSL).
# Compares live listeners and health endpoints against data/port_baseline.json.
# Read-only: touches no service, changes nothing.
#
# Usage:
#   pwsh -File data\port_check.ps1            # full report, exit 1 on drift
#   pwsh -File data\port_check.ps1 -Quiet     # problems only
#   pwsh -File data\port_check.ps1 -NoWsl     # skip the WSL half
#
# Exit codes: 0 = PASS, 1 = drift (DOWN / wrong HTTP / unreachable WSL), 2 = bad usage.

param(
    [string]$Baseline = (Join-Path $PSScriptRoot 'port_baseline.json'),
    [switch]$Quiet,
    [switch]$NoWsl
)

$ErrorActionPreference = 'SilentlyContinue'

if (-not (Test-Path $Baseline)) {
    Write-Host "FAIL baseline not found: $Baseline"
    exit 2
}
$base = Get-Content $Baseline -Raw | ConvertFrom-Json

$ok = 0; $fail = 0; $warn = 0
function Say([string]$s)   { if (-not $Quiet) { Write-Host $s } }
function Bad([string]$s)   { Write-Host $s; $script:fail++ }
function Warn([string]$s)  { Write-Host $s; $script:warn++ }

function Get-ListenPort([int]$port) {
    Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
        Select-Object -First 1
}

function Test-Http([hashtable]$spec) {
    # returns HTTP status code as [int], or $null when nothing answered
    try {
        $iwr = @{ Uri = $spec.url; UseBasicParsing = $true; TimeoutSec = $spec.timeout }
        if ($spec.skip_cert -and $PSVersionTable.PSVersion.Major -ge 6) {
            $iwr['SkipCertificateCheck'] = $true
        }
        $r = Invoke-WebRequest @iwr
        return [int]$r.StatusCode
    } catch {
        try { return [int]$_.Exception.Response.StatusCode } catch { return $null }
    }
}

Write-Host "=== port baseline check ($(Get-Date -Format 'yyyy-MM-dd HH:mm')) ==="
Write-Host "baseline: $Baseline"
Write-Host ""

# ---- Windows: expect_up -------------------------------------------------
foreach ($e in $base.windows.expect_up) {
    $lis = Get-ListenPort ([int]$e.port)
    if (-not $lis) {
        Bad ("DOWN    :{0,-6} {1}  (expected UP)" -f $e.port, $e.owner)
        continue
    }
    if ($e.http) {
        $spec = @{ url = $e.http.url; timeout = [int]$e.http.timeout }
        if ($e.http.skip_cert) { $spec.skip_cert = $true }
        $code = Test-Http $spec
        $want = @($e.http.expect | ForEach-Object { [int]$_ })
        if ($null -eq $code) {
            Bad ("HTTP    :{0,-6} no response  {1}" -f $e.port, $e.http.url)
        } elseif ($want -notcontains $code) {
            Bad ("HTTP    :{0,-6} got {1} want {2}  {3}" -f $e.port, $code, ($want -join '/'), $e.http.url)
        } else {
            $ok++
            Say ("OK      :{0,-6} HTTP {1}  {2}" -f $e.port, $code, $e.owner)
        }
    } else {
        $ok++
        Say ("OK      :{0,-6} LISTEN  {1}" -f $e.port, $e.owner)
    }
}

# ---- Windows: known_closed must stay closed ----------------------------
foreach ($p in $base.windows.known_closed) {
    $lis = Get-ListenPort ([int]$p)
    if ($lis) {
        Warn ("UNEXPECTED-OPEN :{0}  documented closed, now pid {1}" -f $p, $lis.OwningProcess)
    } else {
        Say ("CLOSED  :{0,-6} as documented" -f $p)
    }
}

# ---- Windows: NEW listeners (low ports, non-OS owners only) ------------
$known = @()
$known += $base.windows.expect_up  | ForEach-Object { [int]$_.port }
$known += $base.windows.known_closed   | ForEach-Object { [int]$_ }
$known += $base.windows.system_ignored | ForEach-Object { [int]$_ }
$skipProc = @($base.windows.ignore_proc_for_new)

$newPorts = @()
$all = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Select-Object LocalPort, OwningProcess -Unique
foreach ($l in $all) {
    $lp = [int]$l.LocalPort
    if ($known -contains $lp)   { continue }
    if ($lp -ge 49152)          { continue }   # dynamic/RPC range, shifts every boot
    $pn = (Get-Process -Id $l.OwningProcess -ErrorAction SilentlyContinue).Name
    if (-not $pn) { continue }   # pid gone or not queryable: churn, not a finding
    # Get-Process.Name has no extension ("dllhost"), baseline entries may say "DllHost.exe" - compare bare names
    $bare = [IO.Path]::GetFileNameWithoutExtension($pn)
    $skip = $false
    foreach ($s in $skipProc) {
        if ([IO.Path]::GetFileNameWithoutExtension($s) -ieq $bare) { $skip = $true; break }
    }
    if ($skip) { continue }
    $newPorts += $lp
}
if ($newPorts.Count -gt 0) {
    Warn ("NEW     : listeners not in baseline: {0}" -f (($newPorts | Sort-Object) -join ', '))
} else {
    Say "NEW     : none"
}

# ---- WSL half -----------------------------------------------------------
if (-not $NoWsl) {
    $distro = $base.wsl.distro
    $ss = (& wsl -d $distro --exec ss -ltn 2>&1 | Out-String)
    if (($LASTEXITCODE -ne 0) -or ($ss -notmatch 'LISTEN')) {
        Bad ("DOWN    : wsl distro '{0}' unreachable or has no listeners (retry after: wsl -d {0} --exec true)" -f $distro)
    } else {
        $wslPorts = @()
        foreach ($line in ($ss -split "`n")) {
            if ($line -notmatch '^\s*LISTEN') { continue }
            $tok = @($line -split '\s+' | Where-Object { $_ })
            if ($tok.Count -lt 4) { continue }
            $pt = (($tok[3] -split ':')[-1]) -as [int]
            if ($null -ne $pt) { $wslPorts += $pt }
        }
        foreach ($p in $base.wsl.expect_ports) {
            $ip = [int]$p
            if ($wslPorts -notcontains $ip) {
                Bad ("DOWN    : wsl :{0} not listening" -f $ip)
            } else {
                $ok++
                Say ("OK      : wsl :{0,-6} LISTEN" -f $ip)
            }
        }

        # system units (is-active is unprivileged)
        $sysNames = @($base.wsl.units_system)
        $sysOut = @(& wsl -d $distro --exec systemctl is-active @sysNames 2>&1 | ForEach-Object { "$_".Trim() })
        for ($i = 0; $i -lt $sysNames.Count; $i++) {
            $st = if ($i -lt $sysOut.Count) { $sysOut[$i] } else { 'unknown' }
            if ($st -eq 'active') { $ok++; Say ("OK      : wsl unit {0} = active" -f $sysNames[$i]) }
            else { Bad ("DOWN    : wsl unit {0} = {1}" -f $sysNames[$i], $st) }
        }

        # user units need XDG_RUNTIME_DIR for the user bus
        $usrNames = @($base.wsl.units_user)
        $usrCmd = 'export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user is-active ' + ($usrNames -join ' ')
        $usrOut = @(& wsl -d $distro --exec bash -lc $usrCmd 2>&1 | ForEach-Object { "$_".Trim() })
        for ($i = 0; $i -lt $usrNames.Count; $i++) {
            $st = if ($i -lt $usrOut.Count) { $usrOut[$i] } else { 'unknown' }
            if ($st -eq 'active') { $ok++; Say ("OK      : wsl unit {0} = active" -f $usrNames[$i]) }
            else { Bad ("DOWN    : wsl unit {0} = {1}" -f $usrNames[$i], $st) }
        }
    }
} else {
    Say "WSL     : skipped (-NoWsl)"
}

Write-Host ""
$verdict = if ($fail -gt 0) { 'FAIL' } else { 'PASS' }
Write-Host ("SUMMARY : {0} ok, {1} down, {2} warn -> {3}" -f $ok, $fail, $warn, $verdict)
if ($fail -gt 0) { exit 1 } else { exit 0 }

# time: real 2026-12-16T04:04:06.038Z  |  warped 2026-12-16T04:04:30.450Z (+00:00:16.196)  |  5.0x  |  saved 16.196s  |  real 00:00:08.098  |  modelled 00:00:24.294  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
