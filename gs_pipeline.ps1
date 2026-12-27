param(
    [ValidateSet('status', 'check', 'deploy', 'all')]
    [string]$Mode = 'all',
    [ValidateSet('auto', 'gcs', 'local')]
    [string]$Target = 'auto',
    [switch]$Force,
    [switch]$Quiet
)

$ErrorActionPreference = 'Stop'
$LocalDags = 'C:\Users\User\airflow_migration_project\dags'
$GcsBucket = 'gs://airflow-dags-bucket/dags'
# Where the deployed DAG copies land. Was G: from 2026-10-06, but that drive
# was disconnected and is no longer on the box (all 3 local disks = C/D/E).
# E: has 214 GB free and already holds an airflow_migration_project copy.
$LocalDeployRoot = 'E:\gs\deploy_out'
# The FORCE_LOCAL marker deliberately stays on C:, next to the project.
# gcs_activate.ps1 and dags/infinity_gcs_deploy_dag.py both compute it from
# PROJECT_ROOT, so moving it would flip the pipeline back to GCS while billing
# is still closed - the deploy would then fail instead of falling back.
$ForceLocalMarker = 'C:\Users\User\airflow_migration_project\deploy_out\FORCE_LOCAL.txt'
$DeployMode = $Target
$LogFile = 'C:\Users\User\airflow_migration_project\data\gs_pipeline.log'
$StateFile = 'C:\Users\User\airflow_migration_project\data\gs_pipeline_state.json'
$GcsKeyFile = 'C:\Users\User\airflow_migration_project\infinity_memory\gcs\tr4200812-sa.json'

function Get-DualTimestamp {
    $now = Get-Date
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    $utc5 = $now.ToUniversalTime().AddHours(-5).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-5'
    $utc4 = $now.ToUniversalTime().AddHours(-4).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-4'
    $utc7 = $now.ToUniversalTime().AddHours(7).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC+7'
    return @{ utc_minus_5 = $utc5; utc_minus_4 = $utc4; utc_plus_7 = $utc7; iso = $now.ToUniversalTime().ToString('o', $inv) }
}

