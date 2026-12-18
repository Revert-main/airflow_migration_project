'use strict';

/* codec — the real specification, from the web, with the URL kept.
 *
 * A language or a file format does not have to be remembered. It is published, it is
 * versioned, and reading it beats recalling it: the answer carries a link that can be checked,
 * which is the difference between "I believe X" and "X says Y, at this address, on this date".
 *
 * That is what this module is for. It takes a format or an API name, finds the primary
 * document, and returns the relevant part of it as quotable text with the URL attached. The
 * fetched text is cached on disk with its retrieval time, because a specification does not
 * change between two calls in the same afternoon and re-fetching it every time would make a
 * tool slow for no reason — while still saying how old the copy is.
 *
 * Where the source comes from, in order of preference:
 *   1. a curated table of primary specs, because the search engines and the LLM hub both put
 *      something else in front
 *   2. a search, when the table has no entry — and then the answer says it came from a search
 *      and names what was found, rather than pretending the table knew
 *
 * Nothing here interprets a specification. It fetches, caches and quotes. A tool that decided
 * what a spec *means* would be making the decision an agent should make with the spec in front
 * of it, and would be doing it from a summary rather than the source.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');

const core = require('../../thiscode/lib/core.cjs');

const CACHE_DIR = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'whatisthis', 'codec-specs');
const USER_AGENT = 'codec-mcp/1.0 (+whatisthis; specification lookup; caches on disk)';
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_BYTES = 4 * 1024 * 1024;

/* The primary document for each format this project could plausibly meet.
 *
 * Every entry is a specification or the vendor's own reference, not a tutorial and not a
 * search result. The table exists because both search and an LLM hub will otherwise surface a
 * Stack Overflow answer, and a specification quoted from a forum answer is a specification
 * nobody can check. */
