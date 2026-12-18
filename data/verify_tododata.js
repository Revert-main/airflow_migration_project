'use strict';
/* verify tododata: +1%/day · plan ~2mo · manual ± · PC check · files on disk */
const http = require('node:http');
const fs = require('node:fs');

const LOCAL = 'F:\\Users\\User\\airflow_migration_project\\infinity_memory\\tododata.json';
const E_FILE = 'E:\\whoisthis_db\\tododata.json';

function request(method, p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1', port: 80, path: p, method, family: 4,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(buf); } catch (e) { /* plain */ }
        resolve({ status: res.statusCode, body: buf, json });
      });
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
    if (data) req.write(data);
    req.end();
  });
}

function ok(cond, label, detail) {
  if (!cond) {
    console.log('FAIL · ' + label + (detail ? ' · ' + detail : ''));
    process.exitCode = 1;
    return false;
  }
  console.log('OK · ' + label + (detail ? ' · ' + detail : ''));
  return true;
}

async function main() {
  await request('GET', '/tools/health');

  const page = await request('GET', '/tododata');
  ok(page.status === 200, 'GET /tododata', 'status=' + page.status);
  const html = page.body || '';
  ok(/tododata/.test(html), 'page has tododata');
  ok(/bump|delta/.test(html), 'page has bump controls');
  ok(/เช็คคอม|PC check/.test(html), 'page has PC check');
  ok(/daily|1%/.test(html), 'page mentions daily 1%');

  /* start clean for deterministic tick */
  const reset = await request('POST', '/api/tododata', { reset: true, force: true });
  ok(reset.status === 200 && reset.json && reset.json.ok, 'reset', 'status=' + reset.status);
  ok(reset.json && reset.json.percent === 0, 'reset percent=0', reset.json && reset.json.percent);
  ok(reset.json && reset.json.daily_pct === 1, 'daily_pct=1', reset.json && reset.json.daily_pct);
  ok(reset.json && reset.json.plan_days === 60, 'plan_days=60 (~2 months)', reset.json && reset.json.plan_days);

  /* GET → apply daily +1% (first tick of the day) */
  const g1 = await request('GET', '/api/tododata');
  ok(g1.status === 200 && g1.json && g1.json.ok, 'GET tododata');
  ok(g1.json && g1.json.daily_applied === true, 'first GET applies daily', 'added=' + (g1.json && g1.json.daily_added));
  ok(g1.json && g1.json.percent === 1, 'percent=1 after first daily', g1.json && g1.json.percent);
  ok(g1.json && g1.json.daily_added === 1, 'daily_added=1', g1.json && g1.json.daily_added);
  ok(g1.json && g1.json.plan && g1.json.plan.plan_days === 60, 'plan.plan_days=60');
  ok(g1.json && typeof g1.json.plan.expected_pct === 'number', 'plan.expected_pct number', g1.json && g1.json.plan.expected_pct);
  ok(g1.json && g1.json.plan.finish_est, 'plan.finish_est present', g1.json && g1.json.plan.finish_est);
  ok(g1.json && g1.json.pc && g1.json.pc.hostname, 'pc check hostname', g1.json && g1.json.pc && g1.json.pc.hostname);
  ok(g1.json && g1.json.pc && g1.json.pc.cpus >= 1, 'pc cpus', g1.json && g1.json.pc && g1.json.pc.cpus);
  ok(g1.json && typeof g1.json.pc.mem_free_pct === 'number', 'pc mem_free_pct', g1.json && g1.json.pc && g1.json.pc.mem_free_pct);

  /* second GET same day → no double daily */
  const g2 = await request('GET', '/api/tododata');
  ok(g2.json && g2.json.daily_applied === false, 'second GET no double daily', 'applied=' + (g2.json && g2.json.daily_applied));
  ok(g2.json && g2.json.percent === 1, 'percent still 1', g2.json && g2.json.percent);

  /* manual +1 (within ±5) */
  const b1 = await request('POST', '/api/tododata', { delta: 1 });
  ok(b1.json && b1.json.percent === 2, 'manual +1 → 2%', b1.json && b1.json.percent);
  ok(b1.json && b1.json.manual_added === 1, 'manual_added=1', b1.json && b1.json.manual_added);

  /* manual −1 */
  const b2 = await request('POST', '/api/tododata', { delta: -1 });
  ok(b2.json && b2.json.percent === 1, 'manual −1 → 1%', b2.json && b2.json.percent);

  /* clamp manual to ±5 */
  const b3 = await request('POST', '/api/tododata', { delta: 50 });
  ok(b3.json && b3.json.percent === 6, 'delta 50 clamped to +5 → 6%', b3.json && b3.json.percent);
  const b4 = await request('POST', '/api/tododata', { delta: -50 });
  ok(b4.json && b4.json.percent === 1, 'delta −50 clamped to −5 → 1%', b4.json && b4.json.percent);

  /* chat command */
  const chat = await request('POST', '/api/whoisthis/chat', { message: 'tododata' });
  ok(chat.status === 200 && chat.json && chat.json.cmd === 'tododata', 'chat cmd tododata', 'cmd=' + (chat.json && chat.json.cmd));
  ok(chat.json && chat.json.open === '/tododata', 'chat open /tododata', chat.json && chat.json.open);
  ok(/tododata|%/.test(chat.json.response || chat.json.reply || ''), 'chat reply has %');

  const bump = await request('POST', '/api/whoisthis/chat', { message: 'บวก 1%' });
  ok(bump.json && /tododata|%/.test(bump.json.response || bump.json.reply || ''), 'chat บวก 1% reply', (bump.json && bump.json.cmd) || '');

  /* help */
  const help = await request('POST', '/api/whoisthis/chat', { message: 'help' });
  const helpTxt = (help.json && (help.json.response || help.json.reply)) || '';
  ok(/tododata/.test(helpTxt), 'help lists tododata', 'len=' + helpTxt.length);

  /* files on disk */
  ok(fs.existsSync(LOCAL), 'local tododata.json exists', LOCAL);
  ok(fs.existsSync(E_FILE), 'E:\\ tododata.json exists', E_FILE);
  let j = null;
  try { j = JSON.parse(fs.readFileSync(E_FILE, 'utf8')); } catch (e) { /* */ }
  ok(j && typeof j.percent === 'number', 'E: file has percent', j && j.percent);
  ok(j && j.daily_pct === 1, 'E: file daily_pct=1');
  ok(j && j.plan_days === 60, 'E: file plan_days=60');
  ok(j && j.pc && j.pc.hostname, 'E: file has pc snapshot');
  ok(j && Array.isArray(j.history) && j.history.length >= 1, 'E: file has history', j && j.history && j.history.length);

  /* hub card */
  const hub = await request('GET', '/hub');
  ok(/tododata/.test(hub.body || ''), 'hub links tododata');

  console.log(process.exitCode ? 'TODODATA_FAIL' : 'TODODATA_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.573Z  |  warped 2026-12-16T04:04:32.055Z (+00:00:17.266)  |  5.0x  |  saved 17.266s  |  real 00:00:08.633  |  modelled 00:00:25.899  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
