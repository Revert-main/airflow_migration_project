'use strict';

/**
 * whatisthis — knowledge index.
 *
 * The assistant is only as useful as what it actually knows about this machine, so
 * the first thing it gets is a real index of the real files: the portal server, the
 * PowerShell / GCS / Mode-Chat layer, and every project folder on the box.
 *
 * Design constraints, all of them learned the hard way on this box:
 *   - No embeddings service. There is no embedding model to call, and pulling one in
 *     would mean another multi-gigabyte download on a machine with ~3 GB free. So
 *     search is lexical: BM25 over code/English tokens plus a substring pass that
 *     handles Thai, which has no spaces to tokenise on. That substring pass is not a
 *     compromise, it is what makes Thai questions work at all.
 *   - The index must be buildable on a cold box with no network. Pure Node, no deps.
 *   - It must not eat the disk. Five `data\svc_*.err.log` files in this project are
 *     2.4 GB each; indexing those would produce 12 GB of useless text and take hours.
 *     Anything over MAX_FILE_BYTES is skipped and counted, not silently ignored.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_FILE_BYTES = 512 * 1024;      // per file
const MAX_CHUNK_CHARS = 1400;            // ~350 tokens of code, still one idea
const CHUNK_OVERLAP_LINES = 2;
const MAX_FILES_PER_ROOT = 6000;

/* Extensions worth reading. Anything not listed is binary, a build artefact, or a
   document format we cannot usefully quote. */
const TEXT_EXT = new Set([
    '.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.py', '.ps1', '.psm1', '.psd1',
    '.cmd', '.bat', '.sh', '.bash', '.zsh', '.fish', '.sql', '.html', '.htm', '.css',
    '.scss', '.json', '.jsonc', '.json5', '.yml', '.yaml', '.toml', '.ini', '.cfg',
    '.conf', '.env', '.md', '.mdx', '.txt', '.rst', '.xml', '.csv', '.tsv', '.svg',
    '.gitignore', '.dockerfile', '.editorconfig'
]);

/* Files with no extension that are still plain text and worth having. */
const TEXT_BASENAMES = new Set([
    'dockerfile', 'makefile', 'readme', 'license', 'procfile', 'justfile', 'cmakelists.txt'
]);

/* Path fragments that are never knowledge. Ordered by how expensive they are to
   walk, not alphabetically. */
const SKIP_DIRS = new Set([
    'node_modules', '.git', '.svn', '.hg', '__pycache__', '.venv', 'venv', 'env',
    'site-packages', 'dist', 'out', 'build', 'target', '.next', '.nuxt', '.cache',
    '.gradle', '.nuget', '.m2', '.cargo', '.rustup', '.npm', '.pnpm-store', '.yarn',
    'coverage', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.idea',
    '.vs', '.vscode', '.vscode-server', '.codeoss', '.history', '.idea-workspace',
    'models', 'model', 'blobs', 'checkpoints', 'logs', 'log', 'tmp', 'temp',
    '.ollama', '.lmstudio', '.local', '.gemini', '.claude', '.codex', '.cline',
    '.copilot', '.wakatime', '.platformio', '.ssh', 'Windows', 'System32'
]);

/* Extensions that are text by suffix but worthless as knowledge at this size. */
const SKIP_EXT = new Set(['.log', '.err', '.out', '.etl', '.dmp', '.bin', '.map']);

/* Whole subtrees that are duplicated copies or machine state rather than the project. */
const SKIP_PATH_RE = [
    /(^|[\\/])uploads([\\/])/i,                    // a copy of the project
    /(^|[\\/])infinity_memory([\\/])/i,           // append-only logs
    /(^|[\\/])deploy_out([\\/])/i,                // build output
    /(^|[\\/])element([\\/])\.codeoss/i,
    /(^|[\\/])(bin|obj)([\\/])/i
];

const STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'has',
    'have', 'had', 'not', 'but', 'you', 'your', 'our', 'its', 'it', 'is', 'be', 'to',
    'of', 'in', 'on', 'at', 'as', 'by', 'or', 'an', 'we', 'i', 'they', 'them', 'can',
    'do', 'does', 'did', 'how', 'what', 'where', 'when', 'which', 'who', 'why', 'if',
    'then', 'so', 'no', 'yes', 'am', 'pm'
]);

