const fs = require('fs');
const path = require('path');
const P = 'F:/Users/User/airflow_migration_project/pages';
const files = fs.readdirSync(P).filter(f => f.endsWith('.html')).sort();
const guard = path.join(P, 'font-guard.css');
const guardCss = fs.existsSync(guard) ? fs.readFileSync(guard, 'utf8') : '';

const GENERIC = new Set(['inherit', 'initial', 'unset', 'revert', 'sans-serif', 'serif', 'monospace',
  'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'cursive', 'fantasy',
  'emotion', 'emoji', 'math', 'fangsong', '-apple-system', 'blinkmacsystemfont', 'segoe ui',
  'segoe ui emoji', 'seguiemj', 'tahoma', 'consolas', 'arial', 'helvetica', 'georgia', 'impact']);

const missingFont = [];   // ไม่มี font-family ที่เรนเดอร์ไทยได้เลย
const noGuard = [];       // ไม่ได้ link font-guard.css
const hasFontFace = [];   // ฝัง webfont ในตัว (ต้องมีไฟล์จริง)
const remoteDep = [];

files.forEach(f => {
  const h = fs.readFileSync(path.join(P, f), 'utf8');
  const css = [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n');
  const linked = /font-guard\.css/.test(h);
  if (!linked) noGuard.push(f);

  const all = css + '\n' + (linked ? guardCss : '');
  const hasTh = /leelawadee|noto sans thai|sarabun|tahoma|sans-serif|system-ui|-apple-system/i.test(all);
  const bodyText = h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const thai = /[\u0E00-\u0E7F]/.test(bodyText);
  if (thai && !hasTh) missingFont.push(f);

  if (/@font-face/i.test(css)) hasFontFace.push(f);

  const urls = [...css.matchAll(/url\((["']?)([^"')]+)\1\)/gi)].map(m => m[2]);
  urls.forEach(u => {
    if (/fonts\.googleapis|fonts\.gstatic|use\.typekit/i.test(u)) remoteDep.push(f + ' -> ' + u);
    if (/\.(woff2?|ttf|otf|eot)$/i.test(u) && !/^https?:|^data:/i.test(u)) {
      const p = u.startsWith('/') ? path.join('F:/Users/User/airflow_migration_project', u.slice(1)) : path.join(P, u);
      if (!fs.existsSync(p)) remoteDep.push(f + ' MISSING FONT FILE ' + u);
    }
  });
});

console.log('pages=' + files.length);
console.log('linked font-guard.css : ' + (files.length - noGuard.length) + '/' + files.length);
if (noGuard.length) console.log('   not linked: ' + noGuard.join(' '));
console.log('thai text w/o fallback: ' + missingFont.length + (missingFont.length ? ' -> ' + missingFont.join(' ') : ''));
console.log('@font-face in page   : ' + hasFontFace.length + (hasFontFace.length ? ' -> ' + hasFontFace.join(' ') : ''));
console.log('remote/missing fonts : ' + remoteDep.length);
remoteDep.forEach(r => console.log('   ' + r));
console.log('\nFONT_AUDIT ' + (noGuard.length === 0 && missingFont.length === 0 && remoteDep.length === 0 ? 'CLEAN' : 'issues=' + (noGuard.length + missingFont.length + remoteDep.length)));

// time: real 2026-12-16T04:04:04.470Z  |  warped 2026-12-16T04:04:25.747Z (+00:00:13.061)  |  5.0x  |  saved 13.061s  |  real 00:00:06.530  |  modelled 00:00:19.591  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
