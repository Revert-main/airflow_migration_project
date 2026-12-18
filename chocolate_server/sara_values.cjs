'use strict';

/* Sara values -- read the REAL numbers the other bots hold, then make them
   usable in one JSON answer. Every source is probed with a hard timeout: an
   offline bot is data (up:false + error), never a hung request or a crash.

   Sources (all measured on this box 2026-11-26):
     airflow  -- WSL :8091 /api/v2/monitor/health + /api/v2/dags (Windows
                 loopback drops, so probe from inside WSL)
     assistant-- :8788 Scheduled Task whatisthis (probe /assistant -- measured 200
                  on 2026-12-05; / and /api/status are 404)
     duo      -- :8097 screensys /status + /screen/windows (eyes/hands)
     video    -- :8097 /shot.jpg header + /status frame_age_s/video_delay_s
     online   -- npm / pypi / github public JSON, fixed ids only
     amd      -- host RAM from os.totalmem/freemem + RX 7600 local LLM service
                 config from amd_llm_service.ps1 + bounded :8180 probe

      deploy   -- deploy_out/ on local disk: deployed DAGs (.py), auto_triage
                  reports, ps_runs, showcase, context_pack, work_atlas (counts
                  measured 2026-12-09; GS billing is retired, target is local)
       mime     -- data/anyfile_mime.json local cache: 363 mime types, 111
                   syntaxes, 54 extensions (measured 2026-12-17), joined into
                   ext -> mime -> ace-mode display rows

   Read-only. No caller URL, no command, no secret value crosses this module. */

const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const pkg = require('./sara_systems.cjs');
const fuzzy = require('./sara_fuzzy.cjs');

/* Fixed reading vocabulary. A caller may mistype any of these and SARA still
   reads the value, with the correction reported alongside it. */
const SOURCES = Object.freeze(['airflow', 'assistant', 'duo', 'video', 'online', 'amd', 'ram', 'deploy', 'mime']);
/* Fixed reading aliases: `ram` is the AMD/host-memory probe, `whatisthis` is the
   assistant source. Aliases are fixed here, never supplied by the caller. */
const ALIASES = Object.freeze({ ram: 'amd', whatisthis: 'assistant', deployout: 'deploy', deploy_out: 'deploy' });

const WSL_DISTRO = 'Ubuntu-26.04';
const AIRFLOW_WSL = 'http://127.0.0.1:8091';
const ASSISTANT = 'http://127.0.0.1:8788';
const SCREENSYS = 'http://127.0.0.1:8097';

/* Online ids are fixed keys. The caller chooses a key; it never chooses a URL. */
const ONLINE = Object.freeze({
    node: { label: 'Node.js latest', url: 'https://registry.npmjs.org/node/latest', pick: j => ({ version: j.version, license: j.license }) },
    airflow: { label: 'Apache Airflow on PyPI', url: 'https://pypi.org/pypi/airflow/json', pick: j => ({ version: j.info.version, requires_python: j.info.requires_python }) },
    typescript: { label: 'TypeScript on npm', url: 'https://registry.npmjs.org/typescript/latest', pick: j => ({ version: j.version }) },
    apache_airflow: { label: 'apache/airflow on GitHub', url: 'https://api.github.com/repos/apache/airflow', pick: j => ({ stars: j.stargazers_count, forks: j.forks_count, pushed_at: j.pushed_at, open_issues: j.open_issues_count }) },
    requests: { label: 'requests on PyPI', url: 'https://pypi.org/pypi/requests/json', pick: j => ({ version: j.info.version }) }
});

function timedFetch(url, ms, parseJson) {
    return new Promise(resolve => {
        const done = (v) => resolve(v);
        let timer = setTimeout(() => done({ ok: false, error: 'timeout after ' + ms + 'ms' }), ms);
        global.fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'Accept': 'application/json' } })
            .then(async r => {
                const text = await r.text();
                clearTimeout(timer);
                if (r.status >= 400) return done({ ok: false, status: r.status, error: 'HTTP ' + r.status });
                if (!parseJson) return done({ ok: true, status: r.status, text: text.slice(0, 400) });
                try { return done({ ok: true, status: r.status, json: JSON.parse(text) }); }
                catch (e) { return done({ ok: false, status: r.status, error: 'non-JSON answer' }); }
            })
            .catch(e => { clearTimeout(timer); done({ ok: false, error: e.name + ': ' + e.message }); });
    });
}

