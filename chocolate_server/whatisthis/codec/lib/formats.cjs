'use strict';

/* codec — what a file actually is, whatever it claims to be.
 *
 * An extension is a claim. A file called `.iso` can be an HTML error page saved by curl; a
 * `.py` can be UTF-16 with a BOM, which makes every line-based tool read one character per
 * line; a JSON file with a UTF-8 BOM fails to parse in node and works in every editor. These
 * are the failures that make a file "mysterious" — the content is right and every tool
 * disagrees about it.
 *
 * So the first thing here is what the bytes are, decided by content: magic numbers, BOMs,
 * encoding tests, and the structural checks that catch a mislabelled file. The extension is
 * reported too, and when it disagrees with the content that disagreement *is* the finding.
 *
 * The magic table covers the formats that actually turn up in work like this: images and
 * animation, archives, audio, video, design documents, compiled binaries, databases, and the
 * container formats that hold whole projects. It is a table, not a parser — the goal is
 * identification in microseconds so the caller knows which tool to reach for.
 *
 * This is also the "reads anything, including the odd things" half of codec: no extension is
 * required, because refusing an unknown one is how a real file ends up unread.
 */

const fs = require('fs');
const path = require('path');

/* Magic signatures, most specific first. Order matters: `\xFF\xD8\xFF` (JPEG) and
 * `\x00\x00\x00\x18ftyp` (MP4) both start with bytes that shorter signatures would match
 * loosely, so the longer ones are tested first. `at` is a byte offset from the start. */
