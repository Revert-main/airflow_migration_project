'use strict';
/* thiscode — a reader for 1 and 0.
 *
 * Read-only on purpose: it decodes what it is given and never guesses. A digit that is not a
 * 0 or a 1 is reported with its position and the byte count it would have belonged to,
 * because silently dropping a bad character shifts every following bit by one and produces a
 * different, entirely plausible-looking answer. That failure is invisible in the output and
 * obvious here, which is the whole reason this exists as a tool instead of being done in the
 * model's head.
 *
 * Bytes are most-significant-bit first, which is how ASCII and UTF-8 are written. The width
 * is data, not a guess: 8 for text, 16 for UTF-16, and a stream of single bits is data
 * rather than text and decodes to something mostly unprintable, which the report says out
 * loud instead of leaving you to wonder.
 *
 * Reading a file is confined to this project's own directories. A tool that will open any
 * path the caller names is a tool that will open F:\Users\User\.ssh\id_ed25519.
 */
const fs = require('fs');
const path = require('path');
const core = require('./core.cjs');

const DEFAULT_WIDTH = 8;
const DEFAULT_ENCODING = 'utf8';
const DEFAULT_MAX_CHARS = 100000;
/* Enough to decode a megabyte of text and still come back as something a model can read. A
 * caller that wants more decodes it in pieces rather than receiving a megabyte of context. */
const DEFAULT_MAX_BYTES = 1 << 20;

/* Written as escapes rather than typed literally: an invisible non-breaking space in source
 * is a character nobody can find with grep when a decode comes out one bit short. */
const SEPARATORS = new Set([' ', '\t', '\r', '\n', '_', ',', '\u00a0']);

/* Split into the bits and everything that was not one. Positions are 1-based over the input
 * as given, because a position in the cleaned string is not a position anyone can look at. */
