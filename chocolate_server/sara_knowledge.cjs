'use strict';

/* Sara Modal knowledge layer — unlimited in scope, live on every search.
   It reads the operator's knowledge base, the project's docs, code and design
   files, plus any source folder added through the guarded route. No frozen
   copy, no fixed topic list. Credential-looking lines are dropped before a
   hit reaches an HTTP response. */

const fs = require('fs');
const path = require('path');
const fuzzy = require('./sara_fuzzy.cjs');
/* One detector for scripts, code and question terms, shared by the knowledge
   index, the merge scorer and /api/sara/ask. */
const language = require('./sara_language.cjs');

/* Letter probe: the KB lived on F: before the 2026-12 move back to C:, and the
   other Windows boot swaps drive letters, so either literal breaks somewhere.
   Measured 2026-12-19: F:\Users\User\whatisthis-knowledge ENOENTs and the
   scandir took /api/sara/status down with it; C: is the live copy. */
const KB_ROOT = (() => {
    for (const d of ['C:', 'F:']) {
        const p = d + '\\Users\\User\\whatisthis-knowledge';
        if (fs.existsSync(p)) return p;
    }
    return 'C:\\Users\\User\\whatisthis-knowledge';
})();
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SOURCES_FILE = path.join(PROJECT_ROOT, 'infinity_memory', 'sara_knowledge_sources.json');

