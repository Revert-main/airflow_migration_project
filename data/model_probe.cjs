'use strict';
/* Probe every model in the opencode gateway catalogue with a tiny real prompt
   over the v2 SSE flow, and report which actually answer vs error out.
   Usage: node data\model_probe.cjs [modelFilter] [timeoutMs] [concurrency] */
const http = require('http');
const fs = require('fs');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PROBE_PORT || 4096);
const PW_PATH = 'F:\\ProgramData\\whatisthis\\opencode-gateway.pw';
const PROMPT = 'Reply with exactly: OK';

function auth() {
  const pw = fs.readFileSync(PW_PATH, 'utf8').trim();
  return 'Basic ' + Buffer.from('opencode:' + pw).toString('base64');
}
const AUTH = auth();

function api(method, p, body) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const headers = { authorization: AUTH, accept: 'application/json' };
    if (data !== null) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(data);
    }
    const req = http.request({ host: HOST, port: PORT, path: p, method, headers, agent: false, timeout: 25000 }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (buf += d));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(buf); } catch (e) { /* html or empty */ }
        resolve({ status: res.statusCode, json, raw: buf });
      });
    });
    req.on('error', (e) => resolve({ status: 0, error: e.message }));
    req.on('timeout', () => { try { req.destroy(); } catch (e) {} resolve({ status: 0, error: 'timeout' }); });
    if (data !== null) req.write(data);
    req.end();
  });
}

function probeModel(m, timeoutMs) {
  return new Promise(async (resolve) => {
    const t0 = Date.now();
    const made = await api('POST', '/api/session', { title: 'probe-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7), model: { providerID: m.providerID, id: m.modelID } });
    const sid = made.json && made.json.data && made.json.data.id;
    if (!sid) return resolve({ model: m.modelID, ok: false, reason: 'no-session(' + made.status + ')', ms: Date.now() - t0 });

    let text = '', settled = false, esReq = null, timer = null;
    const finish = (ok, reason) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (esReq) { try { esReq.destroy(); } catch (e) {} }
      api('DELETE', '/api/session/' + sid);
      resolve({ model: m.modelID, ok, reason, text: text.trim().slice(0, 60), ms: Date.now() - t0 });
    };

    timer = setTimeout(() => finish(text.trim() ? true : false, text.trim() ? 'ok(slow,partial)' : 'timeout(' + timeoutMs + 'ms)'), timeoutMs);

    esReq = http.get({ host: HOST, port: PORT, path: '/api/event', headers: { authorization: AUTH, accept: 'text/event-stream' } }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, i);
          buf = buf.slice(i + 2);
          for (const line of frame.split('\n')) {
            if (line.slice(0, 5) !== 'data:') continue;
            let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { continue; }
            const d = ev.data || {};
            if (d.sessionID && d.sessionID !== sid) continue;
            const t = ev.type;
            if (t === 'session.text.delta') {
              if (typeof d.delta === 'string') text += d.delta;
            } else if (t === 'session.text.ended') {
              if (typeof d.text === 'string' && d.text.length > text.length) text = d.text;
            } else if (t === 'session.execution.succeeded') {
              return finish(!!text.trim(), text.trim() ? 'ok' : 'ok-empty');
            } else if (t === 'session.execution.failed') {
              let err = d.error || d.message || 'run failed';
              if (typeof err !== 'string') {
                try { err = JSON.stringify(err); } catch (e) { err = String(err); }
              }
              return finish(false, 'failed: ' + err.slice(0, 220));
            } else if (t === 'session.permission.create') {
              api('POST', '/api/session/' + sid + '/permission/' + d.requestID + '/reply', { decision: 'reject', message: 'text only' });
            }
          }
        }
      });
    });
    esReq.on('error', () => { /* timeout backstop resolves */ });

    await new Promise((r) => setTimeout(r, 400));
    const p = await api('POST', '/api/session/' + sid + '/prompt', { text: PROMPT });
    if (p.status >= 400) finish(false, 'prompt-http-' + p.status);
  });
}

async function main() {
  const filter = process.argv[2] || '';
  const timeoutMs = parseInt(process.argv[3] || '30000', 10);
  const conc = parseInt(process.argv[4] || '1', 10);

  const cat = await api('GET', '/api/model');
  const models = (cat.json && cat.json.data) || [];
  console.log('catalogue: ' + models.length + ' models (HTTP ' + cat.status + ')');
  const terms = filter ? filter.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const list = terms.length ? models.filter((m) => terms.some((t) => m.modelID.includes(t) || m.providerID.includes(t))) : models;
  const samples = parseInt(process.argv[5] || '1', 10);
  console.log('probing ' + list.length + ' model(s) x ' + samples + ' sample(s), timeout ' + timeoutMs + 'ms, concurrency ' + conc + '\n');

  const tasks = [];
  for (const m of list) for (let s = 0; s < samples; s++) tasks.push(m);
  const results = new Array(tasks.length);
  let idx = 0;
  async function worker() {
    while (idx < tasks.length) {
      const my = idx++;
      const r = await probeModel(tasks[my], timeoutMs);
      results[my] = r;
      console.log((r.ok ? 'OK  ' : 'FAIL') + '  ' + r.model.padEnd(34) + (r.reason || '').padEnd(34) + r.ms + 'ms' + (r.text ? '  "' + r.text.replace(/\s+/g, ' ') + '"' : ''));
    }
  }
  const workers = [];
  for (let w = 0; w < Math.max(1, conc); w++) workers.push(worker());
  await Promise.all(workers);

  const agg = new Map();
  for (const r of results) {
    if (!agg.has(r.model)) agg.set(r.model, { model: r.model, ok: 0, total: 0, reasons: new Set() });
    const a = agg.get(r.model);
    a.total++;
    if (r.ok) a.ok++; else a.reasons.add(r.reason);
  }
  const rows = [...agg.values()].map((a) => ({ model: a.model, ok: a.ok, total: a.total, rate: a.ok + '/' + a.total, reasons: [...a.reasons].join(' | ') }));
  const reliable = rows.filter((r) => r.ok === r.total);
  const partial = rows.filter((r) => r.ok > 0 && r.ok < r.total);
  const dead = rows.filter((r) => r.ok === 0);
  const line = (r) => '  ' + r.model.padEnd(34) + r.rate.padEnd(7) + (r.reasons ? '  ' + r.reasons : '');
  console.log('\n=== RELIABLE (' + samples + '/' + samples + '): ' + reliable.length + ' ===');
  reliable.sort((a, b) => a.model.localeCompare(b.model)).forEach((r) => console.log(line(r)));
  if (partial.length) { console.log('\n=== FLAKY (some samples): ' + partial.length + ' ==='); partial.sort((a, b) => a.model.localeCompare(b.model)).forEach((r) => console.log(line(r))); }
  if (dead.length) { console.log('\n=== DEAD (0/' + samples + '): ' + dead.length + ' ==='); dead.sort((a, b) => a.model.localeCompare(b.model)).forEach((r) => console.log(line(r))); }
  fs.writeFileSync('F:\\Users\\User\\airflow_migration_project\\data\\model_probe_result.json', JSON.stringify({ when: new Date().toISOString(), port: PORT, samples, rows }, null, 2));
  console.log('\nwrote data\\model_probe_result.json');
}

main().catch((e) => { console.error('probe crashed:', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.003Z  |  warped 2026-12-16T04:04:30.346Z (+00:00:16.127)  |  5.0x  |  saved 16.127s  |  real 00:00:08.063  |  modelled 00:00:24.190  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
