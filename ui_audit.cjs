'use strict';
/* UI audit: open every page the two front doors serve, collect console errors,
 * uncaught exceptions and failed requests, and report them per page. */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) {
  ({ chromium } = require('F:/Users/User/AppData/Roaming/npm/node_modules/@playwright/mcp/node_modules/playwright'));
}

const MINT = 'http://192.168.108.128:8080';
/* The Windows portal moved from the 192.168.1.10 literal after DHCP changed
   the Wi-Fi host. Read it from the default route at audit time; fall back to
   loopback when the measurement fails so a missing NIC cannot break the run. */
const lanIp = require('./data/lan_ip.cjs');
const PORTAL = lanIp.url(80) || 'http://127.0.0.1';

const PAGES = [
  [MINT, '/hub'], [MINT, '/ops'], [MINT, '/airflow'], [MINT, '/photal'],
  [MINT, '/shifts'], [MINT, '/ubuntu'], [MINT, '/winfiles'], [MINT, '/bigbuckbunny'],
  [MINT, '/localhtml'], [MINT, '/health'], [MINT, '/forge/pages'], [MINT, '/api/notify'], [MINT, '/api/report-health'], [MINT, '/home'], [MINT, '/maxpattern'],
  [PORTAL, '/'], [PORTAL, '/shifts'], [PORTAL, '/airflow'], [PORTAL, '/hub'],
  [PORTAL, '/issues'], [PORTAL, '/airflow-fix'], [PORTAL, '/airflow-admin'],
  [PORTAL, '/airflow-actions'], [PORTAL, '/console'], [PORTAL, '/control/overview'],
  [PORTAL, '/dagmap'], [PORTAL, '/bot'], [PORTAL, '/botphotal'], [PORTAL, '/home'],
  [PORTAL, '/dev'], [PORTAL, '/forge'], [PORTAL, '/links'], [PORTAL, '/launch'],
  [PORTAL, '/maxpattern'], [PORTAL, '/flow'], [PORTAL, '/dags'], [PORTAL, '/engine'],
  [PORTAL, '/localhost.json'], [PORTAL, '/files.json'], [PORTAL, '/api/truth'],
];

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const rows = [];
  for (const [base, path] of PAGES) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errors = [], warns = [], bad = [];
    page.on('console', m => {
      const t = (m.text() || '').slice(0, 160);
      if (m.type() === 'error') errors.push('console: ' + t);
      else if (m.type() === 'warning') warns.push('warn: ' + t);
    });
    page.on('pageerror', e => errors.push('pageerror: ' + String(e).slice(0, 200)));
    page.on('requestfailed', r => {
      const f = r.failure();
      bad.push('reqfail: ' + r.url().slice(0, 90) + ' ' + (f ? f.errorText : ''));
    });
    page.on('response', r => {
      if (r.status() >= 400) bad.push('http' + r.status() + ': ' + r.url().slice(0, 90));
    });
    const t0 = Date.now();
    let status = 'ERR';
    try {
      const resp = await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 25000 });
      status = resp ? String(resp.status()) : 'null';
      await page.waitForTimeout(1200);
    } catch (e) { errors.push('goto: ' + String(e).slice(0, 120)); }
    rows.push({ url: base + path, status, ms: Date.now() - t0, errors, warns, bad });
    await ctx.close();
  }
  await browser.close();
  let clean = 0, dirty = 0;
  for (const r of rows) {
    const n = r.errors.length + r.bad.length;
    if (n === 0) { clean++; console.log(`OK    ${String(r.status).padEnd(4)} ${String(r.ms + 'ms').padEnd(8)} ${r.url}`); continue; }
    dirty++;
    console.log(`DIRTY ${String(r.status).padEnd(4)} ${String(r.ms + 'ms').padEnd(8)} ${r.url}`);
    for (const e of r.errors.slice(0, 4)) console.log('       ' + e);
    for (const b of r.bad.slice(0, 4)) console.log('       ' + b);
  }
  console.log(`\nclean=${clean} dirty=${dirty} total=${rows.length}`);
})();
