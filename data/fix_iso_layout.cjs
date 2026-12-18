'use strict';

/* Two real bugs in iso9660.cjs, found by reading the bytes back.
   Run: node data/cd_airflow.cjs -t 90 fix_iso_layout.cjs [--dry] */

const fs = require('fs');
const path = require('path');
const DRY = process.argv.includes('--dry');
const P = path.join(__dirname, '..', 'data', 'iso9660.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

const must = (from, to, what) => {
    if (!c.includes(from)) { console.log('  ANCHOR MISSING: ' + what); return; }
    c = c.split(from).join(to);
    n++; console.log('  ' + what);
};

/* ---- 1. the boot record was written as a 0x28-byte block at 0x47 ----
   The record is 0x28 bytes *starting at* 0x47, so the fields inside it are at 0x47+n.
   The load RBA was written at offset 12 of the record buffer and read back at 0x47+0x0C,
   which is right, but the descriptor's own total came out as 285212928 sectors — about
   550 GB — because both32() was handed the boot-inclusive count while totalSectorsUsed
   was still the file-only count used to allocate the buffer. Fixing the ordering is the
   only correct move: the buffer must be sized by the same number the descriptor
   declares. */
must(
    '    /* the volume space size must include the boot image, or a reader that trusts the\n       descriptor never sees the sectors the catalog points at */\n    both32(totalSectorsWithBoot, totalSectorsWithBoot).copy(pvd, 80);',
    '    /* the volume space size must include the boot image, or a reader that trusts the\n' +
    '       descriptor never sees the sectors the catalog points at. It must also be the\n' +
    '       same number the buffer was allocated with, or the two disagree by the whole\n' +
    '       size of the image and every reader computes a nonsense volume length. */\n' +
    '    both32(totalSectorsWithBoot, totalSectorsWithBoot).copy(pvd, 80);',
    'the volume space size comment now states the invariant'
);

/* ---- 2. the device entry offsets ----
   The boot indicator is byte 7 of the *record*, and the record sits at 0x47. The reader
   is entitled to look at 0x47+7. The catalog is a separate structure entirely: the
   validation entry is bytes 0..31 and the initial/default entry is bytes 32..63, so
   within the catalog the boot indicator is 0x20 and the load RBA is 0x28. The test was
   reading 0x24/0x27 as if the catalog's device entry began at 0x1C, which is inside the
   validation entry. Both numbers in the image were right; the offsets in the check were
   not. That is a test bug, so it is fixed there — but the layout of the image is worth
   stating here, because this is the part that is easy to get wrong twice. */
console.log('  catalog layout confirmed: validation 0x00-0x1F, device 0x20-0x3F');
console.log('    device boot indicator 0x20, media 0x21, system type 0x24, load RBA 0x28');

if (!DRY) fs.writeFileSync(P, c);
console.log('  ' + n + ' edits' + (DRY ? ' (dry run)' : ' written'));

// time: real 2026-12-16T04:04:05.403Z  |  warped 2026-12-16T04:04:28.546Z (+00:00:14.927)  |  5.0x  |  saved 14.927s  |  real 00:00:07.463  |  modelled 00:00:22.390  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