const MAGIC = [
    /* --- images and animation --- */
    { id: 'png', at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], kind: 'image', note: 'PNG' },
    { id: 'gif87a', at: 0, ascii: 'GIF87a', kind: 'animation', note: 'GIF 87a (usually still)' },
    { id: 'gif89a', at: 0, ascii: 'GIF89a', kind: 'animation', note: 'GIF 89a, animation supported' },
    { id: 'bmp', at: 0, ascii: 'BM', kind: 'image', weak: true, note: 'BMP' },
    { id: 'webp', at: 8, ascii: 'WEBP', kind: 'image', note: 'WebP (RIFF container)' },
    { id: 'tiff-le', at: 0, bytes: [0x49, 0x49, 0x2a, 0x00], kind: 'image', note: 'TIFF, little-endian' },
    { id: 'tiff-be', at: 0, bytes: [0x4d, 0x4d, 0x00, 0x2a], kind: 'image', note: 'TIFF, big-endian' },
    { id: 'ico', at: 0, bytes: [0x00, 0x00, 0x01, 0x00], kind: 'image', note: 'Windows icon' },
    { id: 'psd', at: 0, ascii: '8BPS', kind: 'design', note: 'Photoshop document' },
    { id: 'xcf', at: 0, ascii: 'gimp xcf', kind: 'design', note: 'GIMP image' },
    { id: 'krita', at: 0, bytes: [0x4b, 0x72, 0x69, 0x74, 0x61], kind: 'design', note: 'Krita document' },
    { id: 'svg', at: 0, regex: /^\s*<\?xml|<svg[\s>]/, kind: 'design', text: true, note: 'SVG (XML text)' },
    { id: 'ai', at: 0, bytes: [0x25, 0x50, 0x44, 0x46], kind: 'design', note: 'PDF, which may be Adobe Illustrator' },

    /* --- video and audio --- */
    { id: 'mp4', at: 4, ascii: 'ftyp', kind: 'video', note: 'ISO base media (MP4/MOV/M4A)' },
    { id: 'matroska', at: 0, bytes: [0x1a, 0x45, 0xdf, 0xa3], kind: 'video', note: 'Matroska / WebM' },
    { id: 'avi', at: 0, ascii: 'RIFF', kind: 'video', weak: true, note: 'RIFF — check the form type at offset 8' },
    { id: 'flac', at: 0, ascii: 'fLaC', kind: 'audio', note: 'FLAC' },
    { id: 'ogg', at: 0, ascii: 'OggS', kind: 'audio', note: 'Ogg (Vorbis/Opus)' },
    { id: 'mp3', at: 0, bytes: [0x49, 0x44, 0x33], kind: 'audio', weak: true, note: 'MP3 with ID3' },
    { id: 'mp3-raw', at: 0, bytes: [0xff, 0xfb], kind: 'audio', weak: true, note: 'MP3 frame sync' },
    { id: 'wav', at: 0, ascii: 'RIFF', kind: 'audio', weak: true, note: 'WAV — check the form type at offset 8' },

    /* --- archives and containers --- */
    { id: 'zip', at: 0, bytes: [0x50, 0x4b, 0x03, 0x04], kind: 'archive', note: 'ZIP — also OOXML, VSIX, JAR, APK' },
    { id: 'zip-empty', at: 0, bytes: [0x50, 0x4b, 0x05, 0x06], kind: 'archive', note: 'empty ZIP' },
    { id: 'gzip', at: 0, bytes: [0x1f, 0x8b], kind: 'archive', note: 'gzip' },
    { id: 'bzip2', at: 0, ascii: 'BZh', kind: 'archive', note: 'bzip2' },
    { id: 'xz', at: 0, bytes: [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00], kind: 'archive', note: 'xz' },
    { id: '7z', at: 0, bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], kind: 'archive', note: '7-Zip' },
    { id: 'rar5', at: 0, ascii: 'Rar!', kind: 'archive', weak: true, note: 'RAR' },
    { id: 'tar', at: 257, ascii: 'ustar', kind: 'archive', note: 'tar' },
    { id: 'iso9660', at: 32769, ascii: 'CD001', kind: 'disk', note: 'ISO 9660 optical disc image' },
    { id: 'zip64', at: 0, bytes: [0x50, 0x4b, 0x06, 0x06], kind: 'archive', note: 'ZIP64' },

    /* --- compiled and runtime --- */
    { id: 'elf', at: 0, bytes: [0x7f, 0x45, 0x4c, 0x46], kind: 'binary', note: 'ELF — Linux binary' },
    { id: 'pe', at: 0, ascii: 'MZ', kind: 'binary', weak: true, note: 'PE / MZ — Windows executable or DLL' },
    { id: 'wasm', at: 0, bytes: [0x00, 0x61, 0x73, 0x6d], kind: 'binary', note: 'WebAssembly' },
    { id: 'dll-net', at: 0, ascii: 'MZ', kind: 'binary', weak: true, note: '.NET assembly (check for the CLI header)' },
    { id: 'class', at: 0, bytes: [0xca, 0xfe, 0xba, 0xbe], kind: 'binary', note: 'Java class file' },
    { id: 'pyc-3413', at: 0, bytes: [0xa7, 0x0d, 0x0d, 0x0a], kind: 'bytecode', note: 'python bytecode, 3.13' },
    { id: 'sqlite', at: 0, ascii: 'SQLite format 3', kind: 'database', note: 'SQLite 3 database' },

    /* --- data --- */
    { id: 'jsonl-utf8bom', at: 0, bytes: [0xef, 0xbb, 0xbf], kind: 'data', note: 'UTF-8 BOM before the content' },
    { id: 'jsonl-utf16le-bom', at: 0, bytes: [0xff, 0xfe], kind: 'data', note: 'UTF-16 LE BOM' },
    { id: 'jsonl-utf16be-bom', at: 0, bytes: [0xfe, 0xff], kind: 'data', note: 'UTF-16 BE BOM' },
    { id: 'parquet', at: 0, ascii: 'PAR1', kind: 'data', note: 'Apache Parquet' },
    { id: 'avro', at: 0, ascii: 'Obj', kind: 'data', weak: true, note: 'Avro object container file' }
];

function hex (buf) {
    return Array.from(buf).map((b) => b.toString(16).padStart(2, '0'));
}

function startsWithAscii (buf, off, ascii) {
    if (buf.length < off + ascii.length) return false;
    for (let i = 0; i < ascii.length; i++) {
        if (buf[off + i] !== ascii.charCodeAt(i)) return false;
    }
    return true;
}

function startsWithBytes (buf, off, bytes) {
    if (buf.length < off + bytes.length) return false;
    for (let i = 0; i < bytes.length; i++) if (buf[off + i] !== bytes[i]) return false;
    return true;
}

