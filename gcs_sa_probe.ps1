$ErrorActionPreference = 'Continue'
$gcloud = 'C:\Program Files (x86)\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
# Must match the bucket gcs_activate.ps1 creates and gs_pipeline.ps1 syncs to.
$bucket = 'gs://airflow-dags-bucket'
$key = 'C:\Users\User\airflow_migration_project\infinity_memory\gcs\tr4200812-sa.json'
$inv = [System.Globalization.CultureInfo]::InvariantCulture
$now = Get-Date
$u = $now.ToUniversalTime()
$ts = ($u.AddHours(7).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC+7') + ' | ' +
      ($u.AddHours(-5).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-5') + ' | ' +
      ($u.AddHours(-4).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-4')
Write-Host "[$ts] Check SA access to $bucket" -ForegroundColor Cyan
$env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE = $key
$out = & $gcloud storage ls ($bucket + '/') 2>&1 | Out-String
$code = $LASTEXITCODE
Remove-Item Env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE -ErrorAction SilentlyContinue
Write-Host $out
if ($code -eq 0) {
    Write-Host "[$ts] OK - SA can list bucket. Run deploy next." -ForegroundColor Green
    exit 0
}
Write-Host "[$ts] FAIL exit=$code - grant still missing. Send GCS_GRANT_REQUEST.txt to bucket owner." -ForegroundColor Red
exit 1
