/* Generates pages/airflow-ui-theme.css from the live Chakra token set.
   Reads every --chakra-colors-* variable from the running Airflow UI and
   rewrites the surface / text / status tokens into the SARA dark theme. */
/* Playwright was the original reader, but it is not installed on this box
   (measured 2026-12-11: MODULE_NOT_FOUND in project, chocolate_server and
   global npm; also missing from the Windows .venv). Keep it when present,
   otherwise drive the installed Edge/Chrome over raw CDP (Node >= 22 has a
   global WebSocket client, so no new dependency is needed). */
let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) { chromium = null; }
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

/* Union extraction. The Sept-2026 version enumerated getComputedStyle alone;
   measured 2026-12-11 against Airflow 3.4.0 that enumeration returns ONLY the
   portal theme's own 159 tokens (self-read) on the relay page and nothing on
   the direct page before mount settles. Chakra v3 defines its tokens in
   generated stylesheets (adoptedStyleSheets / style elements), so scan those
   for names, then resolve each name through getComputedStyle (which resolves
   var() aliases to the final oklch value the transforms below parse). */
const VARS_EXPR = `(()=>{
  const found={};
  const scan=(txt)=>{ if(!txt) return; const re=/--chakra-colors-[a-z0-9-]+\\s*:\\s*([^;]+);/g; let m; while((m=re.exec(txt))){ found[m[0].split(':')[0].trim()]=m[1].trim(); } };
  const walk=(rules)=>{ try{ for(const r of rules){ if(r.cssText) scan(r.cssText); if(r.cssRules) walk(r.cssRules); } }catch(e){} };
  (document.adoptedStyleSheets||[]).forEach(s=>walk(s.cssRules||[]));
  for(const s of document.styleSheets){ try{ walk(s.cssRules||[]); }catch(e){} }
  document.querySelectorAll('style').forEach(st=>scan(st.textContent));
  const cs=getComputedStyle(document.documentElement);
  const out={};
  for(const n of cs) if(n.startsWith('--chakra-colors-')) out[n]=cs.getPropertyValue(n).trim();
  for(const n of Object.keys(found)){
    const c=cs.getPropertyValue(n).trim();
    out[n]=(c && !/^var\\(/.test(c)) ? c : found[n];
  }
  return out;
})()`;
const RAIL_EXPR = `(()=>{const r=document.querySelector('#root>div>div:first-of-type');return r?String(r.className):'';})()`;

async function varsViaPlaywright() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  /* Direct :8091, not the portal relay: the relay injects this very theme
     file, so reading computed vars there feeds the generator its own output
     (measured 2026-12-11). */
  await page.goto('http://127.0.0.1:8091/', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  const vars = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    const out = {};
    for (const n of s) if (n.startsWith('--chakra-colors-')) out[n] = s.getPropertyValue(n).trim();
    return out;
  });
  const rail = await page.evaluate(() => {
    const r = document.querySelector('#root>div>div:first-of-type');
    return r ? String(r.className) : '';
  });
  await browser.close();
  console.log('RAILCLASS ' + rail);
  return vars;
}

async function varsViaCDP() {
  const { spawn } = require('child_process');
  /* Chrome first: measured 2026-12-11, Edge headless intermittently lands on
     chrome-error://chromewebdata/ with a fresh profile while Chrome mounts the
     UI reliably. Each browser gets its own profile dir (sharing one corrupts it). */
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  const exe = candidates.find(p => fs.existsSync(p));
  if (!exe) throw new Error('CDP fallback: no Edge/Chrome executable found');
  const port = 9333;
  const profile = path.join(__dirname, '.browser-afui-profile-' + (exe.toLowerCase().includes('chrome') ? 'chrome' : 'edge'));
  const child = spawn(exe, [
    '--headless=new', '--disable-gpu',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    '--window-size=1400,900',
    'about:blank'
  ], { stdio: 'ignore' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    const deadline = Date.now() + 120000; /* warped and real clocks both run in this process */
    let pageWs = null;
    while (Date.now() < deadline && !pageWs) {
      try {
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        const pg = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (pg) pageWs = pg.webSocketDebuggerUrl;
      } catch (e) { /* devtools endpoint not up yet */ }
      if (!pageWs) await sleep(1000);
    }
    if (!pageWs) throw new Error('CDP fallback: no page target appeared');
    const ws = new WebSocket(pageWs);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let seq = 0;
    const pending = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params) => new Promise(res => {
      const id = ++seq; pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });
    await send('Runtime.enable', {});
    await send('Page.enable', {});
    /* Navigate via CDP, not the launch-arg URL: measured 2026-12-11, the
       launch-arg tab sat at readyState=complete with an empty #root for 50s+
       (React/Chakra never mounted), while Page.navigate mounts within ~20s
       with zero console errors. Direct :8091, not the portal relay: the
       relay injects this very theme file, so reading vars there feeds the
       generator its own output (159 tokens in = 159 out, measured). */
    await send('Page.navigate', { url: 'http://127.0.0.1:8091/' });
    let vars = {};
    /* Iteration-counted, not clock-counted: under timewarp both Date.now and
       setTimeout are warped 5x, so a wall-clock deadline expires in a fifth
       of the real time the browser needs to mount. */
    for (let i = 0; i < 120; i++) {
      const r = await send('Runtime.evaluate', { expression: VARS_EXPR, returnByValue: true });
      const v = r.result && r.result.result && r.result.result.value;
      if (v && Object.keys(v).length > Object.keys(vars).length) vars = v;
      if (Object.keys(vars).length >= 50) break;
      await sleep(2000);
    }
    const rr = await send('Runtime.evaluate', { expression: RAIL_EXPR, returnByValue: true });
    console.log('RAILCLASS ' + (rr.result && rr.result.result ? rr.result.result.value : ''));
    ws.close();
    return vars;
  } finally {
    child.kill();
  }
}