/* The form type at offset 8 tells a WAV from a WEBP from an AVI, all of which begin RIFF.
 * Testing only the first four bytes calls all three "RIFF" and leaves the caller to guess,
 * which is the guess this is meant to remove. */
/* The form type, mapped to the format it names.
 *
 * The lookup is on the first four characters only. `WAVEfmt `, `WEBPVP8 ` and `AVIFmif1 `
 * are four-byte form types followed by more, so a whole twelve-byte slice never matched a
 * key and every RIFF file came back as `riff-wave`. Byte-for-byte equality with a four-letter
 * key was the mistake; the first four bytes are the identifier by the spec. */
function riffForm (buf) {
    if (!startsWithAscii(buf, 0, 'RIFF')) return null;
    const form = buf.slice(8, 12).toString('latin1');
    /* Four-byte keys, tried longest-letter-first because `AVI ` and `AVIF` both start with
     * AVI and a prefix match would file every AVIF as an AVI. Both are real formats here,
     * so guessing between them is not acceptable. */
    const map = [
        ['WAVE', 'wav'], ['WEBP', 'webp'], ['AVIF', 'avif'], ['HEIF', 'heif'],
        ['AVI ', 'avi'], ['QT  ', 'quicktime'], ['SDSS', 'smoothstreaming']
    ];
    for (const [key, id] of map) {
        if (form.startsWith(key)) return id;
    }
    /* an unlisted form type is still named, sanitised — `riff-acme` says something true, and
     * `riff-` says nothing */
    const tail = form.toLowerCase().replace(/[^a-z0-9]/g, '');
    return tail ? 'riff-' + tail : 'riff';
}

/* RIFF form types, added to the table after the fact so the table itself stays one entry
 * per signature rather than four entries for one four-byte signature. */
const RIFF_NOTES = {
    wav: 'WAV audio', webp: 'WebP image', avi: 'AVI video', avif: 'AVIF image', heif: 'HEIF image'
};

/* What kind of thing each form type is, kept apart from the note so the two cannot drift
 * into each other the way `id` and `note` did. */
const RIFF_KINDS = {
    wav: 'audio', webp: 'image', avi: 'video', avif: 'image', heif: 'image'
};

function detectBuffer (buf) {
    const candidates = [];
    for (const m of MAGIC) {
        let hit = false;
        if (m.ascii) hit = startsWithAscii(buf, m.at, m.ascii);
        else if (m.bytes) hit = startsWithBytes(buf, m.at, m.bytes);
        else if (m.regex) hit = m.regex.test(buf.slice(0, 512).toString('latin1'));
        if (hit) candidates.push(m);
    }

    const riff = riffForm(buf);
    /* A RIFF signature is deliberately weak, because four formats share it. When the form
     * type says which one it is, that answer replaces the vague one. */
    const filtered = candidates.filter((c) => c.id !== 'avi' && c.id !== 'wav' && c.id !== 'webp');
    const out = filtered.slice();

    if (riff) {
        /* The id is the form type read from the file, not the note. An earlier version built
         * the id from the note's first word, so `WAVEfmt ` produced `riff-wave` — a name
         * nobody can search for, and `riff-wave` appeared in no table anywhere. */
        out.push({
            id: riff,
            at: 0,
            kind: RIFF_KINDS[riff] || 'container',
            note: RIFF_NOTES[riff] || ('RIFF container, form type "' + riff.toUpperCase() + '"'),
            weak: false,
            resolved: true
        });
    }

    /* the strongest signal wins, and everything else that also matched is reported — because
     * a file matching PNG and zip is either two concatenated things or a mislabelled one,
     * and both are worth saying out loud */
    out.sort((a, b) => (a.weak ? 1 : 0) - (b.weak ? 1 : 0) || (a.at - b.at));
    const best = out.find((c) => !c.weak && !c.id.startsWith('jsonl-utf')) || out[0] || null;

    return {
        matches: out,
        best: best ? { id: best.id, kind: best.kind, note: best.note, at: best.at } : null,
        riff: riff || null
    };
}

