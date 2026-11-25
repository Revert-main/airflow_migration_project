# Resume opencode session (same channel)
$sessionId = 'ses_f3797a6e8ffeaQVuAY7H470iI1'
$project = 'F:\Users\User\airflow_migration_project'

Write-Host "Resuming session: $sessionId" -ForegroundColor Cyan
Write-Host "Project: $project" -ForegroundColor Cyan

Set-Location -LiteralPath $project
& opencode -s $sessionId $project
