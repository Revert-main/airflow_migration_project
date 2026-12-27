# ports_restore_elevated.ps1 -- restore the system-group listeners the portal
# registry lists (server.cjs ~11643: "measured 2026-12-19: all rows below had a
# live listener"). Measured down 2026-12-19 on this boot:
#   - the seven Mint portproxy doors (2222/10080/14096/18080/18091/18092/18443)
#     are missing from the table (only 8088 and 49374 survived),
#   - TermService (RDP :3389) is stopped,
#   - OpenSSH Server (:22) has no service at all (capability not installed).
# Idempotent: every step checks first. Needs elevation (UAC), which is why it
# runs through Start-Process -Verb RunAs like door8088_elevated.ps1.
# Mint backend 192.168.108.128 answered :22 right before this ran.
$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\ports_restore.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format o), $m) }

Note '=== ports_restore begin ==='
Note ("elevated=" + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))

# 1. The seven Mint doors, exactly as the registry names them.
$doors = @(
    @{ l = 2222;  c = 22 },
    @{ l = 10080; c = 80 },
    @{ l = 14096; c = 4096 },
    @{ l = 18080; c = 8080 },
    @{ l = 18091; c = 8091 },
    @{ l = 18092; c = 8092 },
    @{ l = 18443; c = 8443 }
)
$tbl = netsh interface portproxy show v4tov4
foreach ($d in $doors) {
    if ($tbl -match ("0\.0\.0\.0\s+{0}\b" -f $d.l)) {
        Note ("portproxy {0} already present" -f $d.l)
    } else {
        netsh interface portproxy add v4tov4 listenport=$($d.l) listenaddress=0.0.0.0 connectport=$($d.c) connectaddress=192.168.108.128 | Out-Null
        Note ("portproxy add {0}->{1} exit={2}" -f $d.l, $d.c, $LASTEXITCODE)
    }
    $name = "SARA-$($d.l)-door"
    if (-not (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort $d.l -Action Allow | Out-Null
        Note ("firewall {0} created" -f $name)
    }
}

# 2. RDP: registry expects a listener on 3389. Start it and make the start type
#    survive the next reboot (Manual+stopped is what left the port dark).
$ts = Get-Service TermService -ErrorAction SilentlyContinue
if ($ts) {
    if ($ts.Status -ne 'Running') { Start-Service TermService; Note "TermService start exit=$LASTEXITCODE" }
    else { Note 'TermService already running' }
    Set-Service TermService -StartupType Automatic
    Note ("TermService starttype=" + (Get-Service TermService).StartType)
} else { Note 'TermService NOT FOUND' }

# 3. OpenSSH Server (:22). The capability query itself needs elevation; install
#    only when it is absent, then set the service to auto-start like the rest of
#    the system group. A failed install is logged, never fatal.
try {
    $cap = Get-WindowsCapability -Online -Name OpenSSH.Server* -ErrorAction Stop
    Note ("sshd capability state=" + $cap.State)
    if ($cap.State -ne 'Installed') {
        $r = Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 -ErrorAction Stop
        Note ("sshd install restart=$($r.RestartNeeded) result=$($r.ResultType)")
    }
    $sshd = Get-Service sshd -ErrorAction SilentlyContinue
    if ($sshd) {
        if ($sshd.Status -ne 'Running') { Start-Service sshd; Note "sshd start exit=$LASTEXITCODE" }
        Set-Service sshd -StartupType Automatic
        Note ("sshd state=" + (Get-Service sshd).Status + " starttype=" + (Get-Service sshd).StartType)
    } else { Note 'sshd service still missing after capability check' }
} catch { Note ("sshd ERROR: " + $_.Exception.Message) }

# 4. Verify every port this script was meant to restore.
Start-Sleep -Seconds 2
$expect = 2222, 10080, 14096, 18080, 18091, 18092, 18443, 3389, 22
foreach ($p in $expect) {
    $l = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    Note ("verify {0}: {1}" -f $p, $(if ($l) { 'LISTEN pid=' + $l[0].OwningProcess } else { 'NOT LISTENING' }))
}
Note '=== ports_restore end ==='

# time: real 2026-12-26T13:03:20.436Z  |  warped 2026-12-26T13:03:21.590Z (+00:00:00.975)  |  5.0x  |  saved 0.975s  |  real 00:00:00.488  |  modelled 00:00:01.463  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