(async () => {
  console.log('SOURCE ' + (chromium ? 'playwright' : 'cdp-edge'));
  const vars = chromium ? await varsViaPlaywright() : await varsViaCDP();
  if (!vars || !Object.keys(vars).length) throw new Error('no --chakra-colors-* variables read from the live UI');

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
   SARA theme for the embedded Airflow UI  (generated ${new Date().toISOString().slice(0, 10)})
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

/* Enhanced Airflow UI upgrades (hand-added after the first generation;
   kept in the template so a regeneration cannot silently drop them -
   measured 2026-12-11: the 2026-12-11 regeneration lost exactly these
   50 lines because they lived only in the output file) */
[data-testid="header"] {
  background: linear-gradient(90deg, rgba(13,18,32,0.98) 0%, rgba(7,9,15,0.98) 100%) !important;
  border-bottom: 1px solid rgba(62,201,226,0.25) !important;
  box-shadow: 0 4px 20px rgba(0,0,0,0.4) !important;
}

.chakra-button[data-variant="solid"] {
  background: linear-gradient(135deg, #3ec9e2 0%, #2bb3cc 100%) !important;
  color: #07090f !important;
  font-weight: 600 !important;
  transition: all 0.2s ease !important;
}

.chakra-button[data-variant="solid"]:hover {
  background: linear-gradient(135deg, #4fd4ed 0%, #3ec9e2 100%) !important;
  box-shadow: 0 0 12px rgba(62,201,226,0.4) !important;
  transform: translateY(-1px) !important;
}

.chakra-badge[data-status="success"] {
  background: rgba(61,220,151,0.15) !important;
  color: #3ddc97 !important;
  border: 1px solid rgba(61,220,151,0.4) !important;
}

.chakra-badge[data-status="failed"] {
  background: rgba(255,107,122,0.15) !important;
  color: #ff6b7a !important;
  border: 1px solid rgba(255,107,122,0.4) !important;
}

.chakra-badge[data-status="running"] {
  background: rgba(121,184,255,0.15) !important;
  color: #79b8ff !important;
  border: 1px solid rgba(121,184,255,0.4) !important;
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.7; }
}

#saraAirflowTools {
  backdrop-filter: blur(12px) saturate(180%) !important;
  background: linear-gradient(135deg, rgba(18,21,28,0.96) 0%, rgba(13,18,32,0.96) 100%) !important;
  border: 1px solid rgba(62,201,226,0.3) !important;
  box-shadow: 0 8px 32px rgba(0,0,0,0.5), 0 0 20px rgba(62,201,226,0.1) !important;
}
`;

  fs.writeFileSync(OUT, css, 'utf8');
  console.log('TOKENS ' + Object.keys(vars).length);
  console.log('RULES  ' + lines.length);
  console.log('WROTE  ' + OUT + ' (' + Buffer.byteLength(css, 'utf8') + ' bytes)');
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });

// time: real 2026-12-16T04:04:05.925Z  |  warped 2026-12-16T04:04:30.112Z (+00:00:15.971)  |  5.0x  |  saved 15.971s  |  real 00:00:07.985  |  modelled 00:00:23.956  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
