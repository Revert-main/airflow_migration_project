// Repoint every in-portal link to the four retired pages at the one merged
// /assistant/opencode panel. Exact quoted strings only: /botflow, /bot-vscode
// and /bot/api/* must not be touched. Each old surface keeps its own ?tab= so
// hub card counts and HEADINGS keys stay unique.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIRS = [path.join(ROOT, 'pages'), path.join(ROOT, 'chocolate_server')];
const MAP = [
  ["/opencode/chat", "/assistant/opencode?tab=chat"],
  ["/opencode/bot", "/assistant/opencode?tab=sessions"],
  ["/opencode_chat", "/assistant/opencode?tab=chat"],
  ["/opencode_bot", "/assistant/opencode?tab=sessions"],
  ["/opencode", "/assistant/opencode"],
  ["/bot", "/assistant/opencode?tab=memory"],
];

function walk(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '_backups' || ent.name === 'node_modules' || ent.name === 'opencode_parts') continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (ent.name.endsWith('.html') || ent.name.endsWith('.cjs')) out.push(p);
  }
}

let files = 0;
let hits = 0;
for (const dir of DIRS) {
  const list = [];
  walk(dir, list);
  for (const file of list) {
    let before;
    try { before = fs.readFileSync(file, 'utf8'); } catch (e) { continue; }
    if (before.length > 900000) continue; // mail.html: oversized generated file
    let after = before;
    for (const [from, to] of MAP) {
      for (const q of ["'", '"']) {
        const a = q + from + q;
        const b = q + to + q;
        after = after.split(a).join(b);
      }
    }
    if (after !== before) {
      const n = (after.match(/assistant\/opencode/g) || []).length -
        (before.match(/assistant\/opencode/g) || []).length;
      fs.writeFileSync(file, after, 'utf8');
      files++;
      hits += n;
      console.log(path.relative(ROOT, file), '+' + n);
    }
  }
}
console.log('updated', files, 'files,', hits, 'links');

// time: real 2026-12-26T13:03:20.360Z  |  warped 2026-12-26T13:03:21.364Z (+00:00:00.825)  |  5.0x  |  saved 0.825s  |  real 00:00:00.412  |  modelled 00:00:01.237  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