/* ------------------------------------------------------------------ text */

function looksBinary(buf) {
    const n = Math.min(buf.length, 4096);
    for (let i = 0; i < n; i++) {
        const c = buf[i];
        // NUL is the giveaway; a high density of control bytes is the other half
        if (c === 0) return true;
    }
    let ctrl = 0;
    for (let i = 0; i < n; i++) {
        const c = buf[i];
        if (c < 9 || (c > 13 && c < 32)) ctrl++;
    }
    return ctrl / n > 0.08;
}

/* cp874 is still in use on this box and `Get-Content` will silently mangle it, so
   fall back through the legacy Thai codepage before giving up. */
function decode(buf) {
    /* BOMs first: UTF-16 is full of NUL bytes, so looksBinary below would call every
       Unicode-saved file binary and the BOM branches would be dead code — which is
       exactly what happened to every PowerShell-Unicode file on the box. */
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
        return buf.toString('utf16le', 2).replace(/\0/g, '');
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
        const swapped = Buffer.from(buf);
        swapped.swap16();
        return swapped.toString('utf16le', 2).replace(/\0/g, '');
    }
    if (looksBinary(buf)) return null;
    let s = buf.toString('utf8');
    if (s.indexOf('\ufffd') !== -1) {
        try { s = new TextDecoder('windows-874').decode(buf); } catch (e) { /* keep utf8 */ }
    }
    return s;
}

function eligible(file, rel) {
    const base = path.basename(file).toLowerCase();
    const ext = path.extname(base);
    if (SKIP_EXT.has(ext)) return 'log/output';
    if (ext === '' && !TEXT_BASENAMES.has(base.replace(/^\./, ''))) return null; // unknown, skip silently
    if (ext !== '' && !TEXT_EXT.has(ext)) return 'not a text type';
    for (const re of SKIP_PATH_RE) if (re.test(rel)) return 'generated copy';
    if (file.includes(path.join('.git', ''))) return 'vcs';
    return null;
}

/* ------------------------------------------------------------------ collect */

function collect(root, opts) {
    const list = [];
    const skipped = Object.create(null);
    const bump = why => { skipped[why] = (skipped[why] || 0) + 1; };
    const onlyTop = !!(opts && opts.onlyTop);
    const onlyExt = opts && opts.onlyExt ? new Set(opts.onlyExt.map(e => e.toLowerCase())) : null;
    const exclude = opts && opts.exclude ? opts.exclude.map(e => new RegExp(e, 'i')) : [];
    let budget = MAX_FILES_PER_ROOT;

    const stack = [{ dir: root, depth: 0 }];
    const maxDepth = (opts && opts.maxDepth) || 12;
    while (stack.length && budget > 0) {
        const { dir, depth } = stack.pop();
        if (depth > maxDepth) continue;
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { bump('unreadable folder'); continue; }
        for (const e of entries) {
            if (budget <= 0) break;
            const full = path.join(dir, e.name);
            if (e.isDirectory()) {
                if (onlyTop) continue;                 // this source is one folder, not a tree
                if (SKIP_DIRS.has(e.name)) continue;
                stack.push({ dir: full, depth: depth + 1 });
                continue;
            }
            if (!e.isFile()) continue;
            const rel = path.relative(root, full);
            let size = 0;
            try { size = fs.statSync(full).size; } catch (err) { bump('stat failed'); continue; }
            if (onlyExt && !onlyExt.has(e.name.toLowerCase().slice(e.name.lastIndexOf('.')))) {
                if (onlyExt && !onlyExt.has(path.extname(e.name).toLowerCase())) continue;
            }
            for (const re of exclude) if (re.test(rel)) { bump('covered by a narrower source'); continue; }
            const why = eligible(full, rel);
            if (why) { bump(why); continue; }
            if (size > MAX_FILE_BYTES) { bump('over ' + Math.round(MAX_FILE_BYTES / 1024) + ' KB'); continue; }
            list.push({ path: full, rel, size });
            budget--;
        }
    }
    if (budget <= 0) bump('per-root file cap reached');
    return { files: list, skipped };
}