function wslCurl(path, ms) {
    /* Airflow is inside WSL and Windows->WSL loopback drops in bursts; the
       authoritative probe is a curl executed in the distro itself. */
    return new Promise(resolve => {
        // Inner curl budget must track the outer one: a hard-coded 12s here
        // made a slow-but-healthy /monitor/health (~20s measured) report
        // HTTP 000 through this path even at ms=20000 (2026-12-12).
        const secs = Math.max(5, Math.floor(ms / 1000) - 3);
        const script = 'curl -s -o /tmp/sara_af.json -w "%{http_code}" --max-time ' + secs + ' "' +
            AIRFLOW_WSL + path + '" && head -c 200000 /tmp/sara_af.json';
        let settled = false;
        const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
        const timer = setTimeout(() => finish({ ok: false, error: 'wsl timeout after ' + ms + 'ms' }), ms);
        try {
            execFile('wsl.exe', ['-d', WSL_DISTRO, '-e', 'bash', '-lc', script],
                { timeout: ms - 500, windowsHide: true, maxBuffer: 200000 },
                (err, stdout) => {
                    clearTimeout(timer);
                    const text = String(stdout || '').trim();
                    const code = text.slice(0, 3);
                    if (err && !/^\d{3}/.test(code)) return finish({ ok: false, error: String(err.message || err).slice(0, 160) });
                    if (!/^\d{3}/.test(code)) return finish({ ok: false, error: 'no HTTP code: ' + text.slice(0, 100) });
                    if (code[0] !== '2') return finish({ ok: false, status: +code, error: 'HTTP ' + code });
                    try { finish({ ok: true, status: +code, json: JSON.parse(text.slice(3)) }); }
                    catch (e) { finish({ ok: false, status: +code, error: 'non-JSON answer' }); }
                });
        } catch (e) { clearTimeout(timer); finish({ ok: false, error: e.message }); }
    });
}

async function airflow() {
    // Direct loopback first (measured 2026-12-12): under VirtioProxy the
    // guest shares the host loopback, so http://127.0.0.1:8091 answers from
    // Windows directly. The in-distro curl stays as fallback for bursts
    // where the Windows->WSL loopback drops -- it used to be the ONLY path,
    // so one flaky wsl.exe spawn made values report a healthy Airflow down.
    // Health is gated on /version (measured ~3s direct), NOT on
    // /monitor/health (measured ~20s from a shell and >30s from this busy
    // portal process -- gating ok on it reported a healthy Airflow down).
    // Detail fields stay best-effort and never flip ok by themselves.
    let ver = await timedFetch(AIRFLOW_WSL + '/api/v2/version', 15000, true);
    let via = 'direct';
    if (!ver.ok) { ver = await wslCurl('/api/v2/version', 25000); via = 'wsl'; }
    let health = null;
    let dags = null;
    if (ver.ok) {
        health = via === 'direct'
            ? await timedFetch(AIRFLOW_WSL + '/api/v2/monitor/health', 25000, true)
            : await wslCurl('/api/v2/monitor/health', 30000);
        if (health.ok) {
            dags = via === 'direct'
                ? await timedFetch(AIRFLOW_WSL + '/api/v2/dags?limit=5', 20000, true)
                : await wslCurl('/api/v2/dags?limit=5', 25000);
        }
    }
    const h = health && health.ok ? health.json : {};
    const scheduler = h.scheduler || {};
    return {
        ok: ver.ok,
        source: via + ':' + AIRFLOW_WSL,
        version: ver.ok && ver.json ? (ver.json.version || null) : null,
        metadatabase: h.metadatabase ? h.metadatabase.status : null,
        scheduler: scheduler.status || null,
        heartbeat: scheduler.latest_scheduler_heartbeat || null,
        dag_count_returned: dags && dags.ok && dags.json && dags.json.dags ? dags.json.dags.length : null,
        dag_sample: dags && dags.ok && dags.json && dags.json.dags
            ? dags.json.dags.slice(0, 5).map(d => ({ id: d.dag_id, paused: d.is_paused, state: d.scheduling_state })) : [],
        error: ver.ok
            ? (health && !health.ok ? 'health detail unavailable: ' + health.error : null)
            : (ver.error || null)
    };
}

