'use strict';

/* Sara Modal hub runner. The /hub page is data-driven: GROUPS in pages/index.html
   renders ~100 cards across 9 groups, but a card is only a link. This module
   parses the SAME array the page renders, walks every group and card with a real
   HTTP request, AND -- with drill=true -- "clicks into" each topic page to read
   its inner links and unfinished-work signals. Paths come only from the parsed
   file and from href/src attributes filtered through safePath: a caller cannot
   inject a URL, so this is not an SSRF surface. Read-only GET, never a mutation. */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const INDEX = path.join(ROOT, 'pages', 'index.html');
const PORT = process.env.PORT || 80;
const MAX_HTML = 300000;
const MAX_LINKS = 24;
const MAX_WORK = 12;
const MAX_NESTED = 3;

/* Parse the literal card('icon','Name','/path','desc','access') calls and the
   group headers that contain them, preserving the page's own ordering.

   The cards array closes with `]}` — on its own line in most groups, but the
   docs group closes on the same line as its last card (`…','token')]},`).
   Requiring a newline there made the lazy body run past this group and swallow
   the next one: docs absorbed System & Infra, so the page rendered one more
   group than this parser reported (measured 2026-12-11: page 10, parser 9).
   Match the array's own `]` instead of a line shape. */
function parseGroups() {
    const src = fs.readFileSync(INDEX, 'utf8');
    const groups = [];
    const groupRe = /\{\s*id:\s*'([^']+)'\s*,\s*title:\s*'([^']*)'[\s\S]*?cards:\s*\[([\s\S]*?)\]\s*\}/g;
    let gm;
    while ((gm = groupRe.exec(src)) !== null) {
        const cards = [];
        const cardRe = /card\('[^']*','([^']*)','([^']*)','([^']*)','([^']*)'\)/g;
        let cm;
        while ((cm = cardRe.exec(gm[3])) !== null) {
            cards.push({ name: cm[1], path: cm[2], desc: cm[3], access: cm[4] });
        }
        if (cards.length) groups.push({ id: gm[1], title: gm[2], count: cards.length, cards });
    }
    return groups;
}

let cache = { at: 0, groups: [] };
function groups() {
    if (cache.groups.length && Date.now() - cache.at < 60000) return cache.groups;
    cache = { at: Date.now(), groups: parseGroups() };
    return cache.groups;
}

function safePath(p) {
    if (typeof p !== 'string') return null;
    /* A hub card may point at an in-page anchor (/vscode#live, /#account).
       Strip fragment/query first, then validate the remaining local path. */
    const clean = p.split('#')[0].split('?')[0];
    /* A leading double slash is a protocol-relative URL: new URL('//evil/x',
       base) resolves to a DIFFERENT host, so it must not pass as a local path.
       Doctor caught this hole on 2026-11-26 -- fix the guard, not the test. */
    if (clean.startsWith('//') || clean.startsWith('/\\')) return null;
    if (!/^\/[A-Za-z0-9_\-\/]*$/.test(clean)) return null;   // no scheme, query, backslash or dot
    if (clean.includes('..')) return null;
    return clean;
}

/* Only local, same-origin href/src values survive; cap keeps the payload sane. */
function extractLinks(html) {
    const out = [];
    const re = /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
        const raw = m[1].split('#')[0].split('?')[0];
        const p = safePath(raw);
        if (p && p !== '/' && out.indexOf(p) === -1) out.push(p);
        if (out.length >= MAX_LINKS) break;
    }
    return out;
}

const WORK_MARKERS = [
    { id: 'todo', re: /\b(?:TODO|FIXME|XXX|HACK|WIP)\b/gi },
    { id: 'pending', re: /\b(?:pending|not configured|not set|coming soon|unimplemented)\b/gi },
    /* 'checking...' marker removed 2026-12-12: it matched the static
       placeholder pill on 11+ pages (dashboard/index/sara/python/...),
       so every hub-run reported permanent false work (measured on
       /terminal + /control). A truly stuck checking state still surfaces
       through doctor/status routes, which measure live, not static HTML. */
    { id: 'broken', re: /\b(?:failed|unreachable|error|exception)\b/gi },
    { id: 'checkbox', re: /\[ \]/g },
    /* Thai escapes keep this file ASCII-quotable. Only actionable "not run"
       or "not done" states are work; "not have" and "do not know" are prose. */
    { id: 'thai-pending', re: /(?:\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E44\u0E14\u0E49(?:\u0E23\u0E31\u0E19|\u0E17\u0E33|\u0E40\u0E2A\u0E23\u0E47\u0E08)|\u0E22\u0E31\u0E07\u0E17\u0E33\u0E44\u0E21\u0E48\u0E40\u0E2A\u0E23\u0E47\u0E08|\u0E23\u0E2D\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19\u0E01\u0E32\u0E23|\u0E1C\u0E34\u0E14\u0E1E\u0E25\u0E32\u0E14)/gu }
];

/* Strip script/style/attributes so a JS variable named "error" is not work.
   A select option is a control, not a failure. A real checkbox is carried
   through tag stripping as a sentinel, then restored after literal "[ ]"
   keycaps are removed, so only a real checkbox becomes a work marker. */
