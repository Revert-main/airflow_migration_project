$ErrorActionPreference = 'Continue'
Write-Output '--- process ---'
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -match 'server\.cjs' } |
  Select-Object ProcessId, CreationDate, CommandLine | Format-List

Write-Output '--- netstat :80 ---'
netstat -ano | Select-String ':80\s' | Select-Object -First 20

Write-Output '--- PS request ---'
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1/api/whoisthis/status' -UseBasicParsing -TimeoutSec 5
  Write-Output ("PS status=" + $r.StatusCode)
} catch {
  Write-Output ("PS ERR " + $_.Exception.Message)
}

Write-Output '--- node request ---'
$js = @'
const http=require("http");
const r=http.request({host:"127.0.0.1",port:80,path:"/api/whoisthis/status",method:"GET",family:4,timeout:5000},res=>{
  let d=""; res.on("data",c=>d+=c); res.on("end",()=>{console.log("node status",res.statusCode,d.slice(0,80)); process.exit(0);});
});
r.on("error",e=>{console.log("node ERR",e.message); process.exit(1);});
r.on("timeout",()=>{console.log("node TIMEOUT"); process.exit(2);});
r.end();
'@
$jsPath = Join-Path $env:TEMP 'who_probe.js'
Set-Content -LiteralPath $jsPath -Value $js -Encoding UTF8
node $jsPath
Write-Output ("node exit=" + $LASTEXITCODE)

# time: real 2026-11-25T08:34:06.081Z  |  warped 2026-11-25T08:34:51.027Z (+00:00:03.664)  |  5.0x  |  saved 3.664s  |  real 00:00:01.833  |  modelled 00:00:05.497  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
