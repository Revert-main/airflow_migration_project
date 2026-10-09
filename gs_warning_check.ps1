# Created: 2026-09-21 21:05:00 (UTC+7)
# Purpose: GCS warning preflight — delegates to gs_pipeline.ps1
$ErrorActionPreference = 'Stop'
$pipe = Join-Path $PSScriptRoot 'gs_pipeline.ps1'

# gs_pipeline.ps1 declares -Mode as a plain parameter, not
# ValueFromRemainingArguments, so a caller-supplied -Mode collided with the
# hardcoded '-Mode check' and produced "parameter 'Mode' is specified more than
# once". Forward only the arguments that are not -Mode.
$forwarded = @()
for ($i = 0; $i -lt $args.Count; $i++) {
    if ($args[$i] -eq '-Mode' -or $args[$i] -like '-Mode:*') { $i++; continue }
    $forwarded += $args[$i]
}

& $pipe -Mode check @forwarded
exit $LASTEXITCODE
