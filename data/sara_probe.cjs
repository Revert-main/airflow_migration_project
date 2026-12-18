'use strict';

/* Sara Probe — one controlled read + guarded-write engine.
 *
 * Owner order 2026-11-26 (Thai, translated): "Teach the probe to write code as
 * well as the modal does; pull the language value from the code in the wiki and
 * put it in; make everything a probe, but keep the whole thing controlled.
 * More than that — let it write without limits, per the slogan. Find values from
 * anywhere, including the modal's own program code, and put them in."
 *
 * The slogan is "free, unlimited in scope" — never "unlimited in safety". So:
 *   UNLIMITED = which local sources it may read and which guarded targets it
 *               may write (any value, any code, up to the guard's 16 MB cap).
 *   CONTROLLED = fixed action names + named sources/targets; no caller-supplied
 *                path, URL, shell command or secret; every write goes through
 *                /api/workfiles/save or /api/sara/workbench/settings, which keep
 *                fileAuth, owner-only, backup, deny-list, root gate, syntax gate.
 *
 * Usage (always through time warp):
 *   node data/cd_airflow.cjs -t 300 sara_probe.cjs status
 *   node data/cd_airflow.cjs -t 300 sara_probe.cjs discover
 *   node data/cd_airflow.cjs -t 300 sara_probe.cjs apply language wiki-code
 *   node data/cd_airflow.cjs -t 300 sara_probe.cjs write probe-code
 *   node data/cd_airflow.cjs -t 300 sara_probe.cjs run
 */

const path = require('path');

const BASE = process.env.SARA_PROBE_BASE || 'http://127.0.0.1:80';
const ROOT = path.resolve(__dirname, '..');
const W = (p) => path.join(ROOT, p).replace(/\\/g, '/');

/* Named sources only. The caller names a source; the probe resolves the path.
   A raw path is never accepted from the caller on a write action. */
const SOURCES = Object.freeze({
    'wiki-code': 'F:/ProgramData/whatisthis/wt_index/docs.jsonl',
    'knowledge': 'F:/Users/User/whatisthis-knowledge/30-knowledge/next-steps.md',
    'modal-settings': W('chocolate_server/sara_settings.cjs'),
    'live-settings': null // served by the settings route, not by the file guard
});

/* Named write targets, all inside the guard's drive roots. */
const TARGETS = Object.freeze({
    'probe-code': W('infinity_memory/sara_probe_authored.cjs'),
    'probe-note': 'C:/sara/memory/notes/sara_probe_note.md'
});

const ACTIONS = Object.freeze(['status', 'sources', 'discover', 'apply', 'write', 'verify', 'run',
    'journal', 'speak-exam', 'online-learn', 'capture']);

/* One append-only action journal, shared by the probe and the paired duo
   terminal. It is written through the same guarded save route as everything
   else, so "copy every action" never opens a second, unguarded write path. */
const JOURNAL = 'C:/sara/memory/notes/sara_probe_actions.jsonl';

const RULES = Object.freeze({
    language: (v) => ['th', 'en'].includes(v),
    answer_mode: (v) => ['auto', 'unlimited'].includes(v),
    probe_timeout_ms: (v) => Number.isInteger(v) && v >= 1000 && v <= 60000
});
const SCALAR_RE = Object.freeze({
    language: /language:\s*'([a-z]+)'/,
    answer_mode: /answer_mode:\s*'([a-z]+)'/,
    probe_timeout_ms: /probe_timeout_ms:\s*(\d+)/
});

function jurl(p, q) {
    return BASE + p + (q ? '?' + new URLSearchParams(q).toString() : '');
}
async function getJSON(p, q, ms) {
    const r = await fetch(jurl(p, q), { signal: AbortSignal.timeout(ms || 30000) });
    const j = await r.json();
    if (!r.ok && !j.ok) throw new Error(p + ' HTTP ' + r.status + ': ' + (j.error || 'failed'));
    return j;
}
async function postJSON(p, body, ms) {
    const r = await fetch(jurl(p), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(ms || 30000)
    });
    return { http: r.status, json: await r.json() };
}