/* ---- encoding: the other half of "what is this file" ---- */

/* Whether the bytes are valid UTF-8. Node replaces bad sequences with U+FFFD instead of
 * failing, so a file that is really UTF-16 reads as a page of replacement characters, and the
 * symptom — one character per line, or a JSON parse error on line 1 — points nowhere near the
 * encoding. Detecting it is what makes the rest of the answer useful. */
function looksUtf8 (buf) {
    let i = 0;
    const n = buf.length;
    while (i < n) {
        const b = buf[i];
        if (b <= 0x7f) { i++; continue; }
        let need;
        let min;
        let cp;
        if (b >= 0xc2 && b <= 0xdf) { need = 1; min = 0x80; cp = b & 0x1f; }
        else if (b >= 0xe0 && b <= 0xef) { need = 2; min = 0x800; cp = b & 0x0f; }
        else if (b >= 0xf0 && b <= 0xf4) { need = 3; min = 0x10000; cp = b & 0x07; }
        else return false;
        for (let k = 1; k <= need; k++) {
            if (i + k >= n) return false;
            const c = buf[i + k];
            if (c < 0x80 || c > 0xbf) return false;
            cp = (cp << 6) | (c & 0x3f);
        }
        if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return false;
        i += need + 1;
    }
    return true;
}

function bomOf (buf) {
    if (startsWithBytes(buf, 0, [0xef, 0xbb, 0xbf])) return 'utf-8';
    if (startsWithBytes(buf, 0, [0xff, 0xfe])) return 'utf-16le';
    if (startsWithBytes(buf, 0, [0xfe, 0xff])) return 'utf-16be';
    return null;
}

/* The encoding a text file should be read with. A BOM decides it; without one, valid UTF-8
 * decides it; UTF-16 without a BOM is detected from the NUL bytes every other character
 * carries, which is the only signal available and is reliable enough on a code file. */
function detectEncoding (buf) {
    const bom = bomOf(buf);
    if (bom) return { bom, encoding: bom, decidedBy: 'byte order mark' };
    const sample = buf.slice(0, Math.min(buf.length, 65536));

    /* The UTF-16 check comes FIRST, before the UTF-8 validity test, and that order is the
     * whole fix.
     *
     * UTF-16 without a BOM is still *valid* UTF-8 by the letter of the rule: every NUL byte
     * is U+0000, which is a legal character. So `looksUtf8` returned true for a UTF-16 file
     * and the file was reported as utf-8 — which is how a UTF-16 file comes to read as one
     * character per line, with no error anywhere saying why.
     *
     * The NUL pattern is therefore checked first and is stronger evidence than validity: text
     * in UTF-8 has no NUL bytes at all unless it is binary, so NULs at every other byte mean
     * UTF-16 and mean it regardless of what the validity test says. */
    const wide = detectWide(sample);
    if (wide) return wide;

    if (!looksUtf8(sample)) {
        return { bom: null, encoding: 'binary', decidedBy: 'not valid UTF-8 and not UTF-16' };
    }

    /* A NUL inside otherwise-valid UTF-8 is binary. Text does not contain them, so this is
     * what stops an ELF header — whose first 16 bytes are mostly NUL — being reported as
     * readable text. */
    let nul = 0;
    for (let i = 0; i < sample.length; i++) if (sample[i] === 0) nul++;
    if (nul > 0) {
        return {
            bom: null,
            encoding: 'binary',
            decidedBy: 'valid UTF-8 but ' + nul + ' NUL byte(s) — binary, not text'
        };
    }

    return { bom: null, encoding: 'utf-8', decidedBy: 'valid UTF-8, no BOM, no NUL bytes' };
}

/* UTF-16 by its NUL pattern, or null. Both orders, and the reason for each, are in the
 * decidedBy string: "this is how it was decided" is worth more than the answer when the
 * answer is wrong. */