/* ------------------------------------------------------------------ chunk */

/* Lines that are interface furniture rather than documentation.
 *
 * This matters more than it looks. The assistant's own page has a textarea whose
 * placeholder lists two example questions, verbatim, next to the code that answers
 * them. Ask either question and the best match is the placeholder that *asks* it rather
 * than anything that *answers* it. The example wins on every ranking tried — idf,
 * length normalisation, phrase weighting — because it is a short chunk containing the
 * whole question.
 *
 * The fix is to keep them out of the index, not to out-rank them. A placeholder, a
 * class name and a CSS rule tell the reader nothing about this machine; the RUNBOOK
 * paragraph that answers the question does. */
const CHROME_LINE = [
    /^\s*<(textarea|input|button|option|label|select)\b/i,
    /\bplaceholder\s*=/i,
    /^\s*<meta\b/i,
    /^\s*\.[\w-]+\s*\{[^}]*\}\s*$/,          /* a lone CSS rule */
    /^\s*--(bg|ink|line|accent|font|pad)[\w-]*\s*:/i
];

function isChrome(line) {
    const t = line.trim();
    if (!t) return false;
    for (const re of CHROME_LINE) if (re.test(t)) return true;
    return false;
}

function chunkText(text, startLine) {
    const lines = text.split(/\r?\n/);
    const chunks = [];
    let buf = [];
    let from = startLine;
    let line = startLine;

    const flush = () => {
        if (!buf.length) return;
        const body = buf.join('\n');
        if (body.trim().length >= 40) {
            chunks.push({ from: from, to: line, text: body });
        }
        // keep a little context across the seam
        buf = buf.slice(Math.max(0, buf.length - CHUNK_OVERLAP_LINES));
        from = line - buf.length + 1;
    };

    for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        line = startLine + i;
        /* dropped from the index, but it still advances the line counter so every
           citation points at the real line in the real file */
        if (isChrome(l)) continue;
        if (!buf.length) from = line;
        buf.push(l);
        const len = buf.reduce((a, b) => a + b.length + 1, 0);
        if (len >= MAX_CHUNK_CHARS) flush();
    }
    if (buf.length) {
        const body = buf.join('\n');
        if (body.trim().length >= 40) chunks.push({ from: from, to: line, text: body });
    }
    return chunks;
}

/* ------------------------------------------------------------------ tokens */

function tokenize(s) {
    const out = [];
    const re = /[A-Za-z_][A-Za-z0-9_]{1,}/g;
    let m;
    while ((m = re.exec(s))) {
        const t = m[0].toLowerCase();
        if (t.length < 2 || STOPWORDS.has(t)) continue;
        out.push(t);
    }
    // split snake_case / kebab-code into parts too
    const parts = /[a-z][a-z0-9]{2,}/g;
    const base = out.slice();
    while ((m = parts.exec(s))) {
        const t = m[0].toLowerCase();
        if (!STOPWORDS.has(t) && base.indexOf(t) === -1) out.push(t);
    }
    return out;
}

/* Thai has no spaces, so tokenising it into words needs a dictionary we do not have.
   Instead we keep the query's thai runs whole and score them by containment. */
const THAI_RUN = /[\u0E00-\u0E7F]{2,}/g;

/**
 * Split Thai into terms worth substring-matching.
 *
 * Thai is written without spaces, so a plain run matcher returns the entire question as
 * one term, and a whole Thai sentence will never appear verbatim in any file. The Thai
 * half of search silently returned zero hits.
 *
 * There is no Thai word segmenter available here and pulling one in is not worth it, so
 * this does what actually works on text: keep the full run (an exact phrase match is
 * still the strongest signal when it does hit), and add the run's *syllable-ish*
 * pieces. Thai syllables cluster around 3-5 characters and real words are 1-4 of them,
 * so sliding 4-character windows recover common words from inside a longer run, while a
 * window that straddles a word boundary just fails to match, which costs nothing.
 *
 * Two refinements came out of measuring it, not out of theory:
 *
 *  - A fragment that straddles a word boundary matches nothing, but a fragment that *is*
 *    a common Thai word matches almost every file. Those are worth almost nothing: they
 *    rank the assistant's own HTML above the RUNBOOK that actually documents the
 *    setting. Filler is filtered by a small stoplist, and what survives is scored by how
 *    *rare* it is across the corpus, using the same idf reasoning as the token half.
 *  - The full run is kept, because an exact phrase is still the strongest signal.
 *
 * The fragments are capped so a 60-character question does not turn into hundreds of
 * substring scans over every document.
 */
