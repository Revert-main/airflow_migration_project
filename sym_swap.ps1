# Elevated one-shot: test whether Go EvalSymlinks works through a directory
# symlink, and if so swap C:\Users\This-Project\.ollama from junction to symlink.
# Reason: ollama (Go) calls filepath.EvalSymlinks(root) at manifest/manifest.go:1496;
# it FAILS across a junction ("The system cannot find the path specified") while
# os.Open works -> every manifest rejected -> /api/tags empty. Measured 2026-12-11.
# The junction target on N: is never modified; rmdir removes only the reparse point.
$ErrorActionPreference = 'Continue'
$log = 'F:\Users\User\airflow_migration_project\logs\sym_swap.log'
function Log($m) { $line = "$(Get-Date -Format 'HH:mm:ss') $m"; Add-Content -Path $log -Value $line; $line }

Set-Content -Path $log -Value "=== sym swap started $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') (elevated) ==="

$probe = 'F:\Users\User\airflow_migration_project\junctest\symprobe.exe'
$link  = 'C:\Users\This-Project\AppData\Local\Temp\symtest\link'
$target = 'N:\Users\This-Project\.ollama\models'

# 1. build a throwaway dir symlink and probe it
New-Item -ItemType Directory -Path (Split-Path $link) -Force | Out-Null
cmd /c rmdir "$link" 2>$null
$mk = cmd /c mklink /D "$link" "$target" 2>&1 | Out-String
Log "mklink test: $mk.Trim()"
if (Test-Path $link) {
    & $probe $link 2>&1 | ForEach-Object { Log "PROBE: $_" }
    $probeExit = $LASTEXITCODE
    Log "probe exit=$probeExit (0=EvalSymlinks PASS)"
} else {
    Log "test symlink could not be created - aborting"
    exit 1
}
cmd /c rmdir "$link" 2>$null

if ($probeExit -ne 0) {
    Log "SYMLINK DOES NOT FIX EvalSymlinks - leaving .ollama junction untouched - abort"
    exit 2
}

# 2. safety: N: target must be intact before we touch the C: link
$mf = 'N:\Users\This-Project\.ollama\models\manifests\registry.ollama.ai\library\qwen3.5\4b'
if (-not (Test-Path $mf)) { Log "SAFETY ABORT: manifest missing on N:"; exit 3 }
$blob = Get-ChildItem 'N:\Users\This-Project\.ollama\models\blobs' -File -ErrorAction SilentlyContinue |
        Measure-Object Length -Sum
Log ("safety: N: target intact, blobs={0} files {1:N2} GB" -f $blob.Count, ($blob.Sum/1GB))
if ($blob.Count -lt 6 -or $blob.Sum -lt 3GB) { Log "SAFETY ABORT: blob set incomplete"; exit 3 }

# 3. kill ollama (it may hold the path), swap junction -> symlink
Get-Process -Name 'ollama*' -ErrorAction SilentlyContinue | ForEach-Object { try { $_.Kill() } catch {} }
Start-Sleep -Seconds 2

$jl = 'C:\Users\This-Project\.ollama'
$item = Get-Item $jl -Force
if (-not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    Log "SAFETY ABORT: $jl is not a reparse point - unexpected state - abort"
    exit 4
}
# rmdir removes ONLY the reparse point; target data on N: is untouched
$rm = cmd /c rmdir "$jl" 2>&1 | Out-String
Log "rmdir junction: exit=$LASTEXITCODE $rm.Trim()"
if (Test-Path $jl) { Log "ABORT: junction still present after rmdir"; exit 5 }

$mk2 = cmd /c mklink /D "$jl" 'N:\Users\This-Project\.ollama' 2>&1 | Out-String
Log "mklink /D: $mk2.Trim()"
if (-not (Test-Path $jl)) { Log "ABORT: symlink not created"; exit 6 }

# 4. verify EvalSymlinks now passes on the real path ollama uses
& $probe "$jl\models" 2>&1 | ForEach-Object { Log "REAL PROBE: $_" }
$realExit = $LASTEXITCODE
Log "real probe exit=$realExit"

# 5. restart ollama the way it normally starts (app wrapper, no env tricks)
$app = 'C:\Users\This-Project\AppData\Local\AMD\AI_Bundle\Ollama\ollama app.exe'
Start-Process $app
Log "ollama app.exe restarted (PID launched)"

if ($realExit -eq 0) { Log "SWAP OK"; exit 0 } else { Log "SWAP DONE BUT PROBE FAILED"; exit 7 }