async function assistant() {
    /* Measured 2026-12-05: ASSISTANT + '/' -> 404 while '/assistant' -> 200
       (pid 40080 standalone.cjs up), so probing '/' always reported a healthy
       service as down. Probe the real page (same path as TOOLS_HTTP_PATHS
       server.cjs:11346) with a generous but bounded timeout. */
    const r = await timedFetch(ASSISTANT + '/assistant', 12000, false);
    return { ok: r.ok, source: ASSISTANT, status: r.status || null, error: r.error || null,
             note: r.ok ? 'answer received on /assistant' : 'Scheduled Task whatisthis may be down or still booting' };
}

async function duo() {
    const st = await timedFetch(SCREENSYS + '/status', 8000, true);
    let windows = null;
    if (st.ok) windows = await timedFetch(SCREENSYS + '/screen/windows', 8000, true);
    const s = st.ok ? st.json : {};
    return {
        ok: st.ok, source: SCREENSYS, machine: s.machine || null, port: s.port || null,
        in_use: s.in_use != null ? s.in_use : null, owner_active: s.owner_active != null ? s.owner_active : null,
        frame_age_s: s.frame_age_s != null ? s.frame_age_s : null,
        screen: s.screen || null,
        windows: windows && windows.ok && windows.json && Array.isArray(windows.json.windows)
            ? windows.json.windows.slice(0, 8).map(w => ({ title: w.title || w.name, pid: w.pid || null })) : [],
        error: st.error || null
    };
}

async function video() {
    const st = await timedFetch(SCREENSYS + '/status', 8000, true);
    const shot = await timedFetch(SCREENSYS + '/shot.jpg', 8000, false);
    const s = st.ok ? st.json : {};
    return {
        ok: st.ok || shot.ok,
        source: SCREENSYS + '/shot.jpg + /status',
        frame_available: shot.ok,
        frame_bytes_estimated: shot.ok && shot.text ? null : null,
        frame_age_s: s.frame_age_s != null ? s.frame_age_s : null,
        frame_width: s.frame_w != null ? s.frame_w : null,
        video_delay_s: s.video_delay_s != null ? s.video_delay_s : null,
        error: shot.error || st.error || null
    };
}

/* AMD/RAM: the host's real memory plus the RX 7600 local LLM service settings.
   The service script is read for its declared config only (no model bytes, no
   key); :8180 is probed with a hard timeout so a down service stays down in the
   answer. This is what replaces the dead ThisGood v4 model path. */
const AMD_SCRIPT = path.join(__dirname, 'whatisthis', 'thiscode', 'amd_llm_service.ps1');
function amdConfig() {
    const out = {};
    try {
        const text = fs.readFileSync(AMD_SCRIPT, 'utf8');
        const grab = (re) => { const m = re.exec(text); return m ? m[1] : null; };
        out.port = +(grab(/\$Port\s*=\s*(\d+)/) || 8180);
        out.context = +(grab(/\$CtxSize\s*=\s*(\d+)/) || 4096);
        out.threads = +(grab(/\$Threads\s*=\s*(\d+)/) || 8);
        out.gpuLayers = +(grab(/\$GpuLayers\s*=\s*(\d+)/) || 999);
        out.script = 'chocolate_server/whatisthis/thiscode/amd_llm_service.ps1';
    } catch (e) { out.error = String(e.message || e).slice(0, 120); }
    return out;
}
async function amd() {
    const total = os.totalmem(), free = os.freemem();
    const r = await timedFetch('http://127.0.0.1:' + amdConfig().port + '/v1/models', 2500, false);
    return {
        ok: true, source: 'host os.totalmem/freemem + amd_llm_service.ps1 + :8180',
        ram: {
            total_gb: +(total / 1073741824).toFixed(1),
            free_gb: +(free / 1073741824).toFixed(1),
            used_gb: +((total - free) / 1073741824).toFixed(1),
            free_pct: Math.round(free / total * 100)
        },
        gpu: { name: 'AMD Radeon RX 7600', citation: 'whatisthis-knowledge/05-machine.md:21' },
        service: Object.assign({ live: r.ok, http_status: r.status || null, error: r.error || null }, amdConfig()),
        note: 'Live RAM measured from the host; service settings from its fixed script. A down service is reported, never guessed.'
    };
}

