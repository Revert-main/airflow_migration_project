$d = Invoke-RestMethod -Uri 'http://127.0.0.1/api/our-chat' -TimeoutSec 15
Write-Output ('shell=' + $d.shell)
Write-Output ('shell_version=' + $d.shell_version)
Write-Output ('count=' + $d.count)
$w = Invoke-RestMethod -Uri 'http://127.0.0.1/api/whoisthis/web?q=%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B9%80%E0%B8%97%E0%B8%A8%E0%B9%84%E0%B8%97%E0%B8%99&type=wiki' -TimeoutSec 30
Write-Output ('wiki_items=' + $w.items.Count)
Write-Output ('wiki_first=' + $w.items[0].title)

# time: real 2026-12-26T13:03:20.507Z  |  warped 2026-12-26T13:03:21.805Z (+00:00:01.119)  |  5.0x  |  saved 1.119s  |  real 00:00:00.559  |  modelled 00:00:01.678  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
