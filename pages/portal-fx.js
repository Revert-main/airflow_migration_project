/* portal-fx.js -- the portal's background scene (2026-12-13).
 *
 * What it is: a fixed canvas painted BEHIND page content carrying a particle
 * constellation -- points drifting over the flat background, joined by a line
 * when they come close -- plus two slow light blooms for depth. It replaces the
 * dust field of 2026-12-11, which the owner asked to swap for the constellation
 * scene used elsewhere in the app, written properly rather than pasted in.
 *
 * Why the background transfer below exists: the canvas uses z-index:-1, and
 * within the root stacking context a negative-z child paints BEFORE an opaque
 * body background (CSS 2.1 Appendix E: negative stacking contexts, then the
 * in-flow block backgrounds). A body that paints its own colour would hide the
 * canvas completely -- measured on pages under /pages/whatisthis, where
 * style.css gives body an opaque background. So the colour is moved to <html>
 * (which paints as the canvas backdrop) and body is made transparent. The
 * computed colour is identical, so nothing shifts visually.
 *
 * Why the scene is built the way it is. The obvious version of this effect
 * costs, every frame: O(n^2) pair tests, one beginPath/stroke per surviving
 * line, and one rgba() string built with toFixed() per line. At n=72 that is
 * 2556 tests and up to 2556 draw calls plus 2556 short-lived strings -- the
 * strings are what makes it jank, because they are all garbage within one
 * frame. So:
 *   - points are binned into a uniform grid (Int32Array heads + next links, so
 *     nothing is allocated per frame) and each point tests only its own cell
 *     and the eight around it: O(n x neighbours) instead of O(n^2);
 *   - linked segments are queued into fixed Float32Array buckets keyed by
 *     alpha and each bucket is stroked ONCE, so a frame issues BUCKETS stroke
 *     calls and builds no string inside the loop;
 *   - the link distance is a fraction of the smaller viewport side rather than
 *     a fixed 11000 px^2, so a phone and a 4K screen draw the same looking web
 *     instead of nothing on one and a solid mesh on the other;
 *   - particle count scales with viewport area inside clamped bounds;
 *   - positions are real velocities with wrap-around, not sin(phase + t*k),
 *     which oscillates in lockstep and piles points up at the extremes.
 *
 * Respect: prefers-reduced-motion draws one static frame and never animates.
 * The loop stops while the tab is hidden (visibilitychange) and dt is clamped,
 * so a backgrounded tab resumes without a jump.
 *
 * Opt out: <meta name="portalfx" content="off"> (checked by server.cjs before
 * this file is injected at all). */

