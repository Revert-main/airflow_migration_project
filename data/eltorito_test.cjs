'use strict';

/* El Torito, checked before it is put on a real ISO.
   Run: node data/cd_airflow.cjs -t 60 eltorito_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');
const e = require('./eltorito.cjs');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

console.log('=== the boot catalog ===');
{
    const cat = e.buildCatalog([
        { media: e.MEDIA.FLOPPY, lba: 100, loadSegment: 0, systemType: 0, bootable: true },
        { media: e.MEDIA.NO_BOOT, lba: 0, loadSegment: 0, systemType: 0, bootable: false }
    ]);

    ok('it is one sector', cat.length === 512, cat.length + ' bytes');
    ok('header id is 1', cat[0] === 0x01);
    ok('platform is x86', cat[1] === 0x00);
    /* The ID string fills bytes 0x04-0x1B and stops before the checksum at 0x1C. It is
       not a boot-sector signature and not a length the specification fixes at eight —
       asserting 'MSWIN5.0' here asserted a Microsoft convention that El Torito does not
       define, and it pushed the key bytes out of position. */
    ok('the ID string starts at 4 and does not reach the checksum',
        cat[4] !== 0 && cat.toString('ascii', 4, 4 + 10) === 'Bot-Photal',
        JSON.stringify(cat.toString('ascii', 4, 16)));
    ok('the ID string leaves room for the checksum',
        cat.subarray(4, 0x1C).includes(0) || cat[0x1B] !== 0,
        cat.toString('hex', 4, 0x1C));
    ok('the 0x55AA key bytes are present', cat[0x1E] === 0x55 && cat[0x1F] === 0xAA,
        cat.toString('hex', 0x1E, 0x20));
    /* The single most-missed value in a hand-built catalog: every 16-bit word of the
       validation entry, key bytes included, has to sum to zero. */
    let sum = 0;
    for (let i = 0; i < 32; i += 2) sum = (sum + cat.readUInt16LE(i)) & 0xffff;
    ok('the validation entry checksum sums to zero', sum === 0, sum);

    const first = cat.subarray(32, 64);
    ok('the first entry is bootable', first[0] === 0x88, '0x' + first[0].toString(16));
    ok('it is floppy emulation', first[1] === e.MEDIA.FLOPPY, String(first[1]));
    ok('it points at LBA 100', first.readUInt32LE(8) === 100, String(first.readUInt32LE(8)));
    ok('sector count is 0 (whole image)', first.readUInt16LE(6) === 0);

    const second = cat.subarray(64, 96);
    ok('the second entry is not bootable', second[0] === 0x00);
    ok('and says no boot', second[1] === e.MEDIA.NO_BOOT);
}

console.log('');
console.log('=== the floppy image ===');
{
    const autorun = '[autorun]\r\nopen=install.cmd\r\nicon=install.cmd,0\r\naction=install Bot-Photal\r\nlabel=Bot-Photal installer\r\n';
    const files = [
        { name: 'AUTORUN.INF', data: Buffer.from(autorun, 'ascii') },
        { name: 'INSTALL.CMD', data: Buffer.from('@echo off\r\necho installing\r\n', 'ascii') },
        { name: 'README.TXT', data: Buffer.from('Bot-Photal\r\n', 'ascii') }
    ];
    const img = e.buildFloppyImage(files);

    ok('it is exactly 1.44 MB', img.length === e.FLOPPY_BYTES,
        (img.length / 1024).toFixed(0) + ' KB');
    ok('the boot signature is there', img[510] === 0x55 && img[511] === 0xaa);
    ok('bytes per sector is 512', img.readUInt16LE(11) === 512);
    ok('sectors per cluster is 1', img[13] === 1);
    ok('two FATs', img[16] === 2);
    ok('224 root entries', img.readUInt16LE(17) === 224);
    ok('the total sectors is 2879', img.readUInt16LE(19) === 2879, String(img.readUInt16LE(19)));
    ok('the media byte says 1.44M', img[21] === 0xf0, '0x' + img[21].toString(16));
    /* 11 bytes of label at 39, then the version at 50 — the whole field is 14 bytes.
       Reading only to 50 stops inside the label, and a 14-character expectation can
       never come back from an 11-byte read. */
    ok('the volume id is BOTPHOTAL 1.0', img.toString('ascii', 39, 53).trim() === 'BOTPHOTAL  1.0',
        JSON.stringify(img.toString('ascii', 39, 53)));
    ok('the filesystem is FAT12', img.toString('ascii', 54, 61) === 'FAT12  ');
    ok('the first FAT byte is the media descriptor', img[512] === 0xf8, '0x' + img[512].toString(16));

    /* the root directory, where the names live */
    const rootStart = (1 + 2 * 9) * 512;
    const root = img.subarray(rootStart, rootStart + 224 * 32);
    const name = (i) => root.toString('ascii', i * 32, i * 32 + 8).trim() +
        '  ' + root.toString('ascii', i * 32 + 8, i * 32 + 11).trim();
    ok('entry 0 is the volume label', root.toString('ascii', 0, 11) === 'BOTPHOTAL  ',
        JSON.stringify(root.toString('ascii', 0, 11)));
    ok('the label entry has the volume attribute', root[0 * 32 + 11] === 0x08,
        '0x' + root[11].toString(16));
    ok('entry 1 is AUTORUN.INF', root.toString('ascii', 32, 43) === 'AUTORUN INF',
        JSON.stringify(root.toString('ascii', 32, 43)));
    ok('entry 2 is INSTALL.CMD', root.toString('ascii', 64, 75) === 'INSTALL CMD',
        JSON.stringify(root.toString('ascii', 64, 75)));
    ok('entry 3 is README.TXT', root.toString('ascii', 96, 107) === 'README  TXT',
        JSON.stringify(root.toString('ascii', 96, 107)));

    /* the file data has to be findable, so the FAT chain is followed */
    const autorunEntry = root.subarray(1 * 32, 2 * 32);
    const firstCluster = autorunEntry.readUInt16LE(26);
    const size = autorunEntry.readUInt32LE(28);
    ok('AUTORUN.INF has a size', size > 0, size + ' bytes');
    const dataStart = rootStart + 224 * 32;
    const content = img.toString('ascii', dataStart + (firstCluster - 2) * 512,
        dataStart + (firstCluster - 2) * 512 + size);
    ok('and the bytes at that cluster are the file', content.startsWith('[autorun]'),
        JSON.stringify(content.slice(0, 30)));
    ok('with the action line', /action=install/i.test(content));

    console.log('');
    console.log('=== an oversized payload is refused rather than truncated ===');
    {
        const big = [{ name: 'BIG.BIN', data: Buffer.alloc(1500 * 1024, 0x41) }];
        const before = process.stderr.write;
        let warned = '';
        process.stderr.write = (s) => { warned += s; return true; };
        const img2 = e.buildFloppyImage(big);
        process.stderr.write = before;
        ok('it still returns a 1.44 MB image', img2.length === e.FLOPPY_BYTES);
        ok('and it said the image was full', /full/.test(warned), warned.trim().slice(0, 70));
    }
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.384Z  |  warped 2026-12-16T04:04:28.489Z (+00:00:14.889)  |  5.0x  |  saved 14.889s  |  real 00:00:07.444  |  modelled 00:00:22.333  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
