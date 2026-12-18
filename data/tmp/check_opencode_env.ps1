"user: $([Security.Principal.WindowsIdentity]::GetCurrent().Name)"
$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
"elevated: $elev"
"HOME=$env:HOME USERPROFILE=$env:USERPROFILE XDG_DATA_HOME=$env:XDG_DATA_HOME XDG_STATE_HOME=$env:XDG_STATE_HOME OPENCODE_LOG=$env:OPENCODE_LOG"
$log = 'F:\Users\User\.local\share\opencode\log'
"--- log dir ---"
"exists: $(Test-Path $log)"
if (Test-Path $log) {
  (Get-Item $log).FullName
  try { (Get-Acl $log).Access | Select-Object IdentityReference,FileSystemRights,AccessControlType | Format-Table -AutoSize | Out-String -Width 200 } catch { "acl ERR: $($_.Exception.Message)" }
  try { $t = Join-Path $log '.perm-test'; Set-Content -Path $t -Value 'ok' -ErrorAction Stop; Remove-Item $t -Force; 'write-test: OK' } catch { "write-test: FAIL $($_.Exception.Message)" }
}
"--- writable alternate ---"
$p = 'F:\Users\User\airflow_migration_project\data\opencode-home'
"exists: $(Test-Path $p)"

# time: real 2026-12-16T04:04:06.359Z  |  warped 2026-12-16T04:04:31.414Z (+00:00:16.839)  |  5.0x  |  saved 16.839s  |  real 00:00:08.419  |  modelled 00:00:25.258  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
