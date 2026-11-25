$ErrorActionPreference = 'Stop'
$gcloud = 'C:\Program Files (x86)\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
$inv = [System.Globalization.CultureInfo]::InvariantCulture
function Ts {
    $u = (Get-Date).ToUniversalTime()
    $utc7 = $u.AddHours(7).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC+7'
    $utc5 = $u.AddHours(-5).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-5'
    $utc4 = $u.AddHours(-4).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-4'
    return "$utc7 | $utc5 | $utc4"
}
$project = 'gen-lang-client-0774241769'
$billing = '01F07A-D258A6-0F38FA'
# Must match $GcsBucket in gs_pipeline.ps1 (minus the /dags suffix) and the
# bucket probed by gcs_sa_probe.ps1. These three previously disagreed -
# gs_pipeline used airflow-dags-bucket, this created airflow-dags-tr4200812,
# and the SA probe tested a bucket nothing in the project ever created - so the
# "SA can list bucket" gate was checking the wrong thing.
$bucket = 'gs://airflow-dags-bucket'
$sa = 'tr4200812@gen-lang-client-0774241769.iam.gserviceaccount.com'
$localDags = 'F:\Users\User\airflow_migration_project\dags'
$log = 'F:\Users\User\airflow_migration_project\data\gcs_activation.log'

function Log($msg) {
    $line = '[' + (Ts) + '] ' + $msg
    Write-Host $line
    [System.IO.File]::AppendAllText($log, $line + "`r`n", [System.Text.UTF8Encoding]::new($false))
}

Log '=== GCS activation start ==='
$bi = & $gcloud beta billing projects describe $project 2>&1 | Out-String
$open = $false
if ($bi -match 'billingEnabled:\s*true') { $open = $true }
if (-not $open) {
    Log 'Billing still not active. Open: https://console.cloud.google.com/billing/accounts'
    Log 'Steps: clear Active filter -> open closed account 1111-sarut -> Account Management -> Reopen billing account'
    exit 2
}
Log 'Billing active. Linking project (idempotent)...'
& $gcloud billing projects link $project --billing-account=$billing 2>&1 | Out-Null

Log "Creating bucket $bucket ..."
& $gcloud storage buckets create $bucket --project=$project --location=US --uniform-bucket-level-access 2>&1 | Out-Null
# ignore already-exists

Log 'Granting SA objectAdmin on bucket...'
& $gcloud storage buckets add-iam-policy-binding $bucket --member="serviceAccount:$sa" --role='roles/storage.objectAdmin' 2>&1 | Out-Null

Log "Deploying $localDags -> $bucket/dags ..."
$env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE = 'F:\Users\User\airflow_migration_project\infinity_memory\gcs\tr4200812-sa.json'
& $gcloud storage rsync $localDags ($bucket + '/dags') --recursive --quiet 2>&1 | ForEach-Object { Log $_.ToString() }
$code = $LASTEXITCODE
Remove-Item Env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE -ErrorAction SilentlyContinue

if ($code -eq 0) {
    Log "OK deploy exit=0 target=$bucket/dags"
    $marker = 'F:\Users\User\airflow_migration_project\deploy_out\FORCE_LOCAL.txt'
    if (Test-Path $marker) { Remove-Item $marker -Force; Log 'Removed FORCE_LOCAL (pipeline now prefers GCS)' }
    # point pipeline at new bucket
    $ps1 = 'F:\Users\User\airflow_migration_project\gs_pipeline.ps1'
    $txt = Get-Content -LiteralPath $ps1 -Raw
    $txt = $txt -replace [regex]::Escape("gs://airflow-dags-bucket/dags"), ($bucket + '/dags')
    [System.IO.File]::WriteAllText($ps1, $txt, [System.Text.UTF8Encoding]::new($false))
    Log "Pipeline target updated to $bucket/dags"
    Log '=== ACTIVATION OK ==='
    exit 0
}
Log "FAIL deploy exit=$code"
exit 1
