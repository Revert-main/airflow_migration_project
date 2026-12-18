'use strict';
/* keys.cjs — unified secret/key management for thiscode.
 *
 * One module, two machines (Windows + mint Linux). The rules:
 *
 *   1. Environment variables ALWAYS win. A process that sets THISGOOD_API_KEY
 *      in its environment gets that value, no file is read.
 *
 *   2. Fallback file per platform (never committed, gitignored):
 *         Windows: %LOCALAPPDATA%\whatisthis\thiscode\keys.json
 *         Linux:   $XDG_CONFIG_HOME/whatisthis/thiscode/keys.json
 *                  or ~/.config/whatisthis/thiscode/keys.json
 *
 *   3. File format is flat JSON: { "THISGOOD_API_KEY": "sk-...", "TEERAK_API_KEY": "..." }
 *      Keys are UPPER_SNAKE_CASE to match env var names.
 *
 *   4. A key is PRESENT if it has a non-empty value. The VALUE never appears in logs,
 *      responses, or discovery output — only a boolean "hasKey: true/false".
 *
 *   5. The list of KNOWN keys is derived from config.json sources[*].env arrays.
 *      This module does not hardcode key names; it reads them from config.
 *
 *   6. Helper for other modules: hasKey(name), getKey(name), listKnownKeys(),
 *      getMissingKeys(cfg) -> string[].
 */

const fs = require('fs');
const path = require('path');
const core = require('./core.cjs');

/* Platform-specific fallback file location. */
function keysFilePath() {
    if (process.platform === 'win32') {
        const base = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE, 'AppData', 'Local');
        return path.join(base, 'whatisthis', 'thiscode', 'keys.json');
    }
    const base = process.env.XDG_CONFIG_HOME || path.join(process.env.HOME || '', '.config');
    return path.join(base, 'whatisthis', 'thiscode', 'keys.json');
}

let fileCache = { at: 0, data: null, error: null };

function loadKeysFile(maxAgeMs = 30000) {
    const now = Date.now();
    if (fileCache.data && now - fileCache.at < maxAgeMs) return fileCache.data;
    const p = keysFilePath();
    try {
        const txt = fs.readFileSync(p, 'utf8');
        fileCache = { at: now, data: JSON.parse(txt), error: null };
    } catch (e) {
        fileCache = { at: now, data: {}, error: e.code === 'ENOENT' ? null : e.message };
    }
    return fileCache.data;
}

/* Get a key value: env var first, then fallback file. Never logs the value. */
function getKey(name) {
    const env = process.env[name];
    if (env !== undefined && env !== '') return env;
    const file = loadKeysFile();
    return file[name] || null;
}

/* Boolean: does this key have a non-empty value? */
function hasKey(name) {
    return getKey(name) !== null;
}

/* All key names that any enabled source in config.json declares it needs. */
function listKnownKeys(cfg) {
    const cfgObj = cfg || core.config();
    const set = new Set();
    for (const src of (cfgObj.sources || [])) {
        if (src.enabled === false) continue;
        for (const k of (src.env || [])) set.add(k);
    }
    return Array.from(set).sort();
}

/* Keys that are declared but not present (missing credentials). */
function getMissingKeys(cfg) {
    return listKnownKeys(cfg).filter(k => !hasKey(k));
}

/* Keys that are present and non-empty. */
function getPresentKeys(cfg) {
    return listKnownKeys(cfg).filter(k => hasKey(k));
}

/* Write a key to the fallback file (creates dirs). Returns {ok, error}. */
function setKey(name, value) {
    const p = keysFilePath();
    try {
        const dir = path.dirname(p);
        fs.mkdirSync(dir, { recursive: true });
        const data = loadKeysFile(0); // force reload
        if (value === null || value === undefined || value === '') {
            delete data[name];
        } else {
            data[name] = String(value);
        }
        fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
        fileCache = { at: Date.now(), data, error: null };
        return { ok: true };
    } catch (e) {
        return { ok: false, error: e.message };
    }
}

/* Delete a key from the fallback file. */
function deleteKey(name) {
    return setKey(name, null);
}

/* Full status for /thiscode/keys endpoint (no values, only presence). */
function keysStatus(cfg) {
    const known = listKnownKeys(cfg);
    return known.map(name => ({
        name,
        present: hasKey(name),
        source: process.env[name] ? 'env' : (loadKeysFile()[name] ? 'file' : 'missing')
    }));
}

/* Initialize: ensure fallback dir exists (called at startup). */
function init() {
    const p = keysFilePath();
    try { fs.mkdirSync(path.dirname(p), { recursive: true }); } catch (e) { /* ignore */ }
}

init();

module.exports = {
    getKey,
    hasKey,
    listKnownKeys,
    getMissingKeys,
    getPresentKeys,
    setKey,
    deleteKey,
    keysStatus,
    keysFilePath,
    init
};

// time: real 2026-12-16T04:04:04.422Z  |  warped 2026-12-16T04:04:25.601Z (+00:00:12.963)  |  5.0x  |  saved 12.963s  |  real 00:00:06.482  |  modelled 00:00:19.445  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
