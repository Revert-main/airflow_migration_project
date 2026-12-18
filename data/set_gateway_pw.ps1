# set-gateway-pw.ps1 - set the opencode gateway (port 4096) password to a fixed
# value, restart the guarded server, verify, and roll back automatically if the
# new password is not accepted. Consumers (portal server.cjs, brain.cjs, WSL
# DAGs, thiscode, bench/probe scripts) all re-read the same password file on
# every call, so changing file + server together keeps every localhost client
# consistent.
$ErrorActionPreference = 'Continue'
$pwFile = 'F:\ProgramData\whatisthis\opencode-gateway.pw'
$bkFile = $pwFile + '.bak-4096'
$log    = 'F:\ProgramData\whatisthis\gateway-pw-change.log'
$newPw  = '4096'

function Log([string]$m) {
    Add-Content -Path $log -Value ((Get-Date -Format o) + ' ' + $m)
}

Log 'BEGIN change gateway password to fixed 4-char value'
try {
    Copy-Item -Path $pwFile -Destination $bkFile -Force
    Log ('backup -> ' + $bkFile)

    # write the new value with no trailing newline; the file already exists so
    # its ACL (owner = this user, SYSTEM/Administrators = read) is untouched
    [System.IO.File]::WriteAllText($pwFile, $newPw, [System.Text.Encoding]::ASCII)
    $cur = (Get-Content $pwFile -Raw).Trim()
    Log ('pw file now holds len=' + $cur.Length)

    # stop whatever listens on 4096 right now (the guarded fixed-port server)
    $conns = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue
    if ($conns) {
        $procId = $conns[0].OwningProcess
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        Log ('stopped gateway pid ' + $procId)
        Start-Sleep -Seconds 4
    } else {
        Log 'nothing listening on 4096'
    }

    # relaunch through the guard task: it reads the password file into
    # OPENCODE_SERVER_PASSWORD and starts `opencode serve --port 4096`
    schtasks /Run /TN opencode-serve | Out-Null
    Log 'guard task opencode-serve launched'

    $up = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 2
        if (Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue) { $up = $true; break }
    }
    Log ('listening again=' + $up)

    $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes('opencode:' + $newPw))
    $ok = $false
    try {
        $r = Invoke-WebRequest 'http://127.0.0.1:4096/api/info' -Headers @{ Authorization = 'Basic ' + $b64 } -UseBasicParsing -TimeoutSec 10
        if ($r.StatusCode -eq 200) { $ok = $true }
    } catch { $ok = $false }
    Log ('verify new password -> ' + $ok)

    if (-not $ok) {
        Log 'ROLLBACK: restoring backup password'
        Copy-Item -Path $bkFile -Destination $pwFile -Force
        $c2 = Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue
        if ($c2) {
            Stop-Process -Id $c2[0].OwningProcess -Force -ErrorAction SilentlyContinue
            Start-Sleep -Seconds 4
        }
        schtasks /Run /TN opencode-serve | Out-Null
        Start-Sleep -Seconds 15
        Log 'rollback relaunch done'
    }
} catch {
    Log ('ERROR ' + $_.Exception.Message)
}
Log 'END'

# time: real 2026-12-16T04:04:06.137Z  |  warped 2026-12-16T04:04:30.747Z (+00:00:16.394)  |  5.0x  |  saved 16.394s  |  real 00:00:08.197  |  modelled 00:00:24.591  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
