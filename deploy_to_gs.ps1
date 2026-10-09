# Created: 2026-09-21 20:55:00 (UTC+7)
# Purpose: Flash-Deploy local DAGs to Google Cloud Storage (GCS) — delegates to gs_pipeline.ps1
$ErrorActionPreference = 'Stop'
$pipe = Join-Path $PSScriptRoot 'gs_pipeline.ps1'

# gs_pipeline.ps1 declares -Mode as a plain parameter, not
# ValueFromRemainingArguments, so passing -Mode through @args collided with the
# hardcoded '-Mode all' and produced "parameter 'Mode' is specified more than
# once". Forward only the arguments that are not -Mode.
$forwarded = @()
for ($i = 0; $i -lt $args.Count; $i++) {
    if ($args[$i] -eq '-Mode' -or $args[$i] -like '-Mode:*') { $i++; continue }
    $forwarded += $args[$i]
}

& $pipe -Mode all @forwarded
exit $LASTEXITCODE
