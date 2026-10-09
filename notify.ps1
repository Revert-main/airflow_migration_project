<#
.SYNOPSIS
    Pop a browser window when work finishes, showing what changed.

.DESCRIPTION
    Drop a markdown file into .\done\ and this renders it to HTML and opens the
    browser on it. That is the whole contract, and it is deliberately a folder
    and not a command, because the things that finish work are not all
    PowerShell: an agent on WSL, a shell in the VMware guest, a scheduled task.

        Write-Output "# Done`n- changed A`n- changed B" | Set-Content .\done\report.md

    Watch mode keeps it resident:

        .\notify.ps1 -Watch

    Why a browser and not a console window: a console window behind everything
    is a thing you do not see. A browser window comes to the front.

.PARAMETER Watch
    Stay resident and pop a window per file, instead of once and exit.

.PARAMETER NoOpen
    Render only; do not launch a browser.

.PARAMETER Browser
    firefox | default. Anything else falls back to the default handler.

.EXAMPLE
    .\notify.ps1 -Watch -Browser firefox

.EXAMPLE
    .\notify.ps1 .\done\report.md -Title "Airflow restore"
#>
[CmdletBinding()]
param(
    [string]$Path = "$PSScriptRoot\done\report.md",
    [string]$Title = 'Work finished',
    [switch]$Watch,
    [switch]$NoOpen,
    [ValidateSet('firefox', 'default')]
    [string]$Browser = 'default'
)

$ErrorActionPreference = 'Stop'
$doneDir = Join-Path $PSScriptRoot 'done'
$outDir  = Join-Path $PSScriptRoot 'done'