function scan(input) {
    const raw = String(input == null ? '' : input);
    const bits = [];
    const dropped = [];
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (ch === '0' || ch === '1') { bits.push(ch); continue; }
        if (SEPARATORS.has(ch)) continue;
        dropped.push({ char: ch, at: i + 1, code: 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') });
    }
    return { bits: bits.join(''), dropped };
}

function group(bits, width) {
    const bytes = [];
    let i = 0;
    while (i + width <= bits.length) {
        bytes.push(parseInt(bits.slice(i, i + width), 2));
        i += width;
    }
    return { values: bytes, leftover: bits.slice(i) };
}

const ENCODINGS = {
    utf8: (buf) => buf.toString('utf8'),
    /* latin1 is how a single byte maps to a code point; it is the encoding to read a run of
     * bytes with when UTF-8 produces replacement characters. */
    latin1: (buf) => buf.toString('latin1'),
    utf16le: (buf) => buf.toString('utf16le'),
    utf16be: (buf) => Buffer.from(buf).swap16().toString('utf16le'),
    none: () => null
};

function hexOf(values, perLine = 16) {
    const lines = [];
    for (let i = 0; i < values.length; i += perLine) {
        lines.push(values.slice(i, i + perLine)
            .map(v => v.toString(16).padStart(2, '0'))
            .join(' '));
    }
    return lines.join('\n');
}

function report({ bits, values, leftover, dropped, encoding, width, source }) {
    const decode = ENCODINGS[encoding];
    if (!decode) throw new Error('unknown encoding "' + encoding + '" — use utf8, latin1, utf16le, utf16be or none');
    /* Build the buffer correctly for the width. At width 8 each value is a byte. At width 16
     * each value is a 16-bit code unit and must be written as 2 bytes in the right order for
     * the encoding — Buffer.from(values) would truncate each to one byte and silently corrupt
     * UTF-16 text. At width 1 each value is a single bit (0 or 1) and is already a byte. */
    let buf;
    if (width === 16) {
        const bytes = [];
        for (const v of values) {
            if (encoding === 'utf16be') { bytes.push(v >> 8, v & 0xff); }
            else { bytes.push(v & 0xff, v >> 8); }
        }
        buf = Buffer.from(bytes);
    } else {
        buf = Buffer.from(values);
    }
    const text = decode(buf);
    const printable = values.filter(v => (v >= 0x20 && v <= 0x7e) || v === 0x09 || v === 0x0a || v === 0x0d).length;
    return {
        source,
        width,
        encoding,
        bits: bits.length,
        bytes: values.length,
        decimal: values.join(' '),
        hex: hexOf(values),
        text,
        printableBytes: printable,
        nonprintableBytes: values.length - printable,
        leftoverBits: leftover,
        dropped: dropped.slice(0, 20),
        droppedTotal: dropped.length
    };
}

/* Decode a run of 1s and 0s. `bits` may be given directly; the separators people paste in
 * (spaces per byte, commas per word, newlines from a dump) are removed, and anything else is
 * reported rather than swallowed. */
function decodeBits(input, opts = {}) {
    const width = Number(opts.width) > 0 ? Math.floor(Number(opts.width)) : DEFAULT_WIDTH;
    if (width > 32) throw new Error('width ' + width + ' is larger than a 32-bit group');
    const encoding = String(opts.encoding || DEFAULT_ENCODING).toLowerCase();
    const { bits, dropped } = scan(input);
    if (!bits.length) {
        throw new Error('no 0 or 1 found in the input' +
            (dropped.length ? ' — first character that is neither is ' + dropped[0].char + ' at position ' + dropped[0].at : ''));
    }
    const { values, leftover } = group(bits, width);
    return report({ bits, values, leftover, dropped, encoding, width, source: typeof input === 'string' ? 'inline' : 'string' });
}

/* Where this is allowed to read from. PROJECT_ROOT is what thiscode already runs inside;
 * the LOCALAPPDATA tree is where the sessions and latency files live. Both are named, and
 * everything else is refused, so the file reader is not a read-any-file endpoint by accident. */
function resolvePath(p) {
    const raw = String(p || '').trim();
    if (!raw) throw new Error('path is required');
    const roots = [
        core.PROJECT_ROOT,
        path.join(process.env.LOCALAPPDATA || path.join(require('os').homedir(), 'AppData', 'Local'), 'whatisthis')
    ];
    const abs = path.resolve(path.isAbsolute(raw) ? raw : path.join(core.PROJECT_ROOT, raw));
    const ok = roots.some(r => abs === r || abs.startsWith(r + path.sep));
    if (!ok) {
        throw new Error('refused: this reads only under ' + roots.join(' or ') + ' — asked for ' + abs);
    }
    if (!fs.existsSync(abs)) throw new Error('no such file: ' + abs);
    return abs;
}

/* A file of 1s and 0s is decoded as bits; anything else is read as the bytes it already is
 * and reported as hex. Which of the two happened is stated in the result, because "the tool
 * gave me text" reads the same either way and the wrong branch is silent. */
function decodeFile(p, opts = {}) {
    const abs = resolvePath(p);
    const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : DEFAULT_MAX_BYTES;
    const stat = fs.statSync(abs);
    if (stat.size > maxBytes) {
        throw new Error('file is ' + stat.size + ' bytes, over the ' + maxBytes + ' limit');
    }
    const raw = fs.readFileSync(abs);
    const asText = raw.toString('latin1').slice(0, 4096);
    const onlyBits = /^[\s_,01]*$/.test(asText) && /[01]/.test(asText);
    if (onlyBits) {
        const r = decodeBits(raw.toString('latin1'), opts);
        r.source = abs;
        r.fileBytes = stat.size;
        r.fileMode = 'bits';
        return r;
    }
    const width = Number(opts.width) > 0 ? Math.floor(Number(opts.width)) : 8;
    const values = [];
    for (let i = 0; i + width <= raw.length; i += width) {
        let v = 0;
        for (let j = 0; j < width; j++) v = (v << 8) | raw[i + j];
        values.push(v);
    }
    const r = report({
        bits: '', values,
        leftover: raw.length % width ? String(raw.length % width) + ' trailing byte(s) not grouped' : '',
        dropped: [], encoding: opts.encoding || DEFAULT_ENCODING, width, source: abs
    });
    r.fileBytes = stat.size;
    r.fileMode = 'bytes';
    return r;
}

/* One entry point, so the MCP tool, the HTTP route and a PowerShell call cannot disagree
 * about what "read this" means. */
function read(arg = {}) {
    const hasBits = arg.bits != null && String(arg.bits) !== '';
    const hasPath = arg.path != null && String(arg.path) !== '';
    if (hasBits && hasPath) throw new Error('give bits or a path, not both');
    if (hasPath) return decodeFile(arg.path, arg);
    if (hasBits) return decodeBits(arg.bits, arg);
    throw new Error('nothing to read — pass bits or a path');
}

/* The text a tool call returns. Prose plus the hex, because the model can read "01001000"
 * and cannot reliably reproduce a byte sequence it was shown only as decoded text. */
function asText(r) {
    const lines = [
        'binary read: ' + r.bits + ' bits -> ' + r.bytes + ' bytes' +
        (r.fileMode ? ' (' + r.fileMode + ' of ' + r.fileBytes + ' bytes in ' + r.source + ')' : ''),
        'width ' + r.width + ' per byte, encoding ' + r.encoding + ', ' +
        r.printableBytes + ' printable / ' + r.nonprintableBytes + ' not printable'
    ];
    if (r.droppedTotal) {
        lines.push(r.droppedTotal + ' character(s) were not 0 or 1 and were left out, so the bytes after them are shifted: ' +
            r.dropped.map(d => d.char + ' at ' + d.at).join(', ') + (r.droppedTotal > r.dropped.length ? ', …' : ''));
    }
    if (r.leftoverBits) lines.push('left over: ' + r.leftoverBits + ' (not a whole group of ' + r.width + ')');
    lines.push('', 'decimal: ' + r.decimal, '', 'hex:', r.hex);
    if (r.text != null) lines.push('', 'text:', r.text);
    else lines.push('', 'text: not decoded, encoding was "none"');
    return lines.join('\n');
}

module.exports = {
    read, decodeBits, decodeFile, asText, scan, group, hexOf, resolvePath,
    DEFAULT_WIDTH, DEFAULT_ENCODING, DEFAULT_MAX_CHARS, DEFAULT_MAX_BYTES, ENCODINGS
};

// time: real 2026-12-16T04:04:04.420Z  |  warped 2026-12-16T04:04:25.595Z (+00:00:12.960)  |  5.0x  |  saved 12.960s  |  real 00:00:06.480  |  modelled 00:00:19.440  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
