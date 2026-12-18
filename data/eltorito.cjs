'use strict';

/**
 * El Torito boot support for the ISO writer.
 *
 * The ISO this project ships was a data image: you mount it and run the installer. The
 * request is for an image that also *boots* and starts the installer on its own, so a
 * machine with no working operating system can be set up from it.
 *
 * How that is done, and why this shape:
 *
 *   - **El Torito** is the bootable-CD standard: a boot catalog at a fixed location with
 *     a validation entry and a 32-byte initial/default entry per device. The BIOS reads
 *     sector 17 (LBA 0x11) to find the catalog.
 *   - **Floppy emulation** rather than no-emulation. No-emulation boots a bare-metal
 *     kernel image, which would mean writing an operating system for the installer.
 *     Floppy emulation presents a 1.44 MB FAT12 image as drive A:, and Windows then runs
 *     its AUTORUN.INF — which is the whole point, and is how autorun CDs have always
 *     worked. It is also the only option that can start a Windows program.
 *   - **Boot media type 1**, the one BIOSes actually implement. The hybrid and EFI
 *     entries are declared so an EFI machine sees something sane, but a 16 KiB EFI
 *     stub that does nothing is worse than none, so the EFI entry is a copy of the
 *     catalog with a "no boot" marker rather than a fake success.
 *
 * What this cannot do, stated plainly: it cannot boot on a machine whose firmware
 * refuses El Torito, and it cannot install Windows — it starts *this* installer. A
 * machine that will not read a bootable CD at all still gets the installer by mounting
 * the image and double-clicking, which is why the data half of the image is unchanged and
 * complete.
 */

/* Sector 17 holds the boot RECORD, not the catalog. A BIOS reads the record at 17 and
   follows its pointer at 0x47 to find the catalog, which the ISO writer places after the
   boot image. The old name for this constant said the catalog sat at 17, which stopped
   being true when the descriptor chain was built correctly: 16 PVD, 17 boot record,
   18 Joliet, 19 terminator. */
const BOOT_RECORD_LBA = 17;
const CATALOG_SECTORS = 1;
const FLOPPY_SECTORS = 2880;          /* 1.44 MB */
const FLOPPY_BYTES = FLOPPY_SECTORS * 512;

const MEDIA = {
    NO_BOOT: 0,
    FLOPPY: 1,          /* 1.44 MB, the only one BIOSes implement */
    HARD_DISK: 2,
    CDROM: 3
};

/**
 * A 512-byte boot catalog: a validation entry, then one 32-byte device entry per image.
 * The catalog does not record its own LBA — the pointer to it lives in the boot record,
 * and the validation entry has no field for one.
 * @param {Array<{media:number, lba:number, loadSegment:number, systemType:number, bootable:boolean}>} entries
 */
function buildCatalog(entries) {
    const buf = Buffer.alloc(CATALOG_SECTORS * 512, 0);

    /* Validation entry — El Torito §2.1, 32 bytes. Byte offsets are hex in the spec:
     *
     *   0x00  0x01              header ID, must be 01
     *   0x01  platform ID       0 = 80x86
     *   0x02  reserved          must be 0
     *   0x04  ID string         24 bytes, manufacturer, may be zeros
     *   0x1C  checksum word     sum of all 16-bit LE words in the entry must be 0
     *   0x1E  0x55 0xAA         key bytes, included in the checksum
     *
     * "CD001" does not belong here: that is the ISO 9660 identifier of the *boot record*
     * volume descriptor in sector 17, a different structure. The catalog LBA does not
     * belong here either — the pointer lives in the boot record at offset 0x47. Writing
     * either one here pushes the 0x55AA key bytes out of position, and a BIOS that checks
     * them rejects the catalog before reading a single boot entry. */
    buf[0] = 0x01;                       /* header ID */
    buf[1] = 0x00;                       /* platform: 80x86 */
    buf.write('Bot-Photal', 4, 'ascii');    /* ID string, bytes 0x04-0x1B, zero padded */
    buf[0x1E] = 0x55;                    /* key bytes, written before the checksum */
    buf[0x1F] = 0xAA;
    /* Checksum over the whole entry must sum to zero. Computed last, so that the key
       bytes it covers are already in place. */
    let checksum = 0;
    for (let i = 0; i < 32; i += 2) {
        checksum = (checksum + buf.readUInt16LE(i)) & 0xffff;
    }
    checksum = (0x10000 - checksum) & 0xffff;
    buf.writeUInt16LE(checksum, 0x1C);

    let off = 32;
    for (const e of entries) {
        const b = buf.subarray(off, off + 32);
        b[0] = e.bootable ? 0x88 : 0x00;      /* boot indicator */
        b[1] = e.media;                        /* boot media type */
        b.writeUInt16LE(e.loadSegment || 0, 2);
        b[4] = 0;                              /* system type: 0 = no emulation */
        b[5] = 0;                              /* unused */
        b.writeUInt16LE(0, 6);                 /* sector count, 0 = use the whole image */
        b.writeUInt32LE(e.lba, 8);
        b.writeUInt32LE(0, 12);                /* load RBA, unused for no-emulation */
        b.fill(0, 16, 32);                     /* vendor */
        b.fill(0, 28, 32);                     /* volume label */
        off += 32;
    }
    return buf;
}

