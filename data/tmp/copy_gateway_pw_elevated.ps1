$ErrorActionPreference = 'Stop'
$src = 'F:\ProgramData\whatisthis\opencode-gateway.pw'
$dst = 'F:\Users\User\airflow_migration_project\data\opencode-gateway.pw'
$log = 'F:\Users\User\airflow_migration_project\data\tmp\copy_gateway_pw_result.txt'
try {
  if (-not (Test-Path -LiteralPath $src)) { throw 'SOURCE_MISSING' }
  Copy-Item -LiteralPath $src -Destination $dst -Force
  & icacls $dst /inheritance:r /grant:r 'THIS-DEKE\This-Project:(R)' 'NT AUTHORITY\SYSTEM:(R)' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'ACL_FAIL' }
  'COPY_OK' | Out-File -LiteralPath $log -Encoding utf8 -Force
} catch {
  ("FAIL: " + $_.Exception.Message) | Out-File -LiteralPath $log -Encoding utf8 -Force
}

# time: real 2026-12-11T07:27:44.954Z  |  warped 2026-12-11T07:27:46.559Z (+00:00:00.974)  |  5.0x  |  saved 0.974s  |  real 00:00:00.487  |  modelled 00:00:01.461  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
