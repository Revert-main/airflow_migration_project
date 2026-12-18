'use strict';
/* Measure the free models this machine can actually answer with.
 *
 * The set in chocolate_server/whatisthis/model-sets.json is ordered by measured
 * latency and its note says the way to keep it honest is to re-probe it. This is
 * that probe.
 *
 *   node data\probe_models.cjs [outPath] [timeoutSeconds] [repeats]
 *
 * One real turn per sample, in sequence. Sequential on purpose: parallel calls to
 * the free tier come back "Forbidden, OpenCode Free Model Gateway Detect Abuse
 * Traffic" and every model in the batch fails together.
 *
 * The model goes in with `-m`. It is a flag, not a positional: `opencode run
 * <model> "reply with exactly: pong"` passes the model id as part of the MESSAGE
 * and leaves the model at the configured default, so every run answers with the
 * same model and the measurement is a measurement of the default, eleven times
 * over -- and a retired model scores as working, because the default answers
 * perfectly. `opencode run --help`: --model, -m string  Model to use.
 *
 * Which model answered is taken from the SERVER. opencode stores the model of
 * every assistant message and the gateway serves it at
 * GET /api/session/<id>/message. The banner on stderr ("> build . <model>") is
 * printed by the timesession wrapper and does not always reach the pipe, which
 * marks a working model as a failure. The session record also carries the
 * message's own created->completed span, so `gen` is the model's own latency
 * without the CLI's startup in it.
 *
 * A sample that hit the free quota, an unavailable model or a dead upstream is
 * not a slow turn, it is no turn, and it is not a number.
 *
 * Measured 2026-10-22 with repeats=3: space-bunny-free is retired from the
 * catalogue (`Model unavailable`), nemotron-3.5-super-vl-free, deepseek-v4.1-flash-free,
 * mimo-v2.6-flash-free, big-pickle and glm-5.3-flash-free are out of free quota
 * (`Free usage limit reached`), longcat-2.5-preview-free's upstream is down, and
 * beam-free, nemotron-3.5-lightning-free, minimax-m3.1-flash-free and
 * nemotron-3-ultra-free answer. The quota is per model and it moves, which is
 * why this takes more than one sample per model. */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const CMD = path.join(process.env.APPDATA || '', 'npm', 'opencode.cmd');
const OUT = process.argv[2] || 'F:/Users/User/AppData/Local/Temp/opencode/model_probe.json';
const BUDGET = (Number(process.argv[3]) || 90) * 1000;
const REPEAT = Number(process.argv[4]) || 2;

const GATEWAY = 'http://127.0.0.1:4096';
const PW_FILE = 'F:/ProgramData/whatisthis/opencode-gateway.pw';

const CANDIDATES = [
  'opencode/minimax-m3.1-flash-free',
  'opencode/beam-free',
  'opencode/nemotron-3-ultra-free',
  'opencode/nemotron-3.5-lightning-free',
  'opencode/nemotron-3.5-super-vl-free',
  'opencode/glm-5.3-flash-free',
  'opencode/deepseek-v4.1-flash-free',
  'opencode/mimo-v2.6-flash-free',
  'opencode/big-pickle',
  'opencode/longcat-2.5-preview-free',
  'opencode/space-bunny-free'
];

function apiGet(pathname) {
  return new Promise((resolve) => {
    let pw = '';
    try { pw = fs.readFileSync(PW_FILE, 'utf8').trim(); } catch (e) { /* no password, no session records */ }
    const auth = Buffer.from('opencode:' + pw).toString('base64');
    const req = http.get(GATEWAY + pathname, {
      headers: { Authorization: 'Basic ' + auth }, timeout: 30000
    }, (res) => {
      let body = '';
      res.on('data', d => { body += d; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

function run(model) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let out = '';
    let err = '';
    let settled = false;
    const child = spawn('"' + CMD + '" run -m ' + model + ' "reply with exactly: pong" --format json', {
      shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, { NODE_OPTIONS: '' })
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { spawn('taskkill /PID ' + child.pid + '/T /F', { shell: true, windowsHide: true, stdio: 'ignore' }); } catch (e) { /* already gone */ }
      resolve({ model, ms: Date.now() - t0, exit: -2, out, err });
    }, BUDGET);
    child.stdout.on('data', d => { if (out.length < 40000) out += d; });
    child.stderr.on('data', d => { if (err.length < 8000) err += d; });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ model, ms: Date.now() - t0, exit: code, out, err });
    });
  });
}

