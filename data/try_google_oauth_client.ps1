$ErrorActionPreference = 'Continue'
$tok = (gcloud auth print-access-token 2>$null)
if (-not $tok) { Write-Host 'NO TOKEN'; exit 1 }
$h = @{ Authorization = "Bearer $tok"; 'Content-Type' = 'application/json'; 'X-Goog-User-Project' = 'gen-lang-client-0774241769' }

$payloads = @(
  '{"clientId":"","type":"WEB_CLIENT","displayName":"Kids Learning Hub","redirectUris":["http://127.0.0.1/mail/oauth/google/callback"]}',
  '{"oauthClientId":"kids-hub-web","type":"WEB_CLIENT","displayName":"Kids Learning Hub","redirectUris":["http://127.0.0.1/mail/oauth/google/callback"]}',
  '{"name":"kids-hub-web","type":"WEB_CLIENT","displayName":"Kids Learning Hub","redirectUris":["http://127.0.0.1/mail/oauth/google/callback"]}',
  '{"project":"gen-lang-client-0774241769","type":"WEB_CLIENT","displayName":"Kids Learning Hub","redirectUris":["http://127.0.0.1/mail/oauth/google/callback"]}',
  '{"display_name":"Kids Learning Hub","redirect_uris":["http://127.0.0.1/mail/oauth/google/callback"],"client_type":"web"}'
)

$urls = @(
  'https://clientauthconfig.clients6.google.com/v1/clients',
  'https://clientauthconfig.clients6.google.com/v1/projects/gen-lang-client-0774241769/clients',
  'https://clientauthconfig.clients6.google.com/v1/projects/68509946683/clients'
)

foreach ($u in $urls) {
  foreach ($b in $payloads) {
    try {
      $resp = Invoke-WebRequest -Uri $u -Method Post -Headers $h -Body $b -UseBasicParsing -TimeoutSec 20
      Write-Host "SUCCESS $u body=$b"
      Write-Host $resp.Content
    } catch {
      $status = ''
      $bodyTxt = ''
      try {
        $r = $_.Exception.Response
        if ($r) {
          $status = [int]$r.StatusCode
          $stream = $r.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
          $sr = New-Object System.IO.StreamReader($stream)
          $bodyTxt = $sr.ReadToEnd()
        }
      } catch {}
      if ($status -eq 400 -or $bodyTxt -match 'error|field|invalid|required') {
        Write-Host "INTERESTING status=$status url=$u"
        Write-Host "  body_req: $b"
        Write-Host "  resp: $bodyTxt"
      }
    }
  }
}
Write-Host DONE

# time: real 2026-12-16T04:04:06.453Z  |  warped 2026-12-16T04:04:31.695Z (+00:00:17.026)  |  5.0x  |  saved 17.026s  |  real 00:00:08.513  |  modelled 00:00:25.539  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
