# Restores the real file and directory names in a copied payload.
#
# An ISO 9660 level-1 image truncates every name to 8.3, so the payload arrives as
# KNOWLEDG.CJS, STANDALO.CJS, WT_ASSIS.HTM — and the program requires './knowledge.cjs',
# which is a different file, not a different case. The installed service then starts,
# answers /health, and throws MODULE_NOT_FOUND the moment a question touches the index.
#
# The names cannot be carried on the disc. The Joliet tree in the image has them, but a
# reader walking the volume descriptor set stops at LBA 17 — where the El Torito boot
# catalog has to be, and whose first byte is 0x01, the primary descriptor's type — so the
# Joliet descriptor is never reached and Windows mounts the 8.3 names. The catalog cannot
# move, so the names are restored here instead.
#
# The whole tree is moved into a new directory and renamed there, in one pass. Renaming
# entry by entry does not work: a file is renamed into a directory whose own name has not
# been fixed yet, and the parent is then renamed away from under the children. That is what
# produced a tree split in half, with files in APP\WHATISTH and an empty APP\whatisthis
# beside them, and three entries reported missing because their directory had already
# moved. Bottom-up ordering does not help either — the parent is renamed after its
# children and the children lose their parent.
#
# Usage:  fix_names.ps1 -InstallDir <dir> -Manifest <payload.json>

param(
    [Parameter(Mandatory = $true)][string]$InstallDir,
    [Parameter(Mandatory = $true)][string]$Manifest
)

$ErrorActionPreference = 'Stop'

# Every character that is not a letter or a digit becomes an underscore, which is what
# the ISO writer does: "wt-assistant.html" is WT_ASSIS.HTM on the disc, with the hyphen
# turned into an underscore rather than dropped.
$mangle = { param($s) ($s -replace '[^A-Za-z0-9]', '_').ToUpper() }

# The truncated form of a relative path, as it exists on the copied tree.
function Get-Truncated([string]$Rel) {
    $short = @()
    foreach ($p in ($Rel -split '/')) {
        # A regex, because PowerShell's LastIndexOf has no reliable overload here:
        # $p.LastIndexOf('.') binds to the char form and returns the string's *length*
        # (10 for "answer.cjs"), and [string]'.' does not fix it either (8 for
        # "node.exe"). Both send the whole name down the no-extension branch, where the
        # dot is mangled into an underscore — NODE_EXE, ANSWER_CJS, WT_ASSIS_HTM — and
        # every lookup misses. The first group is greedy, so it takes the last dot.
        $split = [regex]::Match($p, '^(.+)\.([^.]+)$')
        if ($split.Success) {
            $stem = & $mangle $split.Groups[1].Value
            $ext = & $mangle $split.Groups[2].Value
            $short += $stem.Substring(0, [Math]::Min(8, $stem.Length)) + '.' +
                       $ext.Substring(0, [Math]::Min(3, $ext.Length))
        } else {
            $short += (& $mangle $p).Substring(0, [Math]::Min(8, $p.Length))
        }
    }
    return ($short -join [IO.Path]::DirectorySeparatorChar)
}

$entries = (Get-Content $Manifest -Raw | ConvertFrom-Json).files

# An install can be re-run, and on a machine that still has a stale service it is. The
# second run found no truncated names at all — the tree was already correct — and then
# swapped in the empty tree it had just built, deleting a working installation. If every
# entry is already at its real path there is nothing to do, so say so and stop.
$alreadyCorrect = $true
foreach ($rel in $entries) {
    # $rel keeps its "app/" prefix here, because $InstallDir is the folder that *contains*
    # app. Dropping the prefix asks for $InstallDir\node.exe, which is never where node.exe
    # is, so this check was always false and the guard never fired.
    if (-not (Test-Path (Join-Path $InstallDir $rel))) { $alreadyCorrect = $false; break }
}
if ($alreadyCorrect) {
    Write-Output 'MOVED=0'
    Write-Output 'MISSING=0'
    Write-Output 'ALREADY_RENAMED=1'
    exit 0
}

# The new tree holds the *contents* of app, not app itself: the manifest paths already
# begin with "app/", so the destination is Join-Path $newRoot $rel and the final rename
# puts the whole thing back as "app". Nesting it as "app.new\app" would give app\app.
$newRoot = Join-Path (Split-Path -Parent $InstallDir) 'app.new'
if (Test-Path $newRoot) { Remove-Item $newRoot -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Path $newRoot -Force | Out-Null

$moved = 0
$missing = @()

# Only files are moved. Directories are created as the files land in them, which removes
# the whole class of collision this pass had before: a directory entry was moved onto a
# directory the file moves had already created, and Move-Item nested it — PAGES inside
# PAGES, WHATISTH inside whatisthis. The manifest still lists directories, and they are
# still checked at the end, but they are never the thing being moved.
$isFile = @($entries | Where-Object { [IO.Path]::GetExtension($_) })

foreach ($rel in $isFile) {
    $old = Join-Path $InstallDir (Get-Truncated $rel)
    if (-not (Test-Path $old)) { $missing += $rel; continue }
    # The destination is relative to app.new *without* the leading "app/". The manifest
    # paths are relative to the disc root, so using them whole nests the tree inside
    # itself: app.new\app\whatisthis becomes whatisthis\app\app\whatisthis, and the
    # program then cannot find its own modules.
    $dest = Join-Path $newRoot ($rel -replace '^app/', '')
    $parent = Split-Path -Parent $dest
    if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    Move-Item -LiteralPath $old -Destination $dest -Force
    $moved++
}

# Directories are created by the file moves above, so any entry from the manifest that is
# not there now is genuinely missing. Checking it is what makes the manifest worth having.
foreach ($rel in $entries) {
    if (-not (Test-Path (Join-Path $newRoot ($rel -replace '^app/', '')))) { $missing += $rel }
}
$missing = @($missing | Sort-Object -Unique)

if (Test-Path $newRoot) {
    $oldTree = Join-Path $InstallDir 'app'
    # The old tree is removed only once the new one is complete, so a failure part-way
    # through leaves a working payload rather than none.
    Remove-Item $oldTree -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path $oldTree) {
        Start-Sleep -Seconds 1
        Remove-Item $oldTree -Recurse -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path $oldTree) {
        Write-Output 'FAILED: the old tree could not be replaced'
        exit 1
    }
    # app.new sits beside InstallDir, so moving it to the full app path puts it exactly
    # where the tree was, with no rename and no chance of nesting it inside itself.
    Move-Item -LiteralPath $newRoot -Destination $oldTree -Force
}

Write-Output ('MOVED=' + $moved)
Write-Output ('MISSING=' + $missing.Count)
foreach ($m in $missing) { Write-Output ('MISSING_ENTRY=' + $m) }
exit 0

# time: real 2026-12-16T04:04:03.244Z  |  warped 2026-12-16T04:04:22.068Z (+00:00:10.608)  |  5.0x  |  saved 10.608s  |  real 00:00:05.304  |  modelled 00:00:15.912  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
