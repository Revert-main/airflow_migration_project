# Run as Administrator. SMB hardening for THIS-PC (conservative, measured baseline 2026-11-09).
# Safe defaults: keep PublicShare and SS as managed shares; remove broad/sensitive shares that expose profiles/drives.
# Does NOT delete admin/special shares (ADMIN$, C$, IPC$, etc.) and does NOT change SMB signing/encryption/firewall
# by default because those can break legacy clients/domain behavior — optional sections are commented with warnings.
$ErrorActionPreference = 'Continue'
$principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$r = [ordered]@{ time=(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz'); host=$env:COMPUTERNAME; user=$env:USERNAME; isAdmin=$isAdmin; actions=@(); warnings=@(); errors=@() }
function Act($m){ $script:r.actions += $m; Write-Host "[OK] $m" -ForegroundColor Green }
function Warn($m){ $script:r.warnings += $m; Write-Host "[WARN] $m" -ForegroundColor Yellow }
function Err($m){ $script:r.errors += $m; Write-Host "[ERR] $m" -ForegroundColor Red }

if (-not $isAdmin) {
  Err 'NOT ELEVATED. Right-click harden_smb_admin_elevated.cmd (or this script) and run as Administrator.'
  $r | ConvertTo-Json -Depth 6
  exit 2
}

# 0) Baseline
try { $r.before = @{ shares=@(Get-SmbShare | Select Name,Path,Special,CurrentUsers); server=(Get-SmbServerConfiguration | Select EnableSMB1Protocol,EnableSMB2Protocol,EncryptData,RequireSecuritySignature,EnableInsecureGuestLogons,AutoShareServer,AutoShareWorkstation) } } catch { Warn "baseline read: $($_.Exception.Message)" }

# 1) Dedicated public share
$pub='E:\PublicShare'
try {
  New-Item -ItemType Directory -Path $pub -Force | Out-Null
  $rm = Join-Path $pub 'README-PUBLIC.txt'
  if (!(Test-Path $rm)) { "Public share on $env:COMPUTERNAME. Do not store secrets, credentials, personal data, or project source." | Set-Content -Path $rm -Encoding UTF8 }
  $ic = Get-Acl $pub
  # ensure directory is usable; do not strip existing admin ACLs
  if (!(Get-SmbShare -Name PublicShare -EA SilentlyContinue)) {
    New-SmbShare -Name PublicShare -Path $pub -Description 'Managed public share (no secrets)' -ChangeAccess Everyone | Out-Null
    Act 'created PublicShare -> E:\PublicShare (Everyone: Change)'
  } else {
    Grant-SmbShareAccess -Name PublicShare -AccountName Everyone -AccessRight Change -Force | Out-Null
    Act 'ensured PublicShare Everyone: Change'
  }
} catch { Err "PublicShare: $($_.Exception.Message)" }

# 2) SS as managed public share (Change, not Full)
try {
  if (Get-SmbShare -Name SS -EA SilentlyContinue) {
    Grant-SmbShareAccess -Name SS -AccountName Everyone -AccessRight Change -Force | Out-Null
    Act 'ensured SS Everyone: Change (managed; review contents for secrets)'
  } else { Act 'skip SS (not present)' }
} catch { Err "SS: $($_.Exception.Message)" }

# 3) Remove broad/sensitive non-special shares. Users may have active connections; removal is safer than Everyone access.
$remove = @('User','ADMIN_User','D','E','extensions','Users')
foreach ($n in $remove) {
  try {
    $s = Get-SmbShare -Name $n -EA SilentlyContinue
    if ($s) {
      if ($s.CurrentUsers -gt 0) { Warn "removing ${n} ($($s.Path)) while CurrentUsers=$($s.CurrentUsers) — active clients may be disrupted" }
      Remove-SmbShare -Name $n -Force -ErrorAction Stop
      Act "removed share ${n} ($($s.Path))"
    } else { Act "skip ${n} (not present)" }
  } catch { Err "remove ${n}: $($_.Exception.Message)" }
}

# 4) OPTIONAL (commented): stronger server hardening. REVIEW before enabling — may break old clients/apps/printers.
# try { Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force; Act 'SMB1 server protocol disabled' } catch { Err $_ }
# try { Set-SmbServerConfiguration -RequireSecuritySignature $true -Force; Warn 'SMB signing required (may break legacy/guest clients)' } catch { Err $_ }
# try { Set-SmbServerConfiguration -EncryptData $true -Force; Warn 'SMB encryption required (SMB3 clients only; may affect compatibility)' } catch { Err $_ }
# try { Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol -NoRestart; Warn 'SMB1 Windows feature disable requested (may require restart)' } catch { Warn $_ }
# Firewall scope (recommended manually): restrict File and Printer Sharing to LocalSubnet/Private profile only via WF.msc or Set-NetFirewallRule.

# 5) Verify
try {
  $r.after = @{ shares=@(Get-SmbShare | Select Name,Path,Special,CurrentUsers,Description | Sort Name); server=(Get-SmbServerConfiguration | Select EnableSMB1Protocol,EnableSMB2Protocol,EncryptData,RequireSecuritySignature,EnableInsecureGuestLogons,AutoShareServer,AutoShareWorkstation) }
  $focus=@('PublicShare','SS','Users','User','ADMIN_User','D','E','extensions')
  $r.focusAccess=@()
  foreach($n in $focus){ $s=Get-SmbShare -Name $n -EA SilentlyContinue; if($s){ $r.focusAccess += [pscustomobject]@{Share=$n; Path=$s.Path; Access=@(Get-SmbShareAccess -Name $n | Select AccountName,AccessControlType,AccessRight)} } else { $r.focusAccess += [pscustomobject]@{Share=$n; Path=$null; Access=@('removed/not present')} } }
  $json = $r | ConvertTo-Json -Depth 7
  $out = Join-Path $env:TEMP 'smb_harden_result.json'
  $json | Set-Content -Path $out -Encoding UTF8
  Act "wrote result JSON: $out"
  $json
} catch { Err "verify: $($_.Exception.Message)"; $r | ConvertTo-Json -Depth 6 }
