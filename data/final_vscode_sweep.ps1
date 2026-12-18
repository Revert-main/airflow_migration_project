$ErrorActionPreference = 'SilentlyContinue'
function Probe($url) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10
        $len = 0; if ($r.Content) { $len = $r.Content.Length }
        [pscustomobject]@{ Url=$url; Code=$r.StatusCode; Bytes=$len }
    } catch {
        $code = 'ERR'; $resp = $_.Exception.Response
        if ($resp -and $resp.StatusCode) { $code = [int]$resp.StatusCode }
        [pscustomobject]@{ Url=$url; Code=$code; Bytes=0 }
    }
}
$urls = @(
 'http://127.0.0.1:80/vscode',
 'http://127.0.0.1:80/api/vscode/status',
 'http://127.0.0.1:80/api/vscode/inkscape',
 'http://127.0.0.1:80/api/vscode/monitoring',
 'http://127.0.0.1:8095/',
 'http://127.0.0.1:8095/api/vscode/status',
 'http://127.0.0.1:8095/api/vscode/workspaces',
 'http://127.0.0.1:8095/api/vscode/extensions',
 'http://127.0.0.1:8095/api/vscode/inkscape',
 'http://127.0.0.1:8095/api/vscode/opencode',
 'http://127.0.0.1:8095/api/vscode/account',
 'http://127.0.0.1:8022/api/status'
)
$urls | ForEach-Object { Probe $_ } | Format-Table -AutoSize | Out-String -Width 180
Write-Output '--- iphlpsvc ---'
$s = Get-Service iphlpsvc -ErrorAction SilentlyContinue; if ($s) { $s.Status } else { 'missing' }
Write-Output '--- gs check ---'
& pwsh -NoProfile -ExecutionPolicy Bypass -File 'F:\Users\User\airflow_migration_project\gs_pipeline.ps1' -Mode check -Quiet 2>&1 | Out-Null; $LASTEXITCODE
Write-Output '--- ps_probe quick ---'
$tmp = 'C:\Users\This-Project\AppData\Local\Temp\opencode\ps_probe_final.json'
& pwsh -NoProfile -ExecutionPolicy Bypass -File 'F:\Users\User\airflow_migration_project\ps_probe.ps1' -OutFile $tmp -Label 'final-check' 2>&1 | Select-Object -Last 2
Test-Path $tmp
Write-Output '--- port80 owner ---'
Get-CimInstance Win32_Process -Filter 'ProcessId=36112' | Select-Object ProcessId,CommandLine | Format-List | Out-String -Width 250

# time: real 2026-12-16T04:04:05.396Z  |  warped 2026-12-16T04:04:28.524Z (+00:00:14.912)  |  5.0x  |  saved 14.912s  |  real 00:00:07.456  |  modelled 00:00:22.368  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
