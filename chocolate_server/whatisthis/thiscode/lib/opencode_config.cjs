'use strict';
/**
 * opencode_config.cjs — ThisCode module to read/write opencode.json
 * 
 * Single source of truth: ThisCode config.json
 * Sync target: opencode.json (opencode CLI config)
 * 
 * Bidirectional sync:
 *   - ThisCode → opencode: model, disabled_providers, server, shell, permissions
 *   - opencode → ThisCode: model preference changes from CLI
 */

const fs = require('fs');
const path = require('path');
const core = require('./core.cjs');

/* Resolve opencode.json path on both Windows and Linux */
function opencodeConfigPath() {
    if (process.platform === 'win32') {
        // Check all known locations in order of preference
        const userProfile = process.env.USERPROFILE || '';
        const locations = [
            path.join(userProfile, '.config', 'opencode', 'opencode.json'),           // Current location
            path.join(process.env.APPDATA || '', 'opencode', 'opencode.json'),         // AppData/Roaming
            path.join(process.env.LOCALAPPDATA || '', 'opencode', 'opencode.json'),    // AppData/Local
        ];
        for (const p of locations) {
            if (fs.existsSync(p)) return p;
        }
        return locations[0]; // fallback to first
    }
    const base = process.env.HOME || '';
    return path.join(base, '.config', 'opencode', 'opencode.json');
}

const OPENCE_CONFIG_PATH = opencodeConfigPath();

/* Schema validation for opencode.json */
/* `server` used to be required here. It is not any more, and it must not be:
   opencode v2 accepts `server` and then ignores it, logging "omitted unsupported
   legacy setting" every time the config is read (1083 times in four days on this
   box). The block also named port 4099, which is the e2e gateway's port, not
   opencode's -- opencode's own service binds a dynamic port -- so it was not
   merely ignored, it was misleading. Requiring a field the CLI discards meant
   this validator failed on a perfectly good config. */
const REQUIRED_FIELDS = ['model', 'disabled_providers', 'username', 'shell', 'permission', 'references', 'memory_paths'];

function validateOpencodeConfig(cfg) {
    const errors = [];
    for (const field of REQUIRED_FIELDS) {
        if (cfg[field] === undefined) errors.push(`Missing required field: ${field}`);
    }
    if (!Array.isArray(cfg.disabled_providers)) {
        errors.push('disabled_providers must be an array');
    }
    if (!Array.isArray(cfg.memory_paths)) {
        errors.push('memory_paths must be an array');
    }
    return errors;
}

/* Read opencode.json */
function readOpencodeConfig() {
    try {
        const txt = fs.readFileSync(OPENCE_CONFIG_PATH, 'utf8');
        const cfg = JSON.parse(txt);
        const errors = validateOpencodeConfig(cfg);
        return { ok: errors.length === 0, config: cfg, errors, path: OPENCE_CONFIG_PATH };
    } catch (e) {
        if (e.code === 'ENOENT') {
            return { ok: false, config: null, errors: ['opencode.json not found at ' + OPENCE_CONFIG_PATH], path: OPENCE_CONFIG_PATH };
        }
        return { ok: false, config: null, errors: [e.message], path: OPENCE_CONFIG_PATH };
    }
}

/* Write opencode.json (atomic write via temp file) */
function writeOpencodeConfig(cfg) {
    try {
        const errors = validateOpencodeConfig(cfg);
        if (errors.length) return { ok: false, errors };

        const dir = path.dirname(OPENCE_CONFIG_PATH);
        fs.mkdirSync(dir, { recursive: true });

        const tmp = OPENCE_CONFIG_PATH + '.tmp.' + Date.now();
        fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
        fs.renameSync(tmp, OPENCE_CONFIG_PATH);
        return { ok: true, path: OPENCE_CONFIG_PATH };
    } catch (e) {
        return { ok: false, errors: [e.message] };
    }
}