function visibleText(html) {
    return String(html || '')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<option\b[^>]*>[\s\S]*?<\/option>/gi, ' ')
        .replace(/<input\b[^>]*\btype\s*=\s*["']?checkbox["']?[^>]*>/gi, '@@CB@@')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\[\s*\]/g, ' ')
        .replace(/@@CB@@/g, '[ ]')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/\s+/g, ' ')
        .slice(0, MAX_HTML);
}

function findWork(text) {
    const out = [];
    for (const marker of WORK_MARKERS) {
        marker.re.lastIndex = 0;
        let m;
        let n = 0;
        while ((m = marker.re.exec(text)) !== null && n < 4) {
            out.push({ kind: marker.id, snippet: text.slice(Math.max(0, m.index - 40), m.index + 90).trim() });
            n++;
        }
    }
    return out.slice(0, MAX_WORK);
}

async function fetchPage(urlPath, ms) {
    const r = await fetch('http://127.0.0.1:' + PORT + urlPath, {
        method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(ms || 6000)
    });
    const text = r.status >= 200 && r.status < 300 ? (await r.text()).slice(0, MAX_HTML) : '';
    return { status: r.status, text };
}

/* Redirects are followed above, so only a final 2xx is proof of a live card.
   Counting an unfollowed 3xx as up reported redirects to nowhere as healthy. */
function isUp(status) { return status >= 200 && status < 300; }

async function probeOne(card, drill, nestedLimit) {
    const urlPath = safePath(card.path);
    if (!urlPath) return Object.assign({}, card, { status: 0, ok: false, ms: 0, error: 'unsafe path' });
    const t0 = Date.now();
    try {
        const r = await fetch('http://127.0.0.1:' + PORT + urlPath, {
            method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(6000)
        });
        const ok = isUp(r.status);
        const text = r.status >= 200 && r.status < 300 ? (await r.text()).slice(0, MAX_HTML) : '';
        const out = Object.assign({}, card, { status: r.status, ok, ms: Date.now() - t0,
            redirect: r.status >= 300 && r.status < 400 ? (r.headers.get('location') || '') : '' });
        if (drill && text) {
            const links = extractLinks(text);
            const work = findWork(visibleText(text));
            const chosen = links.filter(p => p !== urlPath).slice(0, Math.min(nestedLimit || 0, MAX_NESTED));
            const nested = [];
            for (const p of chosen) {
                try {
                    const child = await fetchPage(p, 4000);
                    nested.push({ path: p, status: child.status, ok: isUp(child.status),
                        work: child.text ? findWork(visibleText(child.text)).length : 0 });
                } catch (e) {
                    nested.push({ path: p, status: 0, ok: false, work: 0, error: String(e.message).slice(0, 80) });
                }
            }
            out.inner = { links, links_total: links.length, work, work_total: work.length, nested };
        }
        return out;
    } catch (e) {
        return Object.assign({}, card, { status: 0, ok: false, ms: Date.now() - t0, error: String(e.message).slice(0, 120) });
    }
}

async function walkGroup(group, limit, drill, nestedLimit) {
    const results = [];
    /* Sequential inside a group: "walk topic by topic" is the requested shape,
       and bounded work per topic keeps a slow page from stalling the whole run. */
    for (const card of group.cards) {
        results.push(await probeOne(card, drill, nestedLimit));
        if (limit && results.length >= limit) break;
    }
    const up = results.filter(r => r.ok).length;
    const down = results.length - up;
    const inner = results.filter(r => r.inner);
    return {
        id: group.id, title: group.title, total: results.length, up, down,
        ok: down === 0,
        avg_ms: results.length ? Math.round(results.reduce((s, r) => s + r.ms, 0) / results.length) : 0,
        inner: drill ? {
            topics: inner.length,
            links: inner.reduce((n, r) => n + r.inner.links_total, 0),
            work: inner.reduce((n, r) => n + r.inner.work_total, 0),
            nested: inner.reduce((n, r) => n + r.inner.nested.length, 0)
        } : null,
        cards: results
    };
}

async function run(opts) {
    const options = opts || {};
    const all = groups();
    const only = options.group ? String(options.group) : null;
    const selected = only ? all.filter(g => g.id === only) : all;
    if (!selected.length) return { ok: false, error: 'unknown group', groups: all.map(g => ({ id: g.id, title: g.title })) };
    const drill = options.drill === true;
    const nestedLimit = Math.min(Math.max(parseInt(options.nested, 10) || 0, 0), MAX_NESTED);
    const out = [];
    for (const g of selected) out.push(await walkGroup(g, options.limit, drill, nestedLimit));
    const cards = out.reduce((n, g) => n + g.total, 0);
    const up = out.reduce((n, g) => n + g.up, 0);
    return {
        ok: cards === up,
        at: new Date().toISOString(),
        drill,
        groups: out,
        summary: { groups: out.length, cards, up, down: cards - up,
            avg_ms: out.length ? Math.round(out.reduce((s, g) => s + g.avg_ms, 0) / out.length) : 0,
            inner: drill ? out.reduce((n, g) => n + (g.inner ? g.inner.work : 0), 0) : null }
    };
}

module.exports = { parseGroups, groups, probeOne, walkGroup, run, safePath, extractLinks, visibleText, findWork };
