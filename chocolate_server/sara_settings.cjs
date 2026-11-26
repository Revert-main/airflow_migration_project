'use strict';

/* Sara settings -- a small, fixed-key settings system for the workbench.
   The caller chooses a KEY from the whitelist and a value of the right type.
   It cannot name a file, a URL, a command or a secret. Every write still goes
   through /api/workfiles/save, which keeps one backup/guard path. */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'infinity_memory', 'sara_workbench_settings.json');
/* The operator's rule: every Sara value also has a home on C:\sara. */
const MIRROR_DRIVE = 'C:\\sara\\settings\\sara_workbench_settings.json';
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';

/* One boolean setting per assistant panel. IDs mirror PANEL_PATHS in
   chocolate_server/whatisthis/index.cjs; each key is `panel_<id>`. Keeping the
   list here lets the workbench render a toggle for every panel from the keys
   the settings route already returns, so no panel is silently left out. */
const PANEL_IDS = Object.freeze([
    'chat', 'runtime', 'models', 'studio', 'airflow', 'control', 'deploy', 'profile',
    'case', 'aflowui', 'shifts', 'bot', 'duo', 'plan', 'guide', 'tools', 'skills',
    'plugins', 'extensions', 'calc', 'resources', 'files', 'settings', 'sara'
]);
function panelKeys() { return PANEL_IDS.map(function (id) { return 'panel_' + id; }); }

const BASE_DEFAULTS = Object.freeze({
    language: 'th',
    answer_mode: 'unlimited',
    /* 20s matches the portal's own cold-start budget and the duo tool's 30s
       read timeout: a fresh install gets the same measured values the owner
       already tuned, not a shorter ones that time out before the answer. */
    probe_timeout_ms: 20000,
    deep_doctor: true,
    owner_first: true
});
/* Legacy aliases retained so older callers that still read panel_hub /
   panel_assistant keep getting a boolean. They are not counted among the 24
   per-panel settings. */
const LEGACY_FLAGS = Object.freeze(['panel_hub', 'panel_assistant']);
const DEFAULTS = Object.freeze(Object.assign({}, BASE_DEFAULTS,
    panelKeys().reduce(function (o, k) { o[k] = true; return o; }, {}),
    LEGACY_FLAGS.reduce(function (o, k) { o[k] = true; return o; }, {})));

const SECRETISH = /token|password|secret|api[_-]?key|credential/i;

function keys() { return Object.keys(DEFAULTS); }

/* Returns null when the pair is safe, otherwise a short reason. */
function validate(key, value) {
    if (!keys().includes(key)) return 'unknown key';
    if (typeof value === 'string') {
        if (value.length > 200) return 'value too long';
        if (SECRETISH.test(value)) return 'secret-like value refused';
    }
    if (key === 'language' && !['th', 'en'].includes(value)) return 'language must be th or en';
    if (key === 'answer_mode' && !['auto', 'unlimited'].includes(value)) return 'bad answer mode';
    if (key === 'probe_timeout_ms' && (!Number.isInteger(value) || value < 1000 || value > 60000)) {
        return 'timeout must be 1000..60000 ms';
    }
    const flags = ['deep_doctor', 'owner_first'].concat(panelKeys(), LEGACY_FLAGS);
    if (flags.includes(key) && typeof value !== 'boolean') return key + ' must be boolean';
    return null;
}

function settings() {
    let stored = {};
    try { stored = JSON.parse(fs.readFileSync(FILE, 'utf8') || '{}'); }
    catch (_) { /* defaults are valid on a fresh box */ }
    const value = Object.assign({}, DEFAULTS, stored);
    /* owner_first is a safety invariant, not a preference: it cannot be off. */
    value.owner_first = true;
    delete value.token;
    delete value.password;
    delete value.secret;
    return { ok: true, at: new Date().toISOString(), settings: value,
             source: 'infinity_memory/sara_workbench_settings.json', keys: keys(),
             note: 'Fixed keys only. owner_first is always true.' };
}

async function update(key, value) {
    const err = validate(key, value);
    if (err) return { ok: false, key, error: err, blocked: true };
    const current = settings().settings;
    current[key] = value;
    current.updated_at = new Date().toISOString();
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: FILE, content: JSON.stringify(current, null, 2) + '\n', create: '1' }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    let out;
    try { out = Object.assign({ http_status: res.status, key, value }, await res.json()); }
    catch (e) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
    if (!out.ok) return out;
    /* Mirror accepted settings onto Sara's own drive through the same guard.
       A mirror failure is reported, never hidden, so the drive promise stays
       honest. */
    const content = JSON.stringify(current, null, 2) + '\n';
    try {
        fs.mkdirSync(path.dirname(MIRROR_DRIVE), { recursive: true });
        const mr = await fetch(SAVE, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: MIRROR_DRIVE, content, create: '1' }),
            signal: AbortSignal.timeout(20000)
        });
        const mj = await mr.json();
        out.drive_mirror = { ok: !!mj.ok, path: MIRROR_DRIVE.replace(/\\/g, '/'), error: mj.error };
    } catch (e) {
        out.drive_mirror = { ok: false, path: MIRROR_DRIVE.replace(/\\/g, '/'), error: e.message };
    }
    return out;
}

module.exports = { keys, validate, settings, update, DEFAULTS, PANEL_IDS, panelKeys };
