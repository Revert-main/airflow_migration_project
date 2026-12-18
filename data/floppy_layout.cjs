'use strict';

/* Where the floppy regions actually are, read back from the image rather than computed.
   Run: node data/cd_airflow.cjs -t 60 floppy_layout.cjs */

const e = require('./eltorito.cjs');
const img = e.buildFloppyImage([
    { name: 'AUTORUN.INF', data: Buffer.from('[autorun]\r\n', 'ascii') },
    { name: 'INSTALL.CMD', data: Buffer.from('@echo off\r\n', 'ascii') }
]);

const b = img;
console.log('  BPB from the image itself:');
console.log('    bytes per sector : ' + b.readUInt16LE(11));
console.log('    sectors/cluster  : ' + b[13]);
console.log('    reserved sectors : ' + b.readUInt16LE(14));
console.log('    FAT count        : ' + b[16]);
console.log('    root entries     : ' + b.readUInt16LE(17));
console.log('    total sectors    : ' + b.readUInt16LE(19));
console.log('    sectors per FAT  : ' + b.readUInt16LE(22));
console.log('');

const bps = b.readUInt16LE(11);
const res = b.readUInt16LE(14);
const fats = b[16];
const rootEntries = b.readUInt16LE(17);
const spf = b.readUInt16LE(22);

const fatStart = res * bps;
const rootStart = (res + fats * spf) * bps;
const dataStart = rootStart + rootEntries * 32;

console.log('  computed from the BPB:');
console.log('    FAT1   at sector ' + res + '  (byte ' + fatStart + ')');
console.log('    FAT2   at sector ' + (res + spf) + '  (byte ' + (fatStart + spf * bps) + ')');
console.log('    root   at sector ' + (res + fats * spf) + '  (byte ' + rootStart + ')');
console.log('    data   at byte ' + dataStart);
console.log('');

console.log('  the actual bytes:');
console.log('    FAT1[0..2]  : ' + [0, 1, 2].map(i => '0x' + img[fatStart + i].toString(16)).join(' '));
console.log('    FAT2[0..2]  : ' + [0, 1, 2].map(i => '0x' + img[fatStart + spf * bps + i].toString(16)).join(' '));
console.log('    root[0..32] : ' + JSON.stringify(img.toString('ascii', rootStart, rootStart + 32)));
console.log('    volume id @43: ' + JSON.stringify(img.toString('ascii', 43, 54)));
console.log('');

console.log('  is FAT1 intact?  ' + (img[fatStart] === 0xf8 ? 'yes' : 'NO — 0x' + img[fatStart].toString(16)));
console.log('  is FAT2 intact?  ' + (img[fatStart + spf * bps] === 0xf8 ? 'yes' : 'NO — 0x' + img[fatStart + spf * bps].toString(16)));
console.log('  root starts with the label? ' +
    (img.toString('ascii', rootStart, rootStart + 8).trim() === 'BOTPHOTAL' ? 'yes' : 'no — ' +
        JSON.stringify(img.toString('ascii', rootStart, rootStart + 11))));

// time: real 2026-12-16T04:04:05.917Z  |  warped 2026-12-16T04:04:30.088Z (+00:00:15.956)  |  5.0x  |  saved 15.956s  |  real 00:00:07.977  |  modelled 00:00:23.933  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