const THAI_FILLER = new Set([
    'อยู่', 'อยู่ไ', 'ยู่ไ', 'ไฟล์', 'ฟล์ไ', 'ล์ไห', 'ไหน', 'หรือ', 'รืออ', 'ที่ไ',
    'ทำอะ', 'อะไร', 'กับ', 'ับหนึ', 'บหนึ', 'หนึ่', 'เรา', 'ของ', 'งที่', 'ให้',
    'ต้อง', 'ต้องแ', 'จะไ', 'เป็น', 'นการ', 'การ', 'แล้ว', 'และ', 'ถ้า', 'ก็',
    'มี', 'มีอะ', 'ไหม', 'หรือไ', 'แบบ', 'อัน', 'ๆ', 'ตอน', 'นนี้', 'ครับ'
]);

function thaiTerms(q) {
    const runs = (String(q).match(THAI_RUN) || []).filter(t => t.length >= 2);
    const out = [];
    const seen = new Set();
    const add = (t, rank) => {
        if (!t || t.length < 2 || seen.has(t)) return;
        if (rank === 1 && THAI_FILLER.has(t)) return;      /* a fragment that is a stopword */
        seen.add(t);
        out.push({ t, rank });
    };
    for (const run of runs) {
        add(run, 3);                                  /* exact phrase: best signal */
        /* A cap is needed — a paragraph of Thai would otherwise produce hundreds of
           windows — but 24 was too tight: an ordinary Thai question is 27 characters,
           and refusing to split it meant the whole Thai half of that question produced
           no terms at all. */
        if (run.length <= 80) {
            for (let i = 0; i + 4 <= run.length; i++) add(run.slice(i, i + 4), 1);
        }
    }
    /* Longest first, so the caller can weight by rank and length. */
    out.sort((a, b) => b.t.length - a.t.length || b.rank - a.rank);
    return out.slice(0, 24).map(x => x.t);
}

function queryTerms(q) {
    const tokens = tokenize(q);
    const thai = thaiTerms(q);
    const pathish = (String(q).match(/[\w.\\/:-]{3,}/g) || []).filter(t => /[\\/.:]/.test(t));
    return { tokens, thai, pathish };
}

/* ------------------------------------------------------------------ index */

/**
 * @param {Array<{id:string,label:string,root:string}>} sources
 * @param {object} o
 */
