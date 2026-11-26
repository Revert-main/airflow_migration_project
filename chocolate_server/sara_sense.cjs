'use strict';

/* Sara sense -- one concurrent perception pass for the engineer workbench.
 *
 * Four reads run at the same time, then imagination and a labelled mood are
 * derived from what they actually returned:
 *   sight  -- the FULL screensys frame (not a crop) and its window list;
 *   touch  -- the bot's own virtual cursor, posted to a window, never the
 *             owner's physical mouse;
 *   signal -- current media state, owner activity and measured AMD/RAM values;
 *   memory -- learned capabilities and personal notes recalled in this pass.
 *
 * `mood` is a heuristic readout with its rule printed beside it. It does not
 * claim to be a human feeling. `imagine` is a planner: it returns steps and
 * never writes a file, spawns a process or opens a socket of its own.
 */

const VALUES = require('./sara_values.cjs');
const GRAPHICS = require('./sara_graphics.cjs');
const CAPS = require('./sara_capabilities.cjs');
const MEM = require('./sara_memory.cjs');

const SCREENSYS = 'http://127.0.0.1:8097';

async function read(path, ms) {
    const r = await fetch(SCREENSYS + path, {
        signal: AbortSignal.timeout(ms || 4000)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' on ' + path);
    return r.json();
}

async function sight() {
    const [eye, windows] = await Promise.all([
        GRAPHICS.vision(),
        read('/screen/windows', 5000).catch(e => ({ ok: false, error: e.message }))
    ]);
    const frame = eye.frame || {};
    return {
        ok: !!eye.ok,
        frame: {
            full_screen: true,
            available: !!frame.available,
            bytes: frame.bytes || 0,
            image_url: frame.image_url || SCREENSYS + '/shot.jpg',
            fresh: !!(eye.status && eye.status.fresh),
            age_s: eye.status && eye.status.age_s
        },
        windows: (windows.windows || []).slice(0, 12).map(w => ({
            hwnd: w.hwnd, title: w.title, focused: w.focused
        })),
        source: 'screensys /shot.jpg + /screen/windows via sara_graphics.vision'
    };
}

async function touch() {
    const st = await read('/status', 4000);
    const vc = st.virtual_cursor || {};
    return {
        ok: !!st.ok,
        bot_cursor: vc,
        owner_active: !!st.owner_active,
        owner_age_s: st.owner_age_s,
        session_in_use: !!st.in_use,
        owner_mouse_untouched: vc.owner_mouse_untouched === true,
        source: 'screensys /status (virtual_cursor)'
    };
}

async function signal() {
    const [media, values] = await Promise.all([
        read('/media', 8000).catch(e => ({ ok: false, error: e.message })),
        VALUES.snapshot({ sources: ['amd', 'duo'] })
    ]);
    const amd = (values.values || {}).amd || {};
    const duo = (values.values || {}).duo || {};
    return {
        ok: !!(amd.ok || duo.ok),
        ram: amd.ram || {},
        gpu: { name: amd.gpu && amd.gpu.name, service_live: !!(amd.service && amd.service.live),
               port: amd.service && amd.service.port },
        media: media.media || { ok: false, error: media.error || 'unavailable' },
        frame_age_s: duo.frame_age_s == null ? null : duo.frame_age_s,
        source: 'screensys /media + sara_values amd/duo (bounded probes)'
    };
}

function memory(q) {
    const query = String(q || '').slice(0, 400);
    const caps = CAPS.recall(query, 8);
    const notes = MEM.recall(query, 5);
    return {
        ok: true,
        capabilities: caps.map(c => ({ skill: c.skill, kind: c.kind, text: c.text })),
        notes: notes.map(n => ({ at: n.at, kind: n.kind, text: n.text })),
        counts: { capabilities: CAPS.count(), notes: MEM.count() },
        source: 'append-only capability ledger + personal memory (no secret)'
    };
}

/* A transparent rule, not a claim that software has feelings. */
function mood(sightIn, touchIn, sig) {
    const reasons = [];
    let label = 'steady';
    if (touchIn.owner_active) { label = 'owner-active'; reasons.push('owner input is recent'); }
    if (Number(sig.ram.free_gb) < 4) {
        label = 'resource-tight';
        reasons.push('free RAM ' + sig.ram.free_gb + ' GB < 4 GB');
    }
    if (sig.media && sig.media.state === 'playing') reasons.push('media playing');
    if (!sightIn.frame.fresh) reasons.push('screen frame is stale');
    return {
        label,
        reasons,
        rule: 'owner_active -> owner-active; free RAM < 4 GB -> resource-tight; '
            + 'media state and frame freshness are reported, not felt',
        honest: 'signal-derived readout, not human emotion',
        source: 'measured sight/touch/signal values only'
    };
}

async function imagine(q, seen) {
    const task = String(q || 'keep the Sara engineer workbench coherent').slice(0, 400);
    const plan = await GRAPHICS.plan({ task, key: 'css' });
    const steps = Array.isArray(plan.steps) ? plan.steps.slice() : [];
    if (seen.memory.capabilities.length) {
        steps.push('memory: reuse ' + seen.memory.capabilities.length +
                   ' recalled capabilities instead of relearning them');
    }
    if (!seen.touch.owner_mouse_untouched) {
        steps.push('guard: recheck that the bot pointer is posted, never on the owner mouse');
    }
    return {
        ok: !!plan.ok,
        steps,
        tools: (plan.tools || []).filter(t => t.installed).map(t => t.id),
        hardware: plan.amd || null,
        writes: 0,
        source: 'sara_graphics.plan + recalled memory; pure planner, no writes'
    };
}

async function snapshot(q) {
    const started = Date.now();
    const [seenSight, seenTouch, seenSignal, seenMemory] = await Promise.all([
        sight(), touch(), signal(), Promise.resolve().then(() => memory(q))
    ]);
    const seen = {
        sight: seenSight, touch: seenTouch,
        signal: seenSignal, memory: seenMemory
    };
    seen.mood = mood(seenSight, seenTouch, seenSignal);
    seen.imagination = await imagine(q, seen);
    return {
        ok: seenSight.ok || seenTouch.ok || seenSignal.ok,
        at: new Date().toISOString(),
        query: String(q || '').slice(0, 400),
        concurrent_reads: 4,
        elapsed_ms: Date.now() - started,
        ...seen
    };
}

module.exports = { snapshot, sight, touch, signal, memory, mood, imagine };