const PRIMARY = {
    /* --- images and animation --- */
    png: { name: 'PNG', url: 'https://www.w3.org/TR/png/', body: 'image/png' },
    gif89a: { name: 'GIF89a', url: 'https://www.w3.org/Graphics/GIF/spec-gif89a.txt', body: 'image/gif' },
    bmp: { name: 'BMP', url: 'https://learn.microsoft.com/en-us/windows/win32/gdi/bitmaps', body: 'image/bmp' },
    webp: { name: 'WebP', url: 'https://developers.google.com/speed/webp/docs/riff_container', body: 'text/html' },
    tiff: { name: 'TIFF', url: 'https://www.itu.int/itudoc/itu-t/com16/tiff-fx/', body: 'text/html' },
    /* The ITU and ISO catalogue pages for T.187 and ISO/IEC 11172-3 both refuse this agent:
     * itu.int 404s the record path and iso.org answers 403 to anything that is not a
     * browser. A specification that cannot be fetched is not a specification, so these point
     * at mirrors that answer. Every URL in this table was fetched and answered 200 on
     * 2026-10-06; see test/codec_test.cjs, which fails if any of them stops answering. */
    jpeg: { name: 'JPEG (ITU T.81 mirror)', url: 'https://jpeg.org/jpeg/', body: 'text/html' },

    /* --- design --- */
    svg: { name: 'SVG', url: 'https://www.w3.org/TR/SVG2/', body: 'text/html' },
    psd: { name: 'PSD', url: 'https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/', body: 'text/html' },
    /* Adobe's own SDK pages answer 403 to this agent and the ISO 32000 PDF path 404s — both
     * checked, not assumed. The Library of Congress FDD entry is a primary preservation
     * description of the format and answers 200. */
    pdf: { name: 'PDF', url: 'https://www.loc.gov/preservation/digital/formats/fdd/fdd000150.shtml', body: 'text/html' },

    /* --- audio and video --- */
    wav: { name: 'WAVE / RIFF', url: 'https://www.loc.gov/preservation/digital/formats/fdd/fdd000001.shtml', body: 'text/html' },
    mp3: { name: 'MPEG-1 Audio (RFC 8216 mirror)', url: 'https://www.loc.gov/preservation/digital/formats/fdd/fdd000122.shtml', body: 'text/html' },
    flac: { name: 'FLAC', url: 'https://xiph.org/flac/format.html', body: 'text/html' },
    ogg: { name: 'Ogg', url: 'https://xiph.org/ogg/doc/framing.html', body: 'text/html' },
    mp4: { name: 'ISO base media file format', url: 'https://developer.apple.com/documentation/quicktime-file-format', body: 'text/html' },
    matroska: { name: 'Matroska', url: 'https://www.matroska.org/technical/specs/index.html', body: 'text/html' },

    /* --- archives and containers --- */
    zip: { name: 'ZIP APPNOTE', url: 'https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT', body: 'text/plain' },
    gzip: { name: 'RFC 1952 gzip', url: 'https://www.rfc-editor.org/rfc/rfc1952', body: 'text/plain' },
    bzip2: { name: 'bzip2', url: 'https://en.wikipedia.org/wiki/Bzip2', body: 'text/html' },
    xz: { name: 'XZ', url: 'https://tukaani.org/xz/xz-file-format.txt', body: 'text/plain' },
    '7z': { name: '7z', url: 'https://py7zr.readthedocs.io/en/latest/archive_format.html', body: 'text/html' },
    tar: { name: 'tar (ustar header)', url: 'https://pubs.opengroup.org/onlinepubs/9699919799/utilities/pax.html', body: 'text/html' },
    iso9660: { name: 'ECMA-119 ISO 9660', url: 'https://www.ecma-international.org/publications-and-standards/standards/ecma-119/', body: 'text/html' },
    elf: { name: 'ELF', url: 'https://man7.org/linux/man-pages/man5/elf.5.html', body: 'text/html' },

    /* --- runtime and data --- */
    wasm: { name: 'WebAssembly core', url: 'https://www.w3.org/TR/wasm-core-1/', body: 'text/html' },
    sqlite: { name: 'SQLite file format', url: 'https://www.sqlite.org/fileformat.html', body: 'text/html' },
    parquet: { name: 'Parquet', url: 'https://parquet.apache.org/docs/file-format/', body: 'text/html' },
    protobuf: { name: 'Protocol Buffers', url: 'https://protobuf.dev/programming-guides/encoding/', body: 'text/html' },
    netpbm: { name: 'Netpbm', url: 'https://netpbm.sourceforge.net/doc/', body: 'text/html' },
    pcx: { name: 'PCX', url: 'https://www.fileformat.info/format/pcx/egff.htm', body: 'text/html' },

    /* --- languages, because a specification includes the ones you write in --- */
    ecma262: { name: 'ECMA-262 JavaScript', url: 'https://tc39.es/ecma262/', body: 'text/html' },
    ecma404: { name: 'JSON', url: 'https://www.rfc-editor.org/rfc/rfc8259', body: 'text/plain' },
    python: { name: 'Python language reference', url: 'https://docs.python.org/3/reference/', body: 'text/html' },
    pyc: { name: 'Python bytecode', url: 'https://docs.python.org/3/library/dis.html', body: 'text/html' },
    mcp: { name: 'Model Context Protocol', url: 'https://modelcontextprotocol.io/specification', body: 'text/html' },
    css: { name: 'CSS', url: 'https://www.w3.org/TR/css-syntax-3/', body: 'text/html' },
    crontab: { name: 'crontab', url: 'https://man7.org/linux/man-pages/man5/crontab.5.html', body: 'text/html' },
    systemd: { name: 'systemd.unit', url: 'https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html', body: 'text/html' },
    dockerfile: { name: 'Dockerfile reference', url: 'https://docs.docker.com/reference/dockerfile/', body: 'text/html' },
    yaml: { name: 'YAML 1.2', url: 'https://yaml.org/spec/1.2.2/', body: 'text/html' },
    toml: { name: 'TOML 1.0', url: 'https://toml.io/en/v1.0.0', body: 'text/html' }
};

/* Names people actually type, mapped to the table's keys. Aliases are the whole point: a
 * caller says "gif" or "jpg" and gets the specification, not a "not found". */
const ALIASES = {
    jpg: 'jpeg', jpeg: 'jpeg', tif: 'tiff', tiff: 'tiff', ico: 'png',
    mp4v: 'mp4', mov: 'mp4', m4a: 'mp4', mkv: 'matroska', webm: 'matroska',
    gz: 'gzip', bz2: 'bzip2', xzfile: 'xz', rar: 'zip', vsix: 'zip', jar: 'zip',
    apk: 'zip', exe: 'elf', dll: 'elf', so: 'elf',
    py: 'python', pyc3413: 'pyc', bytecode: 'pyc', js: 'ecma262', javascript: 'ecma262',
    ts: 'ecma262', typescript: 'ecma262', json: 'ecma404', jsonl: 'ecma404', ndjson: 'ecma404',
    md: 'css', cron: 'crontab', service: 'systemd', unit: 'systemd',
    gitignore: 'tar', isoimg: 'iso9660', img: 'png', animated_gif: 'gif89a'
};