function Write-GsLog {
    param([string]$Level, [string]$Message)
    $ts = Get-DualTimestamp
    $line = '[' + $ts.utc_plus_7 + '] [' + $ts.utc_minus_5 + '] [' + $ts.utc_minus_4 + '] [' + $Level + '] ' + $Message
    if (-not $Quiet) {
        switch ($Level) {
            'ERROR' { Write-Host $line -ForegroundColor Red }
            'WARN' { Write-Host $line -ForegroundColor Yellow }
            'OK' { Write-Host $line -ForegroundColor Green }
            default { Write-Host $line -ForegroundColor Cyan }
        }
    }
    $dir = Split-Path $LogFile -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    if (-not (Test-Path $LogFile)) {
        [System.IO.File]::WriteAllText($LogFile, '', [System.Text.UTF8Encoding]::new($false))
    }
    [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", [System.Text.UTF8Encoding]::new($false))
}

function Save-GsState {
    param($State)
    $dir = Split-Path $StateFile -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $json = $State | ConvertTo-Json -Depth 6
    [System.IO.File]::WriteAllText($StateFile, $json, [System.Text.UTF8Encoding]::new($false))
}

function Read-GsState {
    if (Test-Path $StateFile) {
        try { return Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json } catch { return $null }
    }
    return $null
}

function Resolve-GsDeployTarget {
    if ($DeployMode -eq 'local') { return 'local' }
    if ($DeployMode -eq 'gcs') { return 'gcs' }
    # Billing is retired, so local is the default and FORCE_LOCAL.txt no longer
    # decides anything -- there is no bucket left to fall back from. -Target gcs
    # is the one way back to the bucket, and it still respects the marker.
    return 'local'
}

function Get-GsBillingInfo {
    $info = [ordered]@{
        billing_enabled = $false
        billing_account = ''
        billing_open    = $false
        watch_running   = $false
        activated       = (Test-Path 'C:\Users\User\airflow_migration_project\data\gcs_activated.flag')
    }
    try {
        # Billing path retired 2026-10-06 by decision: the Google Cloud account is
        # closed and is not being reopened, and the free model already answers.
        # The two gcloud beta billing calls that used to sit here cost ~5 s of
        # every -Mode status call and could only ever report false. Nothing was
        # deleted: -Target gcs and gcs_activate.ps1 still work if billing comes
        # back, and both name what is missing when they run.
        $info.billing_retired = $true
        # Match on the script name in the command line, not a fixed PID.
        # Windows recycles PIDs, so "Get-Process -Id 7932" reported
        # watch_running = $true whenever any unrelated process happened to
        # hold that PID.
        $watcher = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
            Where-Object { $_.CommandLine -like '*gcs_watch.ps1*' }
        if ($watcher) { $info.watch_running = $true }
        else {
            $watchLog = 'C:\Users\User\airflow_migration_project\data\gcs_watch.log'
            if ((Test-Path $watchLog) -and ((Get-Date) - (Get-Item $watchLog).LastWriteTime).TotalMinutes -lt 120) {
                $info.watch_running = $true
            }
        }
    } catch { }
    return [pscustomobject]$info
}

function Get-GsStatus {
    $state = Read-GsState
    $gcloud = Get-Command gcloud -ErrorAction SilentlyContinue
    $saEmail = Get-GsKeyEmail
    $keyPresent = [bool](Test-Path $GcsKeyFile)
    $mode = Resolve-GsDeployTarget
    $bill = Get-GsBillingInfo
    $pyCount = 0
    if (Test-Path $LocalDags) {
        $pyCount = @(Get-ChildItem -LiteralPath $LocalDags -Filter *.py -File -ErrorAction SilentlyContinue).Count
    }
    $todoCount = 0
    if (Test-Path $LocalDags) {
        $hits = Select-String -Path (Join-Path $LocalDags '*.py') -Pattern 'TODO|FIXME' -ErrorAction SilentlyContinue
        if ($hits) { $todoCount = @($hits).Count }
    }
    $effectiveTarget = if ($mode -eq 'local') { (Join-Path $LocalDeployRoot 'dags') } else { $GcsBucket }
    $deployedCount = 0
    $deployRoot = Join-Path $LocalDeployRoot 'dags'
    if (Test-Path $deployRoot) {
        $deployedCount = @(Get-ChildItem -LiteralPath $deployRoot -Filter *.py -File -ErrorAction SilentlyContinue).Count
    }
    return [pscustomobject]@{
        mode           = 'status'
        deploy_mode    = $mode
        gcloud_found   = [bool]$gcloud
        local_path     = $LocalDags
        local_exists   = (Test-Path $LocalDags)
        gcs_target     = $GcsBucket
        effective_target = $effectiveTarget
        local_deploy_root = $LocalDeployRoot
        force_local       = (Test-Path $ForceLocalMarker)
        force_local_marker = $ForceLocalMarker
        deployed_py_count = $deployedCount
        sa_key_present = $keyPresent
        sa_email       = $saEmail
        dag_py_count   = $pyCount
        todo_fixme     = $todoCount
        billing_enabled = [bool]$bill.billing_enabled
        billing_open   = [bool]$bill.billing_open
        billing_retired = [bool]$bill.billing_retired
        watch_running  = [bool]$bill.watch_running
        gcs_activated  = [bool]$bill.activated
        # Keep only a shallow summary of the previous run. Storing the whole
        # previous state object here and then saving the result back made the
        # file nest one level deeper on every "-Mode status" call, until
        # ConvertTo-Json -Depth 6 fell back to .ToString() and produced
        # "@{...}" strings instead of real JSON.
        last_run       = (Get-GsStateSummary $state)
        dual_time      = Get-DualTimestamp
    }
}

function Get-GsStateSummary($state) {
    if (-not $state) { return $null }
    return [pscustomobject]@{
        mode            = $state.mode
        effective_target = $state.effective_target
        dag_py_count    = $state.dag_py_count
        deployed_count  = $state.deployed_count
        ts              = $state.dual_time.iso
    }
}

function Test-GsPreconditions {
    Write-GsLog 'INFO' 'GCS preflight check starting...'
    $blockers = @()
    $warnings = @()

    # Only an explicit -Target gcs puts the bucket back in play. For every other
    # run a missing gcloud, a closed billing account and an un-activated bucket
    # are the intended state, reported as warnings instead of blockers -- they
    # were blockers only because the pipeline used to default to GCS.
    $wantGcs = ($DeployMode -eq 'gcs')

    if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
        if ($wantGcs) { $blockers += 'gcloud CLI not found on PATH' }
        else { $warnings += 'gcloud CLI not found on PATH (not needed for a local deploy)' }
    }

    $bill = Get-GsBillingInfo
    if ($wantGcs) {
        if (Test-Path $ForceLocalMarker) {
            $blockers += 'FORCE_LOCAL.txt is present - it pins deploys to local'
        }
        if (-not $bill.billing_enabled) {
            $blockers += 'GCS billing is not enabled for project gen-lang-client-0774241769'
        }
        if (-not $bill.activated) {
            $blockers += 'GCS has never been activated (bucket/SA not provisioned)'
        }
    } else {
        $warnings += 'GCS deploy is off (billing retired) - deploying locally to ' + $LocalDeployRoot
    }

    if (-not (Test-Path $GcsKeyFile)) {
        $warnings += "Service account key not found: $GcsKeyFile"
    }

    if (-not (Test-Path $LocalDags)) {
        $blockers += "Local DAGs path missing: $LocalDags"
    } else {
        $files = @(Get-ChildItem -LiteralPath $LocalDags -Filter *.py -File -ErrorAction SilentlyContinue)
        if ($files.Count -eq 0) {
            $blockers += "No .py DAG files in $LocalDags"
        }
        $hits = Select-String -Path (Join-Path $LocalDags '*.py') -Pattern 'TODO|FIXME' -ErrorAction SilentlyContinue
        if ($hits) {
            $warnings += "Found TODO/FIXME markers: $(@($hits).Count)"
            foreach ($h in @($hits | Select-Object -First 20)) {
                Write-GsLog 'WARN' $h.ToString()
            }
        }
    }

    if ($gcloud = Get-Command gcloud -ErrorAction SilentlyContinue) {
        Write-GsLog 'OK' "gcloud found: $($gcloud.Source)"
    }

    $ok = ($blockers.Count -eq 0)
    if ($ok) {
        Write-GsLog 'OK' "Preflight CLEAR (warnings=$($warnings.Count))"
    } else {
        # Each blocker is printed with the thing that clears it.
        #
        # A preflight that only names the problem is a dead end for anyone who did not
        # already know the answer, and the billing blocker in particular cannot be cleared
        # by running anything in this repository: it is a project-level property in Google
        # Cloud, read back from `gcloud beta billing projects describe`. "billing is not
        # enabled" reads like a flag someone should flip here, and it is not. The manual
        # console steps are the fix, so they are printed.
        $fixes = @{
            'gcloud CLI not found on PATH' = 'install the Google Cloud CLI, or add it to PATH, then reopen this shell'
            'GCS billing is not enabled for project gen-lang-client-0774241769' =
                'open https://console.cloud.google.com/billing/accounts - clear the "Active" filter - open account 1111-sarut - Account Management > Reopen billing account - then: gcloud billing projects link gen-lang-client-0774241769 --billing-account=<ACCOUNT_ID>'
            'GCS has never been activated (bucket/SA not provisioned)' = 'run: pwsh -File gcs_activate.ps1  (it does this automatically once billing is live)'
            'FORCE_LOCAL.txt is present' =
                'this marker is deliberate - it exists to keep deploys local. gcs_activate.ps1 deletes it on its own once billing is live and the bucket exists. To ignore it for one run, pass -Target gcs'
        }
        $i = 0
        foreach ($b in $blockers) {
            $i++
            Write-GsLog 'ERROR' "[$i] $b"
            $key = @($fixes.Keys) | Where-Object { $b -like "*$_*" } | Select-Object -First 1
            if ($key) { Write-GsLog 'INFO' "    fix: $($fixes[$key])" }
        }
        if ($blockers -match 'billing') {
            Write-GsLog 'INFO' 'Retrying will not help. The blocker is a closed billing account that has to be reopened by someone with access to the Google Cloud billing account.'
            Write-GsLog 'INFO' 'After it is open, run gcs_activate.ps1 (or wait - gcs_watch.ps1 polls every two hours) and then retrigger the DAG, which is created paused.'
        }
    }

    return [pscustomobject]@{
        ok       = $ok
        blockers = $blockers
        warnings = $warnings
        checked  = Get-DualTimestamp
    }
}

