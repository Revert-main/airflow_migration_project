const fs = require('fs');
const path = require('path');
const P = 'F:/Users/User/airflow_migration_project/pages';

const H = {
  'kit tools bar': 26,
  'kit dropdown': 30,
  '#saraDock': 160,
  '#saraClock': 38,
  '#saraCar': 30,
  '#saraBanner': 28,
  '#saraModal': 0,
  '#helpBotRoot': 44
};

const DEFS = [
  ['kit tools bar', 'sara-kit.js', /position:fixed;top:6px;right:8px;z-index:9000/],
  ['kit dropdown', 'sara-kit.js', /position:fixed;top:44px;right:8px;z-index:9001/],
  ['#saraDock', 'sara-kit.js', /position:fixed;right:14px;bottom:14px;z-index:9991/],
  ['#saraClock', 'sara-kit.js', /position:fixed;left:14px;bottom:14px;z-index:9991/],
  ['#saraCar', 'sara-kit.js', /position:fixed;left:50%;top:18px/],
  ['#saraBanner', 'sara-kit.js', /position:fixed;left:50%;top:58px/],
  ['#saraModal', 'sara-kit.js', /position:fixed;inset:0;z-index:9999/],
  ['#helpBotRoot', 'helpbot.js', /#helpBotRoot\{position:fixed;left:14px;bottom:72px/]
];

const ATTACHED = [['kit tools bar', 'kit dropdown']];

const tools = DEFS.map(([name, file, re]) => {
  const src = fs.readFileSync(path.join(P, file), 'utf8');
  const m = src.match(re);
  if (!m) return { name, rect: null, h: H[name] || 0 };
  const s = m[0];
  const g = k => {
    const r = s.match(new RegExp(k + '\\s*:\\s*(-?[\\d.]+)(?:px|rem|%)?'));
    return r ? Number(r[1]) : null;
  };
  const top = g('top'), bottom = g('bottom'), left = g('left'), right = g('right');
  const h = H[name] || 0;
  const vw = 1280, vh = 800;
  let x1, x2, y1, y2;
  if (right !== null) { x2 = vw - right; x1 = x2 - 60; }
  else if (left !== null) { x1 = left; x2 = left + (left >= 50 ? 420 : 60); }
  else { x1 = 0; x2 = vw; }
  if (top !== null) { y1 = top; y2 = top + h; }
  else if (bottom !== null) { y2 = vh - bottom; y1 = y2 - h; }
  else { y1 = 0; y2 = vh; }
  return { name, rect: { x1, x2, y1, y2 }, h };
});

console.log('floating tool boxes (1280x800 viewport):\n');
tools.forEach(t => {
  const r = t.rect;
  if (!r) { console.log('  ' + t.name.padEnd(15) + ' <== pattern not found'); return; }
  console.log('  ' + t.name.padEnd(15) + ' x ' + Math.round(r.x1) + '-' + Math.round(r.x2) +
    '   y ' + Math.round(r.y1) + '-' + Math.round(r.y2));
});

const attached = (a, b) => ATTACHED.some(p =>
  (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));

let clash = 0;
for (let i = 0; i < tools.length; i++) {
  for (let j = i + 1; j < tools.length; j++) {
    const A = tools[i], B = tools[j];
    if (!A.rect || !B.rect) continue;
    if (attached(A.name, B.name)) { console.log('  ok (attached pair) ' + A.name + ' + ' + B.name); continue; }
    if (A.name === '#saraModal' || B.name === '#saraModal') continue;
    const ox = Math.min(A.rect.x2, B.rect.x2) - Math.max(A.rect.x1, B.rect.x1);
    const oy = Math.min(A.rect.y2, B.rect.y2) - Math.max(A.rect.y1, B.rect.y1);
    if (ox > 0 && oy > 0) {
      clash++;
      console.log('  CLASH ' + A.name + ' <-> ' + B.name +
        '  overlap ' + Math.round(ox) + 'x' + Math.round(oy) + 'px');
    }
  }
}
console.log('\nunintended tool-vs-tool overlaps: ' + clash);
console.log(clash === 0 ? 'TOOL_STACK_CLEAN' : 'TOOL_STACK_ISSUES ' + clash);

// time: real 2026-12-16T04:04:04.490Z  |  warped 2026-12-16T04:04:25.806Z (+00:00:13.100)  |  5.0x  |  saved 13.100s  |  real 00:00:06.550  |  modelled 00:00:19.650  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
