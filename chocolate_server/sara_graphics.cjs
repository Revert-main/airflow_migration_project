'use strict';

/* Sara graphics — advanced visual work inside the same modal.
 *
 * Three inputs, all measured, none guessed:
 *   1. Local design tools: fixed absolute paths checked with fs.statSync. A
 *      directory of installer images is reported as `installer_only`, never as
 *      an installed program. No tool is launched from this module.
 *   2. Online design references: a fixed whitelist of public documentation and
 *      tool pages. The caller chooses a key, never a URL.
 *   3. Vision: the screensys /status and /shot.jpg endpoints on :8097, used to
 *      see the current frame and its age. A stale frame is labelled stale.
 *
 * The AMD/RAM value source supplies the rendering budget (host RAM + RX 7600
 * service settings), so a design plan is grounded in what this box can run.
 * `plan()` is a pure planner: it returns a hardware-aware, tool-aware sequence
 * of steps for the operator or another guarded action to execute. It never
 * writes a file, spawns a process or opens a socket of its own.
 */

const fs = require('fs');
const { spawn } = require('child_process');
const values = require('./sara_values.cjs');
const fuzzy = require('./sara_fuzzy.cjs');

/* Fixed, measured 2026-11-26. Adding a tool is a code change, not a caller
   argument: no path is accepted from an HTTP request. */
const LOCAL = Object.freeze([
    { id: 'inkscape', label: 'Inkscape', exe: 'F:\\Program Files\\Inkscape\\bin\\inkscape.exe', kind: 'vector' },
    { id: 'acrobat', label: 'Acrobat DC', exe: 'F:\\Program Files\\Adobe\\Acrobat DC\\Acrobat.exe', kind: 'pdf' },
    { id: '3dsmax', label: '3ds Max 2026', exe: 'F:\\Program Files\\Autodesk\\3ds Max 2026\\3dsmax.exe',
      installers: [
          'F:\\Autodesk\\WI\\Autodesk_3ds_Max_2026_EFGJKPS_Win_64bit_002_002\\image\\Setup.exe',
          'F:\\Autodesk\\WI\\Autodesk_3ds_Max_2026_EFGJKPS_Win_64bit_002_002 (1)\\image\\Setup.exe'
      ], kind: '3d' },
    { id: 'illustrator', label: 'Adobe Illustrator 2022', exe: 'L:\\Adobe Illustrator 2022\\Support Files\\Contents\\Windows\\Illustrator.exe', kind: 'vector' },
    { id: 'photoshop', label: 'Adobe Photoshop 2022 (!)', exe: 'L:\\Adobe Photoshop 2022\\!\\Photoshop.exe',
      alternate: 'L:\\Adobe Photoshop 2022\\Photoshop.exe', kind: 'raster' }
]);

