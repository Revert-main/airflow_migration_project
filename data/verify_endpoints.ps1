$ErrorActionPreference = 'Stop'
$j = Get-Content -LiteralPath 'F:\Users\User\airflow_migration_project\file_inventory.json' -Raw | ConvertFrom-Json
$m = $j.meta
Write-Output ('tool=' + $m.tool)
Write-Output ('scanned=' + $m.scanned_utc)
Write-Output ('file_count=' + $m.file_count)
Write-Output ('total_bytes=' + $m.total_bytes)
$langCount = 0
if ($m.PSObject.Properties.Name -contains 'languages') {
    $langCount = @($m.languages.PSObject.Properties).Count
}
Write-Output ('languages_in_meta=' + $langCount)
$f0 = $j.files[0]
$names = $f0.PSObject.Properties.Name
Write-Output ('has_line_count=' + ($names -contains 'line_count'))
Write-Output ('has_modified_utc_minus_4=' + ($names -contains 'modified_utc_minus_4'))
Write-Output ('sample_path=' + $f0.path)
Write-Output ('sample_language=' + $f0.language)
Write-Output ('files_len=' + @($j.files).Count)
$urls = @(
    'http://127.0.0.1/dev',
    'http://127.0.0.1/hub',
    'http://127.0.0.1/api/dev/inventory',
    'http://127.0.0.1/api/dev/inventory/status',
    'http://127.0.0.1/api/dev/scan',
    'http://127.0.0.1/api/dev/rebuild',
    'http://127.0.0.1/api/dev/certify'
)
foreach ($u in $urls) {
    try {
        $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 15 -Method Get
        Write-Output ($u + ' -> ' + [int]$r.StatusCode)
    } catch {
        $code = 0
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        if ($code -eq 0) { $code = -1 }
        Write-Output ($u + ' -> ERR ' + $code + ' ' + $_.Exception.Message)
    }
}
try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1/api/dev/rebuild' -UseBasicParsing -TimeoutSec 60 -Method Post
    Write-Output ('POST http://127.0.0.1/api/dev/rebuild -> ' + [int]$r.StatusCode)
    Write-Output ('rebuild_body_prefix=' + $r.Content.Substring(0, [Math]::Min(300, $r.Content.Length)))
} catch {
    $code = 0
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    Write-Output ('POST rebuild -> ERR ' + $code + ' ' + $_.Exception.Message)
}

# time: real 2026-12-16T04:04:06.489Z  |  warped 2026-12-16T04:04:31.802Z (+00:00:17.097)  |  5.0x  |  saved 17.097s  |  real 00:00:08.549  |  modelled 00:00:25.646  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