/* deploy_out/ is the local deploy target (GS billing is retired). Counts are
   measured from disk on every snapshot: a missing directory is reported, never
   guessed. Measured 2026-12-09: dags 19 .py, auto_triage 1396 files, ps_runs
   5910 files / 2877 subdirs, showcase 22 files / 9 subdirs, context_pack 3,
   work_atlas 6. */
const DEPLOY_OUT = path.join(__dirname, '..', 'deploy_out');
function dirStats(rel, re) {
    const dir = path.join(DEPLOY_OUT, rel);
    try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const out = {
            files: entries.filter(e => e.isFile() && (!re || re.test(e.name))).length,
            subdirs: entries.filter(e => e.isDirectory()).length
        };
        /* ps_runs-style trees keep every file inside run folders, so the direct
           count reads 0 while the real number sits one level down: report both. */
        try {
            const all = fs.readdirSync(dir, { recursive: true, withFileTypes: true });
            out.total_files = all.filter(e => e.isFile() && (!re || re.test(e.name))).length;
        } catch (_) { /* recursive unsupported -> direct counts stand */ }
        return out;
    } catch (e) { return { files: null, subdirs: null, error: String(e.code || e.message || e).slice(0, 80) }; }
}
async function deployOut() {
    let root = null;
    try { root = fs.statSync(DEPLOY_OUT).isDirectory(); } catch (e) { root = false; }
    return {
        ok: !!root,
        source: 'deploy_out/',
        target: 'local (E:/gs/deploy_out is the retired GS target)',
        dags: dirStats('dags', /\.py$/),
        auto_triage: dirStats('auto_triage'),
        ps_runs: dirStats('ps_runs'),
        showcase: dirStats('showcase'),
        context_pack: dirStats('context_pack'),
        work_atlas: dirStats('work_atlas'),
        error: root ? null : 'deploy_out/ not found',
        note: 'Counts measured from local disk; every DAG in this project writes its result somewhere under deploy_out/.'
    };
}

const MIME_JSON = path.join(__dirname, '..', 'data', 'anyfile_mime.json');
/* mime families that are text even though they do not start with "text/".
   Mirrors TEXTISH in tools/anyfile_mime.py -- keep the two sets in sync. */
const TEXTISH = new Set([
    'application/json', 'application/xml', 'application/yaml', 'application/sql',
    'application/javascript', 'application/x-sh', 'application/x-httpd-php',
    'application/x-perl', 'application/x-tex', 'application/vnd.ctc-posml',
    'application/x-actionscript', 'image/svg+xml'
]);
/* anyfile-notepad MIME table: the display values a code viewer needs. The join
   is extension -> mime_type_id -> type_name and syntax_id -> ace mode, read from
   the local cache that tools/anyfile_mime.py pull refreshes (no network here). */
async function mime() {
    let j;
    try { j = JSON.parse(fs.readFileSync(MIME_JSON, 'utf8')); }
    catch (e) { return { ok: false, source: 'data/anyfile_mime.json', error: 'unavailable (run tools/anyfile_mime.py pull): ' + (e.code || e.message) }; }
    const mt = Array.isArray(j.mime_types) ? j.mime_types : [];
    const sx = Array.isArray(j.syntaxes) ? j.syntaxes : [];
    const ex = Array.isArray(j.extensions) ? j.extensions : [];
    const mimeById = new Map(mt.map(m => [m.id, m.type_name]));
    const synById = new Map(sx.map(s => [s.id, s]));
    const rows = ex.slice(0, 40).map(e => {
        const m = mimeById.get(e.mime_type_id) || null;
        const s = synById.get(e.syntax_id) || {};
        return { ext: e.name, mime: m, ace_mode: s.ace_js_mode || null, display_name: s.display_name || null };
    });
    return {
        ok: true, source: 'data/anyfile_mime.json', pulled_at: j.pulled_at || null,
        counts: { mime_types: mt.length, syntaxes: sx.length, extensions: ex.length },
        rows, total_extensions: ex.length,
        note: 'Display values from the anyfile-notepad admin table; rows are a bounded sample of the extension join.'
    };
}

