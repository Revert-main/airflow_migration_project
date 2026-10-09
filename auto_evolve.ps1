# Created: 2026-09-21 22:55:00 (UTC+7)
# Purpose: Automated Evolution Script to maintain Root Map integrity.

$ErrorActionPreference = "Stop"

$PROJECT_ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
$ROOT_MAP_PATH = Join-Path $PROJECT_ROOT "ROOT_MAP.md"

if (-not (Test-Path -LiteralPath $ROOT_MAP_PATH)) {
    throw "ROOT_MAP.md not found: $ROOT_MAP_PATH"
}

Write-Host "🧬 [EVOLUTION] Checking Root Map Integrity..." -ForegroundColor Cyan

# The previous implementation flattened every path to the project root, because
# the regex had no notion of nesting. "/graphs" is a child of "/mep_proto", but
# Join-Path $ROOT_DIR "graphs" produced <root>\graphs - so it created 9 wrong
# top-level directories and still never created the real nested ones.
#
# ROOT_MAP.md convention:
#   key starting with "/"  -> a directory
#   key without "/"        -> a file inside the enclosing directory
# Nesting comes from brace depth, which is tracked with a stack.
$AMBIGUOUS = @("db")   # "/db" is described as migration_state.db (a file) but written as a dir

$stack = New-Object System.Collections.ArrayList
$createdDirs = @()
$missingFiles = @()
$skipped = @()

foreach ($line in Get-Content -LiteralPath $ROOT_MAP_PATH) {
    if ($line -match '^\s*\}\s*,?\s*$') {
        if ($stack.Count -gt 0) { $stack.RemoveAt($stack.Count - 1) }
        continue
    }

    $m = [regex]::Match($line, '^\s*"(?<key>[^"]+)"\s*:\s*(?<rest>.*)$')
    if (-not $m.Success) { continue }

    $key = $m.Groups['key'].Value
    $rest = $m.Groups['rest'].Value.Trim()
    $isContainer = ($rest -match '^\{\s*,?$')

    if ($key.StartsWith('/')) {
        $seg = $key.TrimStart('/')
        if ($isContainer) {
            [void]$stack.Add($seg)
            continue
        }
        $parts = @($stack) + $seg
        if ($AMBIGUOUS -contains $seg) {
            $skipped += ($parts -join '/')
            continue
        }
        $full = Join-Path $PROJECT_ROOT ($parts -join [IO.Path]::DirectorySeparatorChar)
        if (-not (Test-Path -LiteralPath $full)) {
            New-Item -ItemType Directory -Path $full -Force | Out-Null
            $createdDirs += ($parts -join '/')
        }
    } else {
        $parts = @($stack) + $key
        $full = Join-Path $PROJECT_ROOT ($parts -join [IO.Path]::DirectorySeparatorChar)
        if (-not (Test-Path -LiteralPath $full)) {
            $missingFiles += ($parts -join '/')
        }
    }
}

foreach ($d in $createdDirs) { Write-Host "  created dir : $d" -ForegroundColor Yellow }
foreach ($f in $missingFiles) { Write-Host "  MISSING file: $f" -ForegroundColor Red }
foreach ($s in $skipped)      { Write-Host "  ambiguous   : $s (map describes a file, not a dir) - skipped" -ForegroundColor DarkYellow }

Write-Host ("✅ [SYNC] dirs created={0}, files still missing={1}, ambiguous={2}" -f `
    $createdDirs.Count, $missingFiles.Count, $skipped.Count) -ForegroundColor Green
