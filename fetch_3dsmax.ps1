<#
  fetch_3dsmax.ps1 -- pull the two 3ds Max 2026 installer parts off the Ubuntu
  box and prove they arrived intact.

  Why this exists: the parts were downloaded to /run/media/ubuntu/... on the
  Ubuntu box (dl3dsmax.py, 5.38 GB total, finished 2026-10-08 19:44), and SMB
  refuses every write from that side (STATUS_ACCESS_DENIED, measured), so the
  only way across is HTTP from here. The Ubuntu box serves the folder on :8321
  for exactly as long as this script runs.

  Usage (from the portal exec channel, detached):

      powershell -ExecutionPolicy Bypass -File .\fetch_3dsmax.ps1

  Progress: D:\3dsmax_installer\fetch_state.json, rewritten atomically so a
  reader never sees half a JSON.

  Resume: curl -C - first. Python's http.server answers a Range request with
  206 only where the running Python supports it, and where it does not, curl
  exits 33 ("server does not support byte ranges") without writing anything
  useful -- that path re-downloads from byte 0 rather than pretending to have
  resumed. Both outcomes are reported in the log instead of guessed at.

  Verification is a SHA256 the Ubuntu side computed before this started,
  held below. A transfer that finishes with the wrong hash is a failed
  transfer, not a slow one.
#>
param(
    [string]$Base = 'http://192.168.108.128:8321',
    [string]$Dir = 'D:\3dsmax_installer'
)

$ErrorActionPreference = 'Stop'

$Parts = @(
    @{ Name = 'Autodesk_3ds_Max_2026_EFGJKPS_Win_64bit_001_002.exe'; Size = 16366976; Sha = 'd7b52301fcdda036c85864d2052751ebe4f19663c048bfa84ef4a0e6a0f91c55' },
    @{ Name = 'Autodesk_3ds_Max_2026_EFGJKPS_Win_64bit_002_002.7z'; Size = 5760931476; Sha = '569a78911daf72ae406b37b9471e6ff5e159f3b5979bfec1f3c3487bd7eb403f' }
)

function Set-State([hashtable]$s) {
    $s.updated = (Get-Date).ToUniversalTime().ToString('o')
    $tmp = Join-Path $Dir 'fetch_state.json.tmp'
    ($s | ConvertTo-Json -Depth 6) | Set-Content -Path $tmp -Encoding UTF8
    Move-Item -Path $tmp -Destination (Join-Path $Dir 'fetch_state.json') -Force
}

function Get-PartState {
    @($Parts | ForEach-Object {
        $f = Join-Path $Dir $_.Name
        $have = if (Test-Path $f) { (Get-Item $f).Length } else { 0 }
        @{ name = $_.Name; have = $have; size = $_.Size; done = ($have -eq $_.Size) }
    })
}

New-Item -ItemType Directory -Path $Dir -Force | Out-Null
$state = @{ state = 'starting'; parts = @(); log = @() }
Set-State $state

$ok = $true
foreach ($p in $Parts) {
    $dest = Join-Path $Dir $p.Name
    $have = if (Test-Path $dest) { (Get-Item $dest).Length } else { 0 }

    if ($have -eq $p.Size) {
        $state.log += "$($p.Name): already complete ($have bytes)"
        Set-State $state
        continue
    }

    $state.state = 'fetching'
    $state.parts = Get-PartState
    Set-State $state

    if ($have -gt 0) {
        & curl.exe -sS --retry 5 --retry-delay 3 -C - -o $dest "$Base/$($p.Name)"
        $code = $LASTEXITCODE
        $have = (Get-Item $dest).Length
        if ($code -eq 33 -and $have -lt $p.Size) {
            # No byte ranges from this server: curl refused to resume and left
            # the partial file alone. Restarting from 0 is the only option and
            # costs the bytes already there -- say so rather than silently
            # burning them.
            $state.log += "$($p.Name): server refused a byte range, restarting from 0"
            Set-State $state
            $code = -1
        } elseif ($code -ne 0 -and $have -lt $p.Size) {
            $state.state = 'error'
            $state.log += "$($p.Name): resume failed, curl exit $code"
            Set-State $state
            $ok = $false
            break
        }
        if ($have -eq $p.Size) {
            $state.log += "$($p.Name): resume complete"
            Set-State $state
            continue
        }
    }

    & curl.exe -sS --retry 8 --retry-delay 3 --retry-all-errors -o $dest "$Base/$($p.Name)"
    $code = $LASTEXITCODE
    $have = if (Test-Path $dest) { (Get-Item $dest).Length } else { 0 }
    if ($code -ne 0 -or $have -ne $p.Size) {
        $state.state = 'error'
        $state.log += "$($p.Name): curl exit $code, have $have of $($p.Size)"
        Set-State $state
        $ok = $false
        break
    }
    $state.log += "$($p.Name): $have bytes"
    Set-State $state
}

if ($ok) {
    $state.state = 'verifying'
    $state.parts = Get-PartState
    Set-State $state
    foreach ($p in $Parts) {
        $dest = Join-Path $Dir $p.Name
        $got = (Get-FileHash -Path $dest -Algorithm SHA256).Hash.ToLower()
        if ($got -ne $p.Sha) {
            $state.state = 'error'
            $state.log += "$($p.Name): sha256 mismatch (got $got, want $($p.Sha))"
            Set-State $state
            $ok = $false
            break
        }
        $state.log += "$($p.Name): sha256 ok"
        Set-State $state
    }
}

$state.state = if ($ok) { 'done' } else { 'error' }
$state.parts = Get-PartState
Set-State $state
exit ($(if ($ok) { 0 } else { 1 }))
