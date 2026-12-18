'use strict';

/* Checks the sliding panel: markup, styles, wiring, and the small-chat layout.
   Run: node data/verify_page_tabs.cjs */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'chocolate_server', 'whatisthis', 'pages', 'wt-assistant.html');
const JS = path.join(ROOT, 'chocolate_server', 'whatisthis', 'whatisthis.js');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

const h = fs.readFileSync(PAGE, 'utf8');
const j = fs.readFileSync(JS, 'utf8');

console.log('=== the handle: three lines ===');
ok('the grip button exists', h.includes('id="grip"'));
ok('it has three spans', (h.match(/<span><\/span><span><\/span><span><\/span>/) || []).length === 1);
ok('it is a button, so it is keyboard reachable', /<button id="grip"/.test(h));
ok('it reports its state', h.includes('aria-expanded'));
ok('it is styled as three stacked lines', h.includes('#grip span + span{margin-top:3px}'));

console.log('');
console.log('=== the tabs ===');
const tabs = (h.match(/data-tab="([a-z]+)"/g) || []);
const panels = (h.match(/data-panel="([a-z]+)"/g) || []);
/* The page grew tabs: terminal and samples joined layers, memory,
 * registry and studio. The number is written out because a set of tabs that
 * quietly changes is a set of tabs nobody is looking at. */
ok('six tabs', tabs.length === 6, tabs.length + ' found: ' + tabs.join(' '));
ok('six panels', panels.length === 6, panels.length + ' found');
/* Pair up means the same set, not the same order: the page lists the panels
 * in its own order and a check that compares the order reports a fault where
 * there is none. */
const tabNames = tabs.map(s => s.slice(10)).sort();
const panelNames = panels.map(s => s.slice(12)).sort();
ok('they pair up', tabNames.join() === panelNames.join(),
    tabNames.join(',') + ' vs ' + panelNames.join(','));
ok('only one panel is visible at a time', h.includes('#rail-panels > section{display:none}'));
ok('the strip is a tablist', h.includes('role="tablist"'));
ok('each tab carries a count', (h.match(/data-count="/g) || []).length === 6);

console.log('');
console.log('=== the drawer ===');
ok('the grid has a panel column', /grid-template-columns:1fr 4\d\dpx/.test(h));
ok('the panel is on the right', h.includes('border-left:1px solid var(--line)'));
ok('an open state exists', h.includes('#wrap.rail-open'));
ok('it slides on small screens', h.includes('transform:translateX(100%)'));
ok('escape is handled', j.includes("e.key === 'Escape'"));

console.log('');
console.log('=== the conversation is smaller ===');
{
    const before = /#log\{[^}]*padding:(\d+)px/.exec(h);
    ok('the log padding shrank', before && +before[1] <= 22, before ? before[1] + 'px' : 'unknown');
    const comp = /#composer\{[\s\S]*?padding:(\d+)px/.exec(h);
    ok('the composer shrank', comp && +comp[1] <= 12, comp ? comp[1] + 'px' : 'unknown');
}

console.log('');
console.log('=== the wiring ===');
ok('setTab exists', j.includes('function setTab('));
ok('setRail exists', j.includes('function setRail('));
ok('the grip is wired', j.includes("grip.addEventListener('click'"));
ok('the tabs are wired', j.includes("b.addEventListener('click', function () { setTab("));
ok('state is remembered', j.includes("localStorage.setItem(railKey"));
ok('layers report a count', j.includes("wtTabCounts('layers'"));
ok('memory reports a count', j.includes("wtTabCounts('memory'"));
ok('registry reports a count', j.includes("wtTabCounts('registry'"));

console.log('');
console.log('=== nothing was lost in the move ===');
ok('the layers container is still there', h.includes('id="layers"'));
ok('the memory container is still there', h.includes('id="memory"'));
ok('the registry container is still there', h.includes('id="registry"'));
ok('the samples container is still there', h.includes('id="samples"'));
ok('the composer is still there', h.includes('id="composer"'));
ok('the log is still there', h.includes('id="log"'));
ok('the peek panel is still there', h.includes('id="peek"'));
ok('the header is still there', h.includes('id="c-index"'));
ok('the client script is still loaded', h.includes('/whatisthis.js'));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.557Z  |  warped 2026-12-16T04:04:32.007Z (+00:00:17.234)  |  5.0x  |  saved 17.234s  |  real 00:00:08.617  |  modelled 00:00:25.851  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
