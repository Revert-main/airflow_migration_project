'use strict';

/* Sara settings -- a small, fixed-key settings system for the workbench.
   The caller chooses a KEY from the whitelist and a value of the right type.
   It cannot name a file, a URL, a command or a secret. Every write still goes
   through /api/workfiles/save, which keeps one backup/guard path. */

const fs = require('fs');
const path = require('path');

const saraLanguage = require('./sara_language.cjs');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'infinity_memory', 'sara_workbench_settings.json');
/* The operator's rule: every Sara value also has a home on C:\sara. */
const MIRROR_DRIVE = 'C:\\sara\\settings\\sara_workbench_settings.json';
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';

/* One boolean setting per assistant panel. IDs mirror PANEL_PATHS in
   chocolate_server/whatisthis/index.cjs; each key is `panel_<id>`. Keeping the
   list here lets the workbench render a toggle for every panel from the keys
   the settings route already returns, so no panel is silently left out.
   The four late additions are real deep links too, so they are included now. */
const PANEL_IDS = Object.freeze([
    'chat', 'runtime', 'models', 'studio', 'airflow', 'control', 'deploy', 'profile',
    'case', 'aflowui', 'shifts', 'bot', 'duo', 'plan', 'guide', 'tools', 'skills',
    'plugins', 'extensions', 'calc', 'resources', 'files', 'settings', 'sara',
    'opencode', 'localhtml', 'lsps', 'workfiles', 'settingshub', 'caps', 'bot-capability',
    /* Added 2026-12-12: feed/ps1/vmtools landed in PANEL_PATHS (index.cjs)
       on 2026-12-11/12 without settings keys, so they could not be toggled
       and got no ui_* prefs. Measured drift against /assistant/_panels. */
    'feed', 'ps1', 'vmtools',
    /* 2026-12-12: Duo Infinity work-topics panel (owner-requested UI/UX). */
    'duoinfinity'
]);
function panelKeys() { return PANEL_IDS.map(function (id) { return 'panel_' + id; }); }

/* Full language list, one source of truth: sara_language.cjs detects ten
   scripts and maps each to an ISO-ish short code. The workbench `language`
   setting accepts any of those codes, not just th/en, so a complete language
   list can be saved. UI translation may fall back where no dictionary exists. */
const LANGUAGES = Object.freeze(Array.from(new Set(Object.values(saraLanguage.LANG_OF))));

const BASE_DEFAULTS = Object.freeze({
    language: 'th',
    answer_mode: 'unlimited',
    /* 20s matches the portal's own cold-start budget and the duo tool's 30s
       read timeout: a fresh install gets the same measured values the owner
       already tuned, not a shorter ones that time out before the answer. */
    probe_timeout_ms: 20000,
    deep_doctor: true,
    owner_first: true,
    /* Sara's OWN gateway port (owner order 2026-12-24). 0 = auto: read the
       live opencode service.json at call time (the measured 28894). A value
       of 1024..65535 pins the portal's gateway traffic to that port instead
       of the boot-time OPENCODE_GATEWAY_PORT env, so start_all (4096) and the
       helper (28894) can no longer fight over which one Sara asks. */
    gateway_port: 0
});
/* Legacy aliases retained so older callers that still read panel_hub /
   panel_assistant keep getting a boolean. They are not counted among the 24
   per-panel settings. */
const LEGACY_FLAGS = Object.freeze(['panel_hub', 'panel_assistant']);

/* Per-panel UI preferences. Every deep-linked panel gets an autoload and a
   refresh interval so the Settings page can offer something real for every
   panel, not only the ones with a hand-written control. The named extras are
   the values that change what a panel actually does; defaults are the measured
   fit for this box (owner-first, Thai, 20s portal budget, no hidden binding).
   All of them are fixed keys: no path, URL, command or secret can enter here. */
const UI_PREF_DEFAULTS = Object.freeze(Object.assign(
    PANEL_IDS.reduce(function (o, id) {
        o['ui_' + id + '_autoload'] = true;
        o['ui_' + id + '_refresh_ms'] = 60000;
        return o;
    }, {}),
    {
        ui_chat_model: '',
        ui_chat_lang: 'th',
        ui_chat_mode: 'dev',
        ui_chat_agent: '',
        ui_chat_server: 'windows',
        ui_chat_send_key: 'enter',
        ui_chat_run_key: 'ctrlenter',
        ui_chat_run_shell: 'auto',
        ui_chat_context_tokens: 0,
        ui_runtime_channel: 'mcp',
        ui_models_autorefresh: true,
        ui_studio_voice: '',
        ui_airflow_dag: '',
        ui_files_root: '',
        ui_calc_precision: 6,
        ui_settings_wt_sync: true,
        ui_gateway_url: ''
    }
));

