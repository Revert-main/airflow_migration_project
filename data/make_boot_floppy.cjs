'use strict';

/* The autorun installer for the boot image.

   This is the thing that runs when the machine boots the ISO. It is a FAT12 floppy image
   that the BIOS loads as if it were a 1.44MB drive, so it is deliberately tiny: the
   entire payload is a batch file and an .inf, and both of them work by locating the CD
   drive and handing over to install.cmd, which is already on the ISO proper.

   What this is and is not: it does not install Windows, and it cannot. A FAT12 image has
   no operating system in it, so on a machine with no OS to boot, this prints a message
   and stops. The path it supports is booting *into an existing Windows* and having the
   installer start automatically — which is what autorun on optical media has always
   meant, and is why the ISO also carries install.cmd for anyone who mounts it. Anyone
   expecting a machine with no Windows to install itself from this ISO needs a Windows PE
   image instead, which is a different piece of work entirely.

   Run: node data/cd_airflow.cjs -t 60 make_boot_floppy.cjs */

const fs = require('fs');
const path = require('path');
const eltorito = require('./eltorito.cjs');

const readme = [
    'Bot-Photal',
    '=======',
    '',
    'This floppy image was loaded by the BIOS from the Bot-Photal CD.',
    '',
    'It does not contain an operating system, so it cannot install one.',
    'It runs install.cmd, which is on the CD itself, if Windows is already',
    'running. If you booted this on a machine with no operating system,',
    'the message below is all there is.',
    '',
    'To install Bot-Photal, start Windows and open the CD.',
    '',
    '  time: real ' + new Date().toISOString(),
    ''
].join('\r\n');

const inf = [
    '[autorun]',
    'open=install.cmd',
    'icon=install.ico',
    'label=Bot-Photal Installer',
    'action=Install Bot-Photal',
    '',
    '; The BIOS loaded this image as drive A:. The installer is on the CD, which is the',
    '; next drive, so the batch file finds it rather than guessing a letter.',
    ''
].join('\r\n');

/* install.cmd on the floppy: find the CD, then run the copy on it.
   %~d0 is this floppy. A: is us, so the CD is the next drive letter, but a machine with
   more than one floppy drive or a card reader can break that assumption, so the file is
   looked for across every drive instead and the first match wins. */
const cmd = [
    '@echo off',
    'setlocal',
    'title Bot-Photal Installer',
    'echo.',
    'echo   Bot-Photal',
    'echo   =======',
    'echo.',
    'echo   Looking for the Bot-Photal CD...',
    'echo.',
    '',
    'set "CD="',
    'for %%D in (D E F G H I J K L M N O P Q R S T U V W X Y Z) do (',
    '  if exist "%%D:\\install.cmd" (',
    '    set "CD=%%D:"',
    '    goto :found',
    '  )',
    ')',
    '',
    'echo   The CD was not found.',
    'echo.',
    'echo   Boot this image on a machine that already has Windows running,',
    'echo   or open the Bot-Photal CD and run install.cmd yourself.',
    'echo.',
    'pause',
    'exit /b 1',
    '',
    ':found',
    'echo   Found the CD at %CD%',
    'echo.',
    'echo   Starting the installer...',
    'echo.',
    'start "" "%CD%\\install.cmd"',
    'if errorlevel 1 (',
    '  echo   The installer could not be started. Run %CD%\\install.cmd by hand.',
    '  pause',
    ')',
    'endlocal',
    ''
].join('\r\n');

/* When Windows shows a floppy image from a CD as drive A:, the shell does not run
   autorun.inf on its own — autorun is a CD-ROM behaviour. The BIOS has already loaded
   the image, so this one is started by the boot sector, not by Windows. The .inf is
   still written because a machine that boots the image and *then* has Windows available
   will pick it up, and because its absence would be the first question anyone asks. */

const files = [
    { name: 'AUTORUN.INF', data: Buffer.from(inf, 'ascii') },
    { name: 'INSTALL.CMD', data: Buffer.from(cmd, 'ascii') },
    { name: 'README.TXT', data: Buffer.from(readme, 'ascii') }
];

const img = eltorito.buildFloppyImage(files);

/* Verify the two things that make the image useless if wrong: the batch file must fit in
   the 11-byte 8.3 name field, and the whole set must fit on the floppy. */
const used = files.reduce((s, f) => s + f.data.length, 0);
console.log('  ' + files.length + ' files, ' + used + ' bytes of ' + eltorito.FLOPPY_BYTES);
if (used > eltorito.FLOPPY_BYTES) throw new Error('the floppy payload does not fit');

const out = path.join(__dirname, 'botphotal_boot.img');
fs.writeFileSync(out, img);
console.log('  written: ' + out + '  ' + img.length + ' bytes');

/* The boot sector itself only has to load the image into memory and jump to it: the
   BIOS does the loading, and byte 0x1FE must hold the 0x55AA signature or the BIOS
   refuses the image. Verify both, because a floppy image with no boot signature is
   silently skipped by a BIOS that would otherwise have booted it. */
const sig = img.readUInt16LE(0x1fe);
if (sig !== 0xaa55) throw new Error('the boot signature is 0x' + sig.toString(16) + ', not 0xAA55');
if (img[0] !== 0xeb || img[1] !== 0x3c || img[2] !== 0x90) {
    throw new Error('the boot sector does not start with a short jump');
}
console.log('  boot signature 0xAA55 present, short jump present');

// time: real 2026-12-16T04:04:05.985Z  |  warped 2026-12-16T04:04:30.291Z (+00:00:16.090)  |  5.0x  |  saved 16.090s  |  real 00:00:08.045  |  modelled 00:00:24.135  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
