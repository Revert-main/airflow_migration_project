# Guard: start the opencode server on 4096 only if nothing listens there.
# Used by the opencode-serve scheduled task (created 2026-10-14) so that
# `opencode mini` and every other client always find a server -- mini dies
# with "Transport: The operation timed out" when 4096 is empty (measured
# 2026-10-14 11:03 UTC, opencode.log).
#
# 2026-10-18: the server now answers 401 without a password (opencode v2.0.32,
# every /api/* route is behind basic auth, user is always "opencode"). So the
# password is generated once into a file and passed in through the environment:
# the server stops printing it, thiscode's discovery reads the same file, and
# the value is never a line in a log or a field in a config that gets staged
# onto an ISO. If the file is gone the password changes, so the readers look
# for it on every call rather than caching it.
# Probed, not literal: the tree moved F: -> C: in the 2026-12 migration and the
# other Windows boot swaps drive letters. Measured 2026-12-19: the F: literal
# no longer exists, Start-Process failed non-terminating every 10 minutes while
# the log line after it still printed "started serve --port 4096" -- the log
# lied for days and 4096 stayed dark.
$exe = $null
foreach ($d in 'C:', 'F:') {
    $p = Join-Path $d 'Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
    if (-not (Test-Path $p)) { $p = Join-Path $d 'Users\Administrator\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe' }; if (Test-Path $p) { $exe = $p; break }
}
$log = Join-Path $env:TEMP 'opencode-serve-guard.log'
# pwFile probed C: first (F:\ProgramData absent on 2026-12-21); same order as $exe.
$pwFile = $null
foreach ($d in 'C:', 'F:') {
    $p = Join-Path $d 'ProgramData\whatisthis\opencode-gateway.pw'
    if (Test-Path $p) { $pwFile = $p; break }
}
if (-not $pwFile) { $pwFile = 'C:\ProgramData\whatisthis\opencode-gateway.pw' }

if (Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue) {
    Add-Content -Path $log -Value ("{0} port 4096 already up" -f (Get-Date -Format o))
} else {
    if (-not (Test-Path $pwFile)) {
        $bytes = New-Object byte[] 32
        # Windows PowerShell 5.1 has no static RandomNumberGenerator.Fill -- that arrived
        # with .NET Core -- so this is the Create()/GetBytes() form. It has to be this one:
        # the scheduled task's action is powershell.exe, not pwsh, and the first run of
        # this script under 5.1 wrote an EMPTY password file and then started the server
        # with no password at all, which answers 401 for everything including itself.
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        $rng.GetBytes($bytes)
        $rng.Dispose()
        $pw = -join ($bytes | ForEach-Object { $_.ToString('x2') })
        Set-Content -Path $pwFile -Value $pw -Encoding ascii -NoNewline
        # Owner-only was wrong on this machine and the failure was silent. The assistant runs
        # as SYSTEM (task `whatisthis`, RunLevel Highest), so owner-only cut the SERVICE off
        # the gateway: 401, source reported absent, and the model picker came back with one
        # model on it -- the local llama one -- while the same file read fine from a shell.
        # Read is enough for the accounts that only consume it; only this one changes it.
        $acl = Get-Acl $pwFile
        $acl.SetAccessRuleProtection($true, $false)
        $acl.SetOwner([System.Security.Principal.NTAccount]::new("$env:USERDOMAIN\$env:USERNAME"))
        $acl.SetAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new(
            "$env:USERDOMAIN\$env:USERNAME", 'FullControl', 'Allow'))
        $acl.SetAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new(
            'NT AUTHORITY\SYSTEM', 'Read', 'Allow'))
        $acl.SetAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new(
            'BUILTIN\Administrators', 'Read', 'Allow'))
        Set-Acl -Path $pwFile -AclObject $acl
        Add-Content -Path $log -Value ("{0} wrote a new gateway password to {1}" -f (Get-Date -Format o), $pwFile)
    }
    $env:OPENCODE_SERVER_USERNAME = 'opencode'
    $env:OPENCODE_SERVER_PASSWORD = (Get-Content -Path $pwFile -Raw).Trim()
    # 2026-10-21: back to 0.0.0.0, and this time it is not a drift between the
    # script and a config block (opencode.json has no server block any more).
    # The reason changed too: mint's front door now talks to THIS engine, not to
    # its own, so both machines answer with the same models and sessions. mint
    # is on 192.168.137.0/24, which is not this host's loopback, so a
    # 127.0.0.1 bind makes the engine unreachable from there and every mint page
    # that shows engine state shows "down".
    #
    # The gateway is behind Basic auth (the password above, user "opencode"),
    # and the firewall allows 4096 from 192.168.137.0/24 only (rule
    # SARA-mint-subnet). It is not published to the internet: ngrok points at
    # :80, not at 4096.
    if (-not $exe) {
        Add-Content -Path $log -Value ("{0} opencode.exe missing on C: and F: -- not started" -f (Get-Date -Format o))
    } else {
        Start-Process -FilePath $exe -ArgumentList 'serve','--hostname','0.0.0.0','--port','4096' -WindowStyle Hidden
        Add-Content -Path $log -Value ("{0} started serve --port 4096" -f (Get-Date -Format o))
    }
}

# time: real 2026-12-26T13:03:20.302Z  |  warped 2026-12-26T13:03:21.189Z (+00:00:00.708)  |  5.0x  |  saved 0.708s  |  real 00:00:00.354  |  modelled 00:00:01.062  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