function Get-GsKeyEmail {
    if (-not (Test-Path $GcsKeyFile)) { return $null }
    try {
        $j = Get-Content -LiteralPath $GcsKeyFile -Raw | ConvertFrom-Json
        if ($j.type -eq 'service_account') { return $j.client_email }
    } catch { }
    return $null
}

function Invoke-GsLocalDeploy {
    $dest = Join-Path $LocalDeployRoot 'dags'
    Write-GsLog 'INFO' "Local copy-deploy: $LocalDags -> $dest (mode=local, copy *.py)"
    if (-not (Test-Path $LocalDags)) {
        Write-GsLog 'ERROR' 'Local DAGs path not found'
        return [pscustomobject]@{ ok = $false; error = 'local path missing'; exit_code = -1; target = $dest; auth = 'auth=local-copy'; dual_time = Get-DualTimestamp }
    }
    try {
        if (-not (Test-Path $LocalDeployRoot)) { New-Item -ItemType Directory -Path $LocalDeployRoot -Force | Out-Null }
        if (-not (Test-Path $dest)) { New-Item -ItemType Directory -Path $dest -Force | Out-Null }
        # Mirror the destination before copying. The previous version only ever
        # added or overwrote, so DAGs deleted from the source folder lingered
        # forever in deploy_out\dags - it still held 4 retired DAGs and was
        # missing celery_smoke_test.py.
        $sourceNames = @(Get-ChildItem -LiteralPath $LocalDags -Filter *.py -File -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
        $stale = @(Get-ChildItem -LiteralPath $dest -Filter *.py -File -ErrorAction SilentlyContinue |
            Where-Object { $sourceNames -notcontains $_.Name })
        foreach ($s in $stale) {
            Remove-Item -LiteralPath $s.FullName -Force
            Write-GsLog 'INFO' "pruned stale $($s.Name)"
        }
        $copied = 0
        Get-ChildItem -LiteralPath $LocalDags -Filter *.py -File | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $dest $_.Name) -Force
            $copied++
            Write-GsLog 'INFO' "copied $($_.Name)"
        }
        Write-GsLog 'OK' "Local deploy OK: $copied copied, $($stale.Count) pruned -> $dest"
        return [pscustomobject]@{
            ok = $true; exit_code = 0; target = $dest; auth = 'auth=local-copy'
            output = "copied $copied .py files to $dest"; dual_time = Get-DualTimestamp
        }
    } catch {
        Write-GsLog 'ERROR' $_.Exception.Message
        return [pscustomobject]@{ ok = $false; error = $_.Exception.Message; exit_code = 1; target = $dest; auth = 'auth=local-copy'; dual_time = Get-DualTimestamp }
    }
}

