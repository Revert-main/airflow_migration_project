/* Generates pages/airflow-ui-theme.css from the live Chakra token set.
   Reads every --chakra-colors-* variable from the running Airflow UI and
   rewrites the surface / text / status tokens into the SARA dark theme. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'pages', 'airflow-ui-theme.css');

function oklchParts(v) {
  const m = /^oklch\(\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)(?:\s*\/\s*([\d.%]+))?\s*\)$/i.exec(String(v).trim());
  if (!m) return null;
  let L = parseFloat(m[1]), C = parseFloat(m[2]), H = parseFloat(m[3]);
  let a = m[4] === undefined ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
  if (L > 1.001) L = L / 100; /* some values are written in percent */
  return { L, C, H, a };
}
function fmt(o) {
  const L = Math.max(0, Math.min(1, o.L));
  return 'oklch(' + L.toFixed(4) + ' ' + o.C.toFixed(4) + ' ' + o.H.toFixed(3) + (o.a < 1 ? ' / ' + o.a.toFixed(3) : '') + ')';
}
/* light surface -> dark surface, same hue, much lower lightness */
function toDarkSurface(v) {
  const p = oklchParts(v);
  if (!p) return null;
  const L = Math.max(0.13, Math.min(0.26, 0.13 + (p.L - 0.90) * 0.9));
  return fmt({ L: L, C: Math.min(p.C, 0.055), H: p.H, a: p.a });
}
/* dark text -> bright text, same hue */
function toBrightText(v) {
  const p = oklchParts(v);
  if (!p) return null;
  const L = Math.max(0.74, Math.min(0.93, 0.74 + (0.60 - p.L) * 0.35));
  return fmt({ L: L, C: Math.min(p.C, 0.10), H: p.H, a: p.a });
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1/airflow-ui/', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  const vars = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    const out = {};
    for (const n of s) if (n.startsWith('--chakra-colors-')) out[n] = s.getPropertyValue(n).trim();
    return out;
  });
  await browser.close();

  const semantic = {
    '--chakra-colors-bg': '#07090f',
    '--chakra-colors-bg-panel': '#0d1220',
    '--chakra-colors-bg-subtle': '#0a0e18',
    '--chakra-colors-bg-muted': '#121a2a',
    '--chakra-colors-bg-emphasized': '#172033',
    '--chakra-colors-bg-inverted': '#e8edf7',
    '--chakra-colors-bg-error': '#2a1016',
    '--chakra-colors-bg-success': '#0b241c',
    '--chakra-colors-bg-warning': '#2a210b',
    '--chakra-colors-bg-info': '#0d1c30',
    '--chakra-colors-fg': '#e6ecf7',
    '--chakra-colors-fg-muted': '#9aa8bf',
    '--chakra-colors-fg-subtle': '#66738a',
    '--chakra-colors-fg-inverted': '#07090f',
    '--chakra-colors-fg-error': '#ff8f9c',
    '--chakra-colors-fg-success': '#5fd8b8',
    '--chakra-colors-fg-warning': '#ffd166',
    '--chakra-colors-fg-info': '#79b8ff',
    '--chakra-colors-border': 'rgba(126,160,210,.20)',
    '--chakra-colors-border-muted': 'rgba(126,160,210,.14)',
    '--chakra-colors-border-subtle': 'rgba(126,160,210,.08)',
    '--chakra-colors-border-emphasized': 'rgba(126,160,210,.34)',
    '--chakra-colors-border-error': '#ff6b7a',
    '--chakra-colors-border-success': '#3ddc97',
    '--chakra-colors-border-warning': '#ffd166',
    '--chakra-colors-border-info': '#79b8ff',
    '--chakra-colors-brand-fg': '#3ec9e2',
    '--chakra-colors-brand-muted': 'rgba(62,201,226,.16)',
    '--chakra-colors-brand-subtle': 'rgba(62,201,226,.08)',
    '--chakra-colors-color-palette-fg': '#3ec9e2',
    '--chakra-colors-color-palette-muted': 'rgba(62,201,226,.16)',
    '--chakra-colors-color-palette-subtle': 'rgba(62,201,226,.08)',
    '--chakra-colors-color-palette-border': 'rgba(62,201,226,.35)'
  };

  const lines = [];
  Object.keys(semantic).forEach(k => { if (vars[k] !== undefined) lines.push('  ' + k + ': ' + semantic[k] + ';'); });

  Object.keys(vars).sort().forEach(k => {
    if (semantic[k] !== undefined) return;
    const n = k.replace('--chakra-colors-', '');
    if (/-subtle$|-muted$/.test(n)) {
      const v = toDarkSurface(vars[k]);
      if (v) lines.push('  ' + k + ': ' + v + ';');
    } else if (/-fg$/.test(n)) {
      const v = toBrightText(vars[k]);
      if (v) lines.push('  ' + k + ': ' + v + ';');
    } else if (/-border$/.test(n)) {
      const p = oklchParts(vars[k]);
      if (p && p.L > 0.78) lines.push('  ' + k + ': ' + fmt({ L: Math.min(p.L, 0.62), C: p.C, H: p.H, a: p.a }) + ';');
    }
  });

  const css = `/* ============================================================
   SARA theme for the embedded Airflow UI  (generated 2026-09-27)
   injected by server.cjs into every /airflow-ui HTML response
   source: data/gen_afui_theme.js  (reads the live Chakra tokens)
   ============================================================ */

:root,html,html.light,html.dark{
  color-scheme:dark;
${lines.join('\n')}
}

/* ---- aurora backdrop ---- */
html,body,#root,#root>div{
  background-color:#07090f !important;
  background-image:
    radial-gradient(1000px 700px at 4% -12%, rgba(62,201,226,.20), transparent 62%),
    radial-gradient(900px 620px at 96% -6%, rgba(124,140,255,.18), transparent 60%),
    linear-gradient(180deg,#07090f 0%,#080c15 60%,#060910 100%) !important;
  background-attachment:fixed !important;
}
body{color:#e6ecf7}

/* ============================================================
   the left rail (chakra-stack css-zw805s) - modern glass tool bar
   structural selector first, build hash as the fallback
   ============================================================ */
#root>div>div:first-of-type,
.css-zw805s{
  width:76px !important;
  background:
    linear-gradient(180deg, rgba(16,23,38,.92), rgba(8,12,22,.96)) !important;
  background-image:
    radial-gradient(120px 240px at 50% 0%, rgba(62,201,226,.16), transparent 70%),
    linear-gradient(180deg, rgba(16,23,38,.92), rgba(8,12,22,.96)) !important;
  border-right:1px solid rgba(126,160,210,.20) !important;
  box-shadow:14px 0 40px rgba(0,0,0,.45), inset -1px 0 0 rgba(62,201,226,.10);
  backdrop-filter:blur(16px);
  -webkit-backdrop-filter:blur(16px);
  padding-top:8px !important;
  padding-bottom:8px !important;
}
#root>div>div:first-of-type>div,
.css-zw805s>div{
  gap:6px !important;
}

/* icon buttons inside the rail */
#root>div>div:first-of-type a,
#root>div>div:first-of-type button,
.css-zw805s a,
.css-zw805s button{
  width:52px !important;
  height:52px !important;
  min-width:52px !important;
  border-radius:14px !important;
  color:#9aa8bf !important;
  background:rgba(255,255,255,.03) !important;
  border:1px solid rgba(126,160,210,.14) !important;
  transition:transform .16s ease, box-shadow .16s ease, background .16s ease, color .16s ease, border-color .16s ease;
}
#root>div>div:first-of-type a:hover,
#root>div>div:first-of-type button:hover,
.css-zw805s a:hover,
.css-zw805s button:hover{
  color:#eaf7fb !important;
  background:rgba(62,201,226,.14) !important;
  border-color:rgba(62,201,226,.45) !important;
  transform:translateY(-2px);
  box-shadow:0 8px 20px rgba(0,0,0,.4), 0 0 0 1px rgba(62,201,226,.25);
}
#root>div>div:first-of-type a[aria-current="page"],
#root>div>div:first-of-type button[data-state="open"],
.css-zw805s a[aria-current="page"],
.css-zw805s button[data-state="open"]{
  color:#04141a !important;
  background:linear-gradient(150deg, #5fe0f2, #3ec9e2 55%, #4ec9b0) !important;
  border-color:transparent !important;
  box-shadow:0 8px 22px rgba(62,201,226,.35);
}
/* brand cap above the rail - the portal infinity mark instead of the stock logo */
#root>div>div:first-of-type a:first-child,
.css-zw805s a:first-child{
  background-image:url("/infinity.svg"), linear-gradient(150deg, rgba(62,201,226,.22), rgba(78,201,176,.12)) !important;
  background-repeat:no-repeat, no-repeat !important;
  background-position:center, center !important;
  background-size:66%, cover !important;
  background-color:rgba(8,13,22,.7) !important;
  border-color:rgba(62,201,226,.35) !important;
  margin-bottom:6px;
}
#root>div>div:first-of-type a:first-child>*,
.css-zw805s a:first-child>*{visibility:hidden !important}
#root>div>div:first-of-type a:first-child:hover,
.css-zw805s a:first-child:hover{
  background-image:url("/infinity.svg"), linear-gradient(150deg, rgba(62,201,226,.34), rgba(78,201,176,.22)) !important;
  transform:translateY(-2px);
  box-shadow:0 8px 20px rgba(0,0,0,.4), 0 0 0 1px rgba(62,201,226,.35);
}

/* keep the main column aligned with the wider rail */
#root>div>div:nth-of-type(2){padding-left:12px}

/* ---- surfaces inside the app ---- */
[class*="chakra-stack"],
[class*="chakra-card"],
[class*="chakra-table"],
[class*="chakra-input"],
[class*="chakra-button"]{font-family:inherit}

input,select,textarea{
  background:rgba(9,13,22,.92) !important;
  color:#e6ecf7 !important;
  border-color:rgba(126,160,210,.24) !important;
}
input::placeholder{color:#6b778e !important}

/* ---- monaco code editors (asset extra, config viewers) ---- */
.monaco-editor,
.monaco-editor .monaco-editor-background,
.monaco-editor .margin,
.monaco-editor .overflow-guard,
.monaco-editor .scroll-decoration,
.monaco-editor .lines-content{background:#0b1019 !important}
.monaco-editor .view-lines{color:#d7e0ee !important}
.monaco-editor .inputarea{background:transparent !important;color:#d7e0ee !important;caret-color:#3ec9e2 !important}
.monaco-editor .cursor{background:#3ec9e2 !important}
.monaco-editor .selection{background:rgba(62,201,226,.28) !important}
.monaco-editor .current-line{background:rgba(62,201,226,.06) !important}
.monaco-editor .slider{background:rgba(126,160,210,.32) !important;border-radius:6px}
.monaco-editor .slider.active,.monaco-editor .slider:hover{background:rgba(62,201,226,.55) !important}
.monaco-editor .sticky-widget-lines,
.monaco-editor .sticky-widget-line-numbers,
.monaco-editor .sticky-widget-lines-scrollable{background:#0b1019 !important}

::-webkit-scrollbar{width:11px;height:11px}
::-webkit-scrollbar-track{background:#080c14}
::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#1e2b41,#16223a);border:2px solid #080c14;border-radius:8px}
::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,#2a3d5c,#1e2f4c)}
::selection{background:rgba(62,201,226,.32);color:#fff}
`;

  fs.writeFileSync(OUT, css, 'utf8');
  console.log('TOKENS ' + Object.keys(vars).length);
  console.log('RULES  ' + lines.length);
  console.log('WROTE  ' + OUT + ' (' + Buffer.byteLength(css, 'utf8') + ' bytes)');
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });

// time: real 2026-11-25T08:34:05.500Z  |  warped 2026-11-25T08:34:49.285Z (+00:00:02.504)  |  5.0x  |  saved 2.504s  |  real 00:00:01.252  |  modelled 00:00:03.756  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
