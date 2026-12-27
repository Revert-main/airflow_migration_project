'use strict';
/* thiscode — the knowledge layer.
 *
 * Fills the {{MEMORY}} section of This-Project.txt, which has been declared in the
 * message format since it was written and has never had anything put in it.
 *
 * What counts as knowledge here is deliberately narrow: the personal knowledge base and
 * this project's own orientation files. It is NOT the model — the model already knows what
 * a DAG is. What it does not know is which DAGS are on this box, what port the portal
 * answers on, and what was found to be wrong about them last week. That is what goes in.
 *
 * Two rules that shaped the design, both learned the hard way elsewhere in this project:
 *
 *  - A cited excerpt and no excerpt are different answers. Every chunk carries the file it
 *    came from, because an answer that cannot be checked is an answer you have to take on
 *    faith, and this codebase's whole problem this month was claims that looked healthy.
 *
 *  - Irrelevant memory is worse than none. The model treats whatever it is given as
 *    relevant. So selection is by term overlap and a hard budget, and when nothing scores
 *    the section is omitted rather than padded with the largest files.
 *
 * machine.md is readable and is excluded on purpose: the installer overwrites it on
 * every run, so a fact quoted from it can be true when quoted and false tomorrow. It is
 * listed as a source so its absence is visible rather than silent.
 */
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const THISCODE_DIR = path.resolve(HERE, '..');

/* Searched rather than counted in "..", for the same reason core.cjs does it: the repo tree
 * and the installed tree are a different depth and a fixed count works in one and silently
 * reads nothing in the other. */
function findUp(name, maxLevels = 6, start = HERE) {
    let dir = start;
    for (let i = 0; i < maxLevels; i++) {
        const p = path.join(dir, name);
        if (fs.existsSync(p)) return p;
        const up = path.dirname(dir);
        if (up === dir) break;
        dir = up;
    }
    return null;
}

/* Where the project's own orientation files live.
 *
 * Searched upward first, which is right in the repo and wrong in the install: the installed
 * tree is F:\Program Files\whatisthis\app\whatisthis\thiscode and the docs are three
 * directories away in the repo, not above it. So the first version loaded the knowledge base
 * and silently loaded no project docs at all in production — 28 chunks instead of 81, with
 * an error string in the response that nobody reads unless they go looking.
 *
 * config.json can name the directory outright. An absent directory is reported, never
 * treated as "there is nothing to know". */
function projectDocsDir() {
    const named = (configOf().projectDocs || '');
    if (named) {
        const p = path.isAbsolute(named) ? named : path.resolve(THISCODE_DIR, named);
        if (fs.existsSync(p)) return p;
    }
    const up = findUp('AGENTS.md') || findUp('RUNBOOK.md');
    return up ? path.dirname(up) : null;
}

/* Read without requiring core, which requires nothing from this file and would be a cycle
 * for the sake of one settings lookup. core.config() is the real loader; this only needs
 * the one field and must not fail if core is mid-initialisation. */
function configOf() {
    try { return JSON.parse(fs.readFileSync(path.join(path.resolve(HERE, '..'), 'config.json'), 'utf8')); }
    catch (e) { return {}; }
}

/* Probed at load: the KB moved F: -> C: in the 2026-12 migration and the other
   Windows boot swaps letters, so neither literal is safe as a default. */
const KB_DIR = process.env.WT_KB_DIR || (() => {
    for (const d of ['C:', 'F:']) {
        const p = d + '\\Users\\User\\whatisthis-knowledge';
        if (fs.existsSync(p)) return p;
    }
    return 'C:\\Users\\User\\whatisthis-knowledge';
})();

/* Files that are deliberately not quoted, and why — one reason each, because "skipped"
 * with no reason is indistinguishable from a file that could not be read. */
const KB_SKIP_REASON = 'rewritten by the installer on every run';
/* Matched by shape, not by name: the knowledge base numbers its files so they sort, so the
 * file the installer rewrites here is 05-machine.md and on a box that never numbered them
 * it is machine.md. Both are the same file with the same reason attached. */
function kbSkipReason(name) {
    if (/^\d*-machine\.md$/i.test(String(name || ''))) return KB_SKIP_REASON;
    return KB_SKIP[name] || null;
}
const KB_SKIP = {
    /* The installer overwrites this on every run. A fact quoted from it can be true when
     * quoted and false tomorrow. */
    'machine.md': KB_SKIP_REASON,
    /* Rules for how the bot answers, not facts about this machine. Quoting it would fill
     * the knowledge section with instructions the prompt already carries. */
    'README.md': 'instructions for the bot, not facts about the machine'
};

/* Orientation files, in the order they are worth reading. ROOT_MAP.md is dated and
 * AGENTS.md says to trust the code over the docs, which is recorded in the knowledge file
 * rather than assumed here. */
const PROJECT_DOCS = ['AGENTS.md', 'RUNBOOK.md', 'ROOT_MAP.md'];

let cache = { at: 0, chunks: [], sources: [], errors: [] };
const CACHE_MS = 30000;

/* Markdown split into chunks that can be quoted whole. Split on headings so a chunk is a
 * section, not a screenful: half a section is a fact with its caveat in the next chunk,
 * which is how a caution gets quoted without the caution. */
