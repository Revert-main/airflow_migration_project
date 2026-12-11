/* portal-fx.js -- the portal's background effect (2026-12-11).
 *
 * What it is: a fixed canvas painted BEHIND page content carrying a few dozen
 * soft dust particles and two slow light blooms over the flat background. It
 * replaced the aurora gradients in sara-theme.css when the theme switcher was
 * removed -- the background stayed flat and the motion moved here.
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
 * Respect: prefers-reduced-motion draws one static frame and never animates.
 * The loop stops while the tab is hidden (visibilitychange) so an idle tab
 * costs nothing.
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

    var W = 0, H = 0, DPR = 1;
    var reduced = false;
    try {
        reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) { reduced = false; }

    /* Dust: small soft dots, slow drift with a sideways sway. */
    var DUST = 42;
    var dust = [];
    /* Blooms: two very large, very faint radial lights crossing slowly. */
    var blooms = [
        { x: 0.18, y: 0.22, r: 0.55, hue: '62,201,226', a: 0.05, vx: 0.004, vy: 0.002, px: 0, py: 0 },
        { x: 0.82, y: 0.75, r: 0.62, hue: '124,140,255', a: 0.045, vx: -0.003, vy: -0.002, px: 0, py: 0 }
    ];

    function seed() {
        dust.length = 0;
        for (var i = 0; i < DUST; i++) {
            dust.push({
                x: Math.random(),
                y: Math.random(),
                r: 0.6 + Math.random() * 1.7,
                a: 0.03 + Math.random() * 0.05,
                vx: (Math.random() - 0.5) * 0.010,
                vy: -0.004 - Math.random() * 0.010,
                phase: Math.random() * Math.PI * 2,
                sway: 0.002 + Math.random() * 0.004
            });
        }
    }

    function resize() {
        DPR = Math.min(window.devicePixelRatio || 1, 2);
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.max(1, Math.round(W * DPR));
        canvas.height = Math.max(1, Math.round(H * DPR));
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    function draw(t) {
        ctx.clearRect(0, 0, W, H);

        for (var b = 0; b < blooms.length; b++) {
            var bl = blooms[b];
            if (!reduced) {
                bl.px = Math.sin(t * 0.00004 * (b ? -1 : 1) + b) * 0.06;
                bl.py = Math.cos(t * 0.00003 + b) * 0.05;
            }
            var bx = (bl.x + bl.px) * W, by = (bl.y + bl.py) * H;
            var br = bl.r * Math.max(W, H);
            var g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
            g.addColorStop(0, 'rgba(' + bl.hue + ',' + bl.a + ')');
            g.addColorStop(1, 'rgba(' + bl.hue + ',0)');
            ctx.fillStyle = g;
            ctx.fillRect(bx - br, by - br, br * 2, br * 2);
        }

        for (var i = 0; i < dust.length; i++) {
            var d = dust[i];
            if (!reduced) {
                d.x += d.vx * 0.016;
                d.y += d.vy * 0.016;
                if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
                if (d.x < -0.02) d.x = 1.02;
                if (d.x > 1.02) d.x = -0.02;
            }
            var x = d.x * W + (reduced ? 0 : Math.sin(t * 0.0006 + d.phase) * d.sway * W);
            var y = d.y * H;
            var g2 = ctx.createRadialGradient(x, y, 0, x, y, d.r * 4);
            g2.addColorStop(0, 'rgba(230,236,247,' + d.a + ')');
            g2.addColorStop(1, 'rgba(230,236,247,0)');
            ctx.fillStyle = g2;
            ctx.beginPath();
            ctx.arc(x, y, d.r * 4, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    var raf = 0;
    function loop(t) {
        draw(t || 0);
        raf = window.requestAnimationFrame(loop);
    }
    function start() {
        if (reduced) { draw(0); return; }   /* one static frame, no loop */
        if (!raf) raf = window.requestAnimationFrame(loop);
    }
    function stop() {
        if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
    }

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) stop(); else start();
    });
    window.addEventListener('resize', function () {
        resize();
        if (reduced) draw(0);
    });

    seed();
    resize();
    start();
})();
