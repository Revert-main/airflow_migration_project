'use strict';

/* Duo screen state -- one switch, kept on the portal.
 *
 * The owner's button and a bot press the SAME route, so a bot that flips the
 * screen moves every open browser at once. A page-local toggle could not do
 * that: the page would only ever change its own DOM.
 *
 * Owner-first rule (C:/duo/IDENTITY.md): while the owner's hands are on the
 * screen a non-owner caller is refused with 409 and waits. Never forced.
 *
 * State is persisted through /api/workfiles/save like every other Sara write,
 * so the guarded save, the backup and the secret deny-list all still apply. */

const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\sara';
const FILE = path.join(ROOT, 'memory', 'status', 'duo_screen.json');
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
/* screensys is duo's own eyes/hands transport; its /status carries the owner
   mouse flag. sara_values.cjs points at the same address. */
const SCREENSYS = 'http://127.0.0.1:8097/status';

const SCREENS = Object.freeze(['chat', 'duo', 'split']);
/* 'link' is a deep link (/assistant/duo), not a hand on the mouse, so it never
   trips the owner-first gate. 'owner' is the person at the machine. */
const ACTORS = Object.freeze(['owner', 'link', 'bot', 'sara', 'duo']);
const MAX_HISTORY = 30;
const OWNER_WINDOW_S = 15;

function fresh() {
    return { screen: 'chat', at: null, by: 'boot', history: [], fresh: true };
}

function read() {
    let raw;
    try { raw = fs.readFileSync(FILE, 'utf8'); }
    catch (e) { return fresh(); }
    let j;
    try { j = JSON.parse(raw); }
    catch (e) { return fresh(); }
    if (!j || typeof j !== 'object') return fresh();
    if (SCREENS.indexOf(j.screen) < 0) j.screen = 'chat';
    if (!Array.isArray(j.history)) j.history = [];
    if (typeof j.by !== 'string') j.by = 'boot';
    delete j.fresh;
    return j;
}

/* True only when the owner is demonstrably using the machine right now. A
   screensys that does not answer cannot prove anything, so it does not block:
   refusing every bot because a status port is down would be worse than the
   switch it is protecting. */
async function ownerHandsBusy() {
    let j = null;
    try {
        const r = await fetch(SCREENSYS, { signal: AbortSignal.timeout(1500) });
        j = await r.json();
    } catch (e) { return false; }
    if (!j || typeof j !== 'object') return false;
    if (j.owner_active !== true) return false;
    const age = Number(j.owner_age_s);
    return !(age >= 0) || age < OWNER_WINDOW_S;
}

async function save(state) {
    const content = JSON.stringify(state, null, 2) + '\n';
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: FILE, content: content, create: '1' }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    try { return Object.assign({ http_status: res.status }, await res.json()); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
}

/* One switch press. Returns the new state so the caller can render from the
   answer instead of guessing, and 409 for a bot that pressed too early. */
async function set(input) {
    input = input || {};
    const screen = String(input.screen == null ? '' : input.screen).trim();
    const by = String(input.by == null ? 'owner' : input.by).trim() || 'owner';

    if (SCREENS.indexOf(screen) < 0) {
        return { ok: false, blocked: true, error: 'screen must be one of ' + SCREENS.join(', ') };
    }
    if (ACTORS.indexOf(by) < 0) {
        return { ok: false, blocked: true, error: 'by must be one of ' + ACTORS.join(', ') };
    }

    const cur = read();
    if (cur.screen === screen) return { ok: true, unchanged: true, state: cur };

    if (by !== 'owner' && by !== 'link' && await ownerHandsBusy()) {
        return {
            ok: false, blocked: true, http_status: 409, state: cur,
            error: 'owner hands are on the screen; wait and retry'
        };
    }

    const at = new Date().toISOString();
    const next = {
        screen: screen,
        at: at,
        by: by,
        history: (cur.history || []).concat([{ screen: screen, at: at, by: by }]).slice(-MAX_HISTORY)
    };
    const saved = await save(next);
    if (!saved.ok) return Object.assign({ ok: false, state: cur }, saved);
    return { ok: true, state: next, entry: { screen: screen, at: at, by: by } };
}

module.exports = { read, set, SCREENS, ACTORS, FILE };
