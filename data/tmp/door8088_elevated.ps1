# Restore the :8088 LAN door. Measured 2026-12-19: the portal registry lists
# "portproxy LAN door -> :80" on 8088, but `netsh interface portproxy show all`
# has no 8088 rule at all (it survived on the other boot only), so the port is
# down. Recreate the rule exactly as its name says: 0.0.0.0:8088 -> 127.0.0.1:80,
# plus the inbound firewall rule if it is gone too. Idempotent; needs elevation,
# which is why it runs from the UAC wrapper instead of the agent shell.
$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\door8088.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format o), $m) }

$have = netsh interface portproxy show v4tov4 | Select-String '0\.0\.0\.0\s+8088\b'
if ($have) {
    Note 'portproxy 8088 already present'
} else {
    netsh interface portproxy add v4tov4 listenport=8088 listenaddress=0.0.0.0 connectport=80 connectaddress=127.0.0.1 | Out-Null
    Note "portproxy add exit=$LASTEXITCODE"
}

$rule = Get-NetFirewallRule -DisplayName 'SARA-8088-door' -ErrorAction SilentlyContinue
if (-not $rule) {
    New-NetFirewallRule -DisplayName 'SARA-8088-door' -Direction Inbound -Protocol TCP -LocalPort 8088 -Action Allow | Out-Null
    Note "firewall rule created exit=$?"
} else {
    Note 'firewall rule already present'
}

Start-Sleep -Seconds 1
$listen = Get-NetTCPConnection -LocalPort 8088 -State Listen -ErrorAction SilentlyContinue
Note ("listener after: " + $(if ($listen) { "YES pid=$($listen[0].OwningProcess)" } else { 'no' }))
try {
    $r = Invoke-WebRequest 'http://127.0.0.1:8088/tools/health' -UseBasicParsing -TimeoutSec 20
    Note "self-probe HTTP $($r.StatusCode)"
} catch { Note "self-probe ERR $($_.Exception.Message.Substring(0, [Math]::Min(80, $_.Exception.Message.Length)))" }

# time: real 2026-12-26T13:03:20.429Z  |  warped 2026-12-26T13:03:21.571Z (+00:00:00.963)  |  5.0x  |  saved 0.963s  |  real 00:00:00.481  |  modelled 00:00:01.444  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
