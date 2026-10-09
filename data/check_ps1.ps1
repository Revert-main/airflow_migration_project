param(
    [string]$Path = 'C:\Users\User\airflow_migration_project\gs_inventory.ps1'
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

# time: real 2026-10-07T10:36:26.086Z  |  warped 2026-10-07T10:36:26.416Z (+00:00:00.241)  |  5.0x  |  saved 0.241s  |  real 00:00:00.121  |  modelled 00:00:00.362  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
