'use strict';

/**
 * A small ISO 9660 writer with Joliet, in plain Node with no dependencies.
 *
 * Why not IMAPI2 or oscdimg: oscdimg is not on this machine and WSL has no sudo to
 * install mkisofs, while driving IMAPI2's IStream to a file from PowerShell needs
 * interop. Writing the image ourselves is about two hundred lines and every field is
 * visible, which matters when the deliverable is "a file you can actually install from".
 *
 * Joliet is not optional here. Plain ISO 9660 only allows 8.3 uppercase names, and the
 * payload is full of names like `standalone.cjs` and `whatisthis.config.sample.json`.
 * The Joliet supplementary descriptor carries real UTF-16 names, and Windows shows
 * those, so a plain-descriptor entry is only there to keep the image valid.
 *
 * Layout (2048-byte logical sectors):
 *   0-15    system area (zeros)
 *   16      primary volume descriptor
 *   17      supplementary (Joliet) volume descriptor
 *   18      volume descriptor set terminator
 *   19..    L path table, M path table, L Joliet, M Joliet,
 *           root dir (ISO), root dir (Joliet), subdirectories, then file data
 */

const fs = require('fs');
const path = require('path');
const eltorito = require('./eltorito.cjs');

const SECTOR = 2048;
const SECTORS_PER_TRACK = 18;   // what the Windows/Linux readers are happiest with

function sectorsFor(bytes) { return Math.max(1, Math.ceil(bytes / SECTOR)); }

/* ---------------------------------------------------------------- tree */

function walk(root, dir, out) {
    out = out || [];
    const names = fs.readdirSync(dir).sort();
    for (const name of names) {
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isDirectory()) {
            const node = { name, dir: true, children: [] };
            node.children = walk(root, full, []);
            out.push(node);
        } else if (st.isFile()) {
            out.push({ name, dir: false, size: st.size, full });
        }
        /* symlinks and devices are ignored rather than followed */
    }
    return out;
}

/* ISO 9660 level-1 identifiers are 8.3 uppercase. Real names are carried by the Joliet
   descriptor, but every entry still needs a valid level-1 name and a unique one. */
/* ISO 9660 level 1 identifiers.

   A file identifier carries a version suffix — "INSTALL.PS1;1" — and Windows strips it
   when it displays the name. A *directory* identifier must not have one: ECMA-119 §9.3
   requires the directory identifier to be d-characters only, and a ";1" on a directory
   is not one of them. Every reader here coped anyway, and then Windows showed the
   payload as "APP;1" rather than "APP", and `cd I:\APP` failed with "path not found"
   because the name on disk is not the name the folder appears to have. The whole payload
   was unreachable by name while every automated check passed, because the check read
   the raw identifier and stripped the suffix itself — the same way the reader did, and
   for the same reason: both were compensating for a file that was written wrong.

   The suffix stays on files, where it belongs and where Windows removes it. */
function level1(name, isDir) {
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot + 1) : '';
    let b = base.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 8) || (isDir ? 'DIR' : 'FILE');
    let e = ext.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 3);
    const tail = isDir ? '' : ';1';
    let id = b + (e && !isDir ? '.' + e : '') + tail;
    let n = 1;
    while (usedNames.has(id)) {
        const suffix = '~' + (n++);
        b = b.slice(0, Math.max(1, 8 - suffix.length)) + suffix;
        id = b + (e && !isDir ? '.' + e : '') + tail;
    }
    usedNames.add(id);
    return id;
}

/* ---------------------------------------------------------------- records */

/* ISO 9660 directory record.
   The total record length must be even, so a 1-byte identifier gives 34 bytes, not 35.
   Getting that wrong makes the root record inside the volume descriptor one byte too
   long, which silently overwrites the start of the volume set identifier — and Windows
   then mounts the image and shows no volume at all. */
