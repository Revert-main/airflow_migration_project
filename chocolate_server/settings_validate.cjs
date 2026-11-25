'use strict';
/* Field-level validation for PUT /api/settings/:group.
 *
 * Why this is a separate file: server.cjs is one 11,300-line file, and the only
 * way to exercise 40 lines of rules by requiring it would be to bind port 80
 * (and collide with the running portal). Sibling modules are already the house
 * pattern -- whoisthis.cjs, helpbot_knowledge.cjs, portal_sync.js -- so the
 * rules live here, can be required on their own, and the server keeps its
 * routes.
 *
 * Constraints ride on the field objects in SETTINGS_GROUPS (min, max, int,
 * maxLen, re, dir, url) rather than in a second table, so
 * GET /api/settings/schema advertises them and there is exactly one place to
 * change a bound.
 *
 * Semantics:
 *   - only keys actually present in `values` are checked, because
 *     writeSettingsGroup only carries across keys that are present;
 *   - `null` on a number means "cleared", and is allowed -- the settings page
 *     sends null for an empty <input type=number>;
 *   - an empty string on a text field means "cleared" and skips the format
 *     checks (patterns, url, dir);
 *   - anything else must match its declared type exactly. The page sends
 *     booleans for toggles and Number(...) for number inputs, so a string
 *     arriving for a number field is a client bug, not a rounding case.
 *
 * On failure the caller gets both a joined `error` (what the settings page
 * prints) and a per-field `errors` map (what an API client should read).
 */
const fs = require('fs');

const DEFAULT_MAXLEN = 200;
const TEXTAREA_MAXLEN = 4000;
/* Anything below this in a stored string is a control character, which is
   never something a display name, colour or folder path should carry. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

function validateField(group, f, v) {
    const what = f.label || f.k;

    if (f.t === 'toggle') {
        if (typeof v !== 'boolean') return 'ต้องเป็น true หรือ false';
        return null;
    }

    if (f.t === 'number') {
        /* null is "cleared": the settings page sends it for an empty
           <input type=number>, and today's store already holds one
           (notify.notify_interval_min). Storing it is honest; storing NaN or
           a string is not. */
        if (v === null) return null;
        if (typeof v !== 'number' || !Number.isFinite(v)) return 'ต้องเป็นตัวเลข';
        if (f.int && !Number.isInteger(v)) return 'ต้องเป็นจำนวนเต็ม';
        if (typeof f.min === 'number' && v < f.min) {
            return typeof f.max === 'number'
                ? 'ต้องอยู่ระหว่าง ' + f.min + ' ถึง ' + f.max
                : 'ต้องไม่น้อยกว่า ' + f.min;
        }
        if (typeof f.max === 'number' && v > f.max) {
            return typeof f.min === 'number'
                ? 'ต้องอยู่ระหว่าง ' + f.min + ' ถึง ' + f.max
                : 'ต้องไม่มากกว่า ' + f.max;
        }
        return null;
    }

    if (f.t === 'select') {
        if (typeof v !== 'string') return 'ต้องเป็นค่าข้อความ';
        if ((f.options || []).indexOf(v) === -1) {
            return 'ต้องเป็นหนึ่งใน: ' + (f.options || []).join(', ');
        }
        return null;
    }

    /* text and textarea */
    if (typeof v !== 'string') return 'ต้องเป็นข้อความ';
    if (CONTROL.test(v)) return 'ห้ามมีอักขระควบคุม';
    const maxLen = f.maxLen || (f.t === 'textarea' ? TEXTAREA_MAXLEN : DEFAULT_MAXLEN);
    if (v.length > maxLen) return 'ยาวเกิน ' + maxLen + ' ตัวอักษร';
    if (f.re && v !== '' && !(new RegExp(f.re)).test(v)) {
        return f.reMsg || 'รูปแบบไม่ถูกต้อง';
    }
    if (v === '') return null;   /* cleared: skip the format checks below */
    if (f.dir) {
        /* The settings server is Windows-node, but Airflow and several defaults
           speak WSL paths (/mnt/c/...). fs.statSync on Windows cannot see /mnt/c,
           so a WSL default would be rejected as "does not exist" even though the
           folder is right there. Translate a WSL path to its drive-letter form
           before the stat; both forms then validate, and the WSL default that
           matches what Airflow actually uses stays saveable. */
        let p = v;
        const m = /^\/mnt\/([A-Za-z])\/(.*)$/.exec(String(v).replace(/\\/g, '/'));
        if (m) p = m[1].toUpperCase() + ':\\' + m[2].replace(/\//g, '\\');
        let isDir = false;
        try { isDir = fs.statSync(p).isDirectory(); } catch (e) { isDir = false; }
        if (!isDir) return 'โฟลเดอร์นี้ไม่มีอยู่บนเครื่อง server';
    }
    if (f.url) {
        let u = null;
        try { u = new URL(v); } catch (e) { u = null; }
        if (!u) return 'ต้องเป็น URL ที่ถูกต้อง';
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
            return 'ต้องเป็น http หรือ https';
        }
    }
    return null;
}

/* `values` is the whole PUT body's values object; the group carries its own
   field list, so an unknown key here is ignored (writeSettingsGroup drops it
   anyway -- a client cannot invent configuration). */
function validateGroup(group, values) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
        return {
            ok: false,
            errors: { values: 'ต้องเป็น object ของค่า' },
            error: 'ต้องเป็น object ของค่า (values)',
        };
    }
    const errors = {};
    /* A PUT replaces the whole group -- writeSettingsGroup carries across only
       the keys that are present. Sending nothing (or nothing this group
       declares) would therefore erase the file, so it is refused rather than
       silently applied. */
    let sent = 0;
    for (const f of group.fields) {
        if (Object.prototype.hasOwnProperty.call(values, f.k)) sent++;
    }
    if (!sent) {
        return {
            ok: false,
            errors: { values: 'ไม่มีค่าของ field ใดในกลุ่มนี้' },
            error: 'ไม่มีค่าของ field ใดในกลุ่มนี้ ส่ง values อย่างน้อยหนึ่งค่า',
        };
    }
    for (const f of group.fields) {
        if (!Object.prototype.hasOwnProperty.call(values, f.k)) continue;
        const err = validateField(group, f, values[f.k]);
        if (err) errors[f.k] = err;
    }
    const keys = Object.keys(errors);
    if (!keys.length) return { ok: true, errors: {}, error: null };
    return {
        ok: false,
        errors,
        error: keys.map((k) => k + ': ' + errors[k]).join(' · '),
    };
}

module.exports = { validateGroup, validateField };