(function () {
    'use strict';

    if (document.getElementById('portal-fx')) return;

    var canvas = document.createElement('canvas');
    canvas.id = 'portal-fx';
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    /* Behind everything, never clickable, never selectable. */
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;' +
        'z-index:-1;pointer-events:none;user-select:none';
    (document.body || document.documentElement).appendChild(canvas);

    /* Move an opaque body background to <html> so the canvas is visible. */
    try {
        var bodyBg = getComputedStyle(document.body).backgroundColor;
        if (bodyBg && bodyBg !== 'transparent' && !/^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)$/.test(bodyBg)) {
            document.documentElement.style.backgroundColor = bodyBg;
            document.body.style.backgroundColor = 'transparent';
        }
    } catch (e) { /* no computed style (detached body): keep the page working */ }

    var TAU = Math.PI * 2;
    var W = 0, H = 0, DPR = 1;
    var reduced = false;
    try {
        reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduced = false; }

    /* ---- palette and scene sizing ---------------------------------------- */
    var TEAL = '57,240,200';
    var VIOLET = '155,123,255';
    var MAX_ALPHA = 0.3;
    var BUCKETS = 6;

    /* One stroke colour per alpha bucket, built once: the loop never concatenates. */
    var lineStyle = [];
    for (var bi = 0; bi < BUCKETS; bi++) {
        lineStyle[bi] = 'rgba(' + TEAL + ',' + (MAX_ALPHA * (bi + 0.5) / BUCKETS).toFixed(3) + ')';
    }

    /* Two slow, very large, very faint radial lights crossing behind the web. */
    var BLOOMS = [
        { x: 0.18, y: 0.22, r: 0.55, hue: '62,201,226', a: 0.05 },
        { x: 0.82, y: 0.75, r: 0.62, hue: '124,140,255', a: 0.045 }
    ];

    var N = 0;
    var nx, ny, vx, vy;      /* normalised position and velocity */
    var px, py;              /* screen-space position, derived each step */
    var col;                 /* 0 = teal, 1 = violet */
    var head, nxt;           /* uniform grid: bucket head + per-point link */
    var cols = 1, rows = 1, cell = 1;
    var seg, segCount;       /* queued line quads per alpha bucket */
    var LINK = 0, DOT_R = 0, GLOW_R = 0;

    function seed() {
        var n = Math.round(W * H / 26000);
        if (n < 40) n = 40;
        if (n > 110) n = 110;
        N = n;
        nx = new Float32Array(N); ny = new Float32Array(N);
        vx = new Float32Array(N); vy = new Float32Array(N);
        px = new Float32Array(N); py = new Float32Array(N);
        col = new Uint8Array(N);
        nxt = new Int32Array(N);
        for (var i = 0; i < N; i++) {
            nx[i] = Math.random();
            ny[i] = Math.random();
            /* Slow drift, biased slightly upward so the field reads as falling
               rather than vibrating in place. |v| <= 0.018 screen/second. */
            vx[i] = (Math.random() - 0.5) * 0.024;
            vy[i] = (Math.random() - 0.5) * 0.024 - 0.006;
            col[i] = (i % 3) ? 1 : 0;
        }
    }

    /* Geometry that depends on the viewport. Called on every resize; never
       reseeds, so resizing a window does not reset the scene. */
    function layout() {
        LINK = Math.min(W, H) * 0.17;
        if (LINK < 72) LINK = 72;
        if (LINK > 200) LINK = 200;
        DOT_R = Math.max(1.5, Math.min(2.6, Math.min(W, H) / 480));
        GLOW_R = DOT_R * 3;

        cell = LINK;
        cols = Math.max(1, Math.ceil(W / cell));
        rows = Math.max(1, Math.ceil(H / cell));
        head = new Int32Array(cols * rows);

        /* 8 linked neighbours per point is a generous ceiling for this density;
           the bucket simply drops anything beyond it instead of growing. */
        var cap = Math.max(64, N * 8);
        seg = []; segCount = [];
        for (var b = 0; b < BUCKETS; b++) {
            seg[b] = new Float32Array(cap * 4);
            segCount[b] = 0;
        }
    }

    function resize() {
        DPR = Math.min(window.devicePixelRatio || 1, 2);
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.max(1, Math.round(W * DPR));
        canvas.height = Math.max(1, Math.round(H * DPR));
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        if (N === 0) seed();
        layout();
    }

    function buildGrid() {
        head.fill(-1);
        for (var i = 0; i < N; i++) {
            var cx = (px[i] / cell) | 0; if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
            var cy = (py[i] / cell) | 0; if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
            var k = cy * cols + cx;
            nxt[i] = head[k];
            head[k] = i;
        }
    }

    /* Queue every pair closer than LINK into its alpha bucket. Scanning the
       nine cells around each point and keeping only j > i visits each
       unordered pair exactly once. */
    function queueLines() {
        for (var b = 0; b < BUCKETS; b++) segCount[b] = 0;
        var l2 = LINK * LINK;
        for (var i = 0; i < N; i++) {
            var xi = px[i], yi = py[i];
            var cx = (xi / cell) | 0; if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
            var cy = (yi / cell) | 0; if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
            for (var dy = -1; dy <= 1; dy++) {
                var yy = cy + dy; if (yy < 0 || yy >= rows) continue;
                for (var dx = -1; dx <= 1; dx++) {
                    var xx = cx + dx; if (xx < 0 || xx >= cols) continue;
                    for (var j = head[yy * cols + xx]; j !== -1; j = nxt[j]) {
                        if (j <= i) continue;
                        var ax = xi - px[j], ay = yi - py[j];
                        var d2 = ax * ax + ay * ay;
                        if (d2 >= l2) continue;
                        var bk = (((1 - d2 / l2) * MAX_ALPHA) / MAX_ALPHA * BUCKETS) | 0;
                        if (bk >= BUCKETS) bk = BUCKETS - 1;
                        var arr = seg[bk], c = segCount[bk];
                        if (c * 4 + 4 > arr.length) continue;
                        arr[c * 4] = xi; arr[c * 4 + 1] = yi;
                        arr[c * 4 + 2] = px[j]; arr[c * 4 + 3] = py[j];
                        segCount[bk] = c + 1;
                    }
                }
            }
        }
    }

    function step(dt) {
        for (var i = 0; i < N; i++) {
            if (!reduced) {
                nx[i] += vx[i] * dt;
                ny[i] += vy[i] * dt;
                if (nx[i] < -0.02) nx[i] += 1.04; else if (nx[i] > 1.02) nx[i] -= 1.04;
                if (ny[i] < -0.02) ny[i] += 1.04; else if (ny[i] > 1.02) ny[i] -= 1.04;
            }
            px[i] = nx[i] * W;
            py[i] = ny[i] * H;
        }
        buildGrid();
        queueLines();
    }

    function draw(t) {
        ctx.clearRect(0, 0, W, H);

        var i, b, c, arr;
        for (i = 0; i < BLOOMS.length; i++) {
            var bl = BLOOMS[i];
            var ox = reduced ? 0 : Math.sin(t * 0.00004 * (i ? -1 : 1) + i) * 0.06;
            var oy = reduced ? 0 : Math.cos(t * 0.00003 + i) * 0.05;
            var bx = (bl.x + ox) * W, by = (bl.y + oy) * H;
            var br = bl.r * Math.max(W, H);
            var g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
            g.addColorStop(0, 'rgba(' + bl.hue + ',' + bl.a + ')');
            g.addColorStop(1, 'rgba(' + bl.hue + ',0)');
            ctx.fillStyle = g;
            ctx.fillRect(bx - br, by - br, br * 2, br * 2);
        }

        /* One stroke per alpha bucket, not one per line. */
        ctx.lineWidth = 1;
        for (b = 0; b < BUCKETS; b++) {
            c = segCount[b];
            if (!c) continue;
            arr = seg[b];
            ctx.strokeStyle = lineStyle[b];
            ctx.beginPath();
            for (var s = 0; s < c; s++) {
                var o = s * 4;
                ctx.moveTo(arr[o], arr[o + 1]);
                ctx.lineTo(arr[o + 2], arr[o + 3]);
            }
            ctx.stroke();
        }

        /* Glow then core, one path per colour each. The moveTo before every
           arc is what stops consecutive arcs in one path being joined by
           straight lines. */
        for (var cc = 0; cc < 2; cc++) {
            ctx.fillStyle = 'rgba(' + (cc ? VIOLET : TEAL) + ',0.09)';
            ctx.beginPath();
            for (i = 0; i < N; i++) {
                if (col[i] !== cc) continue;
                ctx.moveTo(px[i] + GLOW_R, py[i]);
                ctx.arc(px[i], py[i], GLOW_R, 0, TAU);
            }
            ctx.fill();
        }
        for (cc = 0; cc < 2; cc++) {
            ctx.fillStyle = 'rgb(' + (cc ? VIOLET : TEAL) + ')';
            ctx.beginPath();
            for (i = 0; i < N; i++) {
                if (col[i] !== cc) continue;
                ctx.moveTo(px[i] + DOT_R, py[i]);
                ctx.arc(px[i], py[i], DOT_R, 0, TAU);
            }
            ctx.fill();
        }
    }

    var raf = 0, last = 0;
    function loop(now) {
        var dt = last ? (now - last) / 1000 : 0.016;
        last = now;
        if (dt > 0.05) dt = 0.05;
        step(dt);
        draw(now);
        raf = window.requestAnimationFrame(loop);
    }
    function start() {
        if (reduced) { step(0); draw(0); return; }   /* one static frame, no loop */
        last = 0;
        if (!raf) raf = window.requestAnimationFrame(loop);
    }
    function stop() {
        if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
        last = 0;
    }

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) stop(); else start();
    });
    window.addEventListener('resize', function () {
        resize();
        if (reduced) draw(0);
    });

    resize();
    start();
})();
