param(
    [string]$Path = 'F:\Users\User\airflow_migration_project\gs_inventory.ps1'
)
$errors = $null
$tokens = $null
[System.Management.Automation.Language.Parser]::ParseFile($Path, [ref]$tokens, [ref]$errors) | Out-Null
if ($errors -and $errors.Count -gt 0) {
    foreach ($e in $errors) {
        Write-Output ("PARSE_ERR line={0} msg={1}" -f $e.Extent.StartLineNumber, $e.Message)
    }
    exit 1
}
Write-Output 'PARSE_OK'
exit 0

# time: real 2026-12-11T07:27:44.714Z  |  warped 2026-12-11T07:27:45.842Z (+00:00:00.496)  |  5.0x  |  saved 0.496s  |  real 00:00:00.248  |  modelled 00:00:00.744  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