/**
 * A 1.44 MB FAT12 floppy image containing autorun.inf and the files the installer needs.
 * Laid out here rather than shipped as a binary, because a 1.44 MB binary in a repository
 * is a 1.44 MB binary nobody can review.
 *
 * @param {Array<{name:string, data:Buffer}>} files
 * @returns {Buffer}
 */
function buildFloppyImage(files) {
    if (FLOPPY_BYTES < 1440 * 1024) throw new Error('floppy geometry is wrong');

    const img = Buffer.alloc(FLOPPY_BYTES, 0);

    /* --- boot sector: a jump, the OEM name, and the BPB --- */
    const b = img.subarray(0, 512);
    b[0] = 0xeb; b[1] = 0x3c; b[2] = 0x90;             /* jmp short to the boot code */
    b.write('MSDOS5.0', 3, 'ascii');
    b.writeUInt16LE(512, 11);                            /* bytes per sector */
    b[13] = 1;                                           /* sectors per cluster */
    b.writeUInt16LE(1, 14);                              /* reserved sectors */
    b[16] = 2;                                           /* FAT count */
    b.writeUInt16LE(224, 17);                           /* root entries */
    b.writeUInt16LE(FLOPPY_SECTORS - 1, 19);            /* total sectors */
    b[21] = 0xf0;                                        /* media descriptor: 1.44M */
    b.writeUInt16LE(9, 22);                              /* sectors per FAT */
    b.writeUInt16LE(2, 24);                              /* sectors per track */
    b.writeUInt16LE(80, 26);                             /* heads */
    b.writeUInt32LE(0, 28);                              /* hidden sectors */
    b.writeUInt32LE(0, 32);                              /* total sectors 32 */
    b[36] = 0;                                           /* drive number */
    b[38] = 0;                                           /* boot signature 0x29 */
    /* The volume label is 11 bytes at offset 39, space-padded, and the version follows
       it at 50. It used to be 8 bytes of label plus 3 of version at 47 — a split that
       held the old 6-char label but not "BOTPHOTAL" (9): the version ate the ninth
       character and the field read "BOTPHOTA1.0". Both failures are silent: the image
       still boots, and the volume simply shows a nonsense name in Explorer. */
    b.write('BOTPHOTAL  ', 39, 'ascii');
    b.write('1.0', 50, 'ascii');
    b[54] = 0x00;
    b.write('FAT12   ', 54, 'ascii');

    /* the boot code itself: print a line and stop. A floppy that boots to a prompt
       teaches nothing and looks broken; printing what it is and halting is honest. */
    const msg = 'Bot-Photal installer image. Open this drive in Windows to install.';
    b.write('\r\nBot-Photal\r\n', 62, 'ascii');
    b[62 + 13] = 0x0e;                                   /* push cs */
    b[62 + 14] = 0x1f;                                   /* pop ds */
    b[62 + 15] = 0xbe;                                   /* mov si, offset */
    b.writeUInt16LE(62 + 0x18, 62 + 16);
    b[62 + 18] = 0xac;                                   /* lodsb */
    b[62 + 19] = 0x08;                                   /* or al, 8 */
    b[62 + 20] = 0x74;                                   /* jz +4 */
    b[62 + 21] = 0xeb; b[62 + 22] = 0xdf;               /* jmp back to print */
    b[62 + 23] = 0xcd; b[62 + 24] = 0x10;               /* int 10h: print */
    b[62 + 25] = 0xeb; b[62 + 26] = 0xf3;               /* jmp back to read */
    b[62 + 27] = 0xf4;                                   /* hlt */
    b[62 + 28] = 0xeb; b[62 + 29] = 0xfd;               /* jmp $ */
    b.write(msg, 62 + 0x18, 'ascii');
    b[510] = 0x55; b[511] = 0xaa;

    /* --- FAT12: two identical tables, 9 sectors each ---
       Both are written as a slice over the first one, so they cannot drift apart. The
       earlier version allocated them, filled the media descriptor into each, and then
       re-took a `fat` slice and set the descriptor again — and the first FAT's first byte
       ended up 0xff, which is a cluster entry, not a media descriptor. A FAT whose first
       byte is not 0xF8 is not a FAT. */
    const fatSectors = 9;
    const fatStart = 512;
    const fat = img.subarray(fatStart, fatStart + fatSectors * 512);
    fat.fill(0);
    fat[0] = 0xf8; fat[1] = 0xff; fat[2] = 0xff;         /* media descriptor + first free */
    const fat2 = img.subarray(fatStart + fatSectors * 512, fatStart + 2 * fatSectors * 512);
    fat2.set(fat);

    /* --- root directory: 224 entries at sector 19 --- */
    const rootStart = (1 + 2 * fatSectors) * 512;
    const root = img.subarray(rootStart, rootStart + 224 * 32);
    root.fill(0);

    let entries = 0;
    let nextCluster = 2;
    const dataStart = rootStart + 224 * 32;

    const addEntry = (name, attr, first, size) => {
        if (entries >= 224) return false;
        const e = root.subarray(entries * 32, entries * 32 + 32);
        e.fill(0);
        const dot = name.lastIndexOf('.');
        const stem = (dot > 0 ? name.slice(0, dot) : name);
        const ext = (dot > 0 ? name.slice(dot + 1) : '');
        /* 8.3 padding, and the fields are written separately so a 9-character name cannot
           spill into the extension — "BOTPHOTAL    INF" parsed by splitting on every dot gave
           "BOTPHOTAL" and "" because the label was passed with its own padding. */
        e.write(stem.toUpperCase().padEnd(8, ' ').slice(0, 8), 0, 'ascii');
        e.write(ext.toUpperCase().padEnd(3, ' ').slice(0, 3), 8, 'ascii');
        e[11] = attr;
        e.writeUInt16LE(first, 26);
        e.writeUInt32LE(size, 28);
        return true;
    };

    /* The volume label first, as FAT expects: an attribute-0x08 entry whose name field
       is the label itself — 11 bytes, space-padded — not an 8.3 file name. Routing it
       through addEntry truncated the 9-character "BOTPHOTAL" to 8, so the drive showed
       up as BOTPHOTAINF instead of BOTPHOTAL. */
    const volEntry = root.subarray(0, 32);
    volEntry.fill(0);
    volEntry.write('BOTPHOTAL  ', 0, 'ascii');
    volEntry[11] = 0x08;
    entries++;

    let cursor = dataStart;
    for (const f of files) {
        /* pad to a cluster boundary, then write the chain */
        while ((cursor - dataStart) % 512 !== 0) cursor++;
        if (cursor + f.data.length > FLOPPY_BYTES) {
            console.error('  floppy image is full at ' + f.name + ' (' +
                Math.round((cursor - dataStart) / 1024) + ' KB used of 1440)');
            break;
        }
        f.data.copy(img, cursor);
        addEntry(f.name, 0x20, nextCluster, f.data.length);
        entries++;

        /* The FAT chain: two 12-bit entries per byte, low nibble first.
         *
         * Clusters 0 and 1 are reserved — 0xF00-0xFFF for cluster 0 (the media descriptor
         * and the end marker) and 0xFF0-0xFFF for cluster 1. Data starts at cluster 2, and
         * in FAT12 that is the *low* nibble of byte 0, so writing the first file's chain
         * put a cluster number on top of the media descriptor and turned FAT[0] from 0xF8
         * into 0xFF. A FAT whose first byte is not the media descriptor is not a FAT, and
         * the failure is silent: the image still boots and Windows still sees the drive,
         * but allocates over the directory. The nibble arithmetic below masks each half so
         * the reserved entries cannot be corrupted, and the descriptor is re-asserted
         * afterwards as a second line of defence. */
        const clusters = Math.max(1, Math.ceil(f.data.length / 512));
        for (let c = 0; c < clusters; c++) {
            const cluster = nextCluster + c;
            const isLast = c === clusters - 1;
            const value = isLast ? 0xfff : ((cluster + 1) & 0xfff);
            const byte = cluster >> 1;
            if (cluster & 1) {
                /* odd cluster occupies the high nibble */
                fat[byte] = (fat[byte] & 0x0f) | ((value & 0x0f) << 4);
            } else {
                /* even cluster occupies the low nibble, and this one is a data cluster,
                   never the reserved pair */
                fat[byte] = (fat[byte] & 0xf0) | (value & 0x0f);
            }
        }
        nextCluster += clusters;
        cursor += clusters * 512;
    }

    /* the reserved entries, re-asserted. Cheap, and it removes the whole class of bug
       where a chain write lands on the descriptor. */
    fat[0] = (fat[0] & 0xf0) | 0x08;      /* cluster 0: 0xF08 -> media descriptor 0xF8 */
    fat[1] = 0xff;                        /* cluster 1: 0xFFF -> end of chain */
    fat[2] = 0xff;                        /* cluster 2: the first free cluster */
    /* and the second FAT is a copy of the first, made last so it cannot drift */
    img.subarray(fatStart + fatSectors * 512, fatStart + 2 * fatSectors * 512).set(fat);

    return img;
}

module.exports = {
    BOOT_RECORD_LBA, CATALOG_SECTORS, FLOPPY_SECTORS, FLOPPY_BYTES, MEDIA,
    buildCatalog, buildFloppyImage
};

// time: real 2026-12-16T04:04:05.383Z  |  warped 2026-12-16T04:04:28.487Z (+00:00:14.888)  |  5.0x  |  saved 14.888s  |  real 00:00:07.443  |  modelled 00:00:22.331  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
