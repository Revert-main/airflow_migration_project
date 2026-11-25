# Give the Windows host the memory this guest does not need.
#
# Measured 2026-11-10: Windows had 0.85 GB free of 15.8 while this guest held
# 6.1 GB and WSL held 2.0 GB. The PowerShell schedule on the host declares
# 1.5 GB free as the floor below which its celery worker starts losing tasks,
# so the host was below the floor it needs -- and the Airflow DAGs went red
# for a reason no retry could move.
#
# The guest's own working set is about 4.1 GB, so 5 GB gives it its cache and
# gives the host 1.15 GB back. That is the whole trade, and it is the same
# arithmetic the .wslconfig note on this host already made for WSL.
#
# Why a script and not an edit: VMware rewrites the .vmx when the VM powers
# off, so a change made while the VM runs is usually reverted. This script
# applies the change when the VM is off and does nothing while it is on, and
# a scheduled task runs it every half hour so the change lands on its own at
# the next shutdown.
$vmx = "C:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx"
$lock = "C:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx.lck"
$want = "5120"

if (-not (Test-Path $vmx)) { Write-Output "no vmx at $vmx"; exit 0 }
if (Test-Path $lock) { Write-Output "vm is running - nothing to do"; exit 0 }

$text = [IO.File]::ReadAllText($vmx)
if ($text -match 'memsize\s*=\s*"5120"') { Write-Output "already 5120"; exit 0 }

Copy-Item $vmx ("$vmx.bak-" + (Get-Date -Format yyyyMMdd-HHmmss)) -ErrorAction SilentlyContinue
$new = [regex]::Replace($text, 'memsize\s*=\s*"\d+"', ('memsize = "' + $want + '"'))
[IO.File]::WriteAllText($vmx, $new)
Write-Output ("memsize set to " + $want + " MB")
