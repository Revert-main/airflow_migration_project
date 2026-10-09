# run_our_chat.ps1 — read !commands from our_chat.jsonl, run them, write results back
# Usage:
#   .\run_our_chat.ps1           # run latest unprocessed !command
#   .\run_our_chat.ps1 -All      # run all pending !commands (oldest first)
#   .\run_our_chat.ps1 -List     # show pending commands only
# Chat protocol: user message starting with "!" is a shell command, e.g.  !dir
param(
    [switch]$All,
    [switch]$List,
    [int]$TimeoutSec = 60
)

$ErrorActionPreference = 'Continue'
$ChatFile = Join-Path $PSScriptRoot 'infinity_memory\our_chat.jsonl'
if (-not (Test-Path -LiteralPath $ChatFile)) {
    Write-Host "[our_chat] file not found: $ChatFile" -ForegroundColor Red
    exit 1
}

function Read-Chat {
    $list = @()
    foreach ($line in [System.IO.File]::ReadAllLines($ChatFile, [System.Text.Encoding]::UTF8)) {
        if (-not $line.Trim()) { continue }
        try { $list += ($line | ConvertFrom-Json) } catch { }
    }
    return ,$list
}

function Write-ChatResult([string]$content) {
    $rec = [ordered]@{
        role    = 'assistant'
        content = $content
        ts      = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
    }
    $json = ($rec | ConvertTo-Json -Compress)
    [System.IO.File]::AppendAllText($ChatFile, $json + "`n", (New-Object System.Text.UTF8Encoding $false))
}

function Get-Pending($msgs) {
    $pending = @()
    for ($i = 0; $i -lt $msgs.Count; $i++) {
        $m = $msgs[$i]
        if ($m.role -ne 'user') { continue }
        if (-not ($m.content -match '^!\s*\S')) { continue }
        $answered = $false
        for ($j = $i + 1; $j -lt $msgs.Count; $j++) {
            if ($msgs[$j].role -eq 'assistant' -and $msgs[$j].content -match '^#cmd\b') {
                $answered = $true
                break
            }
            if ($msgs[$j].role -eq 'user' -and $msgs[$j].content -match '^!\s*\S') { break }
        }
        if (-not $answered) { $pending += $m }
    }
    return ,$pending
}

$msgs = Read-Chat
$pending = Get-Pending $msgs

if ($List) {
    if (-not $pending.Count) { Write-Host '[our_chat] no pending !commands' -ForegroundColor Green }
    else {
        Write-Host "[our_chat] pending ($($pending.Count)):" -ForegroundColor Yellow
        $pending | ForEach-Object { Write-Host ("  " + $_.content) }
    }
    exit 0
}

if (-not $pending.Count) {
    Write-Host '[our_chat] no pending !commands — type e.g.  !dir  in /chat' -ForegroundColor Green
    exit 0
}

$toRun = if ($All) { $pending } else { @($pending[-1]) }

foreach ($cmdMsg in $toRun) {
    $raw = [string]$cmdMsg.content
    $cmd = ($raw -replace '^!\s*', '').Trim()
    Write-Host "[our_chat] RUN > $cmd" -ForegroundColor Cyan
    $out = ''
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psiFileName = if (Get-Command pwsh -ErrorAction SilentlyContinue) { 'pwsh.exe' } else { 'powershell.exe' }
        $psi.FileName = $psiFileName
        $psi.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "' + ($cmd -replace '"', '\"') + '"'
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.WorkingDirectory = $PSScriptRoot
        # ArgumentList avoids hand-rolled quote escaping, which does not work
        # reliably for a -Command string.
        $psArgs = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', $cmd)
        if ($psi.PSObject.Properties.Name -contains 'ArgumentList') {
            foreach ($a in $psArgs) { [void]$psi.ArgumentList.Add($a) }
        } else {
            $psi.Arguments = ($psArgs | ForEach-Object { '"' + ($_ -replace '"', '""') + '"' }) -join ' '
        }
        $p = [System.Diagnostics.Process]::Start($psi)

        # Drain both pipes concurrently. The previous code called ReadToEnd() on
        # stdout to completion first, which blocks until the child exits - so
        # WaitForExit(timeout) always returned true immediately and the timeout
        # (plus the Kill() branch) was dead code. It was also a classic two-pipe
        # deadlock: a chatty command filling the stderr buffer would block on
        # write while the parent blocked reading stdout.
        $stdoutTask = $p.StandardOutput.ReadToEndAsync()
        $stderrTask = $p.StandardError.ReadToEndAsync()

        if (-not $p.WaitForExit($TimeoutSec * 1000)) {
            try { $p.Kill($true) } catch { try { $p.Kill() } catch { } }
            $result = "#cmd FAIL timeout=${TimeoutSec}s`n> $cmd"
            Write-Host "[our_chat] TIMEOUT after ${TimeoutSec}s - killed" -ForegroundColor Red
        } else {
            $stdout = $stdoutTask.GetAwaiter().GetResult()
            $stderr = $stderrTask.GetAwaiter().GetResult()
            $code = $p.ExitCode
            $body = @()
            if ($stdout) { $body += $stdout.TrimEnd() }
            if ($stderr) { $body += $stderr.TrimEnd() }
            $text = if ($body.Count) { ($body -join "`n") } else { '(no output)' }
            if ($text.Length -gt 4000) { $text = $text.Substring(0, 4000) + "`n…(truncated)" }
            $status = if ($code -eq 0) { 'OK' } else { "exit=$code" }
            $result = "#cmd $status`n> $cmd`n$text"
            if ($code -eq 0) { Write-Host "[our_chat] OK" -ForegroundColor Green }
            else { Write-Host "[our_chat] exit=$code" -ForegroundColor Yellow }
        }
    } catch {
        $result = "#cmd ERROR`n> $cmd`n$($_.Exception.Message)"
        Write-Host "[our_chat] ERROR $($_.Exception.Message)" -ForegroundColor Red
    }
    Write-ChatResult $result
}

Write-Host "[our_chat] done → $ChatFile" -ForegroundColor Green
