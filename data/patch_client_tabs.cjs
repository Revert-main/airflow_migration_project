'use strict';

/* Wires the sliding tabbed panel: the three-line handle, the four tabs, and the counts
   on each tab. Appended to the page's own client rather than replacing it, because the
   client already knows how to paint every panel — this only decides which one is visible
   and whether the drawer is open.
   Run: node data/patch_client_tabs.cjs [--dry] */

const fs = require('fs');
const path = require('path');

const P = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'whatisthis.js');
const DRY = process.argv.includes('--dry');
let c = fs.readFileSync(P, 'utf8');

if (c.includes('rail-panels')) {
    console.log('  already patched');
    process.exit(0);
}

/* The tab strip is inserted just before the first wire-up call, which is the last thing
   in the IIFE and therefore the only place where every helper already exists. */
const anchor = "    $('btn-reset').addEventListener('click', function () {";
if (!c.includes(anchor)) {
    console.log('  ANCHOR NOT FOUND — the client has changed, patch by hand');
    process.exit(1);
}

const block = `    /* ---------------- the sliding panel ---------------- */

    /* The panel is a drawer with one panel visible at a time.
     *
     * The state is kept in localStorage rather than in memory because the drawer and the
     * tab are the two things a person sets once and then never thinks about again. The
     * previous behaviour — a fixed 270px column with four lists stacked — meant every
     * list was a scroll and the numbers nobody needed were always in the way of the
     * conversation. */
    var railKey = 'wt.rail';
    var tabKey = 'wt.tab';

    function setTab(name) {
        var tabs = document.querySelectorAll('#rail-tabs button');
        for (var i = 0; i < tabs.length; i++) {
            var on = tabs[i].getAttribute('data-tab') === name;
            tabs[i].className = on ? 'on' : '';
            tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
        }
        var panels = document.querySelectorAll('#rail-panels > section');
        for (var j = 0; j < panels.length; j++) {
            panels[j].className = panels[j].getAttribute('data-panel') === name ? 'on' : '';
        }
        try { localStorage.setItem(tabKey, name); } catch (e) { /* private mode */ }
    }

    function setRail(open) {
        var wrap = $('wrap') || document.querySelector('#wrap');
        var grip = $('grip');
        if (!wrap) return;
        if (open) wrap.classList.add('rail-open');
        else wrap.classList.remove('rail-open');
        if (grip) grip.setAttribute('aria-expanded', open ? 'true' : 'false');
        try { localStorage.setItem(railKey, open ? '1' : '0'); } catch (e) { /* private mode */ }
    }

    (function wirePanel() {
        var wrap = $('wrap') || document.querySelector('#wrap');
        if (!wrap) return;

        var open = true, tab = 'layers';
        try { open = localStorage.getItem(railKey) !== '0'; } catch (e) { /* default open */ }
        try { tab = localStorage.getItem(tabKey) || 'layers'; } catch (e) { /* default */ }
        setRail(open);
        setTab(tab);

        (function () {
            var grip = $('grip');
            if (!grip) return;
            grip.addEventListener('click', function () {
                setRail(!(wrap.className.indexOf('rail-open') !== -1));
            });
        })();

        var tabs = document.querySelectorAll('#rail-tabs button');
        for (var i = 0; i < tabs.length; i++) {
            (function (b) {
                b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); });
            })(tabs[i]);
        }

        /* Escape closes it, because a drawer that covers the conversation and cannot be
           dismissed with the keyboard is a trap. */
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && wrap.className.indexOf('rail-open') !== -1) {
                var peek = $('peek');
                if (peek && peek.className.indexOf('on') !== -1) return;
                setRail(false);
            }
        });

        /* Counts on the tabs, so the panel says what is in it before you open it. */
        var setCount = function (name, n) {
            var el = document.querySelector('[data-count="' + name + '"]');
            if (el) el.textContent = (n === undefined || n === null) ? '—' : String(n);
        };
        window.wtTabCounts = setCount;
    })();

`;

c = c.replace(anchor, block + anchor);

/* the existing painters report into the counts */
c = c.replace(
    "        paintMemory(h.memory);\n    }",
    "        paintMemory(h.memory);\n        if (window.wtTabCounts) {\n            window.wtTabCounts('layers', (s.bySource || []).length);\n        }\n    }"
);

c = c.replace(
    "        var cls = m.turns ? 'good' : 'warn';",
    "        if (window.wtTabCounts) window.wtTabCounts('memory', m.turns);\n        var cls = m.turns ? 'good' : 'warn';"
);

c = c.replace(
    "        $('registry').innerHTML = html;",
    "        if (window.wtTabCounts) {\n            window.wtTabCounts('registry', c.sources + '/' + c.models + '/' + c.skills);\n        }\n        $('registry').innerHTML = html;"
);

if (!DRY) fs.writeFileSync(P, c);
console.log('  ' + (DRY ? 'would patch ' : 'patched ') + path.basename(P) + ' (' + c.length + ' bytes)');

// time: real 2026-12-16T04:04:06.023Z  |  warped 2026-12-16T04:04:30.407Z (+00:00:16.168)  |  5.0x  |  saved 16.168s  |  real 00:00:08.083  |  modelled 00:00:24.251  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