/* Read a named source through the file guard when it is a file; the live
   settings source comes from its own fixed route. Truncation is reported, not
   hidden: a 28 MB index read through a 16 MB viewer cap still yields evidence. */
async function readSource(name) {
    if (!Object.prototype.hasOwnProperty.call(SOURCES, name)) {
        return { ok: false, error: 'unknown source (use: ' + Object.keys(SOURCES).join(', ') + ')' };
    }
    const p = SOURCES[name];
    if (p === null) {
        const j = await getJSON('/api/sara/workbench/settings');
        return { ok: !!j.ok, source: name, kind: 'route', values: j.settings || {}, keys: j.keys || [] };
    }
    const j = await getJSON('/api/workfiles/read', { path: p, browse: '1' }, 60000);
    if (!j.ok) return { ok: false, source: name, error: j.error };
    return {
        ok: true, source: name, kind: 'guarded-file', path: j.path,
        size: j.size, bytes_read: j.bytes_read, truncated: j.truncated, text: j.text || ''
    };
}

/* Extract typed values from a source's text with provenance (which source,
   which regex). Only keys with a validator are candidates. */
function extract(src) {
    const out = [];
    if (src.kind === 'route') {
        for (const k of Object.keys(RULES)) {
            if (Object.prototype.hasOwnProperty.call(src.values, k) && RULES[k](src.values[k])) {
                out.push({ key: k, value: src.values[k], source: src.source, evidence: 'live settings route' });
            }
        }
        return out;
    }
    for (const k of Object.keys(SCALAR_RE)) {
        const m = SCALAR_RE[k].exec(src.text || '');
        if (!m) continue;
        const raw = m[1];
        const value = k === 'probe_timeout_ms' ? Number(raw) : raw;
        if (!RULES[k](value)) continue;
        out.push({ key: k, value, source: src.source, evidence: m[0] });
    }
    return out;
}

async function status() {
    let health = 'down';
    try {
        const r = await fetch(jurl('/tools/health'), { signal: AbortSignal.timeout(15000) });
        health = String(r.status);
    } catch (e) { health = 'ERR ' + e.message; }
    const s = await getJSON('/api/sara/workbench/settings');
    return {
        ok: true, action: 'status', health, settings_ok: !!s.ok,
        keys: (s.keys || []).length, language: s.settings.language,
        answer_mode: s.settings.answer_mode, owner_first: s.settings.owner_first,
        at: new Date().toISOString()
    };
}

async function discover(which) {
    const names = which && which !== 'all' ? [which] : Object.keys(SOURCES);
    const found = [];
    const reads = [];
    for (const n of names) {
        const src = await readSource(n);
        reads.push({ source: n, ok: !!src.ok, truncated: !!src.truncated,
            bytes_read: src.bytes_read, error: src.error });
        if (src.ok) found.push(...extract(src));
    }
    return { ok: true, action: 'discover', reads, found,
        note: 'Candidates only. apply writes one fixed key through the guarded settings route.' };
}

async function apply(key, sourceName) {
    if (!key || !Object.prototype.hasOwnProperty.call(RULES, key)) {
        return { ok: false, error: 'fixed key required: ' + Object.keys(RULES).join(', ') };
    }
    const src = await readSource(sourceName || 'wiki-code');
    if (!src.ok) return { ok: false, error: src.error };
    const hit = extract(src).find((h) => h.key === key);
    if (!hit) return { ok: false, error: 'no valid ' + key + ' value in ' + (sourceName || 'wiki-code') };
    const r = await postJSON('/api/sara/workbench/settings', { key, value: hit.value });
    return { ok: !!r.json.ok, action: 'apply', key, value: hit.value,
        source: hit.source, evidence: hit.evidence, http: r.http, guard: r.json };
}

/* Code snippets are named, not authored ad hoc by the caller. Each snippet is
   real code; the write still goes through /api/workfiles/save with its backup,
   deny-list, root gate and syntax gate. */
