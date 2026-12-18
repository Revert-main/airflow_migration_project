'use strict';

/* Anyfile map - live status of the anyfile-notepad bridge.
 *
 * Joins three sources without touching the network:
 *   1. data/anyfile_mime.json      the local cache pulled from the admin API
 *                                  (mime_types / syntaxes / extensions / settings)
 *   2. DAGFILE_MIME in server.cjs  what this portal actually serves
 *   3. data/anyfile_push_plan.json the add-only contribution plan (currently
 *                                  blocked on write credentials - the page
 *                                  shows that state verbatim)
 *
 * The answer feeds GET /api/anyfile/status and the /anyfile page. Everything
 * here is read-only; no credential, no token and no secret leaves this file. */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CACHE = path.join(ROOT, 'data', 'anyfile_mime.json');
const PLAN_FILE = path.join(ROOT, 'data', 'anyfile_push_plan.json');

function readJson(p, fallback) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
    catch (_) { return fallback; }
}

/* DAGFILE_MIME is a plain object literal inside server.cjs - parsed from
   source with the same regex tools/anyfile_mime.py _portal_mime uses. */
function portalMimeMap() {
    const out = {};
    try {
        const src = fs.readFileSync(path.join(__dirname, 'server.cjs'), 'utf8');
        const body = src.match(/const DAGFILE_MIME = \{([\s\S]*?)\n\};/);
        if (body) {
            for (const m of body[1].matchAll(/'(\.[a-z0-9]+)':\s*'([^']+)'/g)) out[m[1]] = m[2];
        }
    } catch (_) { /* unreadable source: empty map, counts say so */ }
    return out;
}

function status() {
    const cache = readJson(CACHE, null);
    const planDoc = readJson(PLAN_FILE, {});
    const portal = portalMimeMap();
    if (!cache) {
        return { ok: false, error: 'cache missing - run: python tools/anyfile_mime.py pull' };
    }
    const mts = Array.isArray(cache.mime_types) ? cache.mime_types : [];
    const sxs = Array.isArray(cache.syntaxes) ? cache.syntaxes : [];
    const exts = Array.isArray(cache.extensions) ? cache.extensions : [];
    const sets = Array.isArray(cache.settings) ? cache.settings : [];

    const mimeById = new Map(mts.map(m => [m.id, m.type_name]));
    const synById = new Map(sxs.map(s => [s.id, s]));
    const upstreamExt = new Set(exts.map(e => e.name));
    const portalExt = new Set(Object.keys(portal));

    /* upstream rows joined for display: ext -> type + ace + display label */
    const joined = exts.map(e => {
        const s = synById.get(e.syntax_id) || {};
        const upstreamType = mimeById.get(e.mime_type_id) || null;
        const portalType = portal[e.name] || null;
        return {
            name: e.name,
            upstream_type: upstreamType,
            portal_type: portalType,
            ace: s.ace_js_mode || null,
            display: s.display_name || null,
            origin: portalType ? 'both' : 'upstream-only'
        };
    }).sort((a, b) => a.name.localeCompare(b.name));

    /* portal serves it but upstream has no row - these are the push
       candidates minus the binary/media rows the plan skips on purpose */
    const plan = (planDoc.plan && typeof planDoc.plan === 'object') ? planDoc.plan : {};
    const skip = new Set(Array.isArray(planDoc.skip_binary) ? planDoc.skip_binary : []);
    const portalOnly = [...portalExt].filter(x => !upstreamExt.has(x)).sort();
    const portalOnlyRows = portalOnly.map(name => ({
        name: name,
        portal_type: portal[name] || null,
        push: plan[name] ? 'planned' : (skip.has(name) ? 'binary-skip' : 'not-planned')
    }));

    const missingFromPortal = exts
        .filter(e => !portalExt.has(e.name))
        .map(e => ({
            name: e.name,
            upstream_type: mimeById.get(e.mime_type_id) || null,
            ace: (synById.get(e.syntax_id) || {}).ace_js_mode || null,
            reject: (mimeById.get(e.mime_type_id) || '') === '*/*'
        }))
        .sort((a, b) => a.name.localeCompare(b.name));

    return {
        ok: true,
        at: new Date().toISOString(),
        pulled_at: cache.pulled_at || null,
        counts: {
            mime_types: mts.length,
            syntaxes: sxs.length,
            extensions: exts.length,
            settings: sets.length,
            portal_keys: Object.keys(portal).length
        },
        sync: {
            missing_from_portal: missingFromPortal,
            missing_reject: missingFromPortal.filter(r => r.reject).length,
            portal_only: portalOnlyRows
        },
        push: {
            state: (planDoc.status && planDoc.status.state) || 'unknown',
            reason: (planDoc.status && planDoc.status.reason) || null,
            identity: planDoc.identity || null,
            planned: Object.keys(plan).length,
            binary_skipped: skip.size,
            rows: Object.keys(plan).sort().map(name => ({
                name: name,
                content_type: plan[name].content_type,
                ace: plan[name].ace
            })),
            skip: [...skip].sort(),
            creates: planDoc.creates || {}
        },
        extensions: joined
    };
}

module.exports = { status, portalMimeMap };