/* DAGFILE_MIME lives inside server.cjs as a plain object literal, so the
   join is parsed from source (same regex as tools/anyfile_mime.py
   _portal_mime) and cached for the life of the process -- server.cjs edits
   only take effect on a portal restart anyway. */
let _portalMime = null;
function portalMime(ext) {
    if (!_portalMime) {
        _portalMime = {};
        try {
            const src = fs.readFileSync(path.join(__dirname, 'server.cjs'), 'utf8');
            const body = src.match(/const DAGFILE_MIME = \{([\s\S]*?)\n\};/);
            if (body) {
                for (const m of body[1].matchAll(/'(\.[a-z0-9]+)':\s*'([^']+)'/g)) _portalMime[m[1]] = m[2];
            }
        } catch (_) { /* unreadable source: every lookup misses, octet-stream stands */ }
    }
    return _portalMime[ext] || null;
}

/* One file's type identity from the same table: content type, ACE mode,
   display label and whether the bytes are text. A viewer asks this BEFORE
   it dumps bytes into a <pre>, so a binary file gets a refusal line with a
   real name instead of mojibake. Accepts ".py", "foo.py" or a full path. */
function mimeOne(target) {
    const raw = String(target || '').trim();
    if (!raw) return { ok: false, error: 'name required' };
    const base = raw.split(/[\\/]/).pop() || '';
    const m = base.match(/(\.[A-Za-z0-9]+)$/);
    const ext = m ? m[1].toLowerCase()
        : (raw.includes('/') || raw.includes('\\') ? ''
            : (raw.startsWith('.') ? raw.toLowerCase() : '.' + raw.toLowerCase()));
    if (!ext || ext === '.') return { ok: false, error: 'no extension in "' + raw.slice(0, 80) + '"' };
    let j;
    try { j = JSON.parse(fs.readFileSync(MIME_JSON, 'utf8')); }
    catch (e) { return { ok: false, source: 'data/anyfile_mime.json', error: 'unavailable (run tools/anyfile_mime.py pull): ' + (e.code || e.message) }; }
    const rows = Array.isArray(j.extensions) ? j.extensions : [];
    const syn = Array.isArray(j.syntaxes) ? j.syntaxes : [];
    const mts = Array.isArray(j.mime_types) ? j.mime_types : [];
    const row = rows.find(r => r && r.name === ext) || null;
    const sx = row ? syn.find(s => s && s.id === row.syntax_id) : null;
    const mt = row ? mts.find(t => t && t.id === row.mime_type_id) : null;
    /* Content type follows the PORTAL table first -- the same order as
       tools/anyfile_mime.py resolve, where DAGFILE_MIME is the source of
       truth for what this box actually serves. Upstream types a few rows
       wrong (.svg -> text/plain); the badge must match the served header.
       Upstream still owns ACE mode and display label, its curated fields. */
    const portalType = portalMime(ext);
    const content_type = portalType || (mt && mt.type_name) || 'application/octet-stream';
    const origin = portalType ? 'portal' : (mt ? 'anyfile' : 'none');
    const baseCt = content_type.split(';')[0].trim();
    return {
        ok: true, ext: ext, known: !!row, origin: origin, content_type: content_type,
        ace_mode: (sx && sx.ace_js_mode) || 'text',
        display_name: (sx && sx.display_name) || ext.slice(1).toUpperCase(),
        is_text: baseCt.startsWith('text/') || TEXTISH.has(baseCt),
        pulled_at: j.pulled_at || null
    };
}

