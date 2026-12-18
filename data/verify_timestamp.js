'use strict';
/* verify daily timestamp · anchor 23:30 UTC+7 · every 24h · jobs check */
const http = require('node:http');
const fs = require('node:fs');

const LOCAL = 'F:\\Users\\User\\airflow_migration_project\\infinity_memory\\daily_timestamp.json';
const E_FILE = 'E:\\whoisthis_db\\daily_timestamp.json';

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

function anchorMs(dayKey) {
  return Date.parse(dayKey + 'T23:30:00+07:00');
}

function dayUTC7(ms) {
  return new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
}

async function main() {
  await request('GET', '/tools/health');

  const st = await request('GET', '/api/timestamp');
  ok(st.status === 200 && st.json && st.json.ok, 'GET /api/timestamp');
  ok(st.json && st.json.anchor === '23:30 UTC+7', 'anchor label 23:30 UTC+7', st.json && st.json.anchor);
  ok(st.json && st.json.anchor_h === 23 && st.json.anchor_m === 30, 'anchor_h/m = 23:30');
  ok(st.json && st.json.interval_h === 24, 'interval 24h', st.json && st.json.interval_h);
  ok(st.json && st.json.tz === 'UTC+7', 'tz UTC+7');
  ok(typeof st.json.next_run_ms === 'number' && st.json.next_run_ms > 0, 'next_run_ms set', st.json && st.json.next_run_ms);
  ok(typeof st.json.hours_left === 'number' && st.json.hours_left >= 0 && st.json.hours_left <= 24.5,
    'hours_left in (0,24]', st.json && st.json.hours_left);

  /* next_run must be exactly a 23:30 UTC+7 slot */
  const nr = st.json.next_run_ms;
  const nrDay = dayUTC7(nr);
  ok(nr === anchorMs(nrDay), 'next_run is 23:30 UTC+7 slot', nrDay + ' ' + new Date(nr).toISOString());

  /* if last_run set, next must be last+24h-aligned (next calendar 23:30 after last) */
  if (st.json.last_run_ms) {
    const expect = (() => {
      let d = dayUTC7(st.json.last_run_ms);
      let a = anchorMs(d);
      if (a <= st.json.last_run_ms) {
        const p = d.split('-').map(Number);
        const nd = new Date(Date.UTC(p[0], p[1] - 1, p[2]) + 86400000).toISOString().slice(0, 10);
        a = anchorMs(nd);
      }
      return a;
    })();
    ok(nr === expect, 'next = next 23:30 after last_run', 'expect=' + expect);
  }

  /* force run jobs */
  const run = await request('POST', '/api/timestamp/run', { force: true, reason: 'verify' });
  ok(run.status === 200 && run.json && run.json.ok, 'POST /api/timestamp/run');
  ok(run.json && run.json.ran === true, 'ran=true');
  ok(run.json && run.json.action === 'ran', 'action=ran');
  ok(run.json && Array.isArray(run.json.jobs) && run.json.jobs.length >= 4, 'jobs count >=4',
    run.json && run.json.jobs && run.json.jobs.length);
  const jobNames = (run.json && run.json.jobs || []).map(j => j.job);
  ok(jobNames.includes('memory_backup'), 'job memory_backup');
  ok(jobNames.includes('tododata_daily'), 'job tododata_daily');
  ok(jobNames.includes('pc_health'), 'job pc_health');
  ok(jobNames.includes('estore'), 'job estore');
  ok(jobNames.includes('tododata_files'), 'job tododata_files');
  ok(jobNames.includes('memory_backup_e'), 'job memory_backup_e');
  const memJob = (run.json.jobs || []).find(j => j.job === 'memory_backup');
  ok(memJob && memJob.ok, 'memory_backup ok', memJob && memJob.detail);
  const pcJob = (run.json.jobs || []).find(j => j.job === 'pc_health');
  ok(pcJob && pcJob.ok, 'pc_health ok', pcJob && pcJob.detail);
  const tddJob = (run.json.jobs || []).find(j => j.job === 'tododata_daily');
  ok(tddJob && tddJob.ok, 'tododata_daily ok', tddJob && tddJob.detail);

  /* after run: next is again a 23:30 slot, last_run set */
  const st2 = await request('GET', '/api/timestamp');
  ok(st2.json && st2.json.last_run_iso, 'last_run_iso set', st2.json && st2.json.last_run_iso);
  ok(st2.json && st2.json.runs >= 1, 'runs >=1', st2.json && st2.json.runs);
  const nr2 = st2.json.next_run_ms;
  const nr2Day = dayUTC7(nr2);
  ok(nr2 === anchorMs(nr2Day), 'next after run is 23:30 slot', nr2Day);
  ok(nr2 > st2.json.last_run_ms, 'next > last_run');
  ok(Array.isArray(st2.json.history) && st2.json.history.length >= 1, 'history has entry',
    st2.json && st2.json.history && st2.json.history.length);
  ok(st2.json.last_jobs && st2.json.last_jobs.length >= 4, 'last_jobs stored');

  /* files on disk local + E: */
  ok(fs.existsSync(LOCAL), 'local daily_timestamp.json exists', LOCAL);
  ok(fs.existsSync(E_FILE), 'E: daily_timestamp.json exists', E_FILE);
  const disk = JSON.parse(fs.readFileSync(E_FILE, 'utf8'));
  ok(disk.anchor_h === 23 && disk.anchor_m === 30, 'disk anchor 23:30');
  ok(disk.interval_h === 24, 'disk interval 24');
  ok(Array.isArray(disk.history) && disk.history.length >= 1, 'disk history');
  ok(disk.last_jobs && disk.last_jobs.length >= 4, 'disk last_jobs');

  /* not-due skip (second immediate run without force should skip if we pass force:false) */
  const skip = await request('POST', '/api/timestamp/run', { force: false, reason: 'verify-skip' });
  ok(skip.json && skip.json.ran === false, 'not-due skips without force', skip.json && skip.json.skip_reason);

  /* config enable toggle */
  const cfg = await request('POST', '/api/timestamp', { enable: true });
  ok(cfg.json && cfg.json.enabled === true, 'enable true');
  const cfg2 = await request('POST', '/api/timestamp', { enable: false });
  ok(cfg2.json && cfg2.json.enabled === false, 'enable false');
  const cfg3 = await request('POST', '/api/timestamp', { enable: true });
  ok(cfg3.json && cfg3.json.enabled === true, 're-enable');

  /* help + chat */
  const help = await request('POST', '/api/whoisthis/chat', { message: 'help' });
  const helpTxt = (help.json && (help.json.response || help.json.reply)) || '';
  ok(/timestamp/i.test(helpTxt), 'help lists timestamp');

  const chat = await request('POST', '/api/whoisthis/chat', { message: 'timestamp' });
  const chatTxt = String((chat.json && (chat.json.response || chat.json.reply)) || '');
  ok(/23:30/.test(chatTxt), 'chat timestamp shows 23:30', chatTxt.slice(0, 80));
  ok(/UTC\+7/.test(chatTxt), 'chat shows UTC+7');

  const chat2 = await request('POST', '/api/whoisthis/chat', { message: 'ts run' });
  const chat2Txt = String((chat2.json && (chat2.json.response || chat2.json.reply)) || '');
  ok(/23:30|jobs|✓/.test(chat2Txt), 'chat ts run works', chat2Txt.slice(0, 80));

  const hub = await request('GET', '/hub');
  ok(/timestamp/i.test(hub.body || ''), 'hub links timestamp');

  console.log(process.exitCode ? 'TIMESTAMP_FAIL' : 'TIMESTAMP_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.572Z  |  warped 2026-12-16T04:04:32.051Z (+00:00:17.263)  |  5.0x  |  saved 17.263s  |  real 00:00:08.632  |  modelled 00:00:25.895  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