function splitSections(text, maxChars = 2200) {
    const lines = String(text).replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let head = '', buf = [];
    const flush = () => {
        const body = buf.join('\n').trim();
        if (body) out.push((head ? '## ' + head + '\n' : '') + body);
        buf = [];
    };
    for (const line of lines) {
        const h = /^#{1,3}\s+(.*)$/.exec(line);
        if (h) { flush(); head = h[1].trim(); continue; }
        buf.push(line);
        /* A heading-free file still has to be cut somewhere, or the first chunk is the whole
         * thing and a citation points at 20KB of document. */
        if (buf.join('\n').length > maxChars) { out.push((head ? '## ' + head + '\n' : '') + buf.join('\n').trim()); buf = []; }
    }
    flush();
    return out.filter(s => s.trim().length > 40);
}

function load() {
    if (Date.now() - cache.at < CACHE_MS && cache.chunks.length) return cache;
    const chunks = [], sources = [], errors = [];

    const walk = (dir, label, depth) => {
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
        catch (e) { errors.push(label + ': ' + e.message); return; }
        for (const ent of entries) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (depth < 3) walk(full, label + '/' + ent.name, depth + 1);
                continue;
            }
            if (!/\.md$/i.test(ent.name)) continue;
            const rel = label + '/' + ent.name;
            const skipReason = kbSkipReason(ent.name);
            if (skipReason) { sources.push({ file: rel, skipped: skipReason }); continue; }
            let text;
            try { text = fs.readFileSync(full, 'utf8'); }
            catch (e) { errors.push(rel + ': ' + e.message); continue; }
            if (text.trim().length < 40) { sources.push({ file: rel, skipped: 'empty' }); continue; }
            sources.push({ file: rel, bytes: text.length });
            splitSections(text).forEach((s, i) => chunks.push({ id: rel + '#' + (i + 1), file: rel, text: s }));
        }
    };
    if (fs.existsSync(KB_DIR)) walk(KB_DIR, 'knowledge', 0);
    else errors.push('knowledge base not found: ' + KB_DIR);

    const projectRoot = projectDocsDir();
    if (projectRoot) {
        for (const name of PROJECT_DOCS) {
            const p = path.join(projectRoot, name);
            if (!fs.existsSync(p)) { sources.push({ file: name, skipped: 'absent' }); continue; }
            let text;
            try { text = fs.readFileSync(p, 'utf8'); } catch (e) { errors.push(name + ': ' + e.message); continue; }
            sources.push({ file: name, bytes: text.length, project: true });
            splitSections(text).forEach((s, i) => chunks.push({ id: name + '#' + (i + 1), file: name, text: s }));
        }
    } else errors.push('project orientation files not found above ' + HERE);

    cache = { at: Date.now(), chunks, sources, errors, projectRoot, kbDir: KB_DIR };
    return cache;
}

/* Terms worth matching on. Thai has no spaces, so the whole question cannot be split into
 * words reliably; the Latin and digit runs are taken whole and Thai is matched as
 * substrings, which is crude and works because the questions are short. */
function terms(q) {
    const out = new Set();
    const latin = String(q || '').toLowerCase().match(/[a-z0-9_.-]{2,}/g) || [];
    for (const w of latin) out.add(w);
    const thai = String(q || '').match(/[\u0E00-\u0E7F]{3,}/g) || [];
    for (const t of thai) out.add(t);
    return [...out];
}

/* Score by how many of the question's terms appear in a chunk. No weighting and no
 * embedding: the corpora here are a dozen files, and anything cleverer would be harder to
 * explain than the thing it replaced. The point is that a citation comes with the answer,
 * not that retrieval is good. */
function search(query, limit = 4) {
    const c = load();
    const t = terms(query);
    if (!t.length) return [];
    const scored = [];
    for (const ch of c.chunks) {
        const low = ch.text.toLowerCase();
        let hits = 0;
        for (const term of t) if (low.indexOf(term) !== -1) hits++;
        if (!hits) continue;
        /* Normalised so a long document cannot win on length alone, with the number of terms
         * matched as the primary signal. */
        scored.push({ chunk: ch, hits, score: hits / Math.sqrt(Math.max(60, ch.text.length)) });
    }
    scored.sort((a, b) => b.hits - a.hits || b.score - a.score);
    return scored.slice(0, limit).map(s => s.chunk);
}

/* The section the message format already names. Omitted entirely when nothing scores —
 * a padded section teaches the model that {{MEMORY}} is always noise. */
function render(query, opts = {}) {
    const picked = search(query, opts.limit || 4);
    if (!picked.length) return '';
    const budget = opts.budgetChars || 6000;
    const parts = [];
    let used = 0;
    for (const ch of picked) {
        const block = '### ' + ch.file + '\n' + ch.text;
        if (used + block.length > budget) break;
        parts.push(block);
        used += block.length;
    }
    if (!parts.length) return '';
    return [
        'KNOWLEDGE FROM THIS MACHINE — quoted, so a claim can be checked against the file',
        '',
        parts.join('\n\n'),
        '',
        'Cite the file above when you use it. If the question is not answered by anything',
        'here, say so plainly rather than filling the gap from memory.'
    ].join('\n');
}

module.exports = { load, search, render, splitSections, terms, KB_DIR, KB_SKIP, findUp };

// time: real 2026-12-26T13:03:20.099Z  |  warped 2026-12-26T13:03:20.579Z (+00:00:00.301)  |  5.0x  |  saved 0.301s  |  real 00:00:00.151  |  modelled 00:00:00.452  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