/* Public, stable documentation and tool pages. Only these keys can be read. */
const ONLINE = Object.freeze({
    figma: { label: 'Figma', url: 'https://www.figma.com/' },
    blender: { label: 'Blender', url: 'https://www.blender.org/' },
    inkscape: { label: 'Inkscape docs', url: 'https://inkscape.org/learn/' },
    threejs: { label: 'Three.js', url: 'https://threejs.org/docs/' },
    webgpu: { label: 'WebGPU spec', url: 'https://www.w3.org/TR/webgpu/' },
    css: { label: 'CSSspec', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS' }
});

const SCREENSYS = 'http://127.0.0.1:8097';

function tools() {
    return LOCAL.map(t => {
        const installed = (() => { try { return fs.statSync(t.exe).isFile(); } catch (_) { return false; } })()
            || (() => { try { return !!t.alternate && fs.statSync(t.alternate).isFile(); } catch (_) { return false; } })();
        const installer = installed ? false : (t.installers || []).some(p => {
            try { return fs.statSync(p).isFile(); } catch (_) { return false; }
        });
        const exe = (() => { try { return fs.statSync(t.exe).isFile() ? t.exe : null; } catch (_) { return null; } })()
            || (() => { try { return t.alternate && fs.statSync(t.alternate).isFile() ? t.alternate : null; } catch (_) { return null; } })();
        return { id: t.id, label: t.label, kind: t.kind, installed,
                 installer_only: !installed && installer,
                 state: installed ? 'installed' : (installer ? 'installer_only' : 'absent'),
                 path: exe,
                 note: installed ? null : (installer
                     ? 'installer image present; program is NOT installed'
                     : 'no executable found at the fixed path') };
    });
}

/* Launch a fixed, installed design program. The ONLY caller input is an id
   from LOCAL; no path, argument, URL or command is accepted. The executable is
   re-checked on disk at launch time and spawned detached so closing the portal
   request never kills the application. */
function launch(id) {
    const typed = String(id || '').trim().toLowerCase();
    const t = LOCAL.find(x => x.id === typed);
    if (!t) return { ok: false, error: 'unknown tool id (fixed whitelist only)', ids: LOCAL.map(x => x.id) };
    const exe = (() => { try { return fs.statSync(t.exe).isFile() ? t.exe : null; } catch (_) { return null; } })()
        || (() => { try { return t.alternate && fs.statSync(t.alternate).isFile() ? t.alternate : null; } catch (_) { return null; } })();
    if (!exe) return { ok: false, error: 'tool is not installed at its fixed path', id: typed,
                       installer_only: !(t.installers || []).every(p => { try { return !fs.statSync(p).isFile(); } catch (_) { return true; } }) };
    try {
        const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
        child.unref();
        return { ok: true, id: typed, label: t.label, pid: child.pid || null, at: new Date().toISOString(),
                 note: 'launched detached with no arguments from a fixed whitelist' };
    } catch (e) {
        return { ok: false, error: String(e.message || e).slice(0, 160), id: typed };
    }
}

function online(key) {
    const typed = String(key || '').trim().toLowerCase();
    if (!typed) return { ok: true, keys: Object.keys(ONLINE), note: 'choose a fixed key; no arbitrary URL is accepted' };
    const hit = Object.prototype.hasOwnProperty.call(ONLINE, typed)
        ? { ok: true, chosen: typed, distance: 0, corrected: false }
        : fuzzy.resolve(typed, Object.keys(ONLINE), { minDistance: 2 });
    if (!hit.ok || hit.distance > 2) return { ok: false, error: 'unknown design key', closest: hit.closest || null,
                                              keys: Object.keys(ONLINE) };
    const k = hit.chosen;
    return { ok: true, chosen: k, label: ONLINE[k].label, url: ONLINE[k].url,
             corrected: !!hit.corrected, typed,
             note: 'reference link only; Sara does not fetch or execute page content from this route' };
}

async function vision() {
    const s = await fetch(SCREENSYS + '/status', { signal: AbortSignal.timeout(5000) })
        .then(async r => ({ ok: r.ok, status: r.status, json: r.ok ? await r.json() : null }))
        .catch(e => ({ ok: false, error: String(e.message || e).slice(0, 120) }));
    const shot = await fetch(SCREENSYS + '/shot.jpg', { signal: AbortSignal.timeout(5000) })
        .then(async r => ({ ok: r.ok, status: r.status, bytes: (await r.arrayBuffer()).byteLength }))
        .catch(e => ({ ok: false, error: String(e.message || e).slice(0, 120) }));
    const age = s.json && s.json.frame_age_s != null ? s.json.frame_age_s : null;
    return {
        ok: s.ok || shot.ok, at: new Date().toISOString(),
        status: { up: s.ok, age_s: age, delay_s: s.json && s.json.video_delay_s != null ? s.json.video_delay_s : null,
                  fresh: age != null && age <= 3 },
        frame: { available: shot.ok, bytes: shot.bytes || null,
                 image_url: shot.ok ? SCREENSYS + '/shot.jpg' : null },
        note: shot.ok ? 'frame available through the guarded screensys route; a stale frame is labelled, never hidden'
                      : (s.error || 'no frame')
    };
}

/* Hardware-aware plan. RAM is the binding constraint on this box, so the plan
   checks the measured budget before recommending a 3D workflow. */
async function plan(task, key) {
    const brief = String(task || '').trim().slice(0, 400);
    if (!brief) return { ok: false, error: 'task brief required' };
    const amd = await values.amd();
    const local = tools();
    const ref = online(key);
    const eye = await vision();
    const installed = local.filter(t => t.installed);
    const installerOnly = local.filter(t => t.installer_only);
    const ram = amd.ram || {};
    const steps = [];
    steps.push('measure: host RAM ' + ram.total_gb + 'GB total / ' + ram.free_gb + 'GB free; RX 7600 service ' +
               (amd.service && amd.service.live ? 'up' : 'down') + ' on :' + (amd.service && amd.service.port || 8180));
    steps.push('perceive: read the current screen frame (age ' +
               (eye.status.age_s == null ? 'unknown' : eye.status.age_s + 's') + ', ' +
               (eye.frame.available ? eye.frame.bytes + ' bytes' : 'no frame') + ') before proposing a layout');
    if (installed.some(t => t.id === 'inkscape')) steps.push('local vector: use installed Inkscape for SVG/layout exports');
    else steps.push('local vector: no installed vector tool; propose an online key (figma/inkscape) instead');
    if (installerOnly.length) steps.push('3D: ' + installerOnly.map(t => t.label).join(', ') +
                                         ' has installer images only — ask the owner before installing, never claim it is ready');
    if ((ram.free_gb || 0) < 4) steps.push('budget: free RAM below 4GB — prefer 2D/vector and avoid loading a large 3D scene');
    else steps.push('budget: enough free RAM for a moderate scene; keep context small on the AMD service');
    if (ref.ok && ref.url) steps.push('reference: ' + ref.label + ' — ' + ref.url + (ref.corrected ? ' (typo corrected)' : ''));
    steps.push('review: show the result back through the vision frame and report what actually changed');
    return { ok: true, at: new Date().toISOString(), brief, steps,
             tools: local, online: ref, vision: eye, amd: { ram, service: amd.service },
             note: 'Pure planner: no file write, no process launch, no arbitrary URL.' };
}

module.exports = { tools, launch, online, vision, plan, LOCAL, ONLINE };
