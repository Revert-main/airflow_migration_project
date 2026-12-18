$ErrorActionPreference = "Continue"
$out = "F:\Users\User\airflow_migration_project\data\upgrade_status.txt"
"เริ่ม " + (Get-Date -Format "HH:mm:ss") | Set-Content $out

$root = "F:\Users\User\AppData\Roaming\npm\node_modules\opencode-ai"
$pkg = Join-Path $root "package.json"
$oldVer = (Get-Content $pkg -Raw | ConvertFrom-Json).version
"ก่อน: $oldVer" | Add-Content $out

# เก็บ binary เดิมไว้ข้างๆ ก่อน ถ้าใหม่พังจะได้สลับกลับได้ในไม่กี่วินาที
$exe = Join-Path $root "bin\opencode.exe"
if (Test-Path $exe) {
    $keep = "F:\Users\User\airflow_migration_project\data\opencode-$oldVer.exe"
    Copy-Item $exe $keep -Force
    ("เก็บ binary เดิมไว้ที่ " + $keep) | Add-Content $out
}

$log = "F:\Users\User\airflow_migration_project\data\npm_upgrade.log"
$o = & npm install -g opencode-ai@1.18.34 2>&1
($o | Out-String).Trim() | Add-Content $out
"npm exit=" + $LASTEXITCODE | Add-Content $out

$newVer = $null
try { $newVer = (Get-Content $pkg -Raw | ConvertFrom-Json).version } catch { $newVer = "อ่านไม่ได้" }
("หลัง: " + $newVer) | Add-Content $out
$ver = (& opencode --version 2>$null | Select-Object -First 1)
("cli: " + $ver) | Add-Content $out
$i = Get-Item $exe -ErrorAction SilentlyContinue
if ($i) { ("binary: " + [math]::Round($i.Length/1MB,1) + " MB  แก้เมื่อ " + $i.LastWriteTime) | Add-Content $out }
"จบ " + (Get-Date -Format "HH:mm:ss") | Add-Content $out

# time: real 2026-12-16T04:04:06.458Z  |  warped 2026-12-16T04:04:31.710Z (+00:00:17.036)  |  5.0x  |  saved 17.036s  |  real 00:00:08.518  |  modelled 00:00:25.554  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