function build(sources, o) {
    const opts = o || {};
    const docs = [];
    const skipped = Object.create(null);
    const bump = why => { skipped[why] = (skipped[why] || 0) + 1; };
    /* Global dedupe. Narrow sources (pages/, dags/) are subsets of broader ones
       (the project root), and without this the same file is cited two or three
       times in one answer. First source to claim a file keeps it. */
    const claimed = new Set();
    let bytes = 0;

    for (const src of sources) {
        if (!fs.existsSync(src.root)) { bump('source missing: ' + src.label); continue; }
        const got = collect(src.root, Object.assign({ maxDepth: src.maxDepth, onlyTop: src.onlyTop, onlyExt: src.onlyExt, exclude: src.exclude }, opts));
        for (const k of Object.keys(got.skipped)) skipped[k] = (skipped[k] || 0) + got.skipped[k];
        for (const f of got.files) {
            const key = path.resolve(f.path).toLowerCase();
            if (claimed.has(key)) { bump('duplicate of an earlier source'); continue; }
            claimed.add(key);
            let buf;
            try { buf = fs.readFileSync(f.path); } catch (e) { bump('read failed'); continue; }
            const text = decode(buf);
            if (text === null) { bump('binary'); continue; }
            const body = text.replace(/\r\n/g, '\n');
            if (body.length < 12) { bump('too small'); continue; }
            const chunks = chunkText(body, 1);
            if (!chunks.length) { bump('no usable chunk'); continue; }
            let st = null;
            try { st = fs.statSync(f.path); } catch (e) { /* mtime is optional */ }
            for (const c of chunks) {
                docs.push({
                    s: src.id,
                    p: f.rel.replace(/\\/g, '/'),
                    f: c.from,
                    t: c.to,
                    m: st ? Math.round(st.mtimeMs) : 0,
                    x: c.text
                });
                bytes += c.text.length;
            }
        }
    }

    const manifest = {
        version: 3,
        builtAt: Date.now(),
        sources: sources.map(s => ({ id: s.id, label: s.label, root: s.root })),
        docCount: docs.length,
        sourceBytes: bytes,
        skipped
    };
    const index = buildIndex(docs);
    const state = { postings: index.postings, docLen: index.docLen, avg: index.avg, docs: index.docs, docList: docs };

    /* Per-layer counts belong to the index, not to whichever caller happens to
       remember to compute them: "what do you know" is answered straight from this
       and must not need a running server to be truthful. */
    const bySource = manifest.sources.map(s => ({ id: s.id, label: s.label, root: s.root, chunks: 0 }));
    const byId = {};
    for (const s of bySource) byId[s.id] = s;
    for (const d of docs) if (byId[d.s]) byId[d.s].chunks++;
    manifest.summary = {
        documents: manifest.docCount,
        textMB: Math.round((manifest.sourceBytes / 1024 / 1024) * 10) / 10,
        bySource,
        builtAt: manifest.builtAt
    };

    return { manifest, index, docs, state };
}

function buildIndex(docs) {
    /* inverted index: term -> [docIdx, tf, ...] and the doc lengths for BM25 */
    const postings = Object.create(null);
    const docLen = new Float64Array(docs.length);
    let total = 0;
    for (let i = 0; i < docs.length; i++) {
        const toks = tokenize(docs[i].x);
        docLen[i] = toks.length;
        total += toks.length;
        const tf = Object.create(null);
        for (const t of toks) tf[t] = (tf[t] || 0) + 1;
        for (const k of Object.keys(tf)) {
            if (!postings[k]) postings[k] = [];
            postings[k].push(i, tf[k]);
        }
    }
    const avg = total / Math.max(1, docs.length);
    /* keep the postings file small: a term present in more than 40% of chunks tells
       us nothing and costs space to store and time to score */
    const cut = Math.max(24, Math.floor(docs.length * 0.4));
    for (const k of Object.keys(postings)) {
        if (postings[k].length / 2 > cut) delete postings[k];
    }
    return { postings, docLen, avg, docs: docs.length };
}

/* ------------------------------------------------------------------ search */