const DEFAULTS = Object.freeze(Object.assign({}, BASE_DEFAULTS,
    panelKeys().reduce(function (o, k) { o[k] = true; return o; }, {}),
    LEGACY_FLAGS.reduce(function (o, k) { o[k] = true; return o; }, {}),
    UI_PREF_DEFAULTS));

const SECRETISH = /token|password|secret|api[_-]?key|credential/i;

function keys() { return Object.keys(DEFAULTS); }

/* Returns null when the pair is safe, otherwise a short reason. */
function validate(key, value) {
    if (!keys().includes(key)) return 'unknown key';
    if (typeof value === 'string') {
        if (value.length > 200) return 'value too long';
        if (SECRETISH.test(value)) return 'secret-like value refused';
    }
    if (key === 'language' && !LANGUAGES.includes(value)) return 'language must be one of ' + LANGUAGES.join(', ');
    if (key === 'answer_mode' && !['auto', 'unlimited'].includes(value)) return 'bad answer mode';
    if (key === 'probe_timeout_ms' && (!Number.isInteger(value) || value < 1000 || value > 60000)) {
        return 'timeout must be 1000..60000 ms';
    }
    if (key === 'gateway_port' && (!Number.isInteger(value) || (value !== 0 && (value < 1024 || value > 65535)))) {
        return 'gateway_port must be 0 (auto) or 1024..65535';
    }
    const flags = ['deep_doctor', 'owner_first'].concat(panelKeys(), LEGACY_FLAGS);
    if (flags.includes(key) && typeof value !== 'boolean') return key + ' must be boolean';
    const uiDefault = UI_PREF_DEFAULTS[key];
    if (uiDefault !== undefined) {
        if (typeof uiDefault === 'boolean' && typeof value !== 'boolean') {
            return key + ' must be boolean';
        }
        if (typeof uiDefault === 'number') {
            if (!Number.isInteger(value) || value < 0) return key + ' must be a non-negative integer';
            if (/_refresh_ms$/.test(key) && (value < 1000 || value > 600000)) {
                return key + ' must be 1000..600000 ms';
            }
            if (key === 'ui_calc_precision' && value > 12) return key + ' must be 0..12';
            if (key === 'ui_chat_context_tokens' && value > 200000) return key + ' must be 0..200000';
        }
        if (typeof uiDefault === 'string' && typeof value !== 'string') {
            return key + ' must be a string';
        }
        return null;
    }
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
             panel_ids: PANEL_IDS, ui_defaults: UI_PREF_DEFAULTS,
             note: 'Fixed keys only. owner_first is always true. ui_* keys are per-panel preferences.' };
}

/* One guarded write for the whole settings object. Bulk updates use this too,
   so saving 60 per-panel preferences does not create 60 backups and mirrors. */
async function persist(current) {
    const content = JSON.stringify(current, null, 2) + '\n';
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: FILE, content, create: '1' }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    let out;
    try { out = Object.assign({ http_status: res.status }, await res.json()); }
    catch (e) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
    if (!out.ok) return out;
    /* Mirror accepted settings onto Sara's own drive through the same guard.
       A mirror failure is reported, never hidden, so the drive promise stays
       honest. */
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

async function update(key, value) {
    const err = validate(key, value);
    if (err) return { ok: false, key, error: err, blocked: true };
    const current = settings().settings;
    current[key] = value;
    current.updated_at = new Date().toISOString();
    const out = await persist(current);
    return Object.assign({ key, value }, out);
}

/* Atomic bulk write. A single bad key rejects the whole batch: a half-applied
   settings object is worse than no change, and the caller can show every
   rejected key in one pass instead of guessing which POST failed. */
async function updateMany(pairs) {
    if (!Array.isArray(pairs)) return { ok: false, error: 'pairs must be an array', blocked: true };
    const errors = [];
    const current = settings().settings;
    let count = 0;
    pairs.forEach(function (pair) {
        const key = pair && pair[0];
        const value = pair && pair[1];
        const err = validate(key, value);
        if (err) errors.push({ key: key, error: err });
        else { current[key] = value; count++; }
    });
    if (errors.length) return { ok: false, error: 'invalid settings', errors, blocked: true };
    if (!count) return { ok: false, error: 'no settings given', blocked: true };
    current.updated_at = new Date().toISOString();
    const out = await persist(current);
    out.keys_written = count;
    return out;
}

module.exports = { keys, validate, settings, update, updateMany, DEFAULTS, UI_PREF_DEFAULTS,
                   PANEL_IDS, panelKeys, LANGUAGES };
