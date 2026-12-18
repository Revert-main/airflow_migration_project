# thiscode — a PowerShell front end.
#   . F:\Users\User\airflow_migration_project\data\thiscode.ps1
#   tc.ask 'DAG ตัวไหนพังบ้าง'
#   tc.chat                      # keeps the conversation for you
#
# Why this exists: thiscode is an HTTP API, so using it by hand means writing JSON and
# remembering to save each turn. The saving is the part people forget, and a turn that was
# never recorded is a question the next turn cannot refer back to.

$script:TcBase = 'http://127.0.0.1:8788/api/page/thiscode'

function Invoke-Tc {
    param([string]$Path, [hashtable]$Body, [string]$Method = 'Get', [int]$TimeoutSec = 300)
    $p = @{ Uri = "$script:TcBase$Path"; Method = $Method; TimeoutSec = $TimeoutSec }
    if ($null -ne $Body) { $p.ContentType = 'application/json'; $p.Body = ($Body | ConvertTo-Json -Depth 8) }
    Invoke-RestMethod @p
}

function tc.models {
    param([ValidateSet('candidate', 'servable', 'listed')][string]$Tier = 'candidate')
    $r = Invoke-Tc "/models?tier=$Tier"
    "listed $($r.counts.listed) | candidate $($r.counts.candidate) | proven $($r.counts.servable) | blocked $($r.counts.needsCredentials)"
    ''
    $r.models | Select-Object @{n = 'ms'; e = { $_.lastMs } }, id, context,
        @{n = 'tools'; e = { if ($_.toolcall) { 'yes' } else { 'NO' } } } | Format-Table -AutoSize | Out-String
}

function tc.ask {
    param(
        [Parameter(Mandatory, Position = 0)][string]$Message,
        [string]$Model = 'ThisCode',
        [string]$SessionId,
        [switch]$NoMemory,
        [switch]$NoHistory
    )
    $b = @{ message = $Message; model = $Model }
    if ($SessionId) { $b.sessionId = $SessionId }
    if ($NoMemory) { $b.noMemory = $true }
    if ($NoHistory) { $b.noHistory = $true }
    Invoke-Tc '/run' $b 'Post' | Select-Object -ExpandProperty output
}

function tc.chat {
    # A session that remembers for you. Without this, every turn is standalone and asking
    # "and the default?" has no "it" to point at.
    param([string]$Model = 'ThisCode', [string]$SessionId)
    if (-not $SessionId) { $SessionId = (Invoke-Tc '/sessions' @{ first = '' } 'Post').id }
    "session $SessionId  (model $Model) — empty line or 'exit' to leave`n"

    while ($true) {
        $q = Read-Host 'you'
        if (-not $q -or $q -eq 'exit' -or $q -eq 'quit') { break }
        if ($q -eq '/session') { "  $SessionId"; continue }

        $sw = [Diagnostics.Stopwatch]::StartNew()
        $r = Invoke-Tc '/run' @{ message = $q; model = $Model; sessionId = $SessionId } 'Post'
        $sw.Stop()

        # Record both sides. The citations are checked as they are stored, so the record
        # keeps the verdict rather than re-deriving it from a file that may since have moved.
        Invoke-Tc '/sessions/turn' @{ id = $SessionId; role = 'user'; text = $q } 'Post' | Out-Null
        Invoke-Tc '/sessions/turn' @{ id = $SessionId; role = 'assistant'; text = $r.output; model = $r.model; ms = $r.ms } 'Post' | Out-Null

        "`n  [$($r.model)  $([math]::Round($sw.Elapsed.TotalSeconds,1))s  history $($r.historyTurns) turns  kb $($r.memoryChars) chars]"
        $r.output
        ''
    }
    "saved as $SessionId"
}

function tc.refs {
    param([Parameter(Position = 0)][string]$Citation)
    if (-not $Citation) {
        $l = Invoke-Tc '/references'
        "$($l.counts.total) sources, $($l.counts.quotable) quotable, $($l.counts.skipped) skipped"
        ''
        $l.references | Select-Object @{n = ''; e = { if ($_.skipped) { 'skip' } elseif ($_.quotable) { 'quote' } else { 'no' } } }, file, kind, why |
            Format-Table -AutoSize | Out-String
        return
    }
    # %23 is '#'. Left raw, PowerShell treats it as the start of a fragment and the section
    # is silently dropped, which makes every section citation look like a missing file.
    $enc = [uri]::EscapeDataString($Citation)
    try { Invoke-Tc "/references?citation=$enc" } catch { "not resolvable: $Citation" }
}

function tc.sessions {
    $r = Invoke-Tc '/sessions'
    if (-not $r.sessions) { 'no sessions' }
    else { $r.sessions | Format-Table -AutoSize | Out-String }
}

function tc.health {
    $h = Invoke-Tc '/health'
    "thiscode $($h.name) $($h.version)"
    "  config       : $($h.configPath)"
    "  format       : $($h.messageFormatChars) chars  $($h.messageFormatPath)"
    "  binary       : $($h.binary)"
    "  models       : listed $($h.counts.listed)  candidate $($h.counts.candidate)  proven $($h.counts.servable)"
    "  knowledge    : $($h.knowledge.chunks) chunks from $($h.knowledge.files) files  ($($h.knowledge.errors.Count) errors)"
    "  sources      :"
    $h.sources | ForEach-Object { "      {0,-9} {1}" -f $_.state, $_.id }
}

Write-Host 'thiscode loaded. Try: tc.health, tc.models, tc.ask "...", tc.chat, tc.refs' -ForegroundColor Cyan

# time: real 2026-12-16T04:04:06.164Z  |  warped 2026-12-16T04:04:30.829Z (+00:00:16.449)  |  5.0x  |  saved 16.449s  |  real 00:00:08.224  |  modelled 00:00:24.674  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
