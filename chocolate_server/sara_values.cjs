'use strict';

/* Sara values -- read the REAL numbers the other bots hold, then make them
   usable in one JSON answer. Every source is probed with a hard timeout: an
   offline bot is data (up:false + error), never a hung request or a crash.

   Sources (all measured on this box 2026-11-26):
     airflow  -- WSL :8091 /api/v2/monitor/health + /api/v2/dags (Windows
                 loopback drops, so probe from inside WSL)
     assistant-- :8788 Scheduled Task whatisthis (probe /tools/health then /)
     duo      -- :8097 screensys /status + /screen/windows (eyes/hands)
     video    -- :8097 /shot.jpg header + /status frame_age_s/video_delay_s
     online   -- npm / pypi / github public JSON, fixed ids only
     amd      -- host RAM from os.totalmem/freemem + RX 7600 local LLM service
                 config from amd_llm_service.ps1 + bounded :8180 probe

   Read-only. No caller URL, no command, no secret value crosses this module. */

const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const pkg = require('./sara_systems.cjs');
const fuzzy = require('./sara_fuzzy.cjs');

/* Fixed reading vocabulary. A caller may mistype any of these and SARA still
   reads the value, with the correction reported alongside it. */
const SOURCES = Object.freeze(['airflow', 'assistant', 'duo', 'video', 'online', 'amd', 'ram']);
/* Fixed reading aliases: `ram` is the AMD/host-memory probe, `whatisthis` is the
   assistant source. Aliases are fixed here, never supplied by the caller. */
const ALIASES = Object.freeze({ ram: 'amd', whatisthis: 'assistant' });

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
        const script = 'curl -s -o /tmp/sara_af.json -w "%{http_code}" --max-time 12 "' +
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
    const health = await wslCurl('/api/v2/monitor/health', 20000);
    let dags = null;
    if (health.ok) dags = await wslCurl('/api/v2/dags?limit=5', 20000);
    const h = health.ok ? health.json : {};
    const scheduler = h.scheduler || {};
    return {
        ok: health.ok,
        source: 'wsl:' + AIRFLOW_WSL,
        metadatabase: h.metadatabase ? h.metadatabase.status : null,
        scheduler: scheduler.status || null,
        heartbeat: scheduler.latest_scheduler_heartbeat || null,
        dag_count_returned: dags && dags.ok && dags.json && dags.json.dags ? dags.json.dags.length : null,
        dag_sample: dags && dags.ok && dags.json && dags.json.dags
            ? dags.json.dags.slice(0, 5).map(d => ({ id: d.dag_id, paused: d.is_paused, state: d.scheduling_state })) : [],
        error: health.error || null
    };
}

async function assistant() {
    /* Measured: /health is 404; the Scheduled Task may take tens of seconds
       to boot, so probe the real page with a generous but bounded timeout. */
    const r = await timedFetch(ASSISTANT + '/', 12000, false);
    return { ok: r.ok, source: ASSISTANT, status: r.status || null, error: r.error || null,
             note: r.ok ? 'answer received' : 'Scheduled Task whatisthis may be down or still booting' };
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
        ['airflow', 'assistant', 'duo', 'video', 'online', 'amd'];
    const jobs = {};
    if (which.includes('airflow')) jobs.airflow = airflow();
    if (which.includes('assistant')) jobs.assistant = assistant();
    if (which.includes('duo')) jobs.duo = duo();
    if (which.includes('video')) jobs.video = video();
    if (which.includes('online')) jobs.online = online(opts.online_keys);
    if (which.includes('amd') || which.includes('ram')) jobs.amd = amd();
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

module.exports = { snapshot, airflow, assistant, duo, video, online, amd, amdConfig, read, ONLINE, SOURCES, ALIASES };