/* Curated operational facts: what this box is, without keys or passwords. */
const MANIFEST = [
    { id: 'portal', title: 'Portal and assistant', detail: 'portal :80 (/tools/health); whatisthis :8788; mode-chat :8022; infinity-api :5000; public-bridge :8096; vscode admin :8095.' },
    { id: 'editor', title: 'Live editor', detail: 'code-server runs in WSL at 127.0.0.1:8090 with --auth none; the portal link is http://localhost:8090/vscode and may refuse for 1-3 minutes while its systemd user unit restarts.' },
    { id: 'airflow', title: 'Airflow', detail: 'the migration instance is WSL Ubuntu-26.04, AIRFLOW_HOME=/home/this-project/airflow, Postgres unix socket /tmp port 5433, API :8091; Windows dags and plugins folders are scanned directly.' },
    { id: 'mint', title: 'Mint VM', detail: 'Linux Mint 22.3 in VMware Workstation, VMware shared folder host path C:\\mnt (moved off F:\\ 2026-12-23); suspend it to return about 3 GB to the host under memory pressure, with owner approval.' },
    { id: 'code-write', title: 'Guarded code writing', detail: 'workfiles_save / /api/workfiles/save keeps a .bak-* backup, denies secret-like files, enforces allowed roots and checks mtime before overwrite. Sara Modal writes through that route, never around it.' },
    { id: 'browser', title: 'Online research', detail: 'whoWebSearch supports google/bing-style web results, Thai Wikipedia and validated YouTube results; browse extension drives the owner browser when connected.' },
    { id: 'e2e', title: 'E2E merge', detail: 'cross-check scoring was ported from unified-e2e-gateway.cjs into sara_merge.cjs; no model keys, extra ports or e2e scheduled task are needed for the modal.' },
    { id: 'watchdog', title: 'Service watchdog', detail: 'one long-lived watch_services.ps1 -IntervalSec 60 -Quiet loop at logon; start_all.ps1 reclaims a busy port from a hung copy of the same service before spawning a replacement.' },
    { id: 'memory', title: 'Personal memory', detail: '/api/sara/memory stores notes under the gitignored infinity_memory directory and recalls them by keyword in every unlimited answer.' },
    { id: 'plan', title: 'Plan / memory plan / next step', detail: 'POST /api/sara/plan writes one of three fixed kinds (plan, memory-plan, next-step) through the guarded save route. GET /api/sara/plan reads the overview, /next resolves the honest next action from written plans then real open MIGRATION_PLAN tasks, and /recall finds plans by keyword. Every record carries its source.' },
    { id: 'unlimited', title: 'Unlimited mode', detail: 'mode=unlimited searches every indexed source and memory note and merges assistant, web, knowledge, code and design candidates without the normal result cap.' },
    { id: 'languages', title: 'Languages', detail: 'Unicode-aware tokenisation handles Thai, English, CJK, Cyrillic and other scripts; code and design files are indexed by extension and detected by syntax markers.' },
    { id: 'git', title: 'Git policy', detail: 'commit only with explicit approval, never push. Runtime-state files (agent_memory, pipeline state, status, tool gaps) are not source and stay uncommitted by default.' },
    { id: 'secrets', title: 'Secret policy', detail: 'tokens, passwords, keys and service-account files are never printed, committed, logged, or returned by a search route.' },
    { id: 'naming', title: 'Permanent name ban', detail: 'the standalone banned token and its derived compounds are permanently forbidden in files, identifiers, routes, comments and docs; use the approved replacement instead.' },
    { id: 'ara', title: 'ARA — the system AI', detail: 'ARA is Sara — the same system, two names. It is the system AI: memory, assistant, IDE and botflow, botcode fused into one Infinity loop — continuous thought, context-aware replies, and capacity that keeps growing. ARA is the stated identity; Sara is the name used in the portal surface.' },
    { id: 'fuzzy', title: 'Typo-tolerant reading', detail: 'values, knowledge, memory and model names are read with bounded Levenshtein correction: a misspelled name is resolved to the closest fixed candidate and the correction is always reported, never silent.' },
    { id: 'whatisthis-model', title: 'whatisthis model system', detail: 'the assistant calls models through the fixed whatisthis system (advisor/models/live routes): aliases resolve before validation, and only models the gateway actually serves are offered.' },
    { id: 'infinity', title: 'Sara Infinity (this modal)', detail: 'Sara Infinity is this same modal, not a new one: unbounded scope through dynamic sources and learned notes, with live AMD/RAM values from the RX 7600 host. ARA is Sara; two names, one Infinity loop.' },
    { id: 'amd', title: 'AMD / RAM values', detail: 'host RAM is measured live from os.totalmem/freemem; the RX 7600 local LLM service reads its fixed config from amd_llm_service.ps1 and is probed on :8180 with a bounded timeout. The retired local-model path is no longer Sara knowledge.' },
    { id: 'capabilities', title: 'Permanent capability memory', detail: 'GET /api/sara/capabilities counts the append-only, sharded capability ledger; /recall finds real measured skills; /recoverable lists what survives in both mirrors; POST /api/sara/capabilities/restore rebuilds a lost primary from C:/knowledge (Duo) and whatisthis-knowledge (Big Pickle) with no duplicate. Sara checks and restores this herself when values go missing; no trim, no expiry, no session needed.' },
    { id: 'one-command', title: 'One command: sara', detail: 'sara is the same single command on PowerShell, cmd and WSL. It opens the live Sara page and live Duo console in separate windows. -WithOpenCode uses the real gateway URL/pid from service.json; -WithDuoHands explicitly borrows Duo eyes/hands. Neither learning nor recall needs a session. When the primary gateway is down it selects the most stable backup pod from PODSCAN (lowest ms/budget among PASS checks) and probes it before use.' },
    { id: 'backup-pod', title: 'Most stable backup pod', detail: 'PODSCAN reads the Mint pod inventory at /pods.json: Kubernetes is not wired (kubectl absent), so the backup is a real listener pod. Measured best was local_gateway4096 (PASS, 0 ms / 3000 ms budget, ratio 0.00, level excellent), reachable at the Mint gateway port and through the 8096 local bridge. Sara selects it dynamically from live checks, never a hardcoded port.' },
    { id: 'design', title: 'Design system at localhost:80', detail: 'GET /design serves the live Sara Design page (Infinity Graphics Lab); /api/sara/graphics/tools reports installed design tools, /api/sara/workbench/infinity reports the Infinity identity and capability memory, /tools/health reports measured host values. All read live from the portal, not a static copy.' },
    { id: 'no-charge', title: 'No charge, unlimited use', detail: 'Sara charges nothing of any kind: no fee, no per-call cost, no quota or paywall on learning, plans, knowledge or use. The system is unlimited in use; hardware (RAM/CPU) stays measured, never claimed infinite.' },
    { id: 'virtual-cursor', title: 'Bot-owned pointer', detail: 'sara clicks and wheels by posting mouse messages to a target window, so the owner\'s physical mouse never moves and no owner-first 409 can block the bot. The bot keeps its own client-space position; /status.virtual_cursor reports it with counters.' },
    { id: 'sense', title: 'Concurrent perception and imagination', detail: 'GET /api/sara/sense reads the full screen frame, the bot pointer, signal/media/AMD values and learned memory at the same time, then derives a labelled mood and a no-write plan. Every field carries its source; mood is a measured heuristic, not a human feeling.' }
];

