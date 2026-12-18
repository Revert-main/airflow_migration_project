$ErrorActionPreference = "Continue"
$d    = "F:\Users\User\airflow_migration_project\data"
$out  = "$d\upgrade2.txt"
$exe  = "F:\Users\User\AppData\Roaming\npm\node_modules\opencode-ai\bin\opencode.exe"
$npm  = "C:\Program Files\nodejs\npm.cmd"
$proj = "F:\Users\User\airflow_migration_project"
"เริ่ม " + (Get-Date -Format "HH:mm:ss") | Set-Content $out

# 1) จดว่ามีอะไรรันอยู่ก่อน เพื่อเปิดกลับได้ทีละตัวด้วยคำสั่งเดิม
$running = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "opencode.exe" })
"ก่อนอัพเกรด: " + $running.Count + " process" | Add-Content $out
$rec = @()
foreach ($p in $running) {
  $rec += ("{0}|{1}" -f $p.ProcessId, ($p.CommandLine -replace '\s+', ' '))
  ("  PID " + $p.ProcessId + "  " + ($p.CommandLine -replace '\s+', ' ')) | Add-Content $out
}
$rec | Set-Content "$d\opencode_procs.txt"

# 2) ปิดทุกตัว -- binary ถูกล็อกโดย process ที่ยังรันอยู่ ไม่มีทางอื่น
foreach ($p in $running) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep 4
"เหลือ: " + (@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "opencode.exe" }).Count) | Add-Content $out

# 3) อัพเกรด
$o = & $npm install -g opencode-ai@1.18.34 2>&1
($o | Out-String).Trim() | Add-Content $out
"npm exit=" + $LASTEXITCODE | Add-Content $out
$v = (Get-Content "F:\Users\User\AppData\Roaming\npm\node_modules\opencode-ai\package.json" -Raw | ConvertFrom-Json).version
("เวอร์ชันหลังอัพเกรด: " + $v) | Add-Content $out

# 4) เปิดกลับทุกตัวด้วยคำสั่งเดิม
if ($v -eq "1.18.34") {
  foreach ($line in $rec) {
    $cmd = $line -replace '^\d+\|', ''
    if ($cmd -match "serve --port 4096") {
      Start-Process -FilePath $exe -ArgumentList "serve","--port","4096","--hostname","127.0.0.1" -WorkingDirectory $proj -WindowStyle Hidden | Out-Null
      "เปิด serve 4096 กลับแล้ว" | Add-Content $out
    } elseif ($cmd -match "serve --port 4097") {
      Start-Process -FilePath $exe -ArgumentList "serve","--port","4097","--hostname","127.0.0.1" -WorkingDirectory $proj -WindowStyle Hidden | Out-Null
      "เปิด serve 4097 กลับแล้ว" | Add-Content $out
    } elseif ($cmd -match "-s (ses_[A-Za-z0-9]+)") {
      Start-Process -FilePath $exe -ArgumentList "-s", $Matches[1], $proj -WorkingDirectory $proj | Out-Null
      ("เปิด session ของผู้ใช้กลับแล้ว: " + $Matches[1]) | Add-Content $out
    }
  }
}
"จบ " + (Get-Date -Format "HH:mm:ss") | Add-Content $out

# time: real 2026-12-16T04:04:06.459Z  |  warped 2026-12-16T04:04:31.713Z (+00:00:17.039)  |  5.0x  |  saved 17.039s  |  real 00:00:08.519  |  modelled 00:00:25.558  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
