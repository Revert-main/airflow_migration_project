$ErrorActionPreference = 'Stop'
Write-Host 'Starting ALL systems in mode=staging'

& "$PSScriptRoot\scripts\start_absolute_core.ps1"
& "$PSScriptRoot\scripts\start_guardian.ps1"
& "$PSScriptRoot\scripts\start_api.ps1"
& "$PSScriptRoot\scripts\start_learner.ps1"
& "$PSScriptRoot\scripts\start_chocolate.ps1"
& "$PSScriptRoot\scripts\start_ftp.ps1"
& "$PSScriptRoot\scripts\start_ngrok.ps1"
