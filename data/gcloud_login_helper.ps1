$ErrorActionPreference = 'Continue'
$dir = 'F:\Users\User\airflow_migration_project\data'
$urlFile = Join-Path $dir 'auth_url.txt'
$codeFile = Join-Path $dir 'auth_code.txt'
$statusFile = Join-Path $dir 'auth_status.json'
$gcloud = 'C:\Program Files (x86)\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
$email = 'tr4200912@outlook.com.au'

$codeRawFile = Join-Path $dir 'auth_code_received.txt'

Remove-Item $urlFile, $codeFile, $codeRawFile -ErrorAction SilentlyContinue
[System.IO.File]::WriteAllText($statusFile, (@{ state = 'starting'; email = $email } | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $gcloud
$psi.Arguments = "auth login $email --no-launch-browser"
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.RedirectStandardInput = $true
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.WorkingDirectory = 'F:\Users\User\airflow_migration_project'
$p = [System.Diagnostics.Process]::Start($psi)

$buf = New-Object System.Text.StringBuilder
$deadline = (Get-Date).AddSeconds(30)
$url = ''
while ((Get-Date) -lt $deadline -and -not $url) {
    while ($p.StandardOutput.Peek() -ge 0 -or $p.StandardError.Peek() -ge 0) {
        if ($p.StandardOutput.Peek() -ge 0) { [void]$buf.Append([char]$p.StandardOutput.Read()) }
        if ($p.StandardError.Peek() -ge 0) { [void]$buf.Append([char]$p.StandardError.Read()) }
    }
    $s = $buf.ToString()
    if ($s -match 'https://accounts\.google\.com[^\s]+') {
        $url = $Matches[0]
        break
    }
    if ($p.HasExited) { break }
    Start-Sleep -Milliseconds 200
}
if ($url) {
    $url = $url -replace 'prompt=consent', 'prompt=select_account'
    $url = $url -replace 'authuser=0', 'authuser=-1'
    if ($url -notmatch 'login_hint=') {
        $url = $url + '&login_hint=' + [uri]::EscapeDataString($email)
    }
    [System.IO.File]::WriteAllText($urlFile, $url, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($statusFile, (@{ state = 'waiting_for_code'; email = $email; pid = $p.Id } | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
} else {
    [System.IO.File]::WriteAllText($statusFile, (@{ state = 'no_url'; email = $email; pid = $p.Id; partial = $buf.ToString().Substring(0, [Math]::Min(500, $buf.Length)) } | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
    exit 1
}

# wait for user to drop auth_code.txt (plain text code, no newline required beyond trim)
$waitUntil = (Get-Date).AddMinutes(10)
$code = ''
while ((Get-Date) -lt $waitUntil) {
    if (Test-Path $codeFile) {
        $raw = (Get-Content -LiteralPath $codeFile -Raw)
        [System.IO.File]::WriteAllText($codeRawFile, ('len=' + $raw.Length + "`r`n" + $raw), [System.Text.UTF8Encoding]::new($false))
        $flat = ($raw -replace '\s+', '')
        if ($flat -match '[?&#]code=([^&]+)') {
            $code = [System.Uri]::UnescapeDataString($Matches[1])
        } elseif ($flat -match '^code=([^&]+)$') {
            $code = [System.Uri]::UnescapeDataString($Matches[1])
        } else {
            $flat = $flat -replace '^[A-Za-z]:.*code=', ''
            $flat = $flat -replace '^(Authcode|Code|AuthCode|otp|OTP)[:=]+', ''
            $code = $flat
        }
        if ($code.Length -ge 10) { break } else { $code = '' }
    }
    if ($p.HasExited) { break }
    Start-Sleep -Milliseconds 400
}
if (-not $code) {
    [System.IO.File]::WriteAllText($statusFile, (@{ state = 'timeout_or_exit'; email = $email } | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
    try { $p.Kill() } catch { }
    exit 1
}

$p.StandardInput.WriteLine($code)
$p.StandardInput.Flush()
$exited = $p.WaitForExit(60000)
$out = $p.StandardOutput.ReadToEnd() + $p.StandardError.ReadToEnd()
Remove-Item $codeFile -ErrorAction SilentlyContinue
$accounts = & $gcloud auth list --format='value(account,status)' 2>&1 | Out-String
$has = $accounts -match [regex]::Escape($email)
$sentDiag = 'len=' + $code.Length + ' head=' + $code.Substring(0, [Math]::Min(6, $code.Length)) + ' tail=' + $code.Substring([Math]::Max(0, $code.Length - 4))
[System.IO.File]::WriteAllText($statusFile, (@{ state = $(if ($has) { 'success' } else { 'failed' }); email = $email; exit_code = $p.ExitCode; sent = $sentDiag; accounts = $accounts.Trim(); output_tail = $out.Substring([Math]::Max(0, $out.Length - 800)) } | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
exit $(if ($has) { 0 } else { 1 })

# time: real 2026-12-16T04:04:05.922Z  |  warped 2026-12-16T04:04:30.104Z (+00:00:15.966)  |  5.0x  |  saved 15.966s  |  real 00:00:07.982  |  modelled 00:00:23.948  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