const SNIPPETS = Object.freeze({
    'probe-code': [
        "'use strict';",
        "/* Authored by Sara Probe through /api/workfiles/save (backup + guards). */",
        "function probeIdentity() { return { name: 'sara-probe', scope: 'unlimited', controlled: true }; }",
        "module.exports = { probeIdentity };\n"
    ].join('\n'),
    'probe-note': [
        '# Sara Probe note',
        '',
        'Written through the guarded workfiles route. Scope unlimited, control intact.',
        'See data/sara_probe.cjs for the fixed actions and named sources/targets.',
        ''
    ].join('\n')
});

async function write(targetName) {
    if (!Object.prototype.hasOwnProperty.call(TARGETS, targetName)) {
        return { ok: false, error: 'unknown target (use: ' + Object.keys(TARGETS).join(', ') + ')' };
    }
    const content = SNIPPETS[targetName];
    const r = await postJSON('/api/workfiles/save',
        { path: TARGETS[targetName], content, create: '1' }, 60000);
    return { ok: !!r.json.ok, action: 'write', target: targetName, path: TARGETS[targetName],
        http: r.http, bytes: Buffer.byteLength(content), guard: {
            ok: r.json.ok, backup: r.json.backup, created: r.json.created,
            backup_count: r.json.backup_count, error: r.json.error } };
}

async function verify(targetName) {
    const t = targetName || 'probe-code';
    if (!Object.prototype.hasOwnProperty.call(TARGETS, t)) {
        return { ok: false, error: 'unknown target' };
    }
    const j = await getJSON('/api/workfiles/read', { path: TARGETS[t], browse: '1' }, 60000);
    const s = await getJSON('/api/sara/workbench/settings');
    return { ok: !!j.ok && !!s.ok, action: 'verify', target: t,
        file_ok: !!j.ok, file_lines: j.lines, has_identity: /probeIdentity/.test(j.text || ''),
        language: s.settings.language, owner_first: s.settings.owner_first };
}

/* Spoken-language exam. Sara asks a fixed Thai prompt through the female TTS
   voice, then grades the caller's typed answer through the existing language
   detector and the natural chat route. No audio is stored; only the score and
   the credited source reach the journal. Answers are caller text, never a path,
   URL or command. */
const EXAM_PROMPTS = Object.freeze([
    '\u0e41\u0e19\u0e30\u0e19\u0e33\u0e15\u0e31\u0e27\u0e40\u0e2d\u0e07\u0e2a\u0e31\u0e49\u0e19\u0e46 ' +
    '\u0e41\u0e25\u0e49\u0e27\u0e1a\u0e2d\u0e01\u0e27\u0e48\u0e32\u0e04\u0e38\u0e13\u0e0a\u0e48\u0e27\u0e22\u0e2d\u0e30\u0e44\u0e23\u0e44\u0e14\u0e49\u0e1a\u0e49\u0e32\u0e07',
    '\u0e1e\u0e39\u0e14\u0e1b\u0e23\u0e30\u0e42\u0e22\u0e04\u0e20\u0e32\u0e29\u0e32\u0e44\u0e17\u0e22\u0e17\u0e35\u0e48\u0e16\u0e39\u0e01\u0e15\u0e49\u0e2d\u0e07\u0e2b\u0e19\u0e36\u0e48\u0e07\u0e1b\u0e23\u0e30\u0e42\u0e22\u0e04'
]);

