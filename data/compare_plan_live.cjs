'use strict';
/* Compare the committed plan against the live guideInventory output. */
const fs = require('fs');
const path = require('path');
const docPath = path.join(__dirname, '..', 'TOOL_PLAN.md');
const invPath = path.join(__dirname, 'live_inventory.json');
const doc = fs.readFileSync(docPath, 'utf8');
const live = JSON.parse(fs.readFileSync(invPath, 'utf8'));

const sections = {};
const re = /^## ([^\n(]+)\(`([^`]+)`\)\s*$/gm;
let m;
const marks = [];
while ((m = re.exec(doc))) marks.push({ label: m[1].trim(), id: m[2], at: m.index, end: re.lastIndex });
for (let i = 0; i < marks.length; i++) {
  const chunk = doc.slice(marks[i].end, i + 1 < marks.length ? marks[i + 1].at : doc.length);
  const btnHead = chunk.match(/\*\*Buttons \((\d+)\)\.\*\*/);
  const rows = [];
  const rowRe = /^\| (.*?) \| `?(.*?)`? \|$/gm;
  let r;
  const table = chunk.split('**Inputs / selectors')[0];
  while ((r = rowRe.exec(table))) {
    if (r[1] === 'Button' || /^-+$/.test(r[1])) continue;
    rows.push({ label: r[1], act: r[2] });
  }
  sections[marks[i].id] = { label: marks[i].label, declared: btnHead ? Number(btnHead[1]) : null, rows };
}

const problems = [];
const ids = Object.keys(live.panels);
for (const id of ids) {
  const actual = live.panels[id].inv.buttons.map(b => ({ label: b.label, act: b.act }));
  const claimed = sections[id] ? sections[id].rows : [];
  const n = Math.max(actual.length, claimed.length);
  for (let i = 0; i < n; i++) {
    const a = actual[i], c = claimed[i];
    if (!a) { problems.push({ id, kind: 'doc-only', label: c.label, act: c.act }); continue; }
    if (!c) { problems.push({ id, kind: 'live-only', label: a.label, act: a.act }); continue; }
    if (a.label !== c.label) problems.push({ id, kind: 'label', at: i, doc: c.label, live: a.label });
    if (a.act !== c.act) problems.push({ id, kind: 'action', at: i, label: a.label, doc: c.act, live: a.act });
  }
  if (sections[id] && sections[id].declared !== actual.length)
    problems.push({ id, kind: 'count', doc: sections[id].declared, live: actual.length });
}

const inert = [];
for (const id of ids) {
  for (const b of live.panels[id].inv.buttons) {
    if (b.act === '-' && !/^(fps|ping|loop|cpu|mem|model)$/.test(b.label))
      inert.push({ id, label: b.label });
  }
}

console.log(JSON.stringify({
  docSections: Object.keys(sections).length,
  livePanels: ids.length,
  problems: problems.length,
  problemSample: problems.slice(0, 60),
  inertNonReadout: inert.length,
  inertSample: inert.slice(0, 60),
  generated: live.generated
}, null, 2));

// time: real 2026-12-16T04:04:05.181Z  |  warped 2026-12-16T04:04:27.879Z (+00:00:14.482)  |  5.0x  |  saved 14.482s  |  real 00:00:07.241  |  modelled 00:00:21.723  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