function search(state, q, k) {
    const top = k || 8;
    if (!state || !state.docs) return { hits: [], terms: [] };
    const { postings, docLen, avg, docs } = state;
    const list = state.docList;
    const { tokens, thai, pathish } = queryTerms(q);
    const scores = new Map();
    const k1 = 1.4, b = 0.72;

    /* Every score below is divided by this, so a short chunk cannot outrank a long one
       purely by having the term in a denser place.
       BM25 already normalises by length for its own half, but the substring pass did
       not, and that is what let a 200-character `<textarea placeholder>` outrank the
       3,000-character RUNBOOK section that actually answers the question: the UI's own
       example questions are stored verbatim next to the code they describe. */
    const lenNorm = (di) => 1 / (1 + b * Math.log(1 + (docLen[di] || 1) / (avg || 1)));

    /* The assistant's own module is in the index, and it is the one place on the box
       that quotes its example questions verbatim — the textarea's placeholder, the string
       of sample prompts, the fallback text. Ask it one of those questions and the top hit
       is the code that *asks* it, not the RUNBOOK that answers it. Line filtering cannot
       fix that, because those are ordinary code lines, so the module is damped instead.
       It is still reachable — search for a function name and it comes back at full
       strength; the BM25 half is untouched. */
    const SELF = /(?:^|[\\/])whatisthis[\\/](?:pages[\\/])?(?:wt-assistant\.html|whatisthis\.js|answer\.cjs|index\.cjs|launcher\.js)$|(?:^|[\\/])pages[\\/]wt-assistant\.html$/i;
    const selfPenalty = (doc) => (SELF.test(doc.p) ? 0.25 : 1);

    /* A Latin identifier in the query is a much stronger signal than any Thai
       containment match, because it was indexed from real text: a filename, a variable,
       a project name. When the user names one of those, *it* decides the answer and the
       Thai around it is grammar. Without this, a question naming a project ranked a
       guide page that merely contained a common Thai word above that project's README. */
    const hasRealIdentifier = tokens.some(t => t.length >= 4 && postings[t] && postings[t].length);

    for (const t of tokens) {
        const p = postings[t];
        if (!p) continue;
        const df = p.length / 2;
        const idf = Math.log(1 + (docs - df + 0.5) / (df + 0.5));
        for (let i = 0; i < p.length; i += 2) {
            const di = p[i], tf = p[i + 1];
            const dl = docLen[di] || 1;
            scores.set(di, (scores.get(di) || 0) + idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / avg)))));
        }
    }

    /* Thai + path substrings: containment is the only signal available without a
       segmenter, and it is a strong one because the user typed the phrase they mean.
       Weight by length, because queryTerms now returns a full run *and* its 4-char
       fragments: an exact phrase hit has to beat its own fragments, and a fragment hit
       has to beat nothing. Without this the fragments, which are far more numerous,
       drown out the phrase that actually identified the file. */
    const lowAll = list.map(d => (d.p + ' ' + d.x).toLowerCase());
    const bump = (di, amount) => scores.set(di, (scores.get(di) || 0) + amount);
    for (const th of thai) {
        const needle = th.toLowerCase();
        const isPhrase = needle.length >= 8;
        /* How many documents contain this at all. A fragment in 90% of the corpus says
           nothing; the same fragment in 3 documents is a real finding. Without this the
           search returns whatever happened to repeat a common word most often. */
        let df = 0;
        const hitList = [];
        for (let i = 0; i < lowAll.length; i++) {
            if (lowAll[i].indexOf(needle) === -1) continue;
            df++;
            if (hitList.length < 4096) hitList.push(i);
        }
        if (!df) continue;
        const rare = Math.log(1 + (list.length - df + 0.5) / (df + 0.5));
        /* damped when a real identifier is present, because the Thai is now supporting
           evidence rather than the thing being looked for */
        const damp = hasRealIdentifier ? 0.45 : 1;
        const weight = (isPhrase ? 6 : 2) * Math.min(3, Math.max(0.35, rare / 2)) * damp;
        for (const i of hitList) {
            const n = lowAll[i].split(needle).length - 1;
            bump(i, weight * (1 + Math.min(4, n - 1)) * lenNorm(i) * selfPenalty(list[i]));
        }
    }
    /* A path is a near-exact identifier, so it keeps a high weight — but it is still
       normalised, or "index" would drag in every file under pages/ above the answer. */
    for (const pathQ of pathish) {
        const needle = pathQ.toLowerCase().replace(/\\/g, '/');
        for (let i = 0; i < list.length; i++) {
            if (list[i].p.toLowerCase().indexOf(needle) !== -1) bump(i, 12 * lenNorm(i));
        }
    }
    /* DAG/airflow emphasis: a question naming DAGs or Airflow is about the orchestration
       layer, and a file under a dags/ folder or with airflow in its path answers it more
       directly than a guide that mentions the word once. Conditional on the question
       naming the topic, so ordinary questions rank exactly as before. */
    if (/(dag|airflow)/i.test(q)) {
        for (let i = 0; i < list.length; i++) {
            if (/(^|[\\/])dags?[\\/]|airflow/i.test(list[i].p)) bump(i, 5 * lenNorm(i));
        }
    }

    const ranked = Array.from(scores.entries())
        .sort((a, b2) => b2[1] - a[1])
        .slice(0, top);

    return {
        terms: { tokens, thai, pathish },
        hits: ranked.map(([di, score]) => {
            const d = list[di];
            return {
                source: d.s,
                path: d.p,
                from: d.f,
                to: d.t,
                mtime: d.m,
                score: Math.round(score * 100) / 100,
                text: d.x.length > 1600 ? d.x.slice(0, 1600) + '\n…' : d.x
            };
        })
    };
}

