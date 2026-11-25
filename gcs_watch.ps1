$ErrorActionPreference = 'Continue'
$gcloud = 'C:\Program Files (x86)\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
$activate = 'F:\Users\User\airflow_migration_project\gcs_activate.ps1'
$doneMarker = 'F:\Users\User\airflow_migration_project\data\gcs_activated.flag'
$log = 'F:\Users\User\airflow_migration_project\data\gcs_watch.log'
$inv = [System.Globalization.CultureInfo]::InvariantCulture
$project = 'gen-lang-client-0774241769'

function Log($msg) {
    $u = (Get-Date).ToUniversalTime()
    $utc7 = $u.AddHours(7).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC+7'
    $utc5 = $u.AddHours(-5).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-5'
    $utc4 = $u.AddHours(-4).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-4'
    $line = "[$utc7] [$utc5] [$utc4] $msg"
    [System.IO.File]::AppendAllText($log, $line + "`r`n", [System.Text.UTF8Encoding]::new($false))
}

Log "watcher start project=$project"
$deadline = (Get-Date).AddHours(2)
while ((Get-Date) -lt $deadline) {
    if (Test-Path $doneMarker) { Log 'done marker present, exit'; exit 0 }
    $bi = & $gcloud beta billing projects describe $project 2>&1 | Out-String
    $active = ($bi -match 'billingEnabled:\s*true')
    if ($active) {
        Log 'billing active -> running gcs_activate.ps1'
        & powershell -NoProfile -ExecutionPolicy Bypass -File $activate
        $code = $LASTEXITCODE
        Log "activate exit=$code"
        if ($code -eq 0) {
            [System.IO.File]::WriteAllText($doneMarker, 'ok', [System.Text.UTF8Encoding]::new($false))
            exit 0
        }
    }
    Start-Sleep -Seconds 20
}
Log 'watcher timeout 2h'
exit 1