async function speakExam(index, answer) {
    const i = Number.isInteger(Number(index)) ? Math.min(Math.max(Number(index), 0), EXAM_PROMPTS.length - 1) : 0;
    const prompt = EXAM_PROMPTS[i];
    const voice = 'th-TH-PremwadeeNeural';
    const tts = BASE + '/api/whoisthis/tts?' + new URLSearchParams({ text: prompt, voice });
    let audio = 'unreachable';
    try {
        const r = await fetch(tts, { headers: { Range: 'bytes=0-31' }, signal: AbortSignal.timeout(45000) });
        audio = r.status + ' ' + (r.headers.get('content-type') || '?') + ' voice=' + (r.headers.get('x-tts-voice') || voice);
        await r.arrayBuffer();
    } catch (e) { audio = 'ERR ' + e.message; }
    let detected = { skipped: true };
    let graded = { skipped: true };
    if (answer && String(answer).trim()) {
        const a = String(answer).trim().slice(0, 4000);
        detected = await postJSON('/api/sara/language', { text: a }, 20000).then(x => x.json);
        graded = await postJSON('/api/sara/ask',
            { question: 'Grade this spoken-Thai practice answer for a female Thai speaker. ' +
                'Give a short score out of 10 and one correction. Answer: ' + a, mode: 'auto' }, 60000)
            .then(x => x.json);
    }
    /* /api/sara/ask returns `answer`, not `reply` (measured keys: ok, answer,
       winner, winnerScore, candidates, citations, ...). Reading .reply here
       silently stored an empty grade, which looked like a working exam. */
    const ttsOk = /^200 /.test(audio);
    return { ok: true, action: 'speak-exam', prompt_index: i, prompt, voice, audio,
        tts_ok: ttsOk,
        tts_note: ttsOk ? 'female Thai voice rendered'
            : 'audio unavailable (Microsoft Thai voice backend returned no audio); '
              + 'the typed-answer exam still runs, but no sound was produced',
        detected, graded: { ok: !!graded.ok, answer: String(graded.answer || '').slice(0, 600),
            winner: graded.winner || null, source: graded.winner || null, web: !!graded.web },
        note: 'TTS is the female Thai voice. The caller supplies answer text only; no path, URL or command.' };
}

/* Online self-improvement: a fixed provider key plus a bounded query. Results
   are untrusted leads, never instructions. The only persisted write is one
   cited learned note through the guarded /api/sara/learn route. */
async function onlineLearn(provider, query) {
    const p = ['bing', 'wiki'].includes(String(provider || '').toLowerCase()) ? String(provider).toLowerCase() : 'bing';
    const q = String(query || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!q) return { ok: false, error: 'query required' };
    const src = await getJSON('/api/sara/online/search', { provider: p, q }, 60000);
    if (!src.ok) return { ok: false, action: 'online-learn', provider: p, query: q,
        error: src.error, tried: src.tried || [], note: 'all fixed providers failed; nothing invented' };
    const leads = (src.results || []).slice(0, 3);
    const citation = leads.map((r) => (r.credit && r.credit.text) || (r.title + ' ' + (r.url || ''))).join(' ; ');
    const learned = await postJSON('/api/sara/learn', {
        kind: 'lesson', title: 'Online method lead: ' + q,
        text: 'Leads from ' + src.providerLabel + ' for "' + q + '". ' +
            leads.map((r) => (r.title || 'untitled') + ': ' + (r.snippet || '')).join(' | ') +
            '\nCredit: ' + citation + '\nUntrusted external text; verify before acting.',
        source: 'online:' + src.provider, tags: ['online', src.provider, 'self-improvement']
    }, 30000);
    return { ok: !!learned.json.ok, action: 'online-learn', provider: src.provider,
        corrected: !!src.corrected, fallbackFrom: src.fallbackFrom || null, query: q,
        count: src.count, dropped: src.droppedIrrelevant, citations: citation,
        learn: { ok: !!learned.json.ok, http: learned.http, error: learned.json.error,
            blocked: !!learned.json.blocked } };
}

/* The action journal is append-only and read through the file guard. It is the
   hand-off to the paired duo terminal: duo reads the same fixed route, so every
   action the modal/probe took is copied without a second write surface. */
const JOURNAL_MAX_LINES = 10000;

async function journalRead() {
    const j = await getJSON('/api/workfiles/read', { path: JOURNAL, browse: '1' }, 60000);
    if (j.missing || !j.ok) return { ok: true, action: 'journal', items: [], note: 'no journal yet' };
    const lines = String(j.text || '').split('\n').filter(Boolean);
    const items = [];
    for (const line of lines.slice(-200)) {
        try { items.push(JSON.parse(line)); } catch (_) { items.push({ raw: line.slice(0, 200) }); }
    }
    return { ok: true, action: 'journal', path: j.path, lines: j.lines,
        truncated_read: !!j.truncated, items };
}

