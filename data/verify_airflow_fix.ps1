$ErrorActionPreference = 'Stop'
$py = 'F:\Users\User\airflow_migration_project\.venv\Scripts\python.exe'
$src = 'F:\Users\User\airflow_migration_project\auto_runner_server.py'
& $py -m py_compile $src
if ($LASTEXITCODE -eq 0) { Write-Host 'PY_OK' } else { Write-Host ('PY_FAIL code=' + $LASTEXITCODE); exit 1 }

# syntax-check start_airflow.ps1 by parsing
$errors = $null
$null = [System.Management.Automation.Language.Parser]::ParseFile('F:\Users\User\airflow_migration_project\start_airflow.ps1', [ref]$null, [ref]$errors)
if ($errors -and $errors.Count -gt 0) {
  Write-Host ('PS1_FAIL count=' + $errors.Count)
  $errors | ForEach-Object { Write-Host $_.Message }
  exit 1
} else {
  Write-Host 'PS1_OK'
}

# confirm healthz probe still 200
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8081/healthz' -UseBasicParsing -TimeoutSec 3
  Write-Host ('HEALTHZ=' + $r.StatusCode)
} catch {
  Write-Host ('HEALTHZ_ERR=' + $_.Exception.Message)
  exit 1
}

# confirm console runners include airflow after edit (file content only; console may need restart)
$srcText = Get-Content -LiteralPath $src -Raw
if ($srcText -match '"airflow"' -and $srcText -match 'Airflow UI') {
  Write-Host 'CONSOLE_EDIT_OK'
} else {
  Write-Host 'CONSOLE_EDIT_MISSING'
  exit 1
}
Write-Host 'ALL_OK'

# time: real 2026-12-16T04:04:06.467Z  |  warped 2026-12-16T04:04:31.737Z (+00:00:17.054)  |  5.0x  |  saved 17.054s  |  real 00:00:08.527  |  modelled 00:00:25.581  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
