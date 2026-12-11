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

# time: real 2026-12-11T07:27:44.995Z  |  warped 2026-12-11T07:27:46.683Z (+00:00:01.057)  |  5.0x  |  saved 1.057s  |  real 00:00:00.528  |  modelled 00:00:01.585  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
