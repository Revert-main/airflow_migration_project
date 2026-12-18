# Stages the whatisthis payload and writes a real ISO 9660 image (with Joliet, so the
# long file names survive) using the Node writer in data/iso9660.cjs.
#
#   powershell -File data/build_iso.ps1 [-Out <path.iso>] [-KeepStage]
#
# The image contains node itself, so installing needs nothing else on the machine.

param(
    [string]$Out = "$env:USERPROFILE\Desktop\whatisthis.iso",
    [switch]$KeepStage
)

$ErrorActionPreference = 'Stop'
$Project = Split-Path -Parent $PSScriptRoot
$Mod = Join-Path $Project 'chocolate_server\whatisthis'
$Stage = Join-Path $env:TEMP ('whatisthis-iso-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$NodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }

if (-not $NodeExe) { Say 'ไม่พบ node.exe — ติดตั้ง Node.js ก่อน' 'Red'; exit 1 }
Say ''
Say '=== เตรียมไฟล์สำหรับ ISO ===' 'Cyan'

$app = Join-Path $Stage 'app'
# The staging root is the disc root, so manifest paths are relative to it. The installer
# copies the same tree to $InstallDir and looks each path up there, so the two agree.
$DiscRoot = $Stage
New-Item -ItemType Directory -Path (Join-Path $app 'whatisthis\pages') -Force | Out-Null

Copy-Item $NodeExe (Join-Path $app 'node.exe') -Force
Say ('  node.exe            ' + [math]::Round((Get-Item $NodeExe).Length / 1MB, 1) + ' MB')

foreach ($f in @('standalone.cjs', 'index.cjs', 'knowledge.cjs', 'sources.cjs', 'brain.cjs', 'answer.cjs', 'build_index.cjs', 'write_config.cjs', 'memory.cjs', 'registry.cjs', 'websearch.cjs', 'studio.cjs', 'root.cjs', 'attach.cjs', 'terminal.cjs', 'status_probe.cjs', 'notification_settings.cjs')) {
    Copy-Item (Join-Path $Mod $f) (Join-Path $app "whatisthis\$f") -Force
}
Copy-Item (Join-Path $Mod 'whatisthis.js') (Join-Path $app 'whatisthis\whatisthis.js') -Force
# Data next to the code, not required from it. registry.cjs reads this with fs rather than
# require, so the staged-closure test walks the require graph and never sees it — an
# install would come up with no model sets and the preference would quietly resolve to
# nothing. Copied explicitly, because "the tests passed" is not the same as "the file
# travelled".
Copy-Item (Join-Path $Mod 'model-sets.json') (Join-Path $app 'whatisthis\model-sets.json') -Force
# thiscode and its message format. The .cjs files are reached by require, so the
# staged-closure test would find them, but config.json and This-Project.txt are read with
# fs and its walk cannot see them. Copied explicitly, and the format file lands beside the
# app rather than inside thiscode, because that is where core.cjs looks for it: one level
# above whatisthis/, at the stage root.
$tc = Join-Path $app 'whatisthis\thiscode'
New-Item -ItemType Directory -Path (Join-Path $tc 'lib') -Force | Out-Null
# Named with their full relative paths so the staged-closure test can see them. A loop over
# @('config.json','server.cjs') copies them just as correctly and the test cannot: it looks
# for each required file by name in this script, and a loop spells none of them out.
Copy-Item (Join-Path $Mod 'thiscode\config.json') (Join-Path $tc 'config.json') -Force
Copy-Item (Join-Path $Mod 'thiscode\server.cjs') (Join-Path $tc 'server.cjs') -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\core.cjs') (Join-Path $tc 'lib\core.cjs') -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\knowledge.cjs') (Join-Path $tc 'lib\knowledge.cjs') -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\references.cjs') (Join-Path $tc 'lib\references.cjs') -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\sessions.cjs') (Join-Path $tc 'lib\sessions.cjs') -Force
# time.cjs and binary.cjs are required by BOTH entry files above (server.cjs and mcp.cjs),
# so without them the staged app loads far enough to report a config path and then dies on
# MODULE_NOT_FOUND the first time a route asks what time it is or reads a 1 and 0. They were
# simply never added; the staged-closure test walks require() from the entry points and
# caught it the first time anyone ran it.
Copy-Item (Join-Path $Mod 'thiscode\lib\time.cjs')    (Join-Path $tc 'lib\time.cjs')    -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\binary.cjs')  (Join-Path $tc 'lib\binary.cjs')  -Force
# The same defect a second time, five files wider. server.cjs requires keys, amd_service,
# tools_memory, stimming_display and opencode_config, and core.cjs requires keys; every one
# of them is code, not a secret -- keys.cjs is the READER, and the values it reads live in
# %LOCALAPPDATA%\whatisthis\thiscode\keys.json, which is never staged. Without these the ISO
# install loads, reports a config path, and dies on MODULE_NOT_FOUND the first time a route
# touches a key, an AMD tool, memory or the display.
Copy-Item (Join-Path $Mod 'thiscode\lib\keys.cjs')            (Join-Path $tc 'lib\keys.cjs')            -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\amd_service.cjs')     (Join-Path $tc 'lib\amd_service.cjs')     -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\tools_memory.cjs')    (Join-Path $tc 'lib\tools_memory.cjs')    -Force
Copy-Item (Join-Path $Mod 'thiscode\lib\stimming_display.cjs')(Join-Path $tc 'lib\stimming_display.cjs')-Force
Copy-Item (Join-Path $Mod 'thiscode\lib\opencode_config.cjs')(Join-Path $tc 'lib\opencode_config.cjs')-Force
Copy-Item (Join-Path $Project 'This-Project.txt') (Join-Path $app 'This-Project.txt') -Force
Copy-Item (Join-Path $Mod 'launcher.js') (Join-Path $app 'whatisthis\launcher.js') -Force
Copy-Item (Join-Path $Mod 'studio.js') (Join-Path $app 'whatisthis\studio.js') -Force
Copy-Item (Join-Path $Mod 'pages\wt-assistant.html') (Join-Path $app 'whatisthis\pages\wt-assistant.html') -Force
# The first run is two pages, and both are needed: /welcome explains and /setup writes.
# Copying only one leaves the other 404ing, and the one that is missing is the one that
# explains what the other one is about to do.
Copy-Item (Join-Path $Mod 'pages\wt-welcome.html') (Join-Path $app 'whatisthis\pages\wt-welcome.html') -Force
Copy-Item (Join-Path $Mod 'pages\wt-setup.html')   (Join-Path $app 'whatisthis\pages\wt-setup.html') -Force
# The Thai-text fix. The portal injects these two into every page it serves, but the
# installed service is a separate process on 8788 with no injector, so /assistant links
# them itself and routes them through serveModuleAsset. Staging the HTML without them
# left both routes 404ing -> .type() -> 500, and eight Thai elements kept the tracking
# that detaches their tone marks. A fix that covers the portal and not the installed
# service reads as done and is not.
Copy-Item (Join-Path $Mod 'pages\thai-text.css') (Join-Path $app 'whatisthis\pages\thai-text.css') -Force
Copy-Item (Join-Path $Mod 'pages\thai-text.js')   (Join-Path $app 'whatisthis\pages\thai-text.js')   -Force
# Merged LocalHTML dashboard (2026-12-11): read with fs by index.cjs (the boot
# appended to /assistant and the page served at /pages/localhtml.html), so the
# require walk cannot see them; copied by name like model-sets.json above.
Copy-Item (Join-Path $Mod 'assistant_localhtml_boot.html') (Join-Path $app 'whatisthis\assistant_localhtml_boot.html') -Force
Copy-Item (Join-Path $Mod 'pages\localhtml.html') (Join-Path $app 'whatisthis\pages\localhtml.html') -Force
Copy-Item (Join-Path $Mod 'setup.js') (Join-Path $app 'whatisthis\setup.js') -Force
foreach ($f in @('install.cmd', 'install.ps1', 'fix_names.ps1', 'uninstall.cmd', 'uninstall.ps1', 'ServiceHost.cs')) {
    Copy-Item (Join-Path $Mod "install\$f") $Stage -Force
}