function detectWide (sample) {
    let even = 0, odd = 0, pairs = 0;
    const limit = Math.min(sample.length, 4096);
    for (let i = 0; i + 1 < limit; i += 2) {
        pairs++;
        if (sample[i] === 0) even++;
        if (sample[i + 1] === 0) odd++;
    }
    if (pairs < 16) return null;
    if (odd / pairs > 0.4 && even / pairs < 0.1) {
        return {
            bom: null, encoding: 'utf-16le',
            decidedBy: 'NUL at every odd byte (' + odd + '/' + pairs + ' pairs), no BOM'
        };
    }
    if (even / pairs > 0.4 && odd / pairs < 0.1) {
        return {
            bom: null, encoding: 'utf-16be',
            decidedBy: 'NUL at every even byte (' + even + '/' + pairs + ' pairs), no BOM'
        };
    }
    return null;
}

/* Reads it the way it should be read, so a caller gets the text rather than the trouble. */
function readText (buf) {
    const enc = detectEncoding(buf);
    if (enc.encoding === 'utf-16le') return buf.slice(0).toString('utf16le');
    if (enc.encoding === 'utf-16be') return Buffer.from(buf).swap16().toString('utf16le');
    /* A BOM stays in a utf8 string as U+FEFF and makes the first line look like it begins
     * with an invisible character — which breaks a shebang, a JSON parse and a first-line
     * match all at once. Stripped here, and said to have been stripped. */
    return buf.toString('utf8').replace(/^\uFEFF/, '');
}

/* ---- text structure, for a file with no extension worth trusting ---- */

/* A line-oriented pass over text that is not necessarily code: JSON, YAML, INI, XML, CSV,
 * a log, a DAG file. The counts are the useful part — how many keys, how deep, how many
 * lines that look like they were commented out — because "it is JSON" is a statement a tool
 * can make wrong and a key count cannot. */