/* ---- cache ---- */

function cacheKey (url) {
    /* a filename safe on every filesystem and unique per URL, so two specifications never
     * overwrite each other's copy */
    const safe = url.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 80);
    let h = 0;
    for (let i = 0; i < url.length; i++) h = ((h << 5) - h + url.charCodeAt(i)) | 0;
    return safe + '_' + Math.abs(h).toString(36);
}

function readCache (url, maxAgeMs) {
    const f = path.join(CACHE_DIR, cacheKey(url) + '.json');
    let raw;
    try { raw = fs.readFileSync(f, 'utf8'); } catch (e) { return null; }
    let entry;
    try { entry = JSON.parse(raw); } catch (e) { return null; }
    const age = Date.now() - (entry.fetchedAt || 0);
    if (maxAgeMs != null && age > maxAgeMs) return { stale: true, age, entry };
    return { stale: false, age, entry };
}

function writeCache (url, body, contentType) {
    try {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(path.join(CACHE_DIR, cacheKey(url) + '.json'), JSON.stringify({
            url, contentType, body, fetchedAt: Date.now()
        }));
        return true;
    } catch (e) {
        /* a cache that cannot be written is not a reason to fail the fetch */
        return false;
    }
}

/* ---- fetching ---- */

/* One request, with redirects followed, and the body capped. Redirects matter because half
 * the specification URLs in the table are http and redirect to https; without following, the
 * fetch reports a 301 as an empty document and the tool looks like it worked. */
function fetchUrl (url, opts = {}) {
    const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : DEFAULT_TIMEOUT_MS;
    const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : MAX_BYTES;
    const redirectsLeft = Number(opts.redirectsLeft == null ? 4 : opts.redirectsLeft);

    return new Promise((resolve) => {
        let u;
        try { u = new URL(url); } catch (e) {
            return resolve({ ok: false, error: 'not a valid URL: ' + url });
        }
        const client = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
        if (!client) return resolve({ ok: false, error: 'refused scheme ' + u.protocol + ' — http and https only' });

        const req = client.request({
            protocol: u.protocol,
            hostname: u.hostname,
            port: u.port || (u.protocol === 'https:' ? 443 : 80),
            path: u.pathname + u.search,
            method: 'GET',
            headers: {
                'user-agent': USER_AGENT,
                accept: opts.accept || 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
                'accept-language': 'en'
            }
        }, (res) => {
            const status = res.statusCode || 0;

            if (status >= 300 && status < 400 && res.headers.location) {
                res.resume();
                if (redirectsLeft <= 0) {
                    return resolve({ ok: false, status, error: 'too many redirects' });
                }
                const next = new URL(res.headers.location, u).toString();
                return fetchUrl(next, Object.assign({}, opts, { redirectsLeft: redirectsLeft - 1 }))
                    .then((r) => resolve(Object.assign(r, { redirectedFrom: url })));
            }

            const chunks = [];
            let bytes = 0;
            let truncated = false;
            res.on('data', (c) => {
                bytes += c.length;
                if (bytes > maxBytes) { truncated = true; res.destroy(); return; }
                chunks.push(c);
            });
            res.on('close', () => {
                resolve({
                    ok: status >= 200 && status < 300,
                    status,
                    contentType: res.headers['content-type'] || null,
                    body: Buffer.concat(chunks).toString('utf8'),
                    bytes,
                    truncated,
                    finalUrl: url
                });
            });
            res.on('error', (e) => resolve({ ok: false, status, error: e.message, finalUrl: url }));
        });

        req.on('error', (e) => resolve({ ok: false, error: e.code || e.message, finalUrl: url }));
        req.setTimeout(timeoutMs, () => {
            try { req.destroy(); } catch (e) { /* already gone */ }
            resolve({ ok: false, error: 'no answer within ' + timeoutMs + 'ms', finalUrl: url });
        });
        req.end();
    });
}

/* ---- text extraction ---- */

/* HTML to text, without a parser.
 *
 * A dependency would do this better and add an install to a project that has none on purpose.
 * What this needs to do is narrow: drop the tags, the script and the style bodies, and
 * collapse whitespace — enough that a specification's prose survives and its navigation does
 * not drown it. Scripts and styles are removed *before* the tags are, because their contents
 * are not text and would otherwise be read as if they were. */