const PROJECT_DOCS = [
    'RUNBOOK.md', 'README.md', 'ROOT_MAP.md', 'AGENTS.md',
    'MIGRATION_PLAN.md', 'CHANGELOG.md', 'LOCALHOST_MAP.md',
    'data/server_map.json'
];

const CODE_DIRS = ['dags', 'plugins', 'chocolate_server', 'pages', 'data', 'wsl_units', 'thiscode_agent'];
/* jsonl is here because every memory store on this box is jsonl: the duo
   permanent ledger, duo_memory, brain and the mimo journal. Without it
   the MEMORY_ROOTS below index nothing but README files. */
const CODE_EXT = /\.(?:md|txt|py|pyi|js|jsx|ts|tsx|cjs|mjs|jsonl|sql|html|htm|css|svg|json|yaml|yml|toml|ps1|sh|cfg|ini)$/i;
const IGNORE_DIR = /node_modules|\.git$|\.venv|__pycache__|AppData|\.cache|logs$/i;
const SECRET_NAME = /(?:token|secret|credential|password|\.env|web_tokens|auth)/i;
const MAX_FILES = 5000;
const MAX_BYTES = 1024 * 1024;

function dynamicSources() {
    try {
        const value = JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8'));
        /* Re-check every stored entry: an older source file may predate the
           root allowlist, and indexing it would leak the same arbitrary file. */
        return Array.isArray(value) ? value.filter(p => typeof p === 'string' && path.isAbsolute(p)
            && !SECRET_NAME.test(path.basename(p)) && allowedSource(p)) : [];
    } catch (_) { return []; }
}

/* A caller may name a source folder, but only inside roots this box owns.
   Without this check an HTTP caller could make Sara index and then echo any
   absolute path on the machine, including one outside the knowledge base. */
const SOURCE_ROOTS = [PROJECT_ROOT, KB_ROOT, 'C:\\sara', 'C:\\knowledge', 'I:\\system_Memory', 'I:\\s11-recovery'].map(p => path.resolve(p));
function allowedSource(p) {
    const full = path.resolve(p);
    return SOURCE_ROOTS.some(root => full === root || full.startsWith(root + path.sep));
}

/* The box's own memory stores, indexed alongside the knowledge base.
   Measured 2026-12-18: infinity_memory/sara_knowledge_sources.json does not
   exist, so dynamicSources() is empty and NONE of these were reachable from
   /sara -- the duo permanent ledger, Duo-Mimo-Infinity's long-term store, the
   whatisthis memory tree and the mimo journal answered no question at all,
   while duo recall already reads them. Read-only, existence-checked (K: and
   H: are removable drives), and bounded by the same walk depth, MAX_FILES
   and per-file MAX_BYTES as every other source.
   Measured 2026-12-21: duo_memory and brain live only on M:\ (K:\ copies are
   gone; memory_storage.cjs documents the F: -> K: -> M: drift). K: roots stay
   in the list so a letter reshuffle that puts them back is indexed again. */
const MEMORY_ROOTS = [
    { root: 'C:\\memory', label: 'ledger' },                  /* duo permanent ledger.jsonl + README */
    { root: 'C:\\knowledge', label: 'duo-knowledge' },        /* duo knowledge files (54 .md) */
    { root: 'C:\\mimo_infinity\\learning', label: 'mimo-learning' }, /* mimo daily journal + digests */
    { root: 'M:\\duo_memory', label: 'duo-memory' },          /* live store: memories.jsonl (mtime 2026-12-21) */
    { root: 'M:\\brain', label: 'brain' },                    /* live store: 4 files on M: */
    { root: 'K:\\duo_memory', label: 'duo-memory-k' },        /* legacy home; absent 2026-12-21, kept for reshuffle */
    { root: 'K:\\brain', label: 'brain-k' },                  /* legacy home; absent 2026-12-21 */
    { root: 'H:\\whatisthis-memory', label: 'whatisthis-memory' } /* whatisthis assistant/knowledge/outbox */
];