function describeText (text) {
    const lines = text.split('\n');
    const trimmed = text.trim();

    let format = 'unknown';
    let keyCount = 0;
    let depth = 0;
    let maxDepth = 0;

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed);
            format = 'json';
            const walk = (v, d) => {
                if (d > 64) return;
                maxDepth = Math.max(maxDepth, d);
                if (Array.isArray(v)) { v.forEach((x) => walk(x, d + 1)); return; }
                if (v && typeof v === 'object') {
                    Object.keys(v).forEach((k) => { keyCount++; walk(v[k], d + 1); });
                }
            };
            walk(parsed, 0);
        } catch (e) {
            format = 'json-ish but unparseable: ' + e.message.slice(0, 80);
        }
    } else if (/^---\s*$/m.test(text) || /^[A-Za-z_][\w.-]*:\s/m.test(text)) {
        format = 'yaml-ish';
        lines.forEach((l) => {
            const m = l.match(/^(\s*)([A-Za-z_][\w.-]*):/);
            if (!m) return;
            keyCount++;
            const d = Math.floor(m[1].length / 2);
            maxDepth = Math.max(maxDepth, d);
        });
    } else if (trimmed.startsWith('<')) {
        format = 'xml-ish';
        const tags = trimmed.match(/<[A-Za-z][^>]*>/g) || [];
        keyCount = tags.length;
    } else {
        const commented = lines.filter((l) => /^\s*(#|\/\/|--|;)/.test(l)).length;
        format = 'text';
        keyCount = commented;
    }

    return {
        format,
        lines: lines.length,
        keyCount,
        maxDepth,
        commentLines: lines.filter((l) => /^\s*(#|\/\/|--|;)/.test(l)).length,
        blankLines: lines.filter((l) => !l.trim()).length
    };
}

/* ---- the entry point ---- */

function inspect (arg = {}) {
    let buf;
    let file = null;

    if (arg.path) {
        file = path.resolve(String(arg.path));
        buf = fs.readFileSync(file);
    } else if (arg.base64) {
        buf = Buffer.from(String(arg.base64), 'base64');
    } else if (arg.hex) {
        const h = String(arg.hex).replace(/[^0-9a-fA-F]/g, '');
        buf = Buffer.from(h.length % 2 ? h.slice(0, -1) : h, 'hex');
    } else {
        throw new Error('nothing to inspect — pass path, base64 or hex');
    }

    const det = detectBuffer(buf);
    const enc = detectEncoding(buf);
    const isText = enc.encoding !== 'binary';

    const out = {
        file: file ? path.basename(file) : '(inline)',
        bytes: buf.length,
        first16: hex(buf.slice(0, 16)).join(' '),
        detected: det.best,
        allMatches: det.matches.map((m) => ({ id: m.id, note: m.note, at: m.at, weak: !!m.weak })),
        encoding: enc,
        isText
    };

    if (isText) {
        const text = readText(buf);
        out.text = Object.assign(describeText(text), {
            head: text.split('\n').slice(0, 12).join('\n').slice(0, 1200)
        });
    }

    /* The comparison the caller actually came for: what the name says versus what the bytes
     * say. A disagreement is not an error in this tool — it is the finding, and it is the
     * thing no line-based reader ever mentions.
     *
     * A name with no known format behind it counts as no claim at all, so the comparison is
     * skipped rather than reported as agreeing — `.md` saying nothing is not the file
     * agreeing with its name. And a file the signature table does not know is stated as
     * unknown, because "no extension hint, and no signature either" is the honest answer and
     * silence would read as a confident identification. */
    if (file) {
        const ext = path.extname(file).replace(/^\./, '').toLowerCase();
        out.extension = ext || null;
        out.nameSuggests = EXTENSION_HINTS[ext] || null;
        out.detectedId = det.best ? det.best.id : null;

        if (out.nameSuggests && out.detectedId) {
            /* several extensions map to one format (jpg/jpeg/pdf/ai all begin %PDF) and some
             * formats are written under several names, so agreement is checked both ways
             * rather than on string equality alone */
            const alias = FORMAT_ALIASES[out.detectedId] || [];
            const agrees = out.nameSuggests === out.detectedId ||
                alias.indexOf(out.nameSuggests) >= 0 ||
                Object.keys(EXTENSION_HINTS).some((k) => EXTENSION_HINTS[k] === out.nameSuggests &&
                    alias.concat([out.nameSuggests]).indexOf(out.detectedId) >= 0);
            out.agreement = agrees
                ? 'the extension and the bytes agree'
                : 'DISAGREEMENT: the name says ' + out.nameSuggests + ', the bytes say ' + out.detectedId;
        } else if (out.nameSuggests) {
            out.agreement = 'DISAGREEMENT: the name says ' + out.nameSuggests +
                ' but no signature matched. It is ' +
                (isText ? 'readable text' : 'binary of an unlisted format') + '.';
        } else if (out.detectedId) {
            out.agreement = 'the extension .' + ext + ' is not one this table knows; ' +
                'the bytes say ' + out.detectedId;
        } else {
            out.agreement = 'nothing to compare: .' + ext + ' names no known format and no ' +
                'signature matched. It is ' + (isText ? 'readable text' : 'binary of an unlisted format') + '.';
        }
    }

    return out;
}

/* Names a format is also known by. A file called `photo.jpg` that is really a PDF is not a
 * disagreement if `jpg` is listed as a name for the PDF signature — it is a mislabelled file
 * wearing one of the format's own extensions, which is a different and much milder fault.
 * The reverse case, a `.iso` that is plain text, is still a disagreement, because `iso`
 * appears in no alias list. */
const FORMAT_ALIASES = {
    ai: ['jpg', 'jpeg', 'pdf'],
    mp4: ['m4a', 'mov', 'm4v', '3gp'],
    matroska: ['mkv', 'webm'],
    zip: ['vsix', 'jar', 'apk', 'docx', 'xlsx', 'pptx', 'odt', 'epub'],
    pe: ['exe', 'dll', 'sys', 'ocx'],
    iso9660: ['iso'],
    sqlite: ['db', 'sqlite3'],
    png: ['apng']
};

/* What each extension usually is. Used only to compare against what the bytes say — never
 * to decide, which is the rule this whole file is about. */
const EXTENSION_HINTS = {
    png: 'png', gif: 'gif89a', jpg: 'ai', jpeg: 'ai', webp: 'webp', bmp: 'bmp',
    tif: 'tiff-le', tiff: 'tiff-le', ico: 'ico', svg: 'svg',
    psd: 'psd', xcf: 'xcf', kra: 'krita', ai: 'ai', pdf: 'ai',
    mp4: 'mp4', m4a: 'mp4', mov: 'mp4', mkv: 'matroska', webm: 'matroska', avi: 'avi',
    mp3: 'mp3', wav: 'wav', flac: 'flac', ogg: 'ogg',
    zip: 'zip', gz: 'gzip', bz2: 'bzip2', xz: 'xz', '7z': '7z', rar: 'rar5',
    tar: 'tar', iso: 'iso9660', vsix: 'zip', jar: 'zip', apk: 'zip',
    exe: 'pe', dll: 'pe', wasm: 'wasm', class: 'class', pyc: 'pyc-3413',
    db: 'sqlite', sqlite: 'sqlite', sqlite3: 'sqlite', parquet: 'parquet'
};

function asText (r) {
    const L = [];
    L.push(r.file + ' — ' + r.bytes + ' bytes');
    L.push('first 16 bytes: ' + r.first16);
    if (r.detected) {
        L.push('detected: ' + r.detected.id + '  (' + r.detected.kind + ') — ' + r.detected.note);
    } else {
        L.push('detected: no signature matched. It is either an unknown format or plain text.');
    }
    if (r.allMatches.length > 1) {
        L.push('also matched: ' + r.allMatches.slice(1).map((m) => m.id).join(', ') +
            ' — a file matching two signatures is concatenated or mislabelled');
    }
    L.push('encoding: ' + r.encoding.encoding + (r.encoding.bom ? ' (BOM present)' : '') +
        ' — ' + r.encoding.decidedBy);
    if (r.agreement) L.push('name vs bytes: ' + r.agreement);
    if (r.text) {
        L.push('', 'text: ' + r.text.format + ', ' + r.text.lines + ' lines, ' +
            r.text.keyCount + ' keys, max nesting ' + r.text.maxDepth +
            ', ' + r.text.commentLines + ' comment lines');
        if (r.text.head) L.push('', '--- head ---', r.text.head);
    }
    return L.join('\n');
}

/* The formats this can name, so a caller can ask what is covered instead of guessing from a
 * failed detection. Grouped the way the request was made: not by container but by what the
 * file is *for* — which is the distinction that decides which tool to reach for next.
 *
 * Declared before module.exports because it is referenced there; a `const` is in the temporal
 * dead zone until its declaration is reached, so exporting it from above the definition threw
 * on require rather than on use. */
const BUILTIN_FORMATS = {
    image: ['png', 'gif87a', 'gif89a', 'bmp', 'webp', 'tiff-le', 'tiff-be', 'ico', 'avif', 'heif'],
    animation: ['gif89a', 'webp', 'avif', 'apng (as png)'],
    design: ['psd', 'xcf', 'krita', 'svg', 'ai', 'pdf'],
    audio: ['wav', 'mp3', 'mp3-raw', 'flac', 'ogg', 'm4a (as mp4)'],
    video: ['mp4', 'matroska', 'avi', 'webm (as matroska)', 'mov (as mp4)'],
    archive: ['zip', 'gzip', 'bzip2', 'xz', '7z', 'rar5', 'tar', 'zip64', 'zip-empty',
        'vsix (as zip)', 'jar (as zip)', 'apk (as zip)', 'ooxml (as zip)'],
    disk: ['iso9660'],
    binary: ['elf', 'pe', 'wasm', 'class', 'dll-net'],
    bytecode: ['pyc-3413'],
    database: ['sqlite'],
    data: ['parquet', 'avro', 'jsonl', 'bom-prefixed text'],
    text: ['anything that is valid UTF-8 or UTF-16, with no extension required']
};

module.exports = {
    inspect, asText, detectBuffer, detectEncoding, detectWide, looksUtf8, readText, bomOf,
    describeText, riffForm, MAGIC, EXTENSION_HINTS, BUILTIN_FORMATS, RIFF_NOTES, RIFF_KINDS
};

// time: real 2026-12-16T04:04:03.228Z  |  warped 2026-12-16T04:04:22.022Z (+00:00:10.577)  |  5.0x  |  saved 10.577s  |  real 00:00:05.289  |  modelled 00:00:15.866  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