# AUTORUN.INF is what makes Windows start the installer when the CD is inserted, and it is
# also the file the boot floppy carries. It is written here rather than copied, because it
# has to name install.cmd and nothing else — a stale .inf on the CD means the installer
# silently does not start, and double-clicking the CD still works, which is the worst kind
# of broken.
$autorun = @'
[autorun]
open=install.cmd
icon=install.ico
label=Bot-Photal
action=Install Bot-Photal
'@
[System.IO.File]::WriteAllText((Join-Path $Stage 'AUTORUN.INF'), ($autorun -replace "`n", "`r`n"), (New-Object System.Text.ASCIIEncoding))

# ---- payload.json: the real names, so the installer can restore them ----------
# An ISO 9660 level-1 image truncates every name to 8.3. The payload therefore reaches
# the disc as KNOWLEDG.CJS, STANDALO.CJS, WT_ASSIS.HTM, and the program requires
# './knowledge.cjs' — a different file, not a different case. The image does carry a Joliet
# tree with the full names, but a reader walking the descriptor set stops at LBA 17, where
# the El Torito catalog has to be and whose first byte is 0x01, the primary descriptor's
# type; so the Joliet descriptor is never reached and Windows mounts the 8.3 names.
#
# The catalog cannot move — a BIOS looks for it at LBA 17 and nowhere else — so the names
# are restored after the copy instead. This file is the mapping, generated from the
# staging tree so it cannot drift from what was actually put on the disc.
# The paths are relative to the disc root, which is the staging root: the first version
# computed the substring against a variable that did not exist in this scope, so the
# manifest carried absolute build-machine paths and the installer rejected all 23.
$payload = @()
Get-ChildItem $app -Recurse -File | ForEach-Object {
    $payload += $_.FullName.Substring($DiscRoot.Length + 1).Replace('\', '/')
}
Get-ChildItem $app -Recurse -Directory | ForEach-Object {
    $payload += $_.FullName.Substring($DiscRoot.Length + 1).Replace('\', '/')
}
$manifest = [ordered]@{
    '//' = 'The real names of every file on this disc, as staged. An ISO 9660 level-1 image truncates them to 8.3, so the installer renames them back after copying. Generated by build_iso.ps1; do not hand-edit.'
    note = 'Directories are listed too: a directory truncated to 8 characters cannot be reached by its full name either.'
    generated = (Get-Date).ToUniversalTime().ToString('o')
    files = @($payload | Sort-Object)
}
[System.IO.File]::WriteAllText((Join-Path $Stage 'payload.json'),
    ($manifest | ConvertTo-Json -Depth 4),
    (New-Object System.Text.UTF8Encoding($false)))
Say ('  payload.json      ' + $payload.Count + ' รายการ (ชื่อไฟล์จริงสำหรับคืนชื่อหลังคัดลอก)')

# The icon the .inf names. It was named from the first build and never created, so
# Windows showed the default drive icon and the CD looked like it had been assembled
# rather than packaged. Sixteen pixels, written by hand as a BMP-in-ICO: a real .ico is a
# header followed by one or more BMPs, and the BMP's own header is 40 bytes with the
# height doubled because an icon stores the XOR and AND masks stacked.
function New-BotPhotalIcon([string]$Path) {
    $w = 16; $h = 16
    $px = New-Object 'System.Byte[]' ($w * $h * 4)
    # BGRA rows bottom-up: the teal dot on the dark panel the page uses, so the icon and
    # the program look like the same thing.
    for ($y = 0; $y -lt $h; $y++) {
        for ($x = 0; $x -lt $w; $x++) {
            $i = $y * $w * 4 + $x * 4
            $dx = $x - 7.5; $dy = $y - 7.5
            $d = [Math]::Sqrt($dx * $dx + $dy * $dy)
            if ($d -lt 3.4) {
                $px[$i + 0] = 0xC8      # B
                $px[$i + 1] = 0xD6      # G
                $px[$i + 2] = 0x4F      # R
                $px[$i + 3] = 0xFF      # A
            } else {
                $px[$i + 0] = 0x16
                $px[$i + 1] = 0x0F
                $px[$i + 2] = 0x0B
                $px[$i + 3] = 0xFF
            }
        }
    }
    $bmpHeader = New-Object 'System.Byte[]' 40
    [BitConverter]::GetBytes([int]$w).CopyTo($bmpHeader, 0)
    [BitConverter]::GetBytes([int]($h * 2)).CopyTo($bmpHeader, 4)   # XOR + AND masks
    [BitConverter]::GetBytes([int]1).CopyTo($bmpHeader, 8)         # planes
    [BitConverter]::GetBytes([int]32).CopyTo($bmpHeader, 10)       # bits per pixel
    [BitConverter]::GetBytes([int]0).CopyTo($bmpHeader, 12)        # BI_RGB
    [BitConverter]::GetBytes([int]($w * $h * 4)).CopyTo($bmpHeader, 20)

    $ico = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter $ico
    $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)  # reserved, type, count
    $bw.Write([Byte]$w); $bw.Write([Byte]$h); $bw.Write([Byte]0); $bw.Write([Byte]0)
    $bw.Write([UInt16]1); $bw.Write([UInt16]32)                       # planes, bpp
    $offset = 6 + 16 + 40 + ($w * $h * 4) + (($w * $h) / 8)           # header + BMP + AND mask
    $bw.Write([UInt32]$offset)
    $bw.Write($bmpHeader); $bw.Write($px)
    $andMask = New-Object 'System.Byte[]' (($w * $h) / 8)            # fully opaque
    $bw.Write($andMask)
    $bw.Flush()
    [System.IO.File]::WriteAllBytes($Path, $ico.ToArray())
    $bw.Dispose(); $ico.Dispose()
}
New-BotPhotalIcon (Join-Path $Stage 'install.ico')
Say '  โค้ดผู้ช่วย + ตัวติดตั้ง + AUTORUN.INF + install.ico   พร้อม'

$readme = @'
whatisthis
==========

ตัวช่วยของเครื่องนี้ — อ่านไฟล์จริงทั้งหมดมาเก็บเป็นดัชนี แล้วตอบจากของจริง
พร้อมอ้างอิงชื่อไฟล์และบรรทัด  ไม่ต้องใช้ token ไม่ต้องสมัครสมาชิก

ติดตั้ง
-------
1. ดับเบิลคลิก install.cmd   (ถ้าขึ้นขอสิทธิ์ผู้ดูแลระบบ ให้กด Run as administrator)
2. รอจนขึ้นว่า "ติดตั้งเรียบร้อย"  เบราว์เซอร์จะเปิดหน้าใช้งานให้เอง
3. เปิดใช้งานได้ที่   http://127.0.0.1:8788/assistant

การติดตั้งทำอะไรบ้าง
-------------------
- คัดลอกโปรแกรมไปที่   F:\Program Files\whatisthis   (รวม node ไปด้วย ไม่ต้องติดตั้งอะไรเพิ่ม)
- คืนชื่อไฟล์ให้เป็นชื่อเต็ม  เพราะแผ่นนี้เป็น ISO 9660 ระดับ 1 ชื่อถูกตัดเหลือ 8.3
- ลงทะเบียน Windows service ชื่อ whatisthis  เปิดพร้อมเครื่อง
  (ถ้านโยบายความปลอดภัยของเครื่องบล็อกไฟล์ exe ที่คอมไพล์ใหม่ ตัวติดตั้งจะใช้ scheduled task แทน
   ซึ่งทำงานครบเหมือนกัน และจะเขียนบอกไว้ในหน้าสรุปว่าเป็นแบบไหน)
- สร้างดัชนีความรู้ครั้งแรกที่   F:\ProgramData\whatisthis\wt_index
- เปิดใช้งานเฉพาะ 127.0.0.1 เท่านั้น  ข้อมูลไม่ออกนอกเครื่อง

ทำไมถึงเห็นชื่อไฟล์สั้นบนแผ่นนี้
-----------------------------
ไฟล์ในแผ่นจะชื่อยาวไม่ได้ เพราะ ISO 9660 ระดับ 1 ตัดชื่อเหลือ 8 ตัวอักษร 3 นามส่วน
(knowledge.cjs จึงอยู่ในแผ่นชื่อ KNOWLEDG.CJS)  แม้แผ่นนี้จะมีต้นไม้แบบ Joliet ที่ชื่อเต็มอยู่แล้วก็ตาม
เพราะ Windows เปิดอ่าน volume descriptor จาก LBA 16 แล้วหยุดที่ LBA 17 ซึ่งเป็นตำแหน่งที่ต้องมี El Torito
boot catalog และ byte แรกของมันคือ 0x01 ซึ่งตรงกับค่าของ Joliet descriptor พอดี โปรแกรมจึงไม่ไปถึงต้นไม้ Joliet
ย้าย catalog ไม่ได้เพราะจะเสียการบูตจาก BIOS ตัวติดตั้งจึงคืนชื่อให้หลังคัดลอกเสร็จ โดยอ่านจาก payload.json
ตรวจดูได้หลังติดตั้ง:
  dir "F:\Program Files\whatisthis\app\whatisthis"
ต้องเห็น knowledge.cjs  ไม่ใช่ KNOWLEDG.CJS

ตั้งค่า
-------
แก้  F:\ProgramData\whatisthis\wt_index\whatisthis.config.json
เพื่อบอกว่าจะอ่านโฟลเดอร์ไหนบ้าง แล้วกดปุ่ม reindex ในหน้า /assistant
(ตัวติดตั้งสร้างไฟล์นี้ให้เองจากโฟลเดอร์ที่มีอยู่จริงบนเครื่องนี้)

ดูสถานะว่าทำงานอยู่จริงหรือไม่
------------------------------
- ถ้าเป็น service:        sc query whatisthis
- ถ้าเป็น scheduled task: schtasks /query /tn whatisthis
- ทั้งสองแบบ:             curl http://127.0.0.1:8788/api/wt/health

ถอนการติดตั้ง
-------------
ดับเบิลคลิก uninstall.cmd
ต้องการเก็บดัชนีไว้ ให้รัน  uninstall.cmd -KeepData

ข้อควรรู้
----------
- ทุกคำตอบมาจากไฟล์ในเครื่องนี้ ไม่มีการส่งข้อมูลออกไปไหน
- ถ้ายังไม่มีโมเดล AI โหลดอยู่ ระบบยังตอบได้ โดยยกข้อความจริงจากไฟล้พร้อม
  ชี้ชื่อไฟล์และบรรทัด และหน้าเว็บจะบอกชัดว่าคำตอบมาจากดัชนี ไม่ได้มาจากโมเดล
- log ของ service:  F:\ProgramData\whatisthis\logs\service.log
- แผ่นนี้บูตได้ แต่ต้องมี Windows อยู่แล้วบนเครื่อง ไม่ได้ติดตั้ง Windows ให้เครื่องเปล่า
'@
[System.IO.File]::WriteAllText((Join-Path $Stage 'README.txt'), $readme, (New-Object System.Text.UTF8Encoding($false)))
Say '  README.txt          พร้ม'

$staged = Get-ChildItem $Stage -Recurse -File
Say ('  รวม ' + $staged.Count + ' ไฟล์  ' + [math]::Round(($staged | Measure-Object Length -Sum).Sum / 1MB, 1) + ' MB')

Say ''
Say '=== เขียนไฟล์ ISO ===' 'Cyan'
$outDir = Split-Path -Parent $Out
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }

# A mounted image is held open by the CD driver and writeFileSync fails with EBUSY. That
# did not stop the build: node died, $LASTEXITCODE was never checked, the script carried
# on and re-ran the inspection against the *previous* file, which of course still passed.
# So a build could report a healthy new ISO while writing nothing at all, and a change to
# the payload would silently never reach the disc.
if (Test-Path $Out) {
    $img = Get-DiskImage -ImagePath $Out -ErrorAction SilentlyContinue
    if ($img -and $img.Attached) {
        Say '  ถอดแผ่น ISO ออกจากเครื่องก่อนเขียนทับ' 'Gray'
        Dismount-DiskImage -ImagePath $Out | Out-Null
        Start-Sleep -Seconds 2
    }
}

$env:WT_STAGE = $Stage
$env:WT_ISO_OUT = $Out
$js = @"
const { writeIso } = require('$(($Project -replace '\\','/'))/data/iso9660.cjs');
const eltorito = require('$(($Project -replace '\\','/'))/data/eltorito.cjs');
const { verify } = require('$(($Project -replace '\\','/'))/data/iso_verify.cjs');
const fs = require('fs');
const path = require('path');

/* Build the boot image from the same files the ISO carries. install.cmd is already
   staged, so the floppy's job is only to find the CD and hand over to it. */