/* Sync ThisCode config → opencode.json */
function syncThisCodeToOpencode(opts = {}) {
    const thisCodeCfg = core.config();
    const current = readOpencodeConfig();
    
    if (!current.ok) {
        return { ok: false, errors: current.errors, action: 'read_failed' };
    }

    const target = { ...current.config };
    let changed = false;
    const changes = [];

    /* Model sync */
    if (opts.model !== false && thisCodeCfg.defaults?.model) {
        const newModel = thisCodeCfg.defaults.model;
        if (target.model !== newModel) {
            target.model = newModel;
            changes.push({ field: 'model', from: current.config.model, to: newModel });
            changed = true;
        }
    }

    /* Disabled providers sync */
    if (opts.disabledProviders !== false && thisCodeCfg.sources) {
        const disabled = thisCodeCfg.sources
            .filter(s => s.enabled === false)
            .map(s => s.id);
        const currentDisabled = target.disabled_providers || [];
        const merged = [...new Set([...currentDisabled, ...disabled])].sort();
        if (JSON.stringify(merged) !== JSON.stringify(currentDisabled.sort())) {
            target.disabled_providers = merged;
            changes.push({ field: 'disabled_providers', from: currentDisabled, to: merged });
            changed = true;
        }
    }

    /* Server config sync -- removed 2026-10-21.
       This pushed thiscode's own `listen` block into opencode.json's `server`
       field, which opencode v2 accepts and discards. Two problems: it put a
       block back into the file that every read then warned about, and it read
       target.server.port, which throws once `server` is absent from the config
       this module validates. thiscode's `listen` block stays in thiscode's
       config.json: it is what thiscode would bind if it ever ran standalone,
       and thiscode/server.cjs already says nothing reads it yet. */

    /* Shell sync */
    if (opts.shell !== false && thisCodeCfg.shell) {
        if (target.shell !== thisCodeCfg.shell) {
            target.shell = thisCodeCfg.shell;
            changes.push({ field: 'shell', from: current.config.shell, to: thisCodeCfg.shell });
            changed = true;
        }
    }

    /* Permissions sync */
    if (opts.permissions !== false && thisCodeCfg.permission) {
        if (JSON.stringify(target.permission) !== JSON.stringify(thisCodeCfg.permission)) {
            target.permission = thisCodeCfg.permission;
            changes.push({ field: 'permission', from: current.config.permission, to: thisCodeCfg.permission });
            changed = true;
        }
    }

    /* References sync */
    if (opts.references !== false && thisCodeCfg.references) {
        if (JSON.stringify(target.references) !== JSON.stringify(thisCodeCfg.references)) {
            target.references = thisCodeCfg.references;
            changes.push({ field: 'references', from: current.config.references, to: thisCodeCfg.references });
            changed = true;
        }
    }

    /* Memory paths sync */
    if (opts.memoryPaths !== false && thisCodeCfg.memory_paths) {
        if (JSON.stringify(target.memory_paths) !== JSON.stringify(thisCodeCfg.memory_paths)) {
            target.memory_paths = thisCodeCfg.memory_paths;
            changes.push({ field: 'memory_paths', from: current.config.memory_paths, to: thisCodeCfg.memory_paths });
            changed = true;
        }
    }

    if (!changed) {
        return { ok: true, changed: false, changes: [], message: 'No changes needed', path: OPENCE_CONFIG_PATH };
    }

    const writeResult = writeOpencodeConfig(target);
    if (!writeResult.ok) {
        return { ok: false, errors: writeResult.errors, action: 'write_failed' };
    }

    return { ok: true, changed: true, changes, path: OPENCE_CONFIG_PATH };
}

/* Sync opencode.json → ThisCode config (model preference only) */
function syncOpencodeToThisCode() {
    const current = readOpencodeConfig();
    if (!current.ok) return { ok: false, errors: current.errors };

    const thisCodeCfg = core.config();
    let changed = false;

    if (current.config.model && thisCodeCfg.defaults?.model !== current.config.model) {
        const cfg = core.config();
        cfg.defaults.model = current.config.model;
        // Write back to ThisCode config.json
        try {
            const cfgPath = core.CONFIG_PATH;
            const raw = fs.readFileSync(cfgPath, 'utf8');
            const parsed = JSON.parse(raw);
            parsed.defaults.model = current.config.model;
            fs.writeFileSync(cfgPath, JSON.stringify(parsed, null, 2), 'utf8');
            core.reload();
            changed = true;
        } catch (e) {
            return { ok: false, errors: [e.message] };
        }
    }

    return { ok: true, changed, model: current.config.model };
}

/* Full bidirectional sync */
function fullSync(opts = {}) {
    const results = {
        thisCodeToOpencode: syncThisCodeToOpencode(opts),
        opencodeToThisCode: syncOpencodeToThisCode()
    };
    results.ok = results.thisCodeToOpencode.ok && results.opencodeToThisCode.ok;
    results.changed = results.thisCodeToOpencode.changed || results.opencodeToThisCode.changed;
    return results;
}

/* Get status of both configs */
function getSyncStatus() {
    const thisCodeCfg = core.config();
    const opencodeResult = readOpencodeConfig();
    
    return {
        thisCode: {
            model: thisCodeCfg.defaults?.model,
            configPath: core.CONFIG_PATH,
            configError: core.configError()
        },
        opencode: opencodeResult.ok ? {
            model: opencodeResult.config.model,
            disabledProviders: opencodeResult.config.disabled_providers,
            path: OPENCE_CONFIG_PATH
        } : {
            error: opencodeResult.errors.join(', '),
            path: OPENCE_CONFIG_PATH
        },
        inSync: opencodeResult.ok && 
                thisCodeCfg.defaults?.model === opencodeResult.config.model,
        timestamp: Date.now()
    };
}

module.exports = {
    OPENCE_CONFIG_PATH,
    readOpencodeConfig,
    writeOpencodeConfig,
    syncThisCodeToOpencode,
    syncOpencodeToThisCode,
    fullSync,
    getSyncStatus,
    validateOpencodeConfig
};

// time: real 2026-12-16T04:04:04.423Z  |  warped 2026-12-16T04:04:25.606Z (+00:00:12.967)  |  5.0x  |  saved 12.967s  |  real 00:00:06.483  |  modelled 00:00:19.450  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