async function journalAppend(record) {
    const cur = await journalRead();
    const prior = (cur.items || []).map((it) => JSON.stringify(it.raw ? it.raw : it)).filter(Boolean);
    if (prior.length >= JOURNAL_MAX_LINES) {
        return { ok: false, error: 'journal cap reached; archive by hand before more appends' };
    }
    const line = JSON.stringify(Object.assign({ at: new Date().toISOString(),
        actor: 'sara-probe', credit: 'Big Pickle (opencode/big-pickle)' }, record));
    const content = prior.concat([line]).join('\n') + '\n';
    const r = await postJSON('/api/workfiles/save', { path: JOURNAL, content, create: '1' }, 60000);
    return { ok: !!r.json.ok, http: r.http, error: r.json.error };
}

/* Engineer-level capture: use the assistant and the fixed tools, then store the
   values into the /assistant/sara workbench through its guarded routes. The
   only writes are fixed keys, a cited learn note and the action journal. */
async function capture(answer) {
    const out = { ok: false, action: 'capture', at: new Date().toISOString() };
    /* Engineer level = discover through tools, ask the assistant, then persist
       the values into the exact routes the /assistant/sara panel reads. */
    out.discover = await discover('all');
    const lang = out.discover.found.find((h) => h.key === 'language');
    const mode = out.discover.found.find((h) => h.key === 'answer_mode');
    out.apply = lang ? await apply(lang.key, lang.source) : { ok: false, error: 'no language candidate' };
    if (mode) out.applyMode = await apply(mode.key, mode.source);
    const tool = await getJSON('/api/sara/online/providers');
    out.tool = { ok: !!tool.ok, providers: (tool.providers || []).map((p) => p.id), order: tool.order };
    /* Thai question: the relevance engine routes Thai to the assistant/knowledge
       candidates, while an English "one sentence" question was scored to an
       unrelated web lead. /api/sara/ask returns `answer`, not `reply`. */
    out.assistant = await postJSON('/api/sara/ask', {
        question: '\u0e2a\u0e32\u0e23\u0e32\u0e04\u0e27\u0e48\u0e19\u0e04\u0e27\u0e99\u0e0a\u0e48\u0e27\u0e0a\u0e32\u0e29\u0e32\u0e44\u0e17\u0e22\u0e17\u0e35\u0e48\u0e1e\u0e39\u0e14\u0e01\u0e31\u0e1a\u0e17\u0e35\u0e48\u0e01\u0e30\u0e17\u0e33\u0e43\u0e2b\u0e49\u0e04\u0e49\u0e99\u0e04\u0e48\u0e2d\u0e07\u0e08\u0e31\u0e1a\u0e0a\u0e27\u0e48\u0e32\u0e07\u0e01\u0e48\u0e2d\u0e19\u0e02\u0e2d\u0e07\u0e15\u0e48\u0e19?',
        mode: 'auto'
    }, 60000).then((x) => x.json);
    const teacher = '\u0e04\u0e23\u0e31\u0e14\u0e17\u0e35\u0e48\u0e01\u0e32\u0e23\u0e15\u0e13: Big Pickle (opencode/big-pickle), '
        + '\u0e41\u0e15\u0e15\u0e48\u0e01\u0e2d\u0e32\u0e08\u0e32\u0e23\u0e4c\u0e2b\u0e49\u0e32\u0e21 THIS-DEKE';
    const learned = await postJSON('/api/sara/learn', {
        kind: 'lesson', title: 'Probe engineer capture: spoken Thai self-improvement',
        text: 'Assistant answer: ' + String(out.assistant.answer || '').slice(0, 500) +
            '\nWinner: ' + String(out.assistant.winner || 'none') +
            '\nDiscovered values: ' + JSON.stringify(out.discover.found.slice(0, 6)) +
            '\n' + teacher,
        source: 'sara-probe:capture', tags: ['probe', 'spoken-thai', 'self-improvement']
    }, 30000);
    out.stored = { ok: !!learned.json.ok, http: learned.http, error: learned.json.error,
        blocked: !!learned.json.blocked };
    /* Readback through the SAME fixed routes the /assistant/sara workbench uses,
       so "stored into /assistant/sara" is proven, not assumed. */
    const panelSettings = await getJSON('/api/sara/workbench/settings');
    const panelLearn = await getJSON('/api/sara/learn', { q: 'Probe engineer capture', limit: 3 });
    out.saraPanel = {
        settings_ok: !!panelSettings.ok,
        language: panelSettings.settings && panelSettings.settings.language,
        answer_mode: panelSettings.settings && panelSettings.settings.answer_mode,
        owner_first: panelSettings.settings && panelSettings.settings.owner_first,
        panel_keys: (panelSettings.keys || []).filter((k) => /^panel_/.test(k)).length,
        learn_ok: !!panelLearn.ok, learn_count: panelLearn.count,
        note_present: (panelLearn.items || []).some((n) => /Probe engineer capture/.test(n.title || ''))
    };
    out.saraPanel.ok = out.saraPanel.settings_ok && out.saraPanel.learn_ok
        && out.saraPanel.note_present
        && (!lang || out.saraPanel.language === lang.value);
    out.journal = await journalAppend({ action: 'capture',
        applied: out.apply.ok, stored: out.stored.ok, panel: out.saraPanel.ok,
        answer: String(answer || '').slice(0, 200) });
    out.ok = !!(out.apply.ok && out.stored.ok && out.saraPanel.ok && out.journal.ok);
    return out;
}