async function online(keys) {
    const wanted = Array.isArray(keys) && keys.length ? keys : Object.keys(ONLINE);
    const out = {};
    for (const key of wanted) {
        if (!Object.prototype.hasOwnProperty.call(ONLINE, key)) { out[key] = { ok: false, error: 'unknown key (fixed whitelist only)' }; continue; }
        const spec = ONLINE[key];
        const r = await timedFetch(spec.url, 12000, true);
        out[key] = r.ok ? Object.assign({ ok: true, label: spec.label, source: spec.url }, spec.pick(r.json)) :
            { ok: false, label: spec.label, source: spec.url, error: r.error };
    }
    return out;
}

async function snapshot(opts) {
    opts = opts || {};
    const which = Array.isArray(opts.sources) && opts.sources.length ? opts.sources :
        ['airflow', 'assistant', 'duo', 'video', 'online', 'amd', 'deploy', 'mime'];
    const jobs = {};
    if (which.includes('airflow')) jobs.airflow = airflow();
    if (which.includes('assistant')) jobs.assistant = assistant();
    if (which.includes('duo')) jobs.duo = duo();
    if (which.includes('video')) jobs.video = video();
    if (which.includes('online')) jobs.online = online(opts.online_keys);
    if (which.includes('amd') || which.includes('ram')) jobs.amd = amd();
    if (which.includes('deploy')) jobs.deploy = deployOut();
    if (which.includes('mime')) jobs.mime = mime();
    const keys = Object.keys(jobs);
    const settled = await Promise.all(keys.map(k => jobs[k].catch(e => ({ ok: false, error: e.message }))));
    const out = {};
    keys.forEach((k, i) => { out[k] = settled[i]; });
    return {
        ok: true,
        at: new Date().toISOString(),
        sources: keys,
        values: out,
        note: 'Numbers come from live probes. An offline bot is reported, never guessed.'
    };
}

/* Typo-tolerant reading: a caller types a source name (or an online key) with a
   spelling slip and still gets the value. The correction is always reported. */
async function read(query, opts) {
    opts = opts || {};
    const typed = String(query || '').trim();
    const resolved = [];
    const onlineKeys = [];
    const wanted = [];
    /* Split on commas/spaces so "airflow online typesript" reads two values. */
    const parts = typed.split(/[\s,]+/).filter(Boolean).slice(0, 12);
    if (!parts.length) return { ok: false, error: 'no value name typed', vocabulary: SOURCES.concat(Object.keys(ONLINE)) };
    for (const p of parts) {
        const canonical = Object.prototype.hasOwnProperty.call(ALIASES, p.toLowerCase()) ? ALIASES[p.toLowerCase()] : null;
        const s = canonical ? { ok: true, typed: p, chosen: canonical, distance: 0, corrected: p !== canonical }
            : fuzzy.resolve(p, SOURCES.concat(Object.keys(ALIASES)), { prefix: true });
        if (s.ok) {
            const dest = Object.prototype.hasOwnProperty.call(ALIASES, s.chosen) ? ALIASES[s.chosen] : s.chosen;
            if (!wanted.includes(dest)) wanted.push(dest);
            resolved.push(Object.assign({}, s, { chosen: dest }));
            continue;
        }
        const k = fuzzy.resolve(p, Object.keys(ONLINE), { prefix: true });
        if (k.ok) {
            if (!onlineKeys.includes(k.chosen)) onlineKeys.push(k.chosen);
            resolved.push(k);
            continue;
        }
        resolved.push({ ok: false, typed: p, error: 'not a known value name' });
    }
    const snap = await snapshot({ sources: wanted.length ? wanted : ['airflow'],
                                  online_keys: opts.online_keys || onlineKeys });
    return {
        ok: true, at: snap.at, query: typed, resolved,
        corrections: resolved.filter(r => r.corrected).map(r => ({ typed: r.typed, chosen: r.chosen })),
        values: snap.values
    };
}

module.exports = { snapshot, airflow, assistant, duo, video, online, amd, amdConfig, deployOut, mime, mimeOne, read, ONLINE, SOURCES, ALIASES };
