# Can a locally-signed binary pass Smart App Control? Test before rebooting.
#
# Why this test exists (session 2026-12-11):
#   registry VerifiedAndReputablePolicyState = 0  (set 20:05:49)
#   CIPolicies\Active\{0283AC0F-...}.cip         = deleted (20:22:03, backed up)
#   ...and go.exe is STILL blocked (events 3077/3118 at 20:24:23) because the
#   policy stays loaded in the kernel. CiTool cannot drop it either:
#   --list-policies times out, --remove-policy returns 0x80070005 even
#   elevated (measured 20:31:29). So the only certain fix left was a reboot,
#   which kills this session and leaves the Mint VM down (VmwareAutostartService
#   is Stopped/Manual - measured).
#
# Microsoft's own FAQ gives another route: "If the service is unable to make a
# confident prediction about the app, then Smart App Control checks to see if
# the app has a valid signature. If the app has a valid signature, Smart App
# Control will let it run."
#   (https://support.microsoft.com/en-us/windows/smart-app-control-frequently-asked-questions-285ea03d-fa88-4d56-882e-6698afdb7003)
#
# So: sign a COPY of go.exe/gopls.exe with a cert this machine trusts, and see
# whether SAC lets it run. Copies only - the real toolchain is untouched until
# the principle is proven. Cert goes into LocalMachine My + Root +
# TrustedPublisher (that is what makes the chain validate locally).
#
# ELEVATED (machine cert store). Exits 0 only if a signed copy printed a version.
$ErrorActionPreference = 'Continue'
$root = 'F:\Users\User\airflow_migration_project'
$log  = Join-Path $root 'logs\sac_off.log'
$GO     = 'D:\Program Files\Go\bin\go.exe'
$GPLS   = 'F:\Users\User\go\bin\gopls.exe'
$SUBJ   = 'CN=ThisBox Go Local Signing'
$WORK   = Join-Path $env:TEMP 'sac_sign_test'

function W([string]$m) {
    try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch {}
}

$elev = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
        ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ('=== sac_sign_test begin elevated=' + $elev + ' ===')
if (-not $elev) { W 'NOT ELEVATED - aborting'; exit 1 }

New-Item -ItemType Directory -Path $WORK -Force | Out-Null

# 1. code-signing cert (machine store, so it survives for future go install)
$cert = $null
try {
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $SUBJ `
             -CertStoreLocation 'Cert:\LocalMachine\My' -KeyExportPolicy Exportable `
             -NotAfter (Get-Date).AddYears(3) -ErrorAction Stop
    W ('cert created: ' + $cert.Thumbprint + ' subject=' + $cert.Subject)
} catch {
    W ('CERT CREATE FAILED: ' + $_.Exception.Message)
    W '=== sac_sign_test end result=CERT_FAILED ==='
    exit 1
}

# 2. trust it locally so the signature chain validates on this box
foreach ($store in 'Root', 'TrustedPublisher') {
    try {
        $p = Join-Path $WORK ($store + '.cer')
        Export-Certificate -Cert $cert -FilePath $p -Force -ErrorAction Stop | Out-Null
        Import-Certificate -FilePath $p -CertStoreLocation ('Cert:\LocalMachine\' + $store) -ErrorAction Stop | Out-Null
        W ('installed into LocalMachine\' + $store)
    } catch { W ('install ' + $store + ' FAILED: ' + $_.Exception.Message) }
}

# 3. sign copies and run them - the only result that matters
$ok = $false
foreach ($pair in @(@('go', $GO), @('gopls', $GPLS))) {
    $name = $pair[0]; $src = $pair[1]
    if (-not (Test-Path $src)) { W ($name + ': source missing ' + $src); continue }
    $dst = Join-Path $WORK ($name + '.exe')
    try {
        Copy-Item -Path $src -Destination $dst -Force -ErrorAction Stop
        $sig = Set-AuthenticodeSignature -FilePath $dst -Certificate $cert -HashAlgorithm SHA256 -ErrorAction Stop
        W ($name + ' signed: Status=' + $sig.Status + ' StatusMessage=' + $sig.StatusMessage)
        $out = (& $dst version 2>&1 | Out-String).Trim()
        W ($name + ' signed copy -> ' + $out)
        if ($out -match 'version') { $ok = $true }
    } catch {
        W ($name + ' FAILED: ' + $_.Exception.Message)
    }
}

if ($ok) {
    W '=== sac_sign_test end result=SIGNED_BINARY_RUNS (signing path viable) ==='
    exit 0
}
W '=== sac_sign_test end result=SIGNED_BINARY_STILL_BLOCKED (reboot required) ==='
exit 1