/* ------------------------------------------------------------------ store */

function save(dir, built) {
    fs.mkdirSync(dir, { recursive: true });
    const docs = built.docs;
    fs.writeFileSync(path.join(dir, 'docs.jsonl'),
        docs.map(d => JSON.stringify(d)).join('\n'), 'utf8');
    const post = [];
    for (const k of Object.keys(built.index.postings)) post.push([k, built.index.postings[k]]);
    fs.writeFileSync(path.join(dir, 'postings.json'),
        JSON.stringify({ post, docLen: Array.from(built.index.docLen), avg: built.index.avg, docs: built.index.docs }),
        'utf8');
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(built.manifest, null, 2), 'utf8');
    return {
        dir,
        docs: docs.length,
        postings: post.length,
        bytes: built.manifest.sourceBytes
    };
}

function load(dir) {
    const manPath = path.join(dir, 'manifest.json');
    if (!fs.existsSync(manPath)) return null;
    const manifest = JSON.parse(fs.readFileSync(manPath, 'utf8'));
    const docs = fs.readFileSync(path.join(dir, 'docs.jsonl'), 'utf8')
        .split('\n').filter(Boolean).map(l => JSON.parse(l));
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'postings.json'), 'utf8'));
    const postings = Object.create(null);
    for (const [k, v] of raw.post) postings[k] = v;
    return { manifest, state: { postings, docLen: Float64Array.from(raw.docLen), avg: raw.avg, docs: raw.docs, docList: docs } };
}

/* Cheap change detection so a rebuild only re-reads what moved. */
function fingerprint(sources) {
    const h = crypto.createHash('sha1');
    for (const s of sources) {
        h.update(s.id + '|' + s.root + '|');
        let newest = 0, count = 0;
        const stack = [{ dir: s.root, depth: 0 }];
        while (stack.length) {
            const { dir, depth } = stack.pop();
            if (depth > 12) continue;
            let entries;
            try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
            for (const e of entries) {
                if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) stack.push({ dir: path.join(dir, e.name), depth: depth + 1 }); continue; }
                if (!e.isFile()) continue;
                try {
                    const st = fs.statSync(path.join(dir, e.name));
                    newest = Math.max(newest, st.mtimeMs);
                    count++;
                } catch (err) { /* ignore */ }
            }
        }
        h.update(count + '|' + Math.round(newest) + '|');
    }
    return h.digest('hex');
}

/* Exact chunk lookup by file and line. A citation names a line in the original file;
   a plain search for the file name returns whichever chunk happens to score highest,
   which is usually the first one, so the viewer would open the wrong place. */
function chunkAt(state, path, line) {
    if (!state || !state.docList) return null;
    const p = String(path || '').replace(/\\/g, '/').toLowerCase();
    const want = Number(line) || 0;
    let best = null;
    for (const d of state.docList) {
        if (d.p.toLowerCase() !== p) continue;
        if (!best) best = d;
        if (!want) continue;
        if (d.f <= want && want <= d.t) return d;
        if (want < d.f && (!best || d.f < best.f)) best = d;
    }
    return best;
}

module.exports = {
    build, buildIndex, search, chunkAt, save, load, fingerprint, tokenize, queryTerms,
    /* decode is exported because attach.cjs has to make the same text/binary decision
       when a file is dropped into a conversation. Two decoders would disagree about
       which files are readable, and the disagreement would show up as a file that
       indexes on one path and is called binary on the other. */
    decode,
    MAX_FILE_BYTES, TEXT_EXT, SKIP_DIRS
};

// time: real 2026-12-16T04:04:03.249Z  |  warped 2026-12-16T04:04:22.082Z (+00:00:10.618)  |  5.0x  |  saved 10.618s  |  real 00:00:05.309  |  modelled 00:00:15.927  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
