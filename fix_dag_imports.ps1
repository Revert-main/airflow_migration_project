# Fixes common DAG import issues in the airflow_migration_project/dags folder
# - Replaces deprecated airflow.utils.dates.days_ago with datetime
# - Updates deprecated operator imports to providers.standard
# - Updates deprecated Param import

$ErrorActionPreference = 'Stop'

$DAGS_DIR = "C:\Users\User\airflow_migration_project\dags"
$BACKUP_DIR = "$DAGS_DIR\.backup_$(Get-Date -Format 'yyyyMMdd_HHmmss')"

Write-Host "=== Fixing DAG imports in $DAGS_DIR ==="
Write-Host "Backup: $BACKUP_DIR"

New-Item -ItemType Directory -Path $BACKUP_DIR -Force | Out-Null

$files = Get-ChildItem -Path $DAGS_DIR -Filter "*.py" -File
$fixed = 0

foreach ($file in $files) {
    $content = Get-Content -Path $file.FullName -Raw
    $original = $content

    # Fix 1: days_ago import
    if ($content -match "from airflow.utils.dates import days_ago") {
        $content = $content -replace "from airflow.utils.dates import days_ago", ""
        # Add datetime import if not present
        if ($content -notmatch "from datetime import") {
            $content = "from datetime import datetime, timedelta`n" + $content
        }
        # Replace days_ago(N) with datetime(2026, 1, 1) or similar
        $content = $content -replace "days_ago\(\d+\)", "datetime(2026, 1, 1)"
    }

    # Fix 2: airflow.operators.python -> airflow.providers.standard.operators.python
    $content = $content -replace "from airflow.operators.python import", "from airflow.providers.standard.operators.python import"
    $content = $content -replace "import airflow.operators.python", "import airflow.providers.standard.operators.python"

    # Fix 3: airflow.operators.bash -> airflow.providers.standard.operators.bash
    $content = $content -replace "from airflow.operators.bash import", "from airflow.providers.standard.operators.bash import"
    $content = $content -replace "import airflow.operators.bash", "import airflow.providers.standard.operators.bash"

    # Fix 4: airflow.models.param.Param -> airflow.sdk.Param
    $content = $content -replace "from airflow.models.param import Param", "from airflow.sdk import Param"
    $content = $content -replace "from airflow.models import Param", "from airflow.sdk import Param"

    # Fix 5: schedule_interval -> schedule (Airflow 3)
    $content = $content -replace "schedule_interval\s*=", "schedule="

    # Fix 6: airflow.models.dagbag.DagBag -> airflow.dag_processing.dagbag.DagBag (for any inline code)
    $content = $content -replace "from airflow.models.dagbag import DagBag", "from airflow.dag_processing.dagbag import DagBag"

    if ($content -ne $original) {
        Copy-Item -Path $file.FullName -Destination "$BACKUP_DIR\$($file.Name)" -Force
        Set-Content -Path $file.FullName -Value $content -Encoding UTF8
        Write-Host "Fixed: $($file.Name)"
        $fixed++
    }
}

Write-Host "=== Fixed $fixed file(s) ==="
if ($fixed -gt 0) {
    Write-Host "Backups in: $BACKUP_DIR"
    Write-Host ""
    Write-Host "Triggering DAG re-parse..."
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1/api/control/dags/refresh" -Method POST -UseBasicParsing -TimeoutSec 30
        Write-Host "Refresh response: $($resp.StatusCode)"
    } catch {
        Write-Warning "Could not trigger DAG refresh: $($_.Exception.Message)"
    }
}