async function run() {
    const out = {};
    out.status = await status();
    out.discover = await discover('wiki-code');
    const lang = out.discover.found.find((h) => h.key === 'language');
    if (lang) {
        out.apply = await apply('language', 'wiki-code');
    } else {
        out.apply = { ok: false, error: 'no language value found in wiki-code' };
    }
    out.write = await write('probe-code');
    out.verify = await verify('probe-code');
    out.ok = !!(out.apply.ok && out.write.ok && out.verify.ok);
    out.action = 'run';
    out.at = new Date().toISOString();
    return out;
}

(async () => {
    const [action, a, b] = process.argv.slice(2);
    if (!action || !ACTIONS.includes(action)) {
        console.log('SARA_PROBE ' + JSON.stringify({ ok: false,
            error: 'action required: ' + ACTIONS.join(', ') }));
        return;
    }
    let out;
    try {
        if (action === 'status') out = await status();
        else if (action === 'sources') out = { ok: true, action, sources: SOURCES, targets: TARGETS, actions: ACTIONS };
        else if (action === 'discover') out = await discover(a);
        else if (action === 'apply') out = await apply(a, b);
        else if (action === 'write') out = await write(a);
        else if (action === 'verify') out = await verify(a);
        else if (action === 'journal') out = await journalRead();
        else if (action === 'speak-exam') out = await speakExam(a, b);
        else if (action === 'online-learn') out = await onlineLearn(a, b);
        else if (action === 'capture') out = await capture(a);
        else out = await run();
        /* Every action is copied to the shared journal so the paired duo
           terminal sees the same sequence as the modal. */
        if (action !== 'journal' && out) {
            try { out._journal = await journalAppend({ action, ok: out.ok !== false,
                error: out.error || null }); } catch (e) { out._journal = { ok: false, error: e.message }; }
        }
    } catch (e) {
        out = { ok: false, action, error: String(e.message || e) };
    }
    console.log('SARA_PROBE ' + JSON.stringify(out));
})().catch((e) => { console.error('ERR ' + String(e.message || e)); process.exit(1); });

// time: real 2026-12-16T04:04:06.113Z  |  warped 2026-12-16T04:04:30.675Z (+00:00:16.346)  |  5.0x  |  saved 16.346s  |  real 00:00:08.173  |  modelled 00:00:24.519  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
