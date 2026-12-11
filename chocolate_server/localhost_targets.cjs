'use strict';

/* Global upstream targets for the portal's relayed Airflow surfaces.
 *
 * Why a module and not a settings group: /api/settings writes one file per
 * account under E:\sara_memory\users\<email>\settings, but /airflow-ui and
 * /airflow-api are server-wide proxies with no account in their request path.
 * Keeping the targets in one guarded file in infinity_memory makes the source
 * of truth shared by the proxies, /control and the /settings editor.
 *
 * The file is optional. When it is missing, load() returns the measured
 * defaults (127.0.0.1:8091), so an existing installation behaves exactly as
 * before this file was introduced. A save writes a timestamped .bak first,
 * following the house backup convention, then renames a temp file into place
 * so a reader never sees a half-written config.
 */

const fs = require('fs');
const path = require('path');

const FILE = path.resolve(__dirname, '..', 'infinity_memory', 'localhost_targets.json');
const DEFAULTS = {
    airflow_ui: { host: '127.0.0.1', port: 8091 },
    airflow_api: { host: '127.0.0.1', port: 8091 },
    extra: []
};
const HOST_RE = /^[A-Za-z0-9_.-]+$/;
const LABEL_RE = /^[A-Za-z0-9 _.-]+$/;
const MAX_EXTRA = 20;
const MAX_HOST_LEN = 120;
const MAX_LABEL_LEN = 60;

let cache = null;

function defaults() {
    return JSON.parse(JSON.stringify(DEFAULTS));
}

function validTarget(t) {
    return !!t && typeof t === 'object' && !Array.isArray(t)
        && typeof t.host === 'string' && t.host.length > 0 && t.host.length <= MAX_HOST_LEN
        && HOST_RE.test(t.host)
        && Number.isInteger(t.port) && t.port > 0 && t.port <= 65535;
}

/* Accept only the declared shape. A hand-edited file with a stray field or an
   out-of-range port must degrade that one entry, never poison the proxy. */
function normalize(raw) {
    const out = defaults();
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    for (const kind of ['airflow_ui', 'airflow_api']) {
        if (validTarget(src[kind])) {
            out[kind] = { host: src[kind].host, port: src[kind].port };
        }
    }
    if (Array.isArray(src.extra)) {
        out.extra = src.extra.slice(0, MAX_EXTRA).filter((t) => {
            return validTarget(t) && (t.label === undefined
                || (typeof t.label === 'string' && t.label.length <= MAX_LABEL_LEN && LABEL_RE.test(t.label)));
        }).map((t) => ({
            label: t.label || 'localhost-' + t.port,
            host: t.host,
            port: t.port
        }));
    }
    return out;
}

function load() {
    try {
        const st = fs.statSync(FILE);
        if (cache && cache.mtimeMs === st.mtimeMs) return cache.value;
        const value = normalize(JSON.parse(fs.readFileSync(FILE, 'utf8')));
        cache = { mtimeMs: st.mtimeMs, value };
        return value;
    } catch (e) {
        /* A missing file is the default case. A malformed one must not take
           the portal down: reuse the last good value if we have one. */
        return cache ? cache.value : defaults();
    }
}

function validate(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    if (!src) {
        return { ok: false, errors: { values: 'must be an object' } };
    }
    const errors = {};
    for (const kind of ['airflow_ui', 'airflow_api']) {
        if (!validTarget(src[kind])) errors[kind] = 'need a host (letters, digits, dot, dash) and port 1-65535';
    }
    if (!Array.isArray(src.extra)) {
        errors.extra = 'must be an array';
    } else if (src.extra.length > MAX_EXTRA) {
        errors.extra = 'at most ' + MAX_EXTRA + ' extra targets';
    } else {
        src.extra.forEach((t, i) => {
            if (!validTarget(t)) errors['extra[' + i + ']'] = 'need a host and port 1-65535';
            else if (t.label !== undefined && (typeof t.label !== 'string'
                || t.label.length > MAX_LABEL_LEN || !LABEL_RE.test(t.label))) {
                errors['extra[' + i + '].label'] = 'label may use letters, digits, space, dot, dash';
            }
        });
    }
    const keys = Object.keys(errors);
    if (keys.length) return { ok: false, errors };
    return { ok: true, errors: {}, value: normalize(src) };
}

function save(raw) {
    const checked = validate(raw);
    if (!checked.ok) return checked;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    try {
        if (fs.existsSync(FILE)) fs.copyFileSync(FILE, FILE + '.bak-' + stamp);
    } catch (e) { /* a backup failure must not block an explicit save */ }
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(checked.value, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, FILE);
    cache = null;
    return { ok: true, errors: {}, value: checked.value, file: FILE };
}

function primary(kind) {
    const t = load()[kind] || DEFAULTS[kind];
    return { host: t.host, port: t.port };
}

/* The measured WSL-direct fallback is kept only for the canonical relay.
   Once the operator points a surface at a different host or port, silently
   trying 8091 somewhere else would hide the edit rather than honour it.
   Extra targets are failover entries, appended in the order the UI shows. */
function upstreams(kind, fallbackIp) {
    const p = primary(kind);
    const list = [{ host: p.host, port: p.port, label: kind === 'airflow_ui' ? 'ui-primary' : 'wsl-relay' }];
    const loopback = p.host === '127.0.0.1' || p.host === 'localhost';
    if (loopback && p.port === 8091 && fallbackIp && fallbackIp !== p.host) {
        list.push({ host: fallbackIp, port: p.port, label: 'wsl-direct' });
    }
    for (const e of load().extra) {
        list.push({ host: e.host, port: e.port, label: e.label });
    }
    return list;
}

module.exports = { FILE, DEFAULTS, defaults, load, validate, save, primary, upstreams };
