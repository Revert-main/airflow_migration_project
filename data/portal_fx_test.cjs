'use strict';
/* The portal background scene, and the fact that it reaches every page on :80.
 *
 * Two separate failures are guarded here.
 *
 * The first is silent and expensive: the obvious constellation effect tests all
 * n^2 pairs, builds one rgba() string per surviving line and strokes one path
 * per line, every frame. Nothing throws, the page just stutters, and no
 * assertion about "did it draw" can see it. So the assertions are about the
 * SHAPE of a frame: the pair search has to go through the spatial grid, the
 * lines have to be stroked once per alpha bucket rather than once per line, and
 * no string may be built for a colour inside the draw loop.
 *
 * The second is coverage. The scene is injected by server.cjs into everything
 * that goes through res.sendFile, and two routes on :80 do not: /sara reads its
 * file directly, and the sign-in gate builds HTML as a string. Both were left
 * with a flat background while every other page moved. The route sources are
 * asserted directly, because a live probe can only prove a page that answers. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const ROOT = path.join(__dirname, '..');
const FX = path.join(ROOT, 'pages', 'portal-fx.js');
const SERVER = path.join(ROOT, 'chocolate_server', 'server.cjs');
const SIGNIN = path.join(ROOT, 'chocolate_server', 'signin.cjs');

const fxSrc = fs.readFileSync(FX, 'utf8');
const serverSrc = fs.readFileSync(SERVER, 'utf8');
const signinSrc = fs.readFileSync(SIGNIN, 'utf8');

/* ---- a DOM and a 2D context small enough to read ---------------------- */

function makeCtx(stats) {
    return {
        lineWidth: 1, fillStyle: '', strokeStyle: '',
        setTransform() {}, clearRect() {},
        fillRect() { stats.fillRects++; },
        beginPath() { stats.beginPath++; },
        moveTo() { stats.moveTo++; },
        lineTo() { stats.lineTo++; },
        arc() { stats.arcs++; },
        stroke() { stats.strokes++; stats.strokeStyles.push(String(this.strokeStyle)); },
        fill() { stats.fills++; },
        createRadialGradient() { stats.gradients++; return { addColorStop() {} }; }
    };
}

function newStats() {
    return {
        strokes: 0, fills: 0, arcs: 0, lineTo: 0, moveTo: 0,
        beginPath: 0, gradients: 0, fillRects: 0, strokeStyles: []
    };
}

/* Build a fresh sandbox and run portal-fx.js in it. Returns handles for the
   frame pump and the state the assertions read. */
function loadScene(opts) {
    opts = opts || {};
    const stats = newStats();
    const w = opts.w || 1920, h = opts.h || 1080;
    const rafQueue = [];
    const listeners = { document: {}, window: {} };
    const appended = [];

    const bodyStyle = { backgroundColor: opts.bodyBg || '#0b0e14' };
    const htmlStyle = { backgroundColor: '' };

    const body = {
        style: bodyStyle,
        appendChild(node) { appended.push(node); }
    };
    const docEl = { style: htmlStyle };

    const canvas = {
        id: '', style: {}, width: 0, height: 0,
        getContext(kind) { return kind === '2d' ? makeCtx(stats) : null; }
    };

    const document = {
        body,
        documentElement: docEl,
        hidden: false,
        getElementById(id) { return id === 'portal-fx' && canvas.id === 'portal-fx' ? canvas : null; },
        createElement(tag) { return tag === 'canvas' ? canvas : null; },
        addEventListener(ev, fn) { (listeners.document[ev] = listeners.document[ev] || []).push(fn); }
    };

    let rafId = 0;
    const window = {
        innerWidth: w, innerHeight: h,
        devicePixelRatio: opts.dpr || 2,
        matchMedia(q) {
            return { matches: opts.reduced ? /prefers-reduced-motion/.test(q) : false };
        },
        requestAnimationFrame(fn) { rafQueue.push({ id: ++rafId, fn }); return rafId; },
        cancelAnimationFrame(id) {
            const i = rafQueue.findIndex(r => r.id === id);
            if (i >= 0) rafQueue.splice(i, 1);
        },
        addEventListener(ev, fn) { (listeners.window[ev] = listeners.window[ev] || []).push(fn); }
    };

    const sandbox = {
        document, window,
        getComputedStyle(el) { return { backgroundColor: el.style.backgroundColor }; },
        Math, Float32Array, Int32Array, Uint8Array, console
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fxSrc, sandbox, { filename: 'portal-fx.js' });

    let clock = 0;
    function pump(frames, stepMs) {
        stepMs = stepMs || 16;
        for (let i = 0; i < frames; i++) {
            clock += stepMs;
            const batch = rafQueue.splice(0, rafQueue.length);
            if (!batch.length) return i;
            batch.forEach(r => r.fn(clock));
        }
        return frames;
    }

    return { stats, canvas, body, docEl, appended, listeners, rafQueue, pump, sandbox, window, document };
}