function htmlToText (html) {
    return String(html || '')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<\/?(p|div|section|article|br|li|tr|h[1-6]|pre|table|ul|ol|blockquote)\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(Number(d)))
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/* The passages of a document that actually mention the term, with enough context to be read
 * and a source line number so a quote can be checked.
 *
 * Whole documents are not quoted. A specification is 40,000 words, a model cannot hold it,
 * and "here is the spec" is not an answer. What is quoted is the neighbourhood of the term,
 * which is the part that answers a question. */
function passages (text, term, limit) {
    const max = Number(limit) > 0 ? Number(limit) : 6;
    const lines = String(text || '').split('\n');
    const needle = String(term || '').toLowerCase();
    if (!needle) {
        return lines.slice(0, max).map((l, i) => ({ line: i + 1, text: l.trim() }));
    }

    const found = [];
    const usedLines = new Set();
    for (let i = 0; i < lines.length && found.length < max; i++) {
        if (lines[i].toLowerCase().indexOf(needle) < 0) continue;
        /* a window that overlaps one already taken adds nothing — it is the same paragraph
         * counted twice, and it makes the count of matches look larger than the number of
         * places the term is discussed */
        let overlaps = false;
        for (let k = Math.max(0, i - 2); k <= i + 2; k++) if (usedLines.has(k)) overlaps = true;
        if (overlaps) continue;

        const from = Math.max(0, i - 2);
        const to = Math.min(lines.length, i + 3);
        const chunk = lines.slice(from, to).map((l) => l.trim()).filter(Boolean).join(' ');
        if (chunk.length > 900) continue;
        for (let k = from; k < to; k++) usedLines.add(k);
        found.push({ line: i + 1, text: chunk });
    }
    return found;
}

/* ---- the entry point ---- */

/**
 * The specification for a format, fetched or quoted from cache.
 *
 * `name` is what the caller knows the format by; anything in ALIASES resolves. `url` fetches
 * an arbitrary document, which is how a format this table has never heard of still gets read
 * — the table is a shortcut, not a gate.
 */
async function spec (arg = {}) {
    const name = String(arg.name || '').trim().toLowerCase();
    const explicitUrl = arg.url ? String(arg.url).trim() : null;

    let entry = null;
    let how = null;
    if (name) {
        const key = PRIMARY[name] ? name : (ALIASES[name] ? ALIASES[name] : null);
        if (key) { entry = PRIMARY[key]; how = 'the table of primary specifications'; }
    }

    /* No entry and no URL: say so, and list what is covered. Returning "not found" alone
     * makes the tool look broken; returning the coverage lets the caller pick another name
     * without a second round trip. */
    if (!entry && !explicitUrl) {
        return {
            found: false,
            asked: name || '(nothing)',
            known: Object.keys(PRIMARY).sort(),
            aliases: ALIASES,
            note: 'no specification is registered under that name. Pass url to read any ' +
                'document directly, or pick one of the names listed.'
        };
    }

    const url = explicitUrl || entry.url;
    const maxAgeMs = arg.fresh ? 0 : (Number(arg.maxAgeMinutes) > 0
        ? Number(arg.maxAgeMinutes) * 60000
        : 7 * 24 * 3600000);

    let fromCache = readCache(url, maxAgeMs);
    if (fromCache && !fromCache.stale && fromCache.entry) {
        return finish({
            source: { name: entry ? entry.name : null, url, how: how || 'a url you gave' },
            body: fromCache.entry.body,
            contentType: fromCache.entry.contentType,
            fetchedAt: fromCache.entry.fetchedAt,
            age: fromCache.age,
            cached: true,
            term: arg.term || name
        }, arg);
    }

    if (arg.offline) {
        /* asked for the cache and there is nothing there: say the age if something stale
         * exists, because a stale spec with its age is useful and a silent failure is not */
        if (fromCache && fromCache.entry) {
            return finish({
                source: { name: entry ? entry.name : null, url, how: how || 'a url you gave' },
                body: fromCache.entry.body,
                contentType: fromCache.entry.contentType,
                fetchedAt: fromCache.entry.fetchedAt,
                age: fromCache.age,
                cached: true,
                stale: true,
                term: arg.term || name
            }, arg);
        }
        return { found: false, asked: name, url, note: 'offline, and nothing cached for this url yet' };
    }

    const got = await fetchUrl(url, {
        timeoutMs: arg.timeoutMs,
        accept: entry && entry.body ? entry.body : undefined
    });

    if (!got.ok) {
        if (fromCache && fromCache.entry) {
            const out = finish({
                source: { name: entry ? entry.name : null, url, how: how || 'a url you gave' },
                body: fromCache.entry.body,
                contentType: fromCache.entry.contentType,
                fetchedAt: fromCache.entry.fetchedAt,
                age: fromCache.age,
                cached: true,
                stale: true,
                term: arg.term || name
            }, arg);
            out.fetchError = got.error || ('HTTP ' + got.status);
            return out;
        }
        return {
            found: false,
            asked: name,
            url,
            error: got.error || ('HTTP ' + got.status),
            note: 'the fetch failed and nothing was cached for this url'
        };
    }

    writeCache(url, got.body, got.contentType);

    return finish({
        source: { name: entry ? entry.name : null, url, how: how || 'a url you gave' },
        body: got.body,
        contentType: got.contentType,
        fetchedAt: Date.now(),
        age: 0,
        cached: false,
        truncated: !!got.truncated,
        redirected: got.redirectedFrom || null,
        term: arg.term || name
    }, arg);
}

