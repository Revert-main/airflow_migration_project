# Build J:\opencode-4096-access.md -- the access card for the opencode gateway.
# The password is read from the live service registration at run time and is
# never written into this script, so re-running it after a service restart
# refreshes the card instead of leaving a stale secret behind.
param(
    [string]$OutDrive = 'J:'
)
$ErrorActionPreference = 'Stop'

$svc = 'C:\Users\This-Project\.local\state\opencode\service.json'
if (-not (Test-Path $svc)) { throw "service registration not found: $svc" }
$reg = Get-Content $svc -Raw | ConvertFrom-Json
$pw = [string]$reg.password
if (-not $pw) { throw 'password field empty' }

$basic = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes('opencode:' + $pw))
$pwHash = (Get-FileHash -InputStream ([IO.MemoryStream]::new([Text.Encoding]::ASCII.GetBytes($pw))) -Algorithm SHA256).Hash
$now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'

$lines = @(
    '# opencode gateway 4096 -- access card'
    ''
    "Generated : $now"
    "Service   : pid $($reg.pid)  opencode $($reg.version)  url $($reg.url)"
    'IMPORTANT: the password is REGENERATED on every service start. After a'
    'restart, run J:\refresh-opencode-password.ps1 (section 6) instead of'
    'trusting the value below.'
    ''
    '## 1. Web UI -- no password needed'
    '- On this PC open: http://127.0.0.1:4096/'
    '- Measured 2026-12-04: /, /app, /doc, /theme.css all answer 200 with no credentials.'
    '- A login box means you are on /api/* (section 2), not on the UI.'
    ''
    '## 2. REST API -- password required'
    '- Only /api/* answers 401 with: WWW-Authenticate: Basic realm="Secure Area"'
    '- Exactly ONE header form is accepted:'
    '      Authorization: Basic base64("opencode:" + password)'
    '  Bearer <password> and x-opencode-password both return 401 (measured).'
    '  The user half is fixed as "opencode"; only the password varies per start.'
    ''
    "password : $pw"
    "header   : $basic"
    "source   : $svc   (fields: id, version, url, pid, password)"
    ''
    '## 3. Use it without printing the password (PowerShell)'
    '$pw = (Get-Content ''C:\Users\This-Project\.local\state\opencode\service.json'' -Raw | ConvertFrom-Json).password'
    '$h = @{ Authorization = "Basic " + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("opencode:$pw")) }'
    'Invoke-RestMethod -Uri http://127.0.0.1:4096/api/info -Headers $h'
    ''
    '## 4. Getting in from another machine'
    '- Direct to 4096 is impossible: the gateway binds 127.0.0.1:4096 only (measured --'
    '  http://<LAN-IP>:4096/ refuses the connection).'
    '- Portal proxy: http://<LAN-IP>/opencode-api/*  injects the credentials itself'
    '  (openCodeServiceCreds in chocolate_server/server.cjs), so no password is typed there.'
    '- Mint front door: gate.py on :8443, password in ~/.config/whatisthis/opencode-gateway.pw'
    '  on the Mint VM.'
    '- C:\ProgramData\whatisthis\opencode-gateway.pw does NOT exist on this box'
    '  (knowledge-base claim, measured missing 2026-12-04).'
    ''
    '## 5. What is actually running'
    "- pid $($reg.pid) = opencode-cli.exe serve --service (desktop bundle $($reg.version))"
    '  C:\Users\This-Project\AppData\Roaming\ai.opencode.desktop\cli\2.4.3-x64\opencode-cli.exe'
    '- The npm copy of the CLI is broken: 229-byte "postinstall script was not run" stub, and'
    '  opencode is not on PATH. Do not use the npm path.'
    ''
    '## 6. Refresh after a restart'
    'pwsh -NoProfile -File J:\refresh-opencode-password.ps1'
    ''
    "SHA256(password) = $pwHash   (for verifying a copy without printing it)"
)

$card = Join-Path $OutDrive 'opencode-4096-access.md'
Set-Content -Path $card -Value ($lines -join [Environment]::NewLine) -Encoding UTF8

$refresh = Join-Path $OutDrive 'refresh-opencode-password.ps1'
@'
# Re-read the live opencode gateway password and rewrite section 2 of
# J:\opencode-4096-access.md. Run this after any service restart.
$ErrorActionPreference = 'Stop'
$svc = 'C:\Users\This-Project\.local\state\opencode\service.json'
$reg = Get-Content $svc -Raw | ConvertFrom-Json
$pw = [string]$reg.password
$basic = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes('opencode:' + $pw))
$card = 'J:\opencode-4096-access.md'
$text = Get-Content $card -Raw
$text = [regex]::Replace($text, '(?m)^password : .*$', ('password : ' + $pw))
$text = [regex]::Replace($text, '(?m)^header   : .*$', ('header   : ' + $basic))
$text = [regex]::Replace($text, '(?m)^Generated : .*$', ('Generated : ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')))
$text = [regex]::Replace($text, '(?m)^Service   : .*$', ('Service   : pid ' + $reg.pid + '  opencode ' + $reg.version + '  url ' + $reg.url))
Set-Content -Path $card -Value $text -Encoding UTF8
"refreshed $card (pid $($reg.pid))"
'@ | Set-Content -Path $refresh -Encoding UTF8

"card    = $card  ($((Get-Item $card).Length) bytes)"
"refresh = $refresh"
"password length = $($pw.Length)   sha256 = $pwHash"

# time: real 2026-12-16T04:04:05.924Z  |  warped 2026-12-16T04:04:30.107Z (+00:00:15.968)  |  5.0x  |  saved 15.968s  |  real 00:00:07.984  |  modelled 00:00:23.952  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