# ---------------------------------------------------------------- markdown --
# A small renderer, because there is nothing to install here and a change report
# needs headings, bullets, code, tables and emphasis -- not CommonMark.
function Convert-MarkdownToHtml {
    param([string]$Md, [string]$TitleText)

    $esc = { param($s) [System.Net.WebUtility]::HtmlEncode($s) }
    $sb = [System.Text.StringBuilder]::new()
    [void]$sb.AppendLine('<meta charset="utf-8">')

    $inCode = $false
    $inTable = $false
    $listOpen = $false
    foreach ($line in ($Md -split "`r?`n")) {

        # fenced code
        if ($line -match '^\s*```') {
            if ($inCode) { [void]$sb.AppendLine('</pre>'); $inCode = $false }
            else { [void]$sb.AppendLine('<pre>'); $inCode = $true }
            continue
        }
        if ($inCode) { [void]$sb.AppendLine((& $esc $line)); continue }

        # table row
        if ($line -match '^\s*\|') {
            $cells = $line.Trim().Trim('|').Split('|')
            $isSep = ($cells | Where-Object { $_ -match '^\s*:?-{2,}:?\s*$' }).Count -gt 0
            if ($isSep) { continue }
            if (-not $inTable) {
                [void]$sb.AppendLine('<table>')
                $inTable = $true
                $first = $true
            }
            $tag = if ($first) { 'th' } else { 'td' }
            $first = $false
            $tds = ($cells | ForEach-Object { "<$tag>$(& $esc $_.Trim())</$tag>" }) -join ''
            [void]$sb.AppendLine("<tr>$tds</tr>")
            continue
        }
        if ($inTable) { [void]$sb.AppendLine('</table>'); $inTable = $false; $first = $true }

        # headings
        if ($line -match '^(#{1,6})\s+(.*)$') {
            $n = $Matches[1].Length; $t = & $esc $Matches[2]
            [void]$sb.AppendLine("<h$n>$t</h$n>")
            continue
        }

        # bullets
        if ($line -match '^\s*[-*+]\s+(.*)$') {
            if (-not $listOpen) { [void]$sb.AppendLine('<ul>'); $listOpen = $true }
            $item = $Matches[1]
            $item = $item -replace '`([^`]+)`', '<code>$1</code>'
            $item = $item -replace '\*\*([^*]+)\*\*', '<strong>$1</strong>'
            [void]$sb.AppendLine("<li>$item</li>")
            continue
        }
        if ($listOpen) { [void]$sb.AppendLine('</ul>'); $listOpen = $false }

        # horizontal rule
        if ($line -match '^\s*---\s*$') { [void]$sb.AppendLine('<hr>'); continue }

        if ($line.Trim() -eq '') { [void]$sb.AppendLine(''); continue }

        # inline: `code` then **bold**
        $p = & $esc $line
        $p = $p -replace '`([^`]+)`', '<code>$1</code>'
        $p = $p -replace '\*\*([^*]+)\*\*', '<strong>$1</strong>'
        [void]$sb.AppendLine("<p>$p</p>")
    }
    if ($inCode) { [void]$sb.AppendLine('</pre>') }
    if ($inTable) { [void]$sb.AppendLine('</table>') }
    if ($listOpen) { [void]$sb.AppendLine('</ul>') }

    $body = $sb.ToString()
    @"
<!doctype html>
<html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>$([System.Net.WebUtility]::HtmlEncode($TitleText))</title>
<style>
 :root{--bg:#0b0b12;--panel:#14141f;--fg:#e8e8f0;--dim:#9a9ab0;--acc:#c792ea;--ok:#39f0c8;--warn:#ffcb6b}
 @media (prefers-color-scheme:light){:root{--bg:#fafaff;--panel:#fff;--fg:#181826;--dim:#5a5a70;--acc:#7c3aed}}
 *{box-sizing:border-box}
 body{margin:0;padding:2rem 1.25rem;background:var(--bg);color:var(--fg);
      font:16px/1.65 ui-sans-serif,system-ui,"Segoe UI",Roboto,sans-serif}
 main{max-width:60rem;margin:0 auto;background:var(--panel);border:1px solid #2a2a3a;
      border-radius:14px;padding:1.75rem 2rem}
 h1{font-size:1.6rem;margin:0 0 .25rem}
 h2{font-size:1.2rem;margin:1.6rem 0 .5rem;color:var(--acc)}
 h3{font-size:1.02rem;margin:1.2rem 0 .4rem}
 .stamp{color:var(--dim);font-size:.82rem;margin:0 0 1.4rem}
 code{background:#00000033;padding:.12em .38em;border-radius:5px;font-size:.88em;
      font-family:ui-monospace,"Cascadia Code",Consolas,monospace}
 pre{background:#00000044;border:1px solid #2a2a3a;border-radius:10px;padding:1rem;overflow:auto}
 pre code{background:none;padding:0}
 table{border-collapse:collapse;width:100%;margin:.8rem 0}
 th,td{border:1px solid #2a2a3a;padding:.45rem .7rem;text-align:left;font-size:.93rem}
 th{color:var(--acc);font-weight:600}
 ul{padding-left:1.3rem} li{margin:.28rem 0}
 hr{border:0;border-top:1px solid #2a2a3a;margin:1.6rem 0}
</style></head><body><main>
<div class="stamp">$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') &middot; notify.ps1</div>
$body
</main></body></html>
"@
}

function Show-Report {
    param([string]$File, [string]$Head, [switch]$Quiet)

    if (-not (Test-Path -LiteralPath $File)) {
        Write-Verbose "no such file: $File"
        return $false
    }
    $md = Get-Content -LiteralPath $File -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($md)) { return $false }

    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $html = Join-Path $outDir "report-$stamp.html"
    Convert-MarkdownToHtml -Md $md -TitleText $Head | Set-Content -LiteralPath $html -Encoding UTF8

    if (-not $Quiet) {
        Write-Host "rendered: $html"
    }
    if (-not $NoOpen) {
        if ($Browser -eq 'firefox') {
            $ff = @(
                "$env:ProgramFiles\Mozilla Firefox\firefox.exe",
                "${env:ProgramFiles(x86)}\Mozilla Firefox\firefox.exe"
            ) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
            if ($ff) {
                # -new-window so it comes forward instead of hiding in an existing tab
                Start-Process -FilePath $ff -ArgumentList @('-new-window', $html)
            }
            else {
                Write-Warning "firefox not found; opening with the default handler"
                Start-Process $html
            }
        }
        else {
            Start-Process $html
        }
    }
    return $true
}

# ------------------------------------------------------------------- main ---
if (-not $Watch) {
    if (-not (Show-Report -File $Path -Head $Title)) {
        Write-Error "nothing to show: '$Path' is missing or empty"
        exit 1
    }
    exit 0
}

Write-Host "notify.ps1 watching $doneDir -- drop a .md file there and a window opens."
Write-Host "Ctrl-C to stop."
New-Item -ItemType Directory -Path $doneDir -Force | Out-Null
$seen = @{}
Get-ChildItem -LiteralPath $doneDir -Filter '*.md' -File -ErrorAction SilentlyContinue |
    ForEach-Object { $seen[$_.FullName] = $_.LastWriteTimeUtc }

while ($true) {
    foreach ($f in (Get-ChildItem -LiteralPath $doneDir -Filter '*.md' -File -ErrorAction SilentlyContinue)) {
        $key = $f.FullName
        $t = $f.LastWriteTimeUtc
        if (-not $seen.ContainsKey($key) -or $seen[$key] -ne $t) {
            $seen[$key] = $t
            # a file still being written: wait for it to settle
            Start-Sleep -Milliseconds 700
            if ((Get-Item -LiteralPath $key).LastWriteTimeUtc -ne $t) { continue }
            $head = ($f.BaseName -replace '^report', 'Work finished' -replace '-', ' ')
            if ($head -eq 'report') { $head = 'Work finished' }
            try { Show-Report -File $key -Head $head | Out-Null }
            catch { Write-Warning "failed on ${key}: $_" }
        }
    }
    Start-Sleep -Seconds 2
}