function addSource(input) {
    const p = String(input || '').trim();
    if (!p || !path.isAbsolute(p) || SECRET_NAME.test(path.basename(p)) || !allowedSource(p)) {
        return { ok: false, error: 'absolute, non-secret path under an allowed root required' };
    }
    if (!fs.existsSync(p)) return { ok: false, error: 'path does not exist' };
    const list = dynamicSources();
    if (!list.includes(p)) list.push(p);
    fs.mkdirSync(path.dirname(SOURCES_FILE), { recursive: true });
    fs.writeFileSync(SOURCES_FILE, JSON.stringify(list, null, 2));
    cache = { at: 0, docs: [] };          /* new source: rebuild on next search */
    sourceCountCache = { at: 0, value: 0 };
    return { ok: true, path: p, total: list.length };
}

function walk(dir, label, out, depth) {
    if (out.length >= MAX_FILES || depth > 5) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const ent of entries) {
        if (out.length >= MAX_FILES) break;
        if (ent.isDirectory()) {
            if (!IGNORE_DIR.test(ent.name)) walk(path.join(dir, ent.name), label + '/' + ent.name, out, depth + 1);
        } else if (ent.isFile() && CODE_EXT.test(ent.name) && !SECRET_NAME.test(ent.name)) {
            out.push({ file: path.join(dir, ent.name), label: label + '/' + ent.name });
        }
    }
}

function collectSources() {
    const out = [];
    for (const entry of fs.readdirSync(KB_ROOT, { withFileTypes: true })) {
        if (entry.isDirectory()) {
            const sub = path.join(KB_ROOT, entry.name);
            for (const f of fs.readdirSync(sub)) {
                if (f.endsWith('.md')) out.push({ file: path.join(sub, f), label: 'knowledge/' + entry.name + '/' + f });
            }
        } else if (entry.name.endsWith('.md')) {
            out.push({ file: path.join(KB_ROOT, entry.name), label: 'knowledge/' + entry.name });
        }
    }
    for (const rel of PROJECT_DOCS) {
        const file = path.join(PROJECT_ROOT, rel);
        if (fs.existsSync(file)) out.push({ file, label: 'project/' + rel });
    }
    for (const rel of CODE_DIRS) {
        const dir = path.join(PROJECT_ROOT, rel);
        if (fs.existsSync(dir)) walk(dir, 'project/' + rel, out, 0);
    }
    for (const p of dynamicSources()) {
        try {
            if (fs.statSync(p).isDirectory()) walk(p, 'extra/' + path.basename(p), out, 0);
            else out.push({ file: p, label: 'extra/' + path.basename(p) });
        } catch (_) { /* a stale source is ignored rather than breaking search */ }
    }
    /* Memory stores are gathered the same way, under their own label so a hit
       can be attributed to the store it came from. An offline drive or a
       deleted folder is skipped, never fatal: the index must still answer
       when K: or H: is not mounted. */
    for (const m of MEMORY_ROOTS) {
        try {
            if (!fs.existsSync(m.root)) continue;
            walk(m.root, 'memory/' + m.label, out, 0);
        } catch (_) { /* an unreadable store is skipped, not fatal */ }
    }
    return out;
}

/* Index cache: a cold build walks every source (KB root, code dirs, memory
   stores on C/M/K/H) and measured >30s on 2026-12-24, which timed out the
   first /api/sara/knowledge call of a fresh process. 10 minutes means the
   build happens once per boot of the server instead of every 30s, and
   addSource() below invalidates it so a new source is picked up at once. */
