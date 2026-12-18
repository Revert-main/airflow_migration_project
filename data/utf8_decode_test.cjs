'use strict';

/* The index reads the whole machine, and the machine writes Thai in three encodings:
 * UTF-8, UTF-16 (PowerShell's Unicode default) and windows-874/TIS-620 (old editors,
 * batch files, SQL dumps). Reading any of them as the wrong one turns the text into
 * mojibake that still indexes — silently, because nothing fails, the words are just
 * wrong. decode() is the one function that decides; this locks all three doors plus
 * the binary rejection, with buffers built by hand so the test cannot pass by sharing
 * the implementation's own assumptions.
 *
 * Run: node data/cd_airflow.cjs -t 120 utf8_decode_test.cjs */

const path = require('path');
const { decode } = require(path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'knowledge.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const THAI = 'สวัสดีค่ะ หนู Bot-Photal';

console.log('');
console.log('=== one decoder for every Thai encoding ===');
/* UTF-8, the common case: must come back byte-identical. */
ok('UTF-8 Thai survives', decode(Buffer.from(THAI, 'utf8')) === THAI);
/* UTF-16LE with BOM, what PowerShell writes by default. */
const u16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(THAI, 'utf16le')]);
ok('UTF-16LE with BOM survives', decode(u16) === THAI);
/* windows-874, one byte per Thai letter: กขา = A1 A2 D2 in TIS-620. Built by hand —
   Buffer cannot encode 874, which is exactly why a test that only round-trips UTF-8
   would never catch a fallback that stopped working. */
const raw874 = Buffer.from([0xA1, 0xA2, 0xD2]);
const back874 = decode(raw874);
ok('windows-874 Thai is detected, not mojibake',
    back874 === 'กขา', JSON.stringify(back874));
ok('and it carries no replacement characters',
    back874.indexOf('\ufffd') === -1, JSON.stringify(back874));
/* Plain ASCII is untouched by every branch above. */
ok('ASCII is untouched', decode(Buffer.from('port 8788', 'utf8')) === 'port 8788');
/* Binary is still refused, not indexed as text. */
const bin = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02, 0x03]);
ok('binary is refused', decode(bin) === null);

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.462Z  |  warped 2026-12-16T04:04:31.722Z (+00:00:17.044)  |  5.0x  |  saved 17.044s  |  real 00:00:08.522  |  modelled 00:00:25.566  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