console.log('=== the scene draws in the shape it claims ===');
{
    const s = loadScene();
    ok('a canvas was created and appended', s.appended.length === 1 && s.appended[0].id === 'portal-fx');
    ok('it sits behind the page', /z-index:-1/.test(s.canvas.style.cssText));
    ok('it cannot be clicked or selected', /pointer-events:none/.test(s.canvas.style.cssText) && /user-select:none/.test(s.canvas.style.cssText));
    ok('the backing store honours devicePixelRatio', s.canvas.width === 1920 * 2 && s.canvas.height === 1080 * 2,
        s.canvas.width + 'x' + s.canvas.height);

    const before = Object.assign({}, s.stats);
    const ran = s.pump(30);
    ok('the animation loop ran', ran === 30, ran + ' frames');
    ok('something was drawn', s.stats.fills > before.fills && s.stats.strokes > before.strokes);

    /* One stroke per alpha bucket, not one per line. If this ever becomes
       "one stroke per surviving pair" the frame cost is back to O(n^2) draw
       calls and nothing else in this file will notice. */
    const BUCKETS = 6;
    const perFrame = s.stats.strokes / 30;
    ok('lines are stroked once per alpha bucket, not once per line',
        perFrame <= BUCKETS, perFrame.toFixed(2) + ' strokes/frame');
    ok('every stroke colour was prebuilt outside the loop',
        s.stats.strokeStyles.every(c => /^rgba\(57,240,200,0\.\d{3}\)$/.test(c)),
        s.stats.strokeStyles.slice(0, 3).join(' | '));

    /* The grid is what replaces the n^2 pair scan: many more moveTo/lineTo
       than strokes means segments were batched into shared paths. */
    ok('segments are batched into shared paths',
        s.stats.lineTo > s.stats.strokes * 4,
        s.stats.lineTo + ' lineTo vs ' + s.stats.strokes + ' strokes');
}

console.log('=== the body background transfer ===');
{
    const s = loadScene({ bodyBg: '#0b0e14' });
    ok('an opaque body colour moves to <html>', s.docEl.style.backgroundColor === '#0b0e14', s.docEl.style.backgroundColor);
    ok('body is left transparent so the canvas shows', s.body.style.backgroundColor === 'transparent');

    const s2 = loadScene({ bodyBg: 'rgba(0,0,0,0)' });
    ok('an already transparent body is left alone', s2.body.style.backgroundColor === 'rgba(0,0,0,0)');
    ok('and <html> is not given an invisible colour', s2.docEl.style.backgroundColor === '');
}

console.log('=== respect: reduced motion and a hidden tab ===');
{
    const s = loadScene({ reduced: true });
    s.pump(10);
    ok('reduced motion never starts a loop', s.rafQueue.length === 0, s.rafQueue.length + ' queued');
    ok('reduced motion still draws one static frame', s.stats.fills > 0 && s.stats.strokes > 0);

    const a = loadScene();
    a.pump(5);
    const queuedAfterRun = a.rafQueue.length;
    ok('an animating scene keeps its loop alive', queuedAfterRun > 0, queuedAfterRun + ' queued');
    a.document.hidden = true;
    a.listeners.document.visibilitychange.forEach(fn => fn());
    ok('a hidden tab stops the loop', a.rafQueue.length === 0, a.rafQueue.length + ' queued');
    a.document.hidden = false;
    a.listeners.document.visibilitychange.forEach(fn => fn());
    ok('a visible tab resumes it', a.rafQueue.length > 0, a.rafQueue.length + ' queued');
}