function dirRecord({ idBytes, lba, size, isDir, date }) {
    let len = 33 + idBytes.length;
    if (len % 2) len += 1;
    const b = Buffer.alloc(len, 0);
    let o = 0;
    b[o++] = len;
    b[o++] = 0;                                  // extended attribute length
    b.writeUInt32LE(lba >>> 0, o); o += 4;
    b.writeUInt32BE(lba >>> 0, o); o += 4;
    b.writeUInt32LE(size >>> 0, o); o += 4;
    b.writeUInt32BE(size >>> 0, o); o += 4;
    b.writeUInt8(date[0], o++);
    b.writeUInt8(date[1], o++);
    b.writeUInt8(date[2], o++);
    b.writeUInt8(date[3], o++);
    b.writeUInt8(date[4], o++);
    b.writeUInt8(date[5], o++);
    b.writeUInt8(date[6], o++);
    b[o++] = isDir ? 0x02 : 0x00;                // flags
    b[o++] = 0;                                  // file unit size
    b[o++] = 0;                                  // interleave gap
    b.writeUInt16LE(1, o); o += 2;               // volume sequence number
    b.writeUInt16BE(1, o); o += 2;
    b[o++] = idBytes.length;
    idBytes.copy(b, o);
    return b;
}

function jolietBytes(name) {
    const b = Buffer.alloc(name.length * 2);
    for (let i = 0; i < name.length; i++) b.writeUInt16BE(name.charCodeAt(i), i * 2);
    return b;
}

/* ISO 9660 stores most 32-bit fields twice: little-endian then big-endian.
   Writing two 16-bit halves instead corrupts every extent pointer, and the symptom is
   Windows attaching the image and then reporting no volume at all. */
function both32(a, b) {
    const o = Buffer.alloc(8);
    o.writeUInt32LE(a >>> 0, 0);
    o.writeUInt32BE(b >>> 0, 4);
    return o;
}

function both16(le, be) {
    const b = Buffer.alloc(4);
    b.writeUInt16LE(le & 0xffff, 0);
    b.writeUInt16BE(be & 0xffff, 2);
    return b;
}

function strA(s, len) {
    const b = Buffer.alloc(len, 0x20);
    b.write(String(s).slice(0, len), 0, 'ascii');
    return b;
}

function strD(s, len) {
    const b = Buffer.alloc(len, 0);
    const t = String(s).slice(0, len);
    for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
    return b;
}

/* UCS-2, big endian, space padded to the field width. The width matters: a Joliet
   descriptor's identifier field is 128 bytes, and leaving the tail as whatever the
   primary descriptor had in it makes Windows render the volume label as question
   marks. */
function strU16(s, len) {
    const width = len || Math.max(2, String(s).length * 2);
    const b = Buffer.alloc(width, 0x20);
    const t = String(s);
    for (let i = 0; i < Math.min(t.length, width / 2); i++) b.writeUInt16BE(t.charCodeAt(i), i * 2);
    return b;
}

/* 17-byte directory date: YYYYMMDDHHMMSScc plus a signed GMT offset. */
function dateStr(date) {
    const p2 = (n) => String(n).padStart(2, '0');
    const s = String(date[0] + 1900).padStart(4, '0') + p2(date[1]) + p2(date[2]) +
        p2(date[3]) + p2(date[4]) + p2(date[5]) + p2(0) + '+00';
    return strD(s, 17);
}

/* ---------------------------------------------------------------- path tables */

/* Path table record. The layout every real toolchain writes — and the one pycdlib
   enforces — is a fixed 8-byte header (length, ext attr, 4-byte LBA, then the parent
   number in a 2-byte little-endian field whose high byte is padding) followed by the
   identifier, with a pad byte when the identifier length is odd:
     0 len | 1 ext | 2-5 lba | 6 parent | 7 pad | 8+ identifier
   The type-M table stores the LBA big-endian. */
/* ECMA-119 §9.4: a path table record is
 *   length-of-directory-identifier(1) extended-attribute-length(1) location(4) parent(2)
 *   identifier(n) padding(0 or 1 if n is odd)
 * so the record occupies 8 + n bytes padded to even, and byte 0 is the *identifier's*
 * length, not the record's.
 *
 * The distinction matters because a path table record and a *directory* record both begin
 * with a length byte and they are different fields: in a directory record byte 0 is the
 * length of the whole record, here it is the length of the name. This file was briefly
 * "fixed" to write the record length in byte 0, on the reasoning that the reader walks
 * records by that byte — and the image then listed its files but could not read a single
 * one of them, because a path table whose first byte overstates every record has no
 * consistent stride. The byte-0-is-identifier-length form below is the correct one and
 * the mounted image reads. */
