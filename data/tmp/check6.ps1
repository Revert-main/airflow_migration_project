# check6.ps1 - test vmrun runScriptInGuest ตรง Mint-2 (ตรงจากระบบที่ server.cjs ใช้)
$ErrorActionPreference = 'SilentlyContinue'

"== Mint-2 vmx exists? =="
"  $(Test-Path 'K:\VMware\Mints\Mint-2\Mint-2.vmx')"
"== vmrun list (running): =="
& 'C:\Program Files\VMware\VMware Workstation\vmrun.exe' -T ws list 2>$null | ForEach-Object { "    $_" }

"== 1. vmrun -T ws runScriptInGuest K:\VMware\Mints\Mint-2 (NO creds) =="
$r1 = & 'C:\Program Files\VMware\VMware Workstation\vmrun.exe' -T ws runScriptInGuest "K:\VMware\Mints\Mint-2\Mint-2.vmx" /bin/bash "echo MINT_TEST_NOCREDS" 2>&1
"  exit=$($LASTEXITCODE)"; "  out=$r1"

"== 2. same WITH creds: -T ws -gu mint -gp Mint1234 =="
$r2 = & 'C:\Program Files\VMware\VMware Workstation\vmrun.exe' -T ws -gu mint -gp Mint1234 runScriptInGuest "K:\VMware\Mints\Mint-2\Mint-2.vmx" /bin/bash "echo MINT_TEST_WITHCREDS; id" 2>&1
"  exit=$($LASTEXITCODE)"; "  out=$r2"

"== 3. checktools on Mint-2 with creds =="
$r3 = & 'C:\Program Files\VMware\VMware Workstation\vmrun.exe' -T ws -gu mint -gp Mint1234 checktools "K:\VMware\Mints\Mint-2\Mint-2.vmx" 2>&1
"  exit=$($LASTEXITCODE)"; "  out=$r3"

# time: real 2026-11-26T11:47:41.521Z  |  warped 2026-11-26T11:47:42.434Z (+00:00:00.738)  |  5.0x  |  saved 0.738s  |  real 00:00:00.369  |  modelled 00:00:01.107  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