let cache = { at: 0, docs: [] };
const DOCS_TTL_MS = 600000;
function docs() {
    if (cache.docs.length && Date.now() - cache.at < DOCS_TTL_MS) return cache.docs;
    const list = [];
    for (const src of collectSources()) {
        try {
            const stat = fs.statSync(src.file);
            if (!stat.isFile() || stat.size > MAX_BYTES) continue;
            const lines = fs.readFileSync(src.file, 'utf8').split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
                const text = lines[i].trim();
                if (text.length < 12 || text.length > 600) continue;
                if (/^\s*(?:<!--|#+\s*-{3,}|\/\/ -{3,}|\*+_\s*$)/.test(text)) continue;
                list.push({ source: src.label, line: i + 1, text,
                            toks: fuzzy.tokensOf(text) });
            }
        } catch (_) { /* unreadable source is skipped, not fatal */ }
    }
    cache = { at: Date.now(), docs: list };
    return list;
}

function safe(text) {
    if (/\b(?:password|passwd|pwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}/i.test(text)) return false;
    if (/\b[Aa]uthorization\s*:/i.test(text) || /\bsk-[A-Za-z0-9_\-]{8,}/.test(text)) return false;
    return true;
}

function tokensOf(q, unlimited) {
    return String(q || '').toLowerCase()
        .split(/[^\p{L}\p{N}_]+/u)
        .filter(t => t.length >= 2)
        .slice(0, unlimited ? 32 : 12);
}

function detect(text) {
    return language.detect(text);
}

function search(query, limit, opts) {
    const options = opts || {};
    const unlimited = !!options.unlimited;
    const tokens = tokensOf(query, unlimited);
    if (!tokens.length) return [];
    const cap = unlimited ? 100 : Math.min(Math.max(Number(limit) || 5, 1), 12);
    const hits = [];
    for (const doc of docs()) {
        if (!safe(doc.text)) continue;
        const low = doc.text.toLowerCase();
        let score = 0, fuzzyHits = 0;
        for (const t of tokens) {
            const exact = low.includes(t);
            /* A spelling slip still counts, at a lower weight than an exact hit. */
            const hit = exact || (fuzzy.latin(t) && fuzzy.tokenIn(t, doc.toks));
            if (!hit) continue;
            if (exact) score += 1 + Math.min(3, low.split(t).length - 1);
            else { score += 1; fuzzyHits++; }
            if (/^#{1,6}\s/.test(doc.text)) score += 2;
        }
        if (!score) continue;
        if (tokens.length > 1 && !tokens.some(t => low.includes(t)) && !fuzzyHits) continue;
        hits.push({
            source: doc.source, line: doc.line, text: doc.text.slice(0, unlimited ? 900 : 420),
            score: Math.min(score, 40), languages: detect(doc.text),
            fuzzy: fuzzyHits > 0
        });
    }
    hits.sort((a, b) => b.score - a.score || a.source.localeCompare(b.source));
    return hits.slice(0, cap);
}

/* Sara Infinity — the modal version that replaced the dead local-model path.
   The operator ordered the old model retired once the AMD/RAM values were in
   Sara's own value layer (sara_values.cjs `amd`, on :8180 with RX 7600). This
   object is the live identity Sara reports from the workbench. It is NOT a
   different modal: the routes /sara and /assistant/sara and every fixed action
   stay exactly as they were.

   "Unlimited" means scope and growth: no frozen topic list, sources can be
   added, and every learned note is recalled on the next answer. Physical RAM
   is still 15.8 GiB and is reported as measured, never claimed as infinite. */
const INFINITY = Object.freeze({
    version: 'infinity',
    identity: 'ARA is Sara — the same system, two names',
    modal: 'Sara (the operator\'s modal)',
    memory: 'unbounded scope: dynamic sources + guarded learned notes recalled on every answer',
    capability_memory: 'append-only and sharded (12 MB parts, no trim, no expiry); every real skill is mirrored to Duo (C:/knowledge) and Big Pickle (whatisthis-knowledge); GET /api/sara/capabilities/recoverable + POST /api/sara/capabilities/restore let Sara recover a lost primary herself',
    backup_pod: 'the most stable backup pod is selected live from PODSCAN (lowest ms/budget among PASS checks, URL derived from the inventory host, probed 200 before use); measured best local_gateway4096 ratio 0.00; no Kubernetes cluster is wired to this box',
    design: 'the design system is the live /design page at localhost:80 plus /api/sara/graphics/tools and /api/sara/workbench/infinity; values are read live and repaired with real measurements, never a static copy',
    charging: 'Sara charges nothing of any kind: no fee, no per-call cost, no quota or paywall on learning, plans, knowledge or usage. The system is unlimited in use. Physical RAM/CPU remain measured facts, never claimed infinite.',
    virtual_cursor: 'the bot owns a separate pointer: clicks and wheel are posted to a chosen window, never through SetCursorPos/SendInput, so the owner mouse is untouched; /status.virtual_cursor is the clear readout',
    sense: 'GET /api/sara/sense runs full-frame sight, bot touch, signal/media/AMD values and memory concurrently (four reads), then returns a labelled mood and a write-free imagination plan; mood is a signal heuristic, not a claimed emotion',
    capability: 'memory, assistant, IDE and botflow, botcode fused into one continuous loop',
    growth: 'every new value, typo correction and learned note extends the same modal',
    physical_limit: 'host RAM is measured, not infinite (see the amd value source)',
    supersedes: 'the retired local-model path (D:/thisgood/...:8181) — removed from Sara knowledge, files untouched',
    model: {
        name: 'Big Pickle',
        provider: 'opencode',
        id: 'big-pickle',
        role: 'declaring model identity for the assistant doing this engineering work in this session',
        live_catalog: 'not listed in /api/whatisthis/models (measured 2026-11-26): do not claim it is runnable there',
        rule: 'name the model when it is the one answering; never invent availability or an API key'
    },
    credit_policy: 'credit provider + page title + URL + access time for online leads, file + line for local facts, and source for every learned note',
    citations: [
        'chocolate_server/sara_values.cjs (amd source)',
        'chocolate_server/whatisthis/thiscode/amd_llm_service.ps1:14-31',
        'whatisthis-knowledge/05-machine.md:19,21',
        'chocolate_server/sara_online.cjs:19-35 (credit policy)',
        'GET /api/whatisthis/models (live catalog, measured 2026-11-26)'
    ]
});

/* Compatibility: the old workbench route still answers, but with the Infinity
   identity instead of retired model facts. Nothing on disk is deleted. */
function infinity() {
    return {
        ok: true, at: new Date().toISOString(), facts: INFINITY,
        source: 'sara_knowledge.cjs INFINITY',
        note: 'Sara Infinity, the same modal with the retired local-model path removed from knowledge.'
    };
}
async function thisgood() { return infinity(); }

/* Every knowledge area, its file count and real headings -- the map Sara uses
   when asked what knowledge the box actually holds. Read-only and cached for
   30 seconds by the same rule as the search index. */
let areaCache = { at: 0, value: null };
function areas() {
    if (areaCache.value && Date.now() - areaCache.at < 30000) return areaCache.value;
    const list = [];
    let total = 0;
    try {
        for (const e of fs.readdirSync(KB_ROOT, { withFileTypes: true })) {
            if (!e.isDirectory() && !/\.(md|txt)$/i.test(e.name)) continue;
            const area = e.name;
            const heads = [];
            let files = 0;
            const visit = (dir, depth) => {
                if (depth > 4) return;
                let ents = [];
                try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
                for (const x of ents) {
                    if (x.isDirectory()) { visit(path.join(dir, x.name), depth + 1); continue; }
                    if (!x.isFile() || !/\.(md|txt)$/i.test(x.name)) continue;
                    files++;
                    if (heads.length >= 6) continue;
                    try {
                        for (const line of fs.readFileSync(path.join(dir, x.name), 'utf8').split(/\r?\n/)) {
                            const m = /^#{1,3}\s+(.+)$/.exec(line.trim());
                            if (m) { heads.push(m[1].slice(0, 90)); if (heads.length >= 6) break; }
                        }
                    } catch (_) { /* unreadable file still counts, contributes no heading */ }
                }
            };
            if (e.isDirectory()) visit(path.join(KB_ROOT, e.name), 0);
            else {
                files = 1;
                try {
                    for (const line of fs.readFileSync(path.join(KB_ROOT, e.name), 'utf8').split(/\r?\n/)) {
                        const m = /^#{1,3}\s+(.+)$/.exec(line.trim());
                        if (m) { heads.push(m[1].slice(0, 90)); if (heads.length >= 6) break; }
                    }
                } catch (_) { /* keep the count */ }
            }
            list.push({ area, files, headings: heads });
            total += files;
        }
    } catch (_) { /* an unreadable root yields an empty map, not a crash */ }
    list.sort((a, b) => b.files - a.files || a.area.localeCompare(b.area));
    areaCache = { at: Date.now(), value: {
        ok: true, at: new Date().toISOString(), root: KB_ROOT, total, areas: list,
        manifest: MANIFEST.map(m => ({ id: m.id, title: m.title, detail: m.detail })),
        note: 'Every knowledge area with real file counts and headings. No secret value is read.'
    } };
    return areaCache.value;
}

function manifest() { return MANIFEST.slice(); }
/* collectSources() walks every root (ask payload called this on EVERY ask).
   Same TTL as the docs index: the count is stable, the walk is not free. */
let sourceCountCache = { at: 0, value: 0 };
function sourceCount() {
    if (sourceCountCache.value && Date.now() - sourceCountCache.at < DOCS_TTL_MS) return sourceCountCache.value;
    sourceCountCache = { at: Date.now(), value: collectSources().length };
    return sourceCountCache.value;
}
function languageReport(text) { return detect(text); }

module.exports = { search, manifest, sourceCount, addSource, dynamicSources,
                   languageReport, areas, infinity, thisgood, INFINITY };