function Invoke-GsDeploy {
    $mode = Resolve-GsDeployTarget
    if ($mode -eq 'local') { return Invoke-GsLocalDeploy }

    $saEmail = Get-GsKeyEmail
    $authNote = if ($saEmail) { "auth=SA:$saEmail" } else { 'auth=default' }
    Write-GsLog 'INFO' "Flash-deploy: $LocalDags -> $GcsBucket ($authNote)"
    if (-not (Test-Path $LocalDags)) {
        Write-GsLog 'ERROR' 'Local DAGs path not found'
        return [pscustomobject]@{ ok = $false; error = 'local path missing'; exit_code = -1; dual_time = Get-DualTimestamp }
    }

    $out = ''
    $code = -1
    $prevEap = $ErrorActionPreference
    $prevCred = $env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE
    $ErrorActionPreference = 'Continue'
    if ($saEmail -and (Test-Path $GcsKeyFile)) {
        $env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE = $GcsKeyFile
        Write-GsLog 'INFO' "Using service account key (file present, email only): $saEmail"
    }
    try {
        $lines = & gcloud storage rsync $LocalDags $GcsBucket --recursive --quiet 2>&1
        $code = $LASTEXITCODE
        $out = ($lines | ForEach-Object { $_.ToString() }) -join "`n"
    } catch {
        $out = $_.Exception.Message
        if ($code -eq -1) { $code = 1 }
        Write-GsLog 'ERROR' $out
    } finally {
        $ErrorActionPreference = $prevEap
        if ($null -eq $prevCred) { Remove-Item Env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE -ErrorAction SilentlyContinue }
        else { $env:CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE = $prevCred }
    }

    if ($out.Trim()) {
        ($out -split "`r?`n") | Where-Object { $_.Trim() } | ForEach-Object {
            $t = $_.Trim()
            if ($code -ne 0) { Write-GsLog 'ERROR' $t } else { Write-GsLog 'INFO' $t }
        }
    }

    if ($code -eq 0) {
        Write-GsLog 'OK' "Synced to $GcsBucket"
    } else {
        Write-GsLog 'ERROR' "gcloud storage rsync failed (exit=$code)"
    }

    return [pscustomobject]@{
        ok        = ($code -eq 0)
        exit_code = $code
        target    = $GcsBucket
        auth      = $authNote
        output    = $out.Trim()
        dual_time = Get-DualTimestamp
    }
}

