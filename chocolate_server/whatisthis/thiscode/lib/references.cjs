'use strict';
/* thiscode — references.
 *
 * A reference is where a fact came from, and being able to check it. knowledge.cjs finds
 * and quotes; this says what exists, whether it may be quoted at all, and whether a citation
 * in an answer resolves to something real.
 *
 * The reason it is separate rather than part of the knowledge loader: a source can be
 * present, readable, quotable and still be the wrong thing to trust. machine.md is the
 * case in point — the installer rewrites it on every run, so a fact quoted from it can be
 * true when quoted and false tomorrow. That is a property of the source, not of the text,
 * and it belongs beside the list of sources where a reader will see it.
 *
 * Citations are checked, not assumed. An answer that says "see this-project.md:12" is only
 * better than no citation if the file exists and the section is in it. A citation that
 * resolves to nothing is worse than none, because it looks checked.
 */
const path = require('path');
const knowledge = require('./knowledge.cjs');

/* What kind of source this is, and therefore whether it can be quoted as fact. */
const TRUST = {
    /* Written by hand, about this project, changed deliberately. */
    knowledge: { quotable: true, trust: 'hand-written', why: 'project notes, changed deliberately' },
    /* Overwritten by the installer on every run. */
    machine: { quotable: false, trust: 'transient', why: 'rewritten by the installer on every run' },
    /* The gateway reports these. A model being listed is not a model that answers. */
    catalogue: { quotable: false, trust: 'claimed', why: 'listed by the gateway; servability is proven separately by a probe' },
    /* Measured by thiscode from real turns. */
    measured: { quotable: true, trust: 'measured', why: 'a real turn on this machine, with a timestamp' },
    /* Stated by this project's own documentation. Dated, and one file says to trust the
     * code over the docs, which is why these are quotable but marked as documentation. */
    docs: { quotable: true, trust: 'documented', why: 'the project says so; check the date against the code' }
};

/* Which kind a source is. Knowledge-base files that the installer owns are machine, not
 * knowledge — the path is the same and the difference is everything. */
function kindOf(file) {
    const base = path.basename(file || '');
    if (/^\d*-machine\.md$/i.test(base)) return 'machine';
    if (/^(AGENTS|RUNBOOK|ROOT_MAP)\.md$/i.test(base)) return 'docs';
    return 'knowledge';
}

/* Everything thiscode can point at, and whether it may be quoted. */
function list() {
    const k = knowledge.load();
    const refs = [];
    for (const s of k.sources) {
        const kind = kindOf(s.file);
        refs.push({
            file: s.file,
            kind,
            bytes: s.bytes || 0,
            skipped: s.skipped || null,
            quotable: !!s.bytes && TRUST[kind].quotable,
            trust: TRUST[kind].trust,
            why: s.skipped || TRUST[kind].why
        });
    }
    return {
        at: Date.now(),
        knowledgeDir: k.kbDir,
        projectRoot: k.projectRoot || null,
        chunks: k.chunks.length,
        errors: k.errors,
        counts: {
            total: refs.length,
            quotable: refs.filter(r => r.quotable).length,
            skipped: refs.filter(r => r.skipped).length
        },
        references: refs
    };
}

/* Resolve a citation to the text it claims.
 *
 * Accepts the two forms thiscode emits: `file.md` and `file.md#3` for the third section.
 * Returns what it found rather than throwing, because the caller is checking an answer and
 * a throw here would be the check failing instead of the citation. */
function resolve(citation) {
    const raw = String(citation || '').trim();
    if (!raw) return { ok: false, citation: raw, error: 'empty citation' };

    const hash = raw.indexOf('#');
    const file = hash === -1 ? raw : raw.slice(0, hash);
    const wantSection = hash === -1 ? null : Number(raw.slice(hash + 1));
    const c = knowledge.load();

    /* Chunk ids carry the knowledge-base prefix (`knowledge/knowledge/x.md#3`) while a
     * person writes `knowledge/x.md`, and so do the file paths thiscode quotes into
     * memory. Matching exactly made the bare form look like a missing file — which is the
     * worst answer to give about a file that is sitting right there. So: exact first, then
     * by path ending, and a suffix must still match a whole path segment. */
    const endsWith = (candidate, want) =>
        candidate === want || candidate.endsWith('/' + want) || candidate.endsWith('\\' + want);

    const sectionId = (f) => (wantSection ? f + '#' + wantSection : null);
    let chunk = c.chunks.find(x => x.id === raw) || null;
    if (!chunk) {
        chunk = c.chunks.find(x => endsWith(x.file, file) &&
            (!wantSection || x.id === sectionId(x.file))) || null;
    }
    if (!chunk) {
        /* Still nothing. Say which of the two it is: a file that exists but is not quotable
         * is a different problem from a file that does not exist, and only one of them is
         * the answer's fault. */
        const listed = c.sources.find(s => endsWith(s.file, file));
        if (listed) {
            return {
                ok: false, citation: raw, file,
                error: listed.skipped
                    ? 'listed but not quotable: ' + listed.skipped
                    : (wantSection ? 'the file has no section #' + wantSection : 'the file has no such section')
            };
        }
        return { ok: false, citation: raw, error: 'no such source', file };
    }
    return {
        ok: true,
        citation: raw,
        file: chunk.file,
        kind: kindOf(chunk.file),
        chars: chunk.text.length,
        excerpt: chunk.text.slice(0, 240)
    };
}

/* Check every citation in an answer at once. Returns them separately from the verdict,
 * so a reader can see which one failed rather than being told the answer is unsound. */
function check(answer) {
    const text = String(answer || '');
    /* Both bare filenames and the anchored form. Anchored first so `a.md#2` is not read
     * as a citation to `a.md`. */
    const seen = new Set();
    const found = [];
    const re = /([\w./-]+\.md(?:#\d+)?)/g;
    let m;
    while ((m = re.exec(text))) {
        const c = m[1];
        if (seen.has(c)) continue;
        seen.add(c);
        found.push(resolve(c));
    }
    return {
        citations: found,
        total: found.length,
        resolved: found.filter(c => c.ok).length,
        broken: found.filter(c => !c.ok),
        /* No citation at all is its own finding, not a pass. An uncited answer from a
         * system built around citable sources is the thing worth noticing. */
        uncited: found.length === 0
    };
}

module.exports = { list, resolve, check, kindOf, TRUST };

// time: real 2026-12-16T04:04:04.424Z  |  warped 2026-12-16T04:04:25.608Z (+00:00:12.968)  |  5.0x  |  saved 12.968s  |  real 00:00:06.484  |  modelled 00:00:19.452  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
