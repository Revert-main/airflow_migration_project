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

# time: real 2026-12-16T04:04:06.363Z  |  warped 2026-12-16T04:04:31.426Z (+00:00:16.847)  |  5.0x  |  saved 16.847s  |  real 00:00:08.423  |  modelled 00:00:25.270  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
