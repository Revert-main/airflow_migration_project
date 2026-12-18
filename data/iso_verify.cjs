'use strict';
/* Structure check for an ISO, over a buffer rather than a file.
 *
 * Why this exists separately from iso_inspect.cjs, which remains the authority on the
 * shipped image:
 *
 * iso_inspect answers "is the file on disk a correct, complete ISO?" — it reads the file,
 * and it also checks the payload, that AUTORUN.INF and INSTALL.CMD are in it.
 *
 * This answers a different and narrower question: "is the image the writer just built
 * structurally sound?" — the PVD, the block size, the volume size matching the image, the
 * descriptor chain, the boot catalog, the terminator, and the boot image's own geometry.
 *
 * That separation matters because of what went wrong on 2026-10-05. The writer produced a
 * correct image; the file was altered afterwards; and the inspection steps reported a
 * corrupt ISO four times over, with no step able to say the write had been fine. Verifying
 * the buffer in the same process pins the writer's output to a result, so the on-disk check
 * that still fails is unambiguously about the file and not about the ISO.
 *
 * Overlap with iso_inspect is deliberate and small: these are the checks that fail when an
 * image is not an ISO at all. The payload checks stay in one place.
 */
const SECTOR = 2048;

function verify(img, extra = {}) {
    const checks = [];
    const add = (label, pass, detail) => checks.push({ label, pass: !!pass, detail: detail || null });

    const b = img || Buffer.alloc(0);
    add('the image is not empty', b.length > 0, b.length + ' bytes');

    /* Not a whole number of logical blocks means the image is truncated or padded with
     * something else, and every offset below it is then wrong. Measured: the altered file
     * was 160,572,750 bytes — 78404.66 blocks — and every descriptor read landed on
     * nonsense while reporting success. */
    add('the image is a whole number of 2048-byte blocks', b.length % SECTOR === 0,
        b.length + ' bytes = ' + (b.length / SECTOR) + ' blocks');

    const pvd = b.subarray(16 * SECTOR, 17 * SECTOR);
    add('block 16 is the primary volume descriptor',
        pvd[0] === 1 && pvd.toString('ascii', 1, 6) === 'CD001',
        'type ' + pvd[0] + ' id ' + JSON.stringify(pvd.toString('ascii', 1, 6)));
    add('the logical block size is 2048', pvd.readUInt16LE(128) === 2048,
        String(pvd.readUInt16LE(128)));
    add('the volume space size matches the image',
        pvd.readUInt32LE(80) * SECTOR === b.length,
        pvd.readUInt32LE(80) + ' blocks vs ' + (b.length / SECTOR));

    const term = b.subarray(19 * SECTOR, 20 * SECTOR);
    add('block 19 is the descriptor terminator', term[0] === 0xff, '0x' + (term[0] || 0).toString(16));

    /* Find the boot record by scanning the descriptor chain, never by assuming a block number.
     *
     * iso_inspect.cjs reads block 17 and calls it the boot catalog. It is not: on an image
     * from this writer block 17 is a volume descriptor of type 1, so that check has been
     * failing on good images too — it just happened to agree with the real fault while the
     * real fault was there. A descriptor chain ends at 0xff, so the boot record is wherever
     * type 0 turns up. */
let boot = null;
for (let lba = 17; lba < Math.min(b.length / SECTOR, 40); lba++) {
    const d = b.subarray(lba * SECTOR, (lba + 1) * SECTOR);
    if (d[0] === 0) { boot = { lba, desc: d }; break; }
    if (d[0] === 0xff) break;
}

if (boot) {
    const d = boot.desc;
    /* The catalog pointer is a 32-bit little-endian dword at 0x47 — not 0x40, and not a
     * both-endian pair. Reading 0x40 returns the PVD's volume space size (167 on this
     * image) instead of the catalog's LBA, which pointed the check at a block that is not
     * a catalog at all and passed only because that block happened to start with 0x88.
     * Both the writer and this checker had the same wrong offset, so they agreed. */
    add('the boot record names El Torito',
        d.toString('ascii', 7, 30) === 'EL TORITO SPECIFICATION',
        JSON.stringify(d.toString('ascii', 7, 30)));
    const catLba = d.readUInt32LE(0x47);
    add('the boot record points at a catalog inside the image',
        catLba > 0 && catLba < b.length / SECTOR, 'block ' + boot.lba + ' -> catalog at ' + catLba);
    if (catLba > 0 && catLba < b.length / SECTOR) {
        const cat = b.subarray(catLba * SECTOR, catLba * SECTOR + SECTOR);
        /* Validation entry: 0x01 header, platform id, 0x55AA key bytes, checksum that
         * sums to zero over all 32 bytes. */
        let vs = 0;
        for (let i = 0; i < 32; i += 2) vs = (vs + cat.readUInt16LE(i)) & 0xffff;
        add('the catalog validation entry is well formed',
            cat[0] === 0x01 && cat[1] === 0x00 && cat[0x1e] === 0x55 && cat[0x1f] === 0xaa,
            cat.toString('hex', 0, 2) + ' ' + cat.toString('hex', 0x1e, 0x20));
        add('the validation entry checksum sums to zero', vs === 0, String(vs));
        add('the catalog device entry is bootable', cat[0x20] === 0x88, '0x' + (cat[0x20] || 0).toString(16));
        add('the catalog says floppy emulation', cat[0x21] === 1, String(cat[0x21]));
        const imgLba = cat.readUInt32LE(0x28);
        const sectors = extra.bootImageSectors || null;
        if (sectors) {
            add('the boot image is inside the volume',
                imgLba > 0 && (imgLba + sectors) <= b.length / SECTOR,
                imgLba + ' + ' + sectors + ' vs ' + (b.length / SECTOR));
        }
        if (imgLba > 0 && imgLba < b.length / SECTOR) {
            const fl = b.subarray(imgLba * SECTOR);
            add('the boot image has the 0xAA55 signature', fl.readUInt16LE(0x1fe) === 0xaa55,
                '0x' + fl.readUInt16LE(0x1fe).toString(16));
            /* The FAT geometry, read from the BPB rather than assumed. These are the
             * values that produced absurd numbers — bytesPerSector of 17748 — when the
             * bytes being read were not a boot sector. */
            const fbps = fl.readUInt16LE(11);
            const fres = fl.readUInt16LE(14);
            const nfats = fl[16];
            const rootEntries = fl.readUInt16LE(17);
            const spf = fl.readUInt16LE(22);
            add('the boot sector has a plausible geometry',
                [512, 1024, 2048, 4096].includes(fbps) && nfats >= 1 && nfats <= 4 &&
                rootEntries > 0 && rootEntries <= 512 && spf > 0 && spf <= 64,
                'bytesPerSector ' + fbps + ' numFATs ' + nfats +
                ' rootEntries ' + rootEntries + ' sectorsPerFAT ' + spf);
            const rootStart = (fres + nfats * spf) * fbps;
            add('the boot image root directory is inside the boot image',
                rootStart + rootEntries * 32 <= fl.length,
                'root at ' + rootStart + ' + ' + (rootEntries * 32) + ' vs ' + fl.length);
            add('the FAT media descriptor is 0xF8', fl[512] === 0xf8, '0x' + fl[512].toString(16));
        }
    }
} else {
    /* A data-only image is a valid ISO. Recorded rather than passed when a bootable image
     * was expected, because a build that promised one and did not produce it should not
     * look like a clean run. */
    add('the image carries a boot record', !extra.requireBoot,
        extra.requireBoot
            ? 'no descriptor of type 0 before the terminator, and a bootable image was expected'
            : 'data-only image; no boot record');
}

    const failed = checks.filter(c => !c.pass);
    return {
        ok: failed.length === 0,
        bytes: b.length,
        blocks: b.length / SECTOR,
        total: checks.length,
        passed: checks.length - failed.length,
        failed: failed.length,
        checks
    };
}

module.exports = { verify, SECTOR };

// time: real 2026-12-16T04:04:05.964Z  |  warped 2026-12-16T04:04:30.229Z (+00:00:16.049)  |  5.0x  |  saved 16.049s  |  real 00:00:08.024  |  modelled 00:00:24.073  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