(async () => {
  const rows = [];
  for (let round = 1; round <= REPEAT; round++) {
    console.log('--- round ' + round + ' of ' + REPEAT + ' ---');
    for (const model of CANDIDATES) {
      const r = await run(model);
      const want = model.split('/').pop();
      const flat = (r.out + ' ' + r.err).replace(/\s+/g, ' ').trim();

      let sid = '';
      const sm = r.out.match(/"sessionID":"([^"]+)"/);
      if (sm) sid = sm[1];

      let text = '';
      for (const line of r.out.split(/\r?\n/)) {
        const lt = line.trim();
        if (!lt.startsWith('{')) continue;
        let j;
        try { j = JSON.parse(lt); } catch (e) { continue; }
        if (j.type === 'text' && j.part && typeof j.part.text === 'string') text += j.part.text;
      }

      let ran = '';
      let modelMs = null;
      if (sid) {
        const msgs = await apiGet('/api/session/' + sid + '/message');
        for (const m of ((msgs && msgs.data) || [])) {
          if (m.type === 'assistant' && m.model) {
            ran = String(m.model.id || '');
            if (m.time && m.time.created && m.time.completed) modelMs = m.time.completed - m.time.created;
          }
        }
      }

      const unavailable = /model unavailable|no such model|unknown model|not found/i.test(flat);
      const quota = /free usage limit|insufficient account funds|rate limit|forbidden|detect abuse/i.test(flat);
      const upstream = /upstream request failed/i.test(flat);
      const saidPong = /pong/i.test(text) || /pong/i.test(flat);
      const sameModel = ran === want;
      const ok = r.exit === 0 && saidPong && sameModel && !quota && !unavailable && !upstream;

      const row = {
        round, model, ok, ran, ms: r.ms, modelMs, exit: r.exit,
        quota, unavailable, upstream, timedOut: r.exit === -2,
        why: ok ? null : (unavailable ? 'model unavailable' : quota ? 'free usage limit' : upstream ? 'upstream unavailable' : r.exit === -2 ? 'timeout' : 'no answer')
      };
      rows.push(row);
      console.log(
        '  ' + String(r.ms).padStart(7) + 'ms  ' + (ok ? 'OK   ' : 'FAIL ') + model.padEnd(42) +
        ' ran=' + (ran || '-').padEnd(28) + ' gen=' + (modelMs === null ? '-' : modelMs + 'ms').padEnd(9) +
        (ok ? '' : '  ' + row.why)
      );
      await new Promise(r2 => setTimeout(r2, 1200));
    }
  }

  const byModel = {};
  for (const r of rows) {
    const m = byModel[r.model] || (byModel[r.model] = { model: r.model, ok: 0, n: 0, gens: [], walls: [], why: {} });
    m.n++;
    if (r.ok) { m.ok++; m.gens.push(r.modelMs); m.walls.push(r.ms); }
    else m.why[r.why] = (m.why[r.why] || 0) + 1;
  }
  const summary = Object.values(byModel).map(m => ({
    model: m.model, ok: m.ok, n: m.n,
    genBest: m.gens.length ? Math.min.apply(null, m.gens) : null,
    genMedian: m.gens.length ? m.gens.slice().sort((a, b) => a - b)[Math.floor(m.gens.length / 2)] : null,
    wallMedian: m.walls.length ? m.walls.slice().sort((a, b) => a - b)[Math.floor(m.walls.length / 2)] : null,
    why: m.why
  })).sort((a, b) => (a.genMedian || 1e9) - (b.genMedian || 1e9));

  console.log('');
  console.log('model                                        ok/n    gen(med)  wall(med)  notes');
  for (const s of summary) {
    console.log(
      s.model.padEnd(44) + (s.ok + '/' + s.n).padEnd(8) +
      String(s.genMedian === null ? '-' : s.genMedian + 'ms').padEnd(10) +
      String(s.wallMedian === null ? '-' : s.wallMedian + 'ms').padEnd(11) +
      Object.keys(s.why).map(k => k + ' x' + s.why[k]).join(', ')
    );
  }
  fs.writeFileSync(OUT, JSON.stringify({
    at: new Date().toISOString(),
    method: "opencode run -m <model> 'reply with exactly: pong' --format json, one turn per sample, in sequence; the model that answered is read from the session record (GET /api/session/<id>/message) and gen is that message's own created->completed time",
    repeat: REPEAT,
    rows, summary
  }, null, 2));
  console.log('');
  console.log('wrote ' + OUT);
  process.exit(0);
})();

// time: real 2026-12-16T04:04:06.061Z  |  warped 2026-12-16T04:04:30.519Z (+00:00:16.242)  |  5.0x  |  saved 16.242s  |  real 00:00:08.121  |  modelled 00:00:24.363  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
