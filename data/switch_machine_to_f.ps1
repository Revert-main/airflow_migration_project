# switch_machine_to_f.ps1 - one-time ELEVATED step: make the machine-level
# PowerShell + Chocolatey come from F: instead of C:.
#
# Why elevated: Machine PATH / Machine ChocolateyInstall and the
# SaraInfinity-* tasks (created elevated) refuse changes from a normal token
# ("Access is denied", measured 2026-12-11). The User-scope half (User PATH
# F-first, User ChocolateyInstall=F:\ProgramData\chocolatey) is already done
# without elevation; this script does the machine half and the two tasks.
#
# F: stays FIRST, C: stays in Machine PATH as fallback, so if the F: disk is
# offline the box still finds pwsh. Backup of the old values:
#   data\env_backup_before_F_switch_20261211-161226.txt
#
# Run: right-click -> Run with PowerShell as administrator, or from an
# elevated pwsh:  & 'F:\Users\User\airflow_migration_project\data\switch_machine_to_f.ps1'

$ErrorActionPreference = 'Continue'
$log = Join-Path $PSScriptRoot 'switch_machine_to_f.log'

function Log($m) {
    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m"
    $line | Tee-Object -FilePath $log -Append
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Log 'NOT elevated - re-run from an Administrator prompt. Nothing changed.'
    exit 1
}

$fPs     = 'F:\Program Files\PowerShell\7'
$fChoco  = 'F:\ProgramData\chocolatey'
$fChocoBin = Join-Path $fChoco 'bin'
$fPwsh   = Join-Path $fPs 'pwsh.exe'

# --- 1. Machine PATH: F entries first, everything else kept (C pwsh = fallback)
$machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
$rest = $machinePath -split ';' | Where-Object { $_ -and $_ -ne $fPs -and $_ -ne $fChocoBin }
$newMachine = (@($fPs, $fChocoBin) + $rest) -join ';'
[Environment]::SetEnvironmentVariable('Path', $newMachine, 'Machine')
Log "Machine PATH head: $(($newMachine -split ';')[0..1] -join ' ; ')"

# --- 2. Machine ChocolateyInstall
[Environment]::SetEnvironmentVariable('ChocolateyInstall', $fChoco, 'Machine')
Log "Machine ChocolateyInstall = $([Environment]::GetEnvironmentVariable('ChocolateyInstall','Machine'))"

# --- 3. Tasks that refused a non-elevated token: point Execute at F pwsh,
#        preserving Arguments/WorkingDirectory exactly.
foreach ($n in 'SaraInfinity-Watchdog', 'SaraInfinity-StartAll') {
    try {
        $t = Get-ScheduledTask -TaskName $n
        $old = $t.Actions[0].Execute
        $params = @{ Execute = $fPwsh; Argument = $t.Actions[0].Arguments }
        if ($t.Actions[0].WorkingDirectory) { $params.WorkingDirectory = $t.Actions[0].WorkingDirectory }
        $act = New-ScheduledTaskAction @params
        Set-ScheduledTask -TaskName $n -Action $act | Out-Null
        $new = (Get-ScheduledTask -TaskName $n).Actions[0].Execute
        Log "$n : $old -> $new"
    } catch {
        Log "$n : FAILED - $($_.Exception.Message)"
    }
}

Log 'DONE. Open a NEW terminal: pwsh --version should be 7.6.10 from F:, choco --version 2.7.4.'

# time: real 2026-12-16T04:04:06.160Z  |  warped 2026-12-16T04:04:30.815Z (+00:00:16.439)  |  5.0x  |  saved 16.439s  |  real 00:00:08.220  |  modelled 00:00:24.659  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