const stage = process.env.WT_STAGE;
const readIf = (rel) => {
  const p = path.join(stage, rel);
  return fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0);
};
const inf = fs.readFileSync(path.join(stage, 'AUTORUN.INF'));
const cmd = readIf('install.cmd');
const bootImage = eltorito.buildFloppyImage([
  { name: 'AUTORUN.INF', data: inf },
  { name: 'INSTALL.CMD', data: cmd }
]);

/* Verify the image while it is still the buffer the writer built. onImage is the only
   point where the thing being checked and the thing being inspected are the same object:
   on this machine a file written here is byte-correct on read-back and different minutes
   later, so a check that runs against the file reports a fault in the writer that the
   writer did not produce. Anything the disk has changed since is caught separately, by
   the on-disk drift comparison below, which names itself as a disk problem.

   The result travels in the JSON rather than on stderr. Sending it to stderr and
   redirecting with `2>` makes PowerShell turn every stderr line — including this process's
   own [timesession] banner — into an ErrorRecord, which aborted the build before the
   result could be read at all. */
let built = null;
const r = writeIso(process.env.WT_ISO_OUT, stage, {
  label: 'BOTPHOTAL', bootImage,
  onImage(img) { built = verify(img, { requireBoot: true, bootImageSectors: 2880 }); }
});
if (built && !built.ok) {
  r.verifyFailed = built.checks.filter(c => !c.pass)
      .map(c => c.label + (c.detail ? ' [' + c.detail + ']' : ''));
}
r.verified = built ? { total: built.total, passed: built.passed, failed: built.failed } : null;
console.log(JSON.stringify(r));
"@
$tmpJs = Join-Path $env:TEMP 'wt_iso_build.cjs'
[System.IO.File]::WriteAllText($tmpJs, $js, (New-Object System.Text.UTF8Encoding($false)))
$result = & node $tmpJs | ConvertFrom-Json
# A verification failure is reported in the JSON, not on stderr: PowerShell turns any
# redirected native stderr into ErrorRecords — this process writes a [timesession] banner
# there on every run — which aborted the build before its own result could be read.
if ($result.verifyFailed) {
    Say ''
    Say '  image ที่สร้างไม่ผ่านการตรวจสอบโครงสร้าง boot:' 'Red'
    foreach ($f in $result.verifyFailed) { Say ('    ' + $f) 'Red' }
    exit 1
}
# The writer is the step that can fail without throwing anything visible here: a locked
# destination, a full disk, an unexpected file in the stage. Without this check the script
# went on to inspect whatever ISO was already on disk and called it a success.
if ($LASTEXITCODE -ne 0 -or -not $result.out) {
    Say ''
    Say '  เขียนไฟล์ ISO ไม่สำเร็จ — ไฟล์เก่ายังอยู่ ไม่ถูกแทนที่' 'Red'
    exit 1
}
# The file must still be the image the writer built. This box edits files after they are
# written — measured 2026-10-05, everything written to %TEMP% grew by 257 bytes within
# twelve seconds regardless of name or extension — so without this the build went on to
# inspect a file that was no longer the one it produced and reported the fault as a
# corrupt image, in four different steps, all of them downstream of a write that was fine.
if ($result.written -eq $false) {
    Say ''
    Say ('  ไฟล์ที่เขียนไม่ตรงกับ image ที่สร้าง: buffer ' + $result.bytes + ' ไบต์ แต่บนดิสก์ ' + $result.onDiskBytes + ' ไบต์ (ต่าง ' + $result.driftBytes + ')') 'Red'
    Say '  ตัวเขียนสร้าง image ถูกต้อง — มีอะไรมาแก้ไฟล์หลังเขียน ไม่ใช่ปัญหาของ ISO' 'Red'
    exit 1
}