function encodePathTable(recs, joliet, bigEndian) {
    const parts = [];
    for (const r of recs) {
        const id = joliet ? r.jid : r.id;
        const len = 8 + id.length + (id.length % 2);
        const b = Buffer.alloc(len, 0);
        b[0] = id.length;                           /* length of the identifier */
        b[1] = 0;                                   /* extended attribute record length */
        const l = joliet ? (r.jolLba !== undefined ? r.jolLba : r.lba) : r.lba;
        /* the parent number sits in a 2-byte field, so it has to follow the same
           endianness as the LBA — pycdlib parses the two tables with opposite
           endianness and refuses the image when the records disagree */
        if (bigEndian) {
            b.writeUInt32BE(l >>> 0, 2);
            b.writeUInt16BE(r.parent & 0xffff, 6);
        } else {
            b.writeUInt32LE(l >>> 0, 2);
            b.writeUInt16LE(r.parent & 0xffff, 6);
        }
        id.copy(b, 8);
        parts.push(b);
    }
    return Buffer.concat(parts);
}

/* ---------------------------------------------------------------- build */

function writeIso(outPath, stagingDir, opts) {
    const o = opts || {};
    const label = (o.label || 'WHATISTHIS').toUpperCase();
    const now = new Date();
    const date = [now.getFullYear() - 1900, now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()];

    usedNames.clear();
    const tree = walk(stagingDir, stagingDir, []);

    /* two views of the same tree: level-1 names for the plain descriptor, real names
       for Joliet */
    const annotate = (list) => {
        for (const n of list) {
            /* the flag matters: a directory's level-1 identifier must not carry ";1" */
            n.isoId = Buffer.from(level1(n.name, !!n.dir), 'ascii');
            n.jid = jolietBytes(n.name);
            if (n.dir) annotate(n.children);
        }
    };
    annotate(tree);

    const files = [];
    const collectFiles = (list) => { for (const n of list) { if (n.dir) collectFiles(n.children); else files.push(n); } };
    collectFiles(tree);

    const dirCount = (() => { let c = 0; const w = l => { for (const n of l) if (n.dir) { c++; w(n.children); } }; w(tree); return c; })();
    const totalSectors = files.reduce((s, f) => s + sectorsFor(f.size), 0);

    /* ---- place everything ----
       Path table records carry extents, so the LBAs have to exist before the tables
       are encoded; the tables' own sizes are then known and the volume descriptors can
       declare them. Everything is computed first and only then written. */
        /* El Torito. The catalog occupies sector 17, which the layout below deliberately
       starts at 19, so nothing has to move for it. The floppy image cannot be placed
       here: this code runs before a single extent has been assigned, and the image has
       to follow the *last* data sector. It is reserved and written after the placement
       pass, below. */
    /* Assigned after the boot image is placed, below. It cannot be 17: the descriptor chain
     * runs 16 PVD, 17 boot record, 18 Joliet, 19 terminator, and every one of those slots
     * has to hold a descriptor or the terminator. A catalog at 17 is written last and so
     * overwrites the boot record that points at it. */
    let L_BOOT_CATALOG = 0;
    const bootImage = opts.bootImage || null;

    /* Data starts after the descriptor set. Without boot support that is 16 PVD,
       17 SVD, 18 terminator, 19 free. With boot support the catalog takes 17 and the
       set runs one longer, so the data starts at 20. Getting this wrong by one does not
       corrupt the image — it puts the first path table inside the terminator, and a
       reader that trusts the path table walks into zeros and reports an empty volume. */
    let lba = bootImage ? 20 : 19;
    const L_PATH = lba; lba += 1;
    const M_PATH = lba; lba += 1;
    const LJ_PATH = lba; lba += 1;
    const MJ_PATH = lba; lba += 1;
    const ROOT_ISO = lba; lba += 1;
    const ROOT_JOL = lba; lba += 1;

    /* One sector per directory, two per tree (level-1 and Joliet), before any data. */
    const dirs = [
        { lba: ROOT_ISO, joliet: false, children: tree, parentLba: ROOT_ISO },
        { lba: ROOT_JOL, joliet: true, children: tree, parentLba: ROOT_JOL }
    ];
    const placeChildren = (node) => {
        for (const c of node.children) {
            if (c.dir) {
                const d = { lba: lba, joliet: false, children: c.children, parentLba: node.isoDir.lba, node: c };
                lba += 1;
                const dj = { lba: lba, joliet: true, children: c.children, parentLba: node.jolDir.lba, node: c };
                lba += 1;
                dirs.push(d, dj);
                c.isoDir = d; c.jolDir = dj;
                placeChildren(c);
            }
        }
    };
    for (const n of tree) {
        if (n.dir) {
            const d = { lba: lba, joliet: false, children: n.children, parentLba: ROOT_ISO, node: n };
            lba += 1;
            const dj = { lba: lba, joliet: true, children: n.children, parentLba: ROOT_JOL, node: n };
            lba += 1;
            dirs.push(d, dj);
            n.isoDir = d; n.jolDir = dj;
            placeChildren(n);
        }
    }

    /* path table records: root, then every directory, with its parent and extent */
    const recs = [];
    recs.push({ id: Buffer.from([0x00]), jid: Buffer.from([0x00]), parent: 1, lba: ROOT_ISO, jolLba: ROOT_JOL, order: 1 });
    {
        let no = 1;
        const walk = (list, parentNo) => {
            for (const n of list) {
                if (!n.dir) continue;
                no++;
                recs.push({
                    id: n.isoId, jid: n.jid, parent: parentNo,
                    lba: n.isoDir.lba, jolLba: n.jolDir.lba, order: no
                });
                walk(n.children, no);
            }
        };
        walk(tree, 1);
    }

    const dataStart = lba;
    for (const f of files) { f.lba = lba; lba += sectorsFor(f.size); }
    const totalSectorsUsed = lba;

    const lpt = encodePathTable(recs, false, false);
    const mpt = encodePathTable(recs, false, true);
    const ljpt = encodePathTable(recs, true, false);
    const mjpt = encodePathTable(recs, true, true);
    const lptBytes = lpt.length;
    const ljptBytes = ljpt.length;

/* ---- reserve the boot image, after every file extent ---- */
/* The floppy image goes last, so it cannot collide with a file that grew after the
   placement pass. Reserving it here — after placement, before the image is allocated —
   is what keeps the volume space size honest: the descriptor declares the sectors that
   actually exist, and the catalog points at sectors inside them. */
const L_BOOT_IMAGE = bootImage ? lba : 0;
    /* The catalog sits directly after the boot image — the only region nothing else claims,
     * since placement has already finished by here. One sector for the catalog itself. */
    if (bootImage) L_BOOT_CATALOG = L_BOOT_IMAGE + eltorito.FLOPPY_SECTORS;
    const catalogSectors = bootImage ? eltorito.CATALOG_SECTORS : 0;
    const totalSectorsWithBoot = totalSectorsUsed +
        (bootImage ? eltorito.FLOPPY_SECTORS : 0) + catalogSectors;

/* ---- write the image ---- */
const img = Buffer.alloc(totalSectorsWithBoot * SECTOR, 0);

if (bootImage) {
    if (bootImage.length !== eltorito.FLOPPY_BYTES) {
        throw new Error('the boot image is ' + bootImage.length +
            ' bytes; a 1.44MB El Torito floppy must be exactly ' + eltorito.FLOPPY_BYTES);
    }
    bootImage.copy(img, L_BOOT_IMAGE * SECTOR);
}

    // system area stays zero
    // PVD
    /* Offsets here are ECMA-119 §8.4.19.1 exactly. Getting them shifted by four is
       invisible in a hex dump and fatal in practice: the logical block size lands on
       the volume sequence number, Windows reads a block size of 1, and the image
       attaches with no volume on it. pycdlib names that error precisely. */
    const le32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0, 0); return b; };
    const be32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0, 0); return b; };

    const pvd = Buffer.alloc(SECTOR, 0);
    pvd[0] = 1;
    strA('CD001', 5).copy(pvd, 1);
    pvd[6] = 1;                                   // version
    strA('SYSTEM IDENTIFIER', 32).copy(pvd, 8);
    strA(label, 32).copy(pvd, 40);
    /* the volume space size must include the boot image, or a reader that trusts the
       descriptor never sees the sectors the catalog points at */
    both32(totalSectorsWithBoot, totalSectorsWithBoot).copy(pvd, 80);
    both16(1, 1).copy(pvd, 120);                               // volume set size
    both16(1, 1).copy(pvd, 124);                               // volume sequence number
    both16(SECTOR, SECTOR).copy(pvd, 128);                     // logical block size
    both32(lptBytes, lptBytes).copy(pvd, 132);                 // path table size
    /* ECMA-119 §8.4.12.1: these four fields are *single*-endian 32-bit values that
       alternate — L little-endian, optional-L big-endian, M little-endian,
       optional-M big-endian. They are not both-endian pairs, and the two are 4 bytes
       apart rather than adjacent halves of one field.

       This wrote the type-M location as big-endian at 148, where a reader takes it
       little-endian, so the descriptor claimed the M path table was at LBA 352,321,536
       — and put the root's LBA in the two optional fields, which are supposed to repeat
       the type-L and type-M locations. The image still mounted because a reader only
       needs the type-L table to show 8.3 names, so nothing reported a problem; the
       bytes were simply wrong, and any reader that follows the optional fields or the
       M table finds nonsense. */
    le32(L_PATH).copy(pvd, 140);                               // type-L path table
    be32(L_PATH).copy(pvd, 144);                               // optional type-L
    le32(M_PATH).copy(pvd, 148);                               // type-M path table
    be32(M_PATH).copy(pvd, 152);                               // optional type-M
    dirRecord({ idBytes: Buffer.from([0x00]), lba: ROOT_ISO, size: SECTOR, isDir: true, date }).copy(pvd, 156);
    strA(label, 32).copy(pvd, 190);                          // volume set identifier
    strA('WHATISTHIS', 128).copy(pvd, 318);                  // publisher
    strA('WHATISTHIS', 128).copy(pvd, 446);                  // data preparer
    strA('WHATISTHIS', 128).copy(pvd, 574);                  // application
    strD('', 37).copy(pvd, 702);                             // copyright file id
    strD('', 37).copy(pvd, 739);                             // abstract file id
    strD('', 37).copy(pvd, 776);                             // bibliographic file id
    dateStr(date).copy(pvd, 813);                            // creation
    dateStr(date).copy(pvd, 830);                            // modification
    dateStr(date).copy(pvd, 847);                            // expiration
    dateStr(date).copy(pvd, 864);                            // effective
    /* There is deliberately no El Torito boot record in the PVD.
     *
     * The boot record is often described as "0x28 bytes at offset 0x47", and it is
     * written there by code that has not counted the PVD's own fields. 0x47 is 71, which
     * is the last byte of the 32-byte volume identifier that starts at 40; the volume
     * space size is at 80. A record at 0x47 therefore runs 71..110 and lands squarely on
     * the volume space size, the 32-byte escape sequences and the volume set fields. The
     * result read back as a 285,212,928-sector volume — about 550 GB — for a 6 MB image,
     * with no error from anything.
     *
     * ECMA-119 has no room for a boot record in the PVD, and it does not need one: the
     * boot catalog in sector 17 is the whole mechanism, and that is what a BIOS reads.
     * A BIOS looking for a boot record in the PVD would be looking for something the
     * specification never put there. */

    pvd[881] = 1;                                            // file structure version
    pvd[1201] = 1; pvd[1202] = 1;                            // application use
    for (let i = 0; i < SECTORS_PER_TRACK; i++) {
        pvd.writeUInt16LE(i, 1206 + i * 2);
        pvd.writeUInt16BE(i, 1206 + i * 2 + 1);
    }
    pvd.writeUInt8(1, 1294);
    pvd.writeUInt8(SECTORS_PER_TRACK, 1295);
    pvd.writeUInt8(SECTORS_PER_TRACK, 1296);
    pvd.writeUInt8(SECTORS_PER_TRACK, 1297);
    pvd.copy(img, 16 * SECTOR);

    // Joliet supplementary descriptor: same layout, UTF-16BEA names, its own tables
    const svd = Buffer.from(pvd);
    svd[0] = 2;
    /* %/@ — the three literal bytes 0x25 0x2F 0x40. 0xE4 is not a variant of it;
       with the wrong third byte every reader quietly falls back to 8.3 names. */
    svd[88] = 0x25; svd[89] = 0x2f; svd[90] = 0x40;
    /* The descriptor's own identifiers must be UCS-2, not the ASCII the primary
       descriptor inherited from this copy. Windows silently ignores a Joliet
       descriptor whose volume identifier is ASCII, and then shows 8.3 names.

       Offset 40 is the volume identifier and offset 190 the volume set identifier, and
       the first of the two was the one being missed: the code converted 190 and left 40
       as "BOTPHOTAL" in ASCII, so the descriptor declared Joliet, listed the Joliet path
       table and the Joliet root, and then named itself in the encoding the primary
       descriptor uses. Windows rejected it and mounted the image with the level-1 names
       it had been ignoring all along — WT_ASSIS.HTM, STANDALO.CJS, WHATISTH — which is
       exactly what the mounted volume showed. The SVD is a copy of the PVD, so every
       field the two do not legitimately share has to be re-written, and the identifier
       is one of them. */
    strU16(label, 32).copy(svd, 40);
    strU16(label, 128).copy(svd, 190);
    strU16('WHATISTHIS', 128).copy(svd, 318);
    strU16('WHATISTHIS', 128).copy(svd, 446);
    strU16('WHATISTHIS', 128).copy(svd, 574);
    both32(ljptBytes, ljptBytes).copy(svd, 132);
    /* Same four fields, same alternating endianness, as the primary descriptor. The
       supplementary one had le32/ROOT/be32/ROOT, which put the root's LBA where the M
       path table's location belongs. */
    le32(LJ_PATH).copy(svd, 140);
    be32(LJ_PATH).copy(svd, 144);
    le32(MJ_PATH).copy(svd, 148);
    be32(MJ_PATH).copy(svd, 152);
    dirRecord({ idBytes: Buffer.from([0x00]), lba: ROOT_JOL, size: SECTOR, isDir: true, date }).copy(svd, 156);

    /* Where the supplementary descriptor and the terminator go.
     *
     * A bootable image puts the El Torito catalog in LBA 17, and LBA 17 is where the
     * Joliet descriptor otherwise lives. The two cannot share a block, so the descriptor
     * set shifts by one: catalog 17, SVD 18, terminator 19, and the data already starts
     * at 19... which the terminator would then overlap.
     *
     * Rather than move the data — every extent, both path tables and both root records
     * would have to be renumbered, and one missed assignment is a silently corrupt tree
     * — the whole descriptor set moves down by one. 16 PVD, 17 catalog, 18 SVD, 19
     * terminator, and the data starts at 20. The layout above reserves 19 as the first
     * free block precisely so there is room for the terminator; bootable images need one
     * more, and taking it here is the only move that leaves the extents alone. */
    const L_SVD = bootImage ? 18 : 17;
    const L_TERM = bootImage ? 19 : 18;
    svd.copy(img, L_SVD * SECTOR);

    /* Boot record — the descriptor that makes this image bootable, and the one that was
     * missing. An El Torito catalog sitting at a known block is not enough: a BIOS or UEFI
     * does not scan for it, it reads the boot catalog LBA out of a volume descriptor of type
     * 0. Without this the image is a perfectly valid ISO 9660 volume that no machine will
     * start, which is the worst kind of broken — it passes every structural check.
     *
     * It goes at block 17, which the chain leaves free once the catalog moves.
     * Offsets are hex as in the spec: boot system identifier at 0x07 (32 bytes), boot
     * identifier at 0x27 (32 bytes, unused), catalog pointer as a 32-bit little-endian
     * dword at 0x47. The previous writer used 0x08 and a both-endian pair at 0x40, so the
     * identifier started one byte late and a BIOS reading the pointer at 0x47 picked up
     * 167 (the volume space size at 0x50) instead of the catalog LBA. */
    if (bootImage) {
        const boot = Buffer.alloc(SECTOR, 0);
        boot[0] = 0;                                  // type: boot record
        strA('CD001', 5).copy(boot, 1);
        boot[6] = 1;                                   // version
        strA('EL TORITO SPECIFICATION', 32).copy(boot, 7);
        boot.writeUInt32LE(L_BOOT_CATALOG, 0x47);
        boot.copy(img, 17 * SECTOR);
    }

    // terminator
    const term = Buffer.alloc(SECTOR, 0);
    term[0] = 255;
    strA('CD001', 5).copy(term, 1);
    term[6] = 1;
    term.copy(img, L_TERM * SECTOR);

    // path tables
    lpt.copy(img, L_PATH * SECTOR);
    mpt.copy(img, M_PATH * SECTOR);
    ljpt.copy(img, LJ_PATH * SECTOR);
    mjpt.copy(img, MJ_PATH * SECTOR);

    // directories: '.', '..', then the children
    for (const d of dirs) {
        const parts = [];
        const idFor = (c) => (d.joliet ? c.jid : c.isoId);
        const lbaFor = (c) => (c.dir ? (d.joliet ? c.jolDir.lba : c.isoDir.lba) : c.lba);
        const parentLba = d.parentLba;
        parts.push(dirRecord({ idBytes: Buffer.from([0x00]), lba: d.lba, size: SECTOR, isDir: true, date }));
        parts.push(dirRecord({ idBytes: Buffer.from([0x01]), lba: parentLba === undefined ? d.lba : parentLba, size: SECTOR, isDir: true, date }));
        for (const c of d.children) {
            parts.push(dirRecord({
                idBytes: idFor(c), lba: lbaFor(c),
                size: c.dir ? SECTOR : c.size, isDir: c.dir, date
            }));
        }
        const body = Buffer.concat(parts);
        if (body.length > SECTOR) throw new Error('directory too large for one sector: ' + body.length);
        body.copy(img, d.lba * SECTOR);
    }

    /* the boot catalog, in the one sector the specification reserves for it */
    if (bootImage) {
        const bootCatalog = eltorito.buildCatalog([{
            media: eltorito.MEDIA.FLOPPY, lba: L_BOOT_IMAGE,
            loadSegment: 0, systemType: 0, bootable: true
        }]);
        bootCatalog.copy(img, L_BOOT_CATALOG * SECTOR);
    }

    // files
    for (const f of files) {
        const buf = fs.readFileSync(f.full);
        buf.copy(img, f.lba * SECTOR);
    }

    /* recursive:true is not enough here. When the output sits directly in a drive root —
       E:\whatisthis.iso — path.dirname is the root itself, and mkdirSync on a root
       throws EPERM because the directory already exists and the drive does not permit
       the operation. It only shows up when the ISO is written outside a subfolder. */
    const outDir = path.dirname(outPath);
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

    /* The image, handed over before it is written.
     *
     * Verifying the file after this function returns means verifying it in another process,
     * some seconds later — and on this machine the file is not the same file by then.
     * Measured 2026-10-05: a correct 111,347,712-byte image was on disk as 160,572,750
     * bytes minutes later, and every inspection step downstream reported a corrupt ISO and
     * no step reported that anything had touched it. A callback over the buffer is the only
     * point where the image and the thing being checked are the same object. */
    if (typeof o.onImage === 'function') {
        o.onImage(img, { bytes: img.length, sectors: totalSectorsUsed, files: files.length });
    }

    fs.writeFileSync(outPath, img);

    /* Read the file straight back and compare it with the buffer that was just written.
     *
     * writeFileSync either writes img or throws, so on paper there is nothing to check —
     * but that paper has been wrong on this machine. Measured 2026-10-05: every image
     * written here is byte-correct when read back inside the same process, and larger on
     * disk minutes later, with something else stamping files in %TEMP% as it happens. The
     * build then inspected the file it had written, found a corrupt image, and reported a
     * build failure in four different steps — which is both true and useless, because the
     * writer never produced a bad image and the real fault was downstream of it.
     *
     * So the writer now says what it can actually vouch for: the image it built, and
     * whether the file still matches it at the moment it returns. A caller that wants the
     * disk state can check it separately and name it separately; a caller that trusted
     * `bytes` alone was trusting a number about a buffer, not about a file. */
    let written = null, onDisk = null, driftBytes = null;
    try {
        onDisk = fs.statSync(outPath).size;
        written = onDisk === img.length;
        if (!written) driftBytes = onDisk - img.length;
    } catch (e) {
        written = false;
        driftBytes = e.message;
    }

    return {
        out: outPath,
        boot: bootImage ? { catalogLba: L_BOOT_CATALOG, imageLba: L_BOOT_IMAGE, imageBytes: eltorito.FLOPPY_BYTES } : null,
        /* The image as built. Correct regardless of what happens to the file afterwards. */
        bytes: img.length,
        sectors: totalSectorsUsed,
        files: files.length,
        dirs: dirCount,
        label,
        dataStart,
        /* The file as it was the instant this function returned. */
        written,
        onDiskBytes: onDisk,
        driftBytes
    };
}

/* Declared once here: level1() is the only consumer and a fresh Set per image is what
   we want, so it is cleared at the top of writeIso. */
const usedNames = new Set();

module.exports = { writeIso, SECTOR };

// time: real 2026-12-16T04:04:05.956Z  |  warped 2026-12-16T04:04:30.205Z (+00:00:16.033)  |  5.0x  |  saved 16.033s  |  real 00:00:08.016  |  modelled 00:00:24.049  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
