# docker_doctor.ps1 - fixed Docker Desktop check for the ops panel (/smbd).
# Read-only: reports the engine, the backend processes, the docker-desktop WSL
# distro and a bounded container list. It changes nothing.
# Invoked by ops/index.cjs (tool id: docker-doctor), not from a request body.
$ErrorActionPreference = 'SilentlyContinue'

Write-Output '== engine =='
$exe = (Get-Command docker -ErrorAction SilentlyContinue).Source
if (-not $exe) { $exe = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe' }
if (Test-Path $exe) {
    $v = & $exe version --format '{{.Server.Version}}' 2>&1
    if ($LASTEXITCODE -eq 0 -and $v) {
        Write-Output ("engine: " + $v)
    } else {
        Write-Output ("engine DOWN: " + ($v -join ' '))
    }
} else {
    Write-Output 'docker CLI not found (Docker Desktop not installed at the usual path)'
}

Write-Output '== processes =='
$backends = @(Get-Process com.docker.backend -ErrorAction SilentlyContinue)
Write-Output ("com.docker.backend: " + $backends.Count + " process(es)")
$ui = @(Get-Process -Name 'Docker Desktop' -ErrorAction SilentlyContinue)
Write-Output ("Docker Desktop UI: " + $ui.Count + " process(es)")

Write-Output '== wsl distro =='
$names = ((& wsl --list --quiet 2>&1) | Out-String) -replace "`0", ''
if ($names -match 'docker-desktop') {
    Write-Output 'docker-desktop distro: present'
} else {
    Write-Output 'docker-desktop distro: MISSING (wsl --update, then reopen Docker Desktop)'
}

Write-Output '== containers =='
if (Test-Path $exe) {
    $ps = & $exe ps --format '{{.Names}}: {{.Image}} ({{.Status}})' 2>&1
    if ($LASTEXITCODE -eq 0) {
        $lines = @($ps)
        if ($lines.Count -eq 0 -or -not $lines[0]) { Write-Output 'no running containers' }
        else { $lines | Select-Object -First 15 | ForEach-Object { Write-Output $_ } }
    } else {
        Write-Output ("docker ps failed: " + ($ps -join ' '))
    }
}
Write-Output '== end =='