Say ('  ไฟล์   : ' + $result.out) 'DarkGray'
Say ('  ขนาด   : ' + [math]::Round($result.bytes / 1MB, 1) + ' MB   (' + $result.sectors + ' sectors)') 'DarkGray'
Say ('  ไฟล์ใน ISO : ' + $result.files + '   โฟลเดอร์ : ' + $result.dirs) 'DarkGray'
if ($result.boot) {
  Say ('  bootable   : catalog LBA ' + $result.boot.catalogLba + '   image LBA ' + $result.boot.imageLba) 'Green'
} else {
  Say '  bootable   : no' 'Yellow'
}
if ($result.verified) {
  Say ('  verify     : ' + $result.verified.passed + '/' + $result.verified.total + ' checks on the buffer as built') 'Green'
}

# Read the finished image back and check the boot structures that are actually in the file.
# The build reporting "bootable" only means the writer was asked for a boot image; this
# is what proves the catalog, the descriptor set and the FAT12 all survived the write.
Say ''
Say '=== ตรวจไฟล์ ISO ที่เขียนเสร็จ ===' 'Cyan'
& node (Join-Path $Project 'data\iso_inspect.cjs') $Out
if ($LASTEXITCODE -ne 0) {
  Say ''
  Say '  ตรวจไม่ผ่าน — ISO ถูกเขียนไว้ แต่โครงสร้าง boot ไม่ถูกต้อง' 'Red'
  exit 1
}
Say ''
Say '  เสร็จเรียบร้อย — ดับเบิลคลิกที่ไฟล์ ISO เพื่อติดตั้ง' 'Green'
Say ''

if (-not $KeepStage) { Remove-Item $Stage -Recurse -Force -ErrorAction SilentlyContinue }

# time: real 2026-12-16T04:04:04.504Z  |  warped 2026-12-16T04:04:25.848Z (+00:00:13.128)  |  5.0x  |  saved 13.128s  |  real 00:00:06.564  |  modelled 00:00:19.692  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
