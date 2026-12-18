<#
  Verify the served /assistant HTML carries the design-system shell.

  No param() block on purpose: on this box a 2-parameter multi-line param
  block fails to parse with "Missing ')' in function parameter list" even
  though the file bytes are correct (measured: raw dump showed
  "param(\n    [string]$A = 'x'\n..." and pwsh -File still refused it).
  Fixed inputs below keep the script runnable; change them by editing.

  Prints status, length and four markers per origin. The token itself is
  never printed: it goes straight into the request.

  Run:  powershell -File verify_assistant_shell.ps1
#>

$Bases = @('http://127.0.0.1', 'http://192.168.108.1')
$TokenFile = 'E:\sara_memory\web_tokens.json'

$tok = $null
try {
    $j = Get-Content $TokenFile -Raw | ConvertFrom-Json
    $tok = (@($j) | Where-Object { $_.active -eq $true } | Select-Object -First 1).token
} catch { }

$out = @()
foreach ($base in $Bases) {
    $url = "$base/assistant"
    if ($tok) { $url = "$url`?token=$tok" }
    try {
        $r = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 40
        $c = $r.Content
        $out += [pscustomobject]@{
            Origin    = $base
            Status    = $r.StatusCode
            Bytes     = $c.Length
            SignIn    = [bool]($c -match 'Sign in - WhatisThis')
            ShellCss  = [bool]($c -match 'wt-shell')
            ShellBoot = [bool]($c -match 'wtShellBoot')
            Design    = [bool]($c -match "'design'\]")
            SkinLink  = [bool]($c -match 'assistant-skin\.css')
        }
    } catch {
        $out += [pscustomobject]@{
            Origin    = $base
            Status    = 'ERR'
            Bytes     = 0
            SignIn    = $false
            ShellCss  = $false
            ShellBoot = $false
            Design    = $false
            SkinLink  = $false
        }
    }
}
$out | Format-Table -AutoSize