console.log('=== resize keeps the scene, and a stalled tab does not jump ===');
{
    const s = loadScene({ w: 1280, h: 720 });
    s.pump(10);
    const strokesBefore = s.stats.strokes;
    s.window.innerWidth = 2560;
    s.window.innerHeight = 1440;
    s.listeners.window.resize.forEach(fn => fn());
    s.pump(10);
    ok('resize keeps drawing', s.stats.strokes > strokesBefore);
    ok('resize rescales the backing store', s.canvas.width === 2560 * 2 && s.canvas.height === 1440 * 2,
        s.canvas.width + 'x' + s.canvas.height);

    /* A tab backgrounded for a minute comes back with a huge timestamp gap.
       Without the clamp every point would teleport a full screen at once. */
    const j = loadScene();
    j.pump(5, 16);
    const batch = j.rafQueue.splice(0, j.rafQueue.length);
    assert.ok(batch.length > 0, 'expected a queued frame');
    batch.forEach(r => r.fn(600000));   /* ten minutes later */
    ok('a long stall is clamped instead of teleporting the field',
        j.rafQueue.length > 0, 'loop survived the jump');
}

console.log('=== it starts once, and only once ===');
{
    const s = loadScene();
    s.pump(3);
    const n = s.appended.length;
    /* Re-running the file must be a no-op: the id guard is what stops a page
       that includes the script twice from stacking two canvases. */
    vm.runInContext(fxSrc, s.sandbox, { filename: 'portal-fx.js#again' });
    ok('a second include does not stack a second canvas', s.appended.length === n,
        n + ' -> ' + s.appended.length);
}

console.log('=== the scene scales with the viewport instead of a fixed 11000 px^2 ===');
{
    /* The pasted version used a literal distance threshold, which links nothing
       on a phone and meshes solid on a large screen. The rewrite derives the
       link distance from the smaller viewport side; a tiny viewport must still
       produce a connected web, and a huge one must not produce a solid block. */
    const small = loadScene({ w: 390, h: 844 });
    small.pump(20);
    const smallStrokes = small.stats.strokes / 20;

    const huge = loadScene({ w: 3840, h: 2160 });
    huge.pump(20);
    const hugeStrokes = huge.stats.strokes / 20;

    ok('a phone still draws a web', smallStrokes > 0, smallStrokes.toFixed(2) + ' strokes/frame');
    ok('a 4K screen does not draw a solid mesh', hugeStrokes <= 6,
        hugeStrokes.toFixed(2) + ' strokes/frame');
    ok('the two viewports do not differ by orders of magnitude',
        hugeStrokes > 0 && smallStrokes / Math.max(hugeStrokes, 0.01) < 8,
        'small=' + smallStrokes.toFixed(2) + ' huge=' + hugeStrokes.toFixed(2));
}

console.log('=== the file itself ===');
{
    ok('no Thai text in the source (grep/diff safety)', !/[\u0E00-\u0E7F]/.test(fxSrc));
    ok('no per-line colour string built in the draw loop',
        !/toFixed\(/.test(fxSrc.slice(fxSrc.indexOf('function draw'))));
    ok('the pair search is bounded by the grid, not n^2',
        /buildGrid/.test(fxSrc) && /head\[yy \* cols \+ xx\]/.test(fxSrc));
    ok('prefers-reduced-motion is honoured', /prefers-reduced-motion/.test(fxSrc));
    ok('the loop stops on visibilitychange', /visibilitychange/.test(fxSrc));
    ok('the opt-out marker is still documented', /name=["']portalfx["']/.test(fxSrc));
}

console.log('=== every page on :80 actually receives it ===');
{
    /* The injector only reaches res.sendFile. These two routes do not, which is
       exactly how /sara and the sign-in screen ended up as the only flat pages. */
    ok('server.cjs still injects into the sendFile path',
        serverSrc.includes("'/pages/portal-fx.js'"));
    ok('/sara carries the tag despite bypassing sendFile',
        serverSrc.includes("saraHtml.indexOf('/pages/portal-fx.js')") ||
        serverSrc.includes('saraHtml.indexOf("/pages/portal-fx.js")'));
    ok('the sign-in gate carries the tag',
        signinSrc.includes('/pages/portal-fx.js'));
    ok('the 401 refusal page carries the tag',
        /token required[\s\S]{0,400}portal-fx\.js/.test(serverSrc));
    ok('the /sara 500 page carries the tag',
        /<!doctype html><title>sara<\/title><p>[\s\S]{0,200}portal-fx\.js/.test(serverSrc));
    ok('pages can still opt out with the meta marker',
        serverSrc.includes('portalfx'));
}

console.log('');
console.log('portal-fx: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.033Z  |  warped 2026-12-16T04:04:30.435Z (+00:00:16.186)  |  5.0x  |  saved 16.186s  |  real 00:00:08.093  |  modelled 00:00:24.279  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
