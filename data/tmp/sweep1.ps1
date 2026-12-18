# sweep1.ps1 - scan pending-work markers across all drives (bounded depth)
$ErrorActionPreference='SilentlyContinue'
$pat = '(?i)(todo|pending|recap|rescue|audit|incomplete|next.?step|work.?summary|ค้าง|rescue-|shift.?recap|interrupted|job.?list|backlog)'
$roots = @(
 'G:\usb','G:\New folder',
 'C:\memory','C:\knowledge','C:\duo','C:\mimo_infinity','C:\Users\This-Project',
 'D:\airflow_migration_project','D:\Airflow_Config','D:\gs',
 'E:\agent_memory','E:\sara_memory','E:\max_work','E:\opencode-whatisthis','E:\recovered','E:\whoisthis_db',
 'F:\sara_memory','F:\home','F:\tmp','F:\scripts','F:\Users\User\airflow_migration_project',
 'I:\sara_memory','I:\phone-from-a555','J:\backup','J:\dags','J:\MixedOpencode',
 'K:\brain','K:\duo_memory','K:\mint-archive','K:\design_bot',
 'M:\My Drive'
)
foreach($r in $roots){
  if(-not (Test-Path $r)){ continue }
  $hits = Get-ChildItem -LiteralPath $r -File -Recurse -Depth 4 -ErrorAction SilentlyContinue 2>$null | Where-Object { $_.Name -match $pat } | Select-Object -First 12
  if($hits){
    "=== $r ==="
    $hits | ForEach-Object { "  $($_.FullName.Substring(0,[Math]::Min(150,$_.FullName.Length))) mtime=$($_.LastWriteTime.ToString('yyyy-MM-dd HH:mm')) size=$($_.Length)" }
  }
}

# time: real 2026-12-16T04:04:06.382Z  |  warped 2026-12-16T04:04:31.483Z (+00:00:16.885)  |  5.0x  |  saved 16.885s  |  real 00:00:08.442  |  modelled 00:00:25.327  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