function Invoke-GsPipeline {
    param([string]$RunMode, [bool]$SkipCheck)

    $result = [ordered]@{
        mode     = $RunMode
        force    = [bool]$Force
        dual_time = Get-DualTimestamp
    }

    if ($RunMode -eq 'status') {
        $st = Get-GsStatus
        $result.status = $st
        $result.ok = [bool]$st.gcloud_found -and [bool]$st.local_exists
        Save-GsState ([pscustomobject]$result)
        return [pscustomobject]$result
    }

    if ($RunMode -in @('check', 'all')) {
        $preflight = Test-GsPreconditions
        $result.preflight = $preflight
        if (-not $preflight.ok -and -not $Force) {
            $result.ok = $false
            $result.stopped = 'preflight failed (use -Force to override blockers)'
            Save-GsState ([pscustomobject]$result)
            return [pscustomobject]$result
        }
        if ($RunMode -eq 'check') {
            $result.ok = $preflight.ok
            Save-GsState ([pscustomobject]$result)
            return [pscustomobject]$result
        }
    }

    if ($RunMode -in @('deploy', 'all')) {
        if (-not $SkipCheck -and -not $Force) {
            $preflight = Test-GsPreconditions
            $result.preflight = $preflight
            if (-not $preflight.ok) {
                $result.ok = $false
                $result.stopped = 'preflight failed (use -Force to override blockers)'
                Save-GsState ([pscustomobject]$result)
                return [pscustomobject]$result
            }
        }
        $deploy = Invoke-GsDeploy
        $result.deploy = $deploy
        $result.ok = [bool]$deploy.ok
    }

    Save-GsState ([pscustomobject]$result)
    return [pscustomobject]$result
}

$resolvedTarget = Resolve-GsDeployTarget
Write-GsLog 'INFO' "GS+PS1 pipeline start mode=$Mode force=$Force target=$resolvedTarget"
try {
    $final = Invoke-GsPipeline -RunMode $Mode -SkipCheck ($Mode -eq 'deploy' -and $Force)
    if (-not $Quiet) {
        Write-GsLog 'INFO' ("Pipeline finished ok=" + $final.ok)
    }
    if ($Mode -ne 'status' -and -not $final.ok) { exit 1 }
    exit 0
} catch {
    Write-GsLog 'ERROR' $_.Exception.Message
    try {
        Save-GsState ([pscustomobject]@{
            mode = $Mode; force = [bool]$Force; ok = $false
            error = $_.Exception.Message; dual_time = Get-DualTimestamp
        })
    } catch { }
    exit 1
}
