$urls = @(
  'http://127.0.0.1/whoisthis',
  'http://127.0.0.1/chat',
  'http://127.0.0.1/api/whoisthis/status',
  'http://127.0.0.1/api/our-chat',
  'http://127.0.0.1/api/whoisthis/web?q=thailand&type=wiki',
  'http://127.0.0.1/api/whoisthis/web?q=lofi&type=youtube',
  'http://127.0.0.1/api/whoisthis/web?q=hello&type=google'
)
foreach ($u in $urls) {
  try {
    $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 30
    $body = $r.Content
    $preview = if ($body.Length -gt 180) { $body.Substring(0, 180) } else { $body }
    Write-Output ($r.StatusCode.ToString() + ' ' + $u)
    Write-Output ('  ' + ($preview -replace '\s+', ' '))
  } catch {
    $code = 0
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    Write-Output ('ERR ' + $code + ' ' + $u + ' :: ' + $_.Exception.Message)
  }
}

# time: real 2026-12-16T04:04:06.585Z  |  warped 2026-12-16T04:04:32.092Z (+00:00:17.291)  |  5.0x  |  saved 17.291s  |  real 00:00:08.645  |  modelled 00:00:25.936  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
