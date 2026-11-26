'use strict';

/* Guarded self-update surface for Sara's own files.
   The portal has no right to write Program Files, so this module stages the
   allowlisted repo files into a fixed folder, backs up each destination, and
   verifies sha256 before and after the copy. It never accepts a path, URL,
   command, script or file content from a caller: the manifest below is frozen
   in source. The final elevated install stays an operator-run fixed script.
   Default is dry-run; a write needs the server-issued nonce from status(). */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { appendNote, shiftOf } = require('./truth/index.cjs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const STAGE_ROOT = path.resolve(PROJECT_ROOT, 'infinity_memory', 'sara_selfupdate_stage');
const NONCE_TTL_MS = 10 * 60 * 1000;

const MANIFEST = Object.freeze([
    Object.freeze({ id: 'worknote', source: 'chocolate_server/sara_worknote.cjs' }),
    Object.freeze({ id: 'selfupdate', source: 'chocolate_server/sara_selfupdate.cjs' }),
    Object.freeze({ id: 'settings-widget', source: 'pages/sara-settings-widget.js' }),
    Object.freeze({ id: 'smart-input', source: 'pages/sara-smart-input.js' }),
    Object.freeze({ id: 'toolregistry', source: 'chocolate_server/sara_toolregistry.cjs' }),
    Object.freeze({ id: 'tool-status', source: 'pages/sara-tool-status.js' }),
    Object.freeze({ id: 'boot', source: 'chocolate_server/system_boot.cjs' }),
    Object.freeze({ id: 'boot-page', source: 'pages/boot.html' }),
    Object.freeze({ id: 'server', source: 'chocolate_server/server.cjs' })
]);

let nonceState = null;
let lastApply = null;
const noted = new Set();

function sha256(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function sourcePath(rel) {
    const abs = path.resolve(PROJECT_ROOT, rel);
    return abs.startsWith(PROJECT_ROOT + path.sep) ? abs : null;
}

function destination(entry) {
    return path.join(STAGE_ROOT, path.basename(entry.source));
}

function inventory() {
    return MANIFEST.map(function (entry) {
        const src = sourcePath(entry.source);
        const dest = destination(entry);
        const row = { id: entry.id, source: entry.source, destination: dest, available: false,
                      source_sha256: null, current_sha256: null, differs: true };
        if (!src || !fs.existsSync(src)) return row;
        row.available = true;
        row.source_sha256 = sha256(src);
        try { row.current_sha256 = sha256(dest); } catch (_) { row.current_sha256 = null; }
        row.differs = row.current_sha256 !== row.source_sha256;
        return row;
    });
}

function versionOf(files) {
    return crypto.createHash('sha256')
        .update(files.map(function (f) { return f.id + ':' + (f.source_sha256 || '') + '\n'; }).sort().join(''))
        .digest('hex');
}

function preview() {
    const files = inventory();
    const version = versionOf(files);
    return {
        ok: true,
        version: version,
        files: files,
        would_copy: files.filter(function (f) { return f.available && f.differs; }).map(function (f) {
            return { id: f.id, source: f.source, destination: f.destination };
        }),
        would_backup: files.filter(function (f) { return f.available && f.current_sha256; }).map(function (f) {
            return f.destination + '.bak-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
        }),
        dry_run: true,
        requires_elevated_install: true,
        install_hint: 'data/deploy_installed.ps1',
        note: 'staging only: the portal cannot write Program Files without elevation'
    };
}

function status() {
    const out = preview();
    const nonce = crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    nonceState = { nonce: nonce, at: now };
    out.ok = true;
    out.confirmation_nonce = nonce;
    out.nonce_expires_at = new Date(now + NONCE_TTL_MS).toISOString();
    out.last_apply = lastApply;
    return out;
}

function apply(body) {
    const b = body || {};
    const dry = preview();
    if (b.apply !== true) {
        dry.hint = 'send apply:true plus the confirmation_nonce from GET /api/sara/selfupdate';
        return dry;
    }
    if (!nonceState || String(b.confirmation_nonce || '') !== nonceState.nonce ||
        Date.now() - nonceState.at > NONCE_TTL_MS) {
        nonceState = null;
        return Object.assign({}, dry, { ok: false, error: 'confirmation nonce missing or expired' });
    }
    nonceState = null; /* single use */

    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
    const staged = [];
    const failures = [];
    fs.mkdirSync(STAGE_ROOT, { recursive: true });

    for (const entry of MANIFEST) {
        const src = sourcePath(entry.source);
        const dest = destination(entry);
        if (!src || !fs.existsSync(src)) {
            failures.push({ id: entry.id, error: 'source not found' });
            break;
        }
        const expected = sha256(src);
        let backup = null;
        try {
            if (fs.existsSync(dest)) {
                backup = dest + '.bak-' + stamp;
                fs.copyFileSync(dest, backup);
            }
            const tmp = dest + '.tmp-' + stamp;
            fs.writeFileSync(tmp, fs.readFileSync(src));
            fs.renameSync(tmp, dest);
            if (sha256(dest) !== expected) throw new Error('destination hash mismatch after copy');
            staged.push({ id: entry.id, source: entry.source, destination: dest, sha256: expected,
                          backup: backup, verified: true });
        } catch (e) {
            try {
                if (backup && fs.existsSync(backup)) fs.copyFileSync(backup, dest);
                else if (fs.existsSync(dest)) fs.unlinkSync(dest);
            } catch (_) { /* best effort restore only */ }
            failures.push({ id: entry.id, error: String(e.message || e).slice(0, 180) });
            break;
        }
    }

    const ok = failures.length === 0;
    const version = versionOf(inventory());
    lastApply = { at: new Date().toISOString(), ok: ok, staged: staged.length,
                  failures: failures.length, version: version };

    try {
        if (ok) {
            const bucket = shiftOf(Date.now());
            const key = bucket.date + '|' + bucket.shift + '|' + version;
            if (!noted.has(key)) {
                noted.add(key);
                if (noted.size > 16) noted.clear();
                appendNote(bucket.date, bucket.shift, 'work',
                    'Sara staged ' + staged.length + ' allowlisted files in the guarded self-update flow.',
                    { source: 'sara-selfupdate', actor: 'sara-modal', agent: 'sara',
                      meta: { staged: staged.length, version: version.slice(0, 16) } });
            }
        }
    } catch (_) { /* a note failure never turns a successful stage into a failure */ }

    return { ok: ok, dry_run: false, version: version, staged: staged, failures: failures,
             last_apply: lastApply, note_attempted: ok,
             requires_elevated_install: true, install_hint: 'data/deploy_installed.ps1' };
}

module.exports = { status, apply, preview, MANIFEST_IDS: MANIFEST.map(function (e) { return e.id; }),
                   STAGE_ROOT, NONCE_TTL_MS };