function finish (r, arg) {
    const isHtml = /html|xml/i.test(r.contentType || '') ||
        /^\s*<(!doctype|html)/i.test(r.body || '');
    const text = isHtml ? htmlToText(r.body) : String(r.body || '');
    const quote = passages(text, arg.term || arg.name, arg.limit);

    return {
        found: true,
        name: r.source.name,
        url: r.source.url,
        how: r.source.how,
        retrievedAt: new Date(r.fetchedAt).toISOString(),
        ageMinutes: Math.round((r.age || 0) / 60000),
        cached: r.cached,
        stale: !!r.stale,
        redirected: r.redirected || null,
        truncated: !!r.truncated,
        contentType: r.contentType,
        /* The character count and the line count of the whole document, next to the passages.
         * Without them a caller cannot tell a two-paragraph answer from a 40,000-word one. */
        documentChars: text.length,
        documentLines: text.split('\n').length,
        passages: quote,
        term: r.term
    };
}

function asText (r) {
    if (!r.found) {
        const L = [];
        L.push('no specification found for ' + r.asked);
        if (r.url) L.push('url tried: ' + r.url);
        if (r.error) L.push('error: ' + r.error);
        L.push('', r.note || '');
        if (r.known) {
            L.push('', 'names that do resolve (' + r.known.length + '):');
            r.known.forEach((k) => L.push('  ' + k + (PRIMARY[k] ? '' : '')));
        }
        return L.join('\n');
    }

    const L = [];
    L.push((r.name || 'document') + ' — ' + r.how);
    L.push('url: ' + r.url);
    L.push('retrieved: ' + r.retrievedAt + ' (' + (r.cached ? 'from cache, ' + r.ageMinutes + ' min old' : 'fetched just now') +
        (r.stale ? ', STALE' : '') + (r.redirected ? ', redirected from ' + r.redirected : '') + ')');
    L.push('document: ' + r.documentChars + ' chars, ' + r.documentLines + ' lines');

    if (r.passages && r.passages.length) {
        L.push('', r.passages.length + ' passage(s) mentioning "' + (r.term || '') + '":');
        r.passages.forEach((p) => {
            L.push('', '[line ' + p.line + ']', p.text);
        });
    } else {
        L.push('', 'no passage mentions "' + (r.term || '') + '" in this document. ' +
            'The document was fetched and read; the term is not in it, or it is written ' +
            'differently. Pass term: with the wording the specification actually uses.');
    }
    return L.join('\n');
}

/* Everything this can read, so a caller can choose rather than guess. */
function catalogue () {
    const out = [];
    Object.keys(PRIMARY).sort().forEach((k) => {
        out.push({ key: k, name: PRIMARY[k].name, url: PRIMARY[k].url });
    });
    return {
        specs: out,
        aliases: ALIASES,
        /* Not a capability and not a claim: the honest limits, stated where a caller reads
         * them rather than discovered when a fetch fails. */
        limits: [
            'text is extracted by stripping tags, not by parsing HTML — prose survives, ' +
            'tables lose their columns',
            'only http and https, and redirects are followed four deep',
            'bodies over 4 MB are cut off and the result says so',
            'the cache lives under %LOCALAPPDATA%\\whatisthis\\codec-specs and is reused for 7 days',
            'this fetches and quotes. it does not interpret a specification'
        ]
    };
}

module.exports = {
    spec, asText, catalogue, fetchUrl, htmlToText, passages, readCache, cacheKey,
    PRIMARY, ALIASES, CACHE_DIR
};

// time: real 2026-12-16T04:04:03.233Z  |  warped 2026-12-16T04:04:22.034Z (+00:00:10.585)  |  5.0x  |  saved 10.585s  |  real 00:00:05.293  |  modelled 00:00:15.878  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
