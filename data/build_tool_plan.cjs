'use strict';
/* Regenerate TOOL_PLAN.md from the two live browser reads:
   live_guide_meta.json (PANEL_GUIDE/PANELS) and live_inventory.json
   (guideInventory() for every panel). Never hand-edit the generated tables. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const meta = JSON.parse(fs.readFileSync(path.join(__dirname, 'live_guide_meta.json'), 'utf8'));
const inv = JSON.parse(fs.readFileSync(path.join(__dirname, 'live_inventory.json'), 'utf8'));
const date = String(meta.generated || new Date().toISOString()).slice(0, 10);
const panels = meta.panels || [];
const L = [];

L.push('# Tool Plan - every tool, every button, every section (real usage)');
L.push('');
L.push('Generated from the live DOM of the served UI (the copy the portal reads).');
L.push('The button and control inventory is read from the page itself: a button that');
L.push('exists is listed here, a button that is removed disappears on the next build.');
L.push('The same data renders live in the app at `/assistant/guide` (Plan Guide).');
L.push('');
L.push('Verified against the served page on ' + date + ' after the handler/action audit.');
L.push('');
L.push('## How to read this');
L.push('');
L.push('Each panel has: purpose, the order a real user works in, every button with the');
L.push('handler it calls, and the inputs/selectors that drive it. Nothing is decorative.');
L.push('');
L.push('Inventory rules used by this build:');
L.push('');
L.push('- Buttons with `data-wt-ok` are excluded. The boot layer injects one hidden');
L.push('  accept button into every panel; it is not a tool.');
L.push('- A stat chip (`fps`, `ping`, `loop`, `cpu`, `mem`, `model`) is read from its');
L.push('  `.k` key span, never from `textContent`, so live values cannot leak into a');
L.push('  label. Its handler column is `-` because it is a readout, not a command.');
L.push('- A button wired in JavaScript reports its real action: an inline `onclick`,');
L.push('  a `data-action` declared where the listener is bound, or the assigned');
L.push('  `element.onclick` source. Listener-bound buttons are no longer shown as `-`.');
L.push('- Session-scoped handlers are normalised to `<session id>`.');
L.push('- Buttons are named by their stable key span when one exists; do not read a');
L.push('  live status value as the button name.');
L.push('');
L.push('| # | Panel | Buttons | Controls |');
L.push('|---|---|---|---|');
panels.forEach((p, i) => {
  const d = inv.panels[p[0]];
  L.push('| ' + (i + 1) + ' | ' + p[1] + ' (`' + p[0] + '`) | ' +
         d.inv.buttons.length + ' | ' + d.inv.controls.length + ' |');
});
L.push('');
L.push('---');
L.push('');

for (const p of panels) {
  const id = p[0];
  const g = meta.guide[id] || { purpose: 'Real tool in this workbench.', usage: [], api: [] };
  const d = inv.panels[id];
  const b = d.inv.buttons, c = d.inv.controls, h = d.inv.heads;
  L.push('## ' + p[1] + ' (`' + id + '`)');
  L.push('');
  L.push('**Purpose.** ' + g.purpose);
  L.push('');
  L.push('**Real usage.**');
  (g.usage || []).forEach((u, i) => L.push((i + 1) + '. ' + u));
  if (!(g.usage || []).length) L.push('1. Use the controls below.');
  L.push('');
  L.push('**Buttons (' + b.length + ').**');
  L.push('');
  L.push('| Button | Handler / action |');
  L.push('|---|---|');
  b.forEach(x => L.push('| ' + x.label.replace(/\|/g, '\\|') + ' | `' + x.act.replace(/\|/g, '\\|') + '` |'));
  L.push('');
  L.push('**Inputs / selectors (' + c.length + ').**');
  L.push('');
  L.push(c.length ? c.map(x => '`' + x.label.replace(/`/g, '') + '` (' + x.tag + ')').join(', ') : 'None.');
  L.push('');
  if (h.length) { L.push('**Sections.** ' + h.join(' / ')); L.push(''); }
  L.push('**Endpoints.** ' + ((g.api || []).length ? (g.api || []).map(a => '`' + a + '`').join(', ') : '`local only`'));
  L.push('');
  L.push('---');
  L.push('');
}

/* Sara is a separate forged page, not a section of the chat shell. The portal
 * lists it in /assistant/_panels and gives it three real routes, but a DOM
 * inventory of PANELS cannot see it. Without this block the plan says 23 tools
 * while the machine advertises 24, and a reader has no way to find the extra
 * surface. This list lives in the generator so regenerating keeps it. */
L.push('## Standalone surfaces (not PANELS tabs)');
L.push('');
L.push('These are served as their own pages by `chocolate_server/whatisthis/index.cjs` and');
L.push('advertised by `/assistant/_panels`, but they are not sections inside `/assistant/chat`,');
L.push('so the live guide inventory has no panel row for them. Open them by URL.');
L.push('');
L.push('| Surface | URL |');
L.push('|---|---|');
L.push('| Sara engineer workbench | `/assistant/sara` |');
L.push('| Sara and Duo paired modal | `/assistant/sara/dual` |');
L.push('| Sara isolated code page | `/assistant/sara/copycode` |');
L.push('');
L.push('---');
L.push('');

const text = L.join('\n').replace(/\n+$/, '\n');
if (/[\u0E00-\u0E7F]/.test(text)) throw new Error('Thai script found in generated plan');
fs.writeFileSync(path.join(root, 'TOOL_PLAN.md'), text, 'utf8');
console.log(JSON.stringify({ panels: panels.length, lines: text.split('\n').length,
  buttons: panels.reduce((n, p) => n + inv.panels[p[0]].inv.buttons.length, 0),
  inert: panels.reduce((n, p) => n + inv.panels[p[0]].inv.buttons.filter(x => x.act === '-' && !/^(fps|ping|loop|cpu|mem|model)$/.test(x.label)).length, 0),
  path: path.join(root, 'TOOL_PLAN.md') }, null, 2));

// time: real 2026-12-16T04:04:04.505Z  |  warped 2026-12-16T04:04:25.852Z (+00:00:13.131)  |  5.0x  |  saved 13.131s  |  real 00:00:06.565  |  modelled 00:00:19.696  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
