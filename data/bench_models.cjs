#!/usr/bin/env node
// Benchmark the free models on the opencode gateway (v2 API) and report
// which responds best: time-to-first-token, time-to-complete, and whether
// the answer arrived at all. Read-only probe; creates throwaway sessions.
'use strict';
const fs = require('fs');
const http = require('http');

const GATE = '127.0.0.1';
const PORT = 4096;
const PW = fs.readFileSync('F:/ProgramData/whatisthis/opencode-gateway.pw', 'utf8').trim();
const AUTH = 'Basic ' + Buffer.from('opencode:' + PW).toString('base64');

const FREE = [
  'flint-40b-free',
  'nemotron-3.5-super-vl-free',
  'beam-free',
  'mimo-v2.6-flash-free',
  'deepseek-v4.1-flash-free',
  'glm-5.3-flash-free',
  'nemotron-3.5-lightning-free',
  'nemotron-3-ultra-free',
  'big-pickle',
];

const PROMPT = 'Reply with exactly one word: pong';
const PER_MODEL_TIMEOUT_MS = 45000;

function req(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const opts = {
      host: GATE, port: PORT, path, method,
      headers: Object.assign(
        { Authorization: AUTH, 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
        data ? { 'Content-Length': Buffer.byteLength(data) } : {}
      ),
    };
    const r = http.request(opts, (res) => {
      let buf = '';
      res.on('data', (c) => (buf += c));
      res.on('end', () => {
        let parsed = buf;
        try { parsed = JSON.parse(buf); } catch (_) {}
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    r.on('error', reject);
    r.setTimeout(20000, () => { r.destroy(new Error('req timeout')); });
    if (data) r.write(data);
    r.end();
  });
}

// create session with model in body (v2 supports model at creation)
async function createSession(modelId) {
  const r = await req('POST', '/api/session', { title: 'bench', model: { providerID: 'opencode', id: modelId } });
  if (r.status !== 200) throw new Error('session HTTP ' + r.status);
  const id = r.body.id || (r.body.data && r.body.data.id);
  if (!id) throw new Error('no session id: ' + JSON.stringify(r.body).slice(0, 120));
  return id;
}

async function setModel(sessionId, modelId) {
  await req('POST', `/api/session/${sessionId}/model`, { providerID: 'opencode', id: modelId });
}

// Refusal patterns: a free model that answers "limit reached" is not an answer.
const REFUSALS = [
  'free usage limit reached', 'usage limit', 'rate limit', 'quota',
  'model unavailable', 'upstream request failed', 'endpoint is unavailable',
  'not available', 'cannot help with that', "can't help",
];

function classify(text) {
  const t = (text || '').trim();
  if (!t) return 'no-text';
  const lc = t.toLowerCase();
  for (const r of REFUSALS) if (lc.includes(r)) return 'refusal:' + r;
  return 'real';
}

// open the event stream, then prompt; SSE frames split on \n\n, type at ev.type,
// payload at ev.data, delta text at ev.data.delta — the shape brain.cjs parses.
function runPrompt(sessionId) {
  return new Promise((resolve) => {
    const start = Date.now();
    let firstToken = null;
    let text = '';
    let done = false;
    const finish = (outcome) => {
      if (done) return;
      done = true;
      try { streamReq.destroy(); } catch (_) {}
      const kind = classify(text);
      resolve({
        outcome, kind,
        msTotal: Date.now() - start,
        msFirst: firstToken ? firstToken - start : null,
        chars: text.trim().length,
        text: text.trim().slice(0, 80),
      });
    };
    const streamReq = http.request(
      {
        host: GATE, port: PORT, path: '/api/event', method: 'GET',
        headers: { Authorization: AUTH, 'ngrok-skip-browser-warning': 'true' },
      },
      (res) => {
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
              let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch (_) { continue; }
              const d = ev.data || {};
              if (d.sessionID && d.sessionID !== sessionId) continue;
              const t = ev.type;
              if (t === 'session.text.delta') {
                if (!firstToken) firstToken = Date.now();
                const delta = typeof d.delta === 'string' ? d.delta : '';
                text += delta;
              } else if (t === 'session.text.ended') {
                if (typeof d.text === 'string' && d.text.length > text.length) text = d.text;
              } else if (t === 'session.execution.succeeded') {
                finish('ok');
              } else if (t === 'session.execution.failed' || t === 'session.error') {
                finish('error');
              }
            }
          }
        });
        res.on('end', () => finish(text ? 'ok-closed' : 'closed-no-text'));
      }
    );
    streamReq.on('error', () => finish('stream-error'));
    streamReq.setTimeout(PER_MODEL_TIMEOUT_MS, () => finish('timeout'));
    streamReq.end();

    // fire the prompt shortly after the stream is open
    setTimeout(async () => {
      try { await req('POST', `/api/session/${sessionId}/prompt`, { text: PROMPT }); }
      catch (e) { finish('prompt-error'); }
    }, 400);
  });
}

(async () => {
  const results = [];
  for (const m of FREE) {
    const row = { model: m, outcome: 'never', kind: 'no-text', msFirst: null, msTotal: null, chars: 0, text: '' };
    try {
      const sid = await createSession(m);
      await setModel(sid, m);
      const r = await runPrompt(sid);
      row.outcome = r.outcome; row.kind = r.kind; row.msFirst = r.msFirst; row.msTotal = r.msTotal; row.chars = r.chars; row.text = r.text;
    } catch (e) {
      row.outcome = 'create-fail: ' + e.message;
    }
    results.push(row);
    const real = row.kind === 'real';
    const tag = real ? 'REAL ' : (row.kind.startsWith('refusal') ? 'REFUS' : 'BAD  ');
    console.log(
      `${tag} ${m.padEnd(28)} first=${row.msFirst == null ? '-' : Math.round(row.msFirst) + 'ms'} total=${row.msTotal == null ? '-' : Math.round(row.msTotal) + 'ms'} chars=${row.chars} [${row.kind}] "${row.text}"`
    );
  }

  const reals = results.filter((r) => r.kind === 'real');
  console.log('\n=== REAL answerers, ranked by total ms ===');
  reals
    .sort((a, b) => (a.msTotal || 1e9) - (b.msTotal || 1e9))
    .forEach((r, i) => console.log(`${i + 1}. ${r.model}  first=${Math.round(r.msFirst)}ms total=${Math.round(r.msTotal)}ms`));

  console.log(`\nreal ${reals.length}/${results.length} answered; rest refused or failed`);
  if (reals.length) console.log('BEST = ' + reals.sort((a, b) => (a.msTotal || 1e9) - (b.msTotal || 1e9))[0].model);
  fs.writeFileSync('F:/Users/User/AppData/Local/Temp/opencode/bench_result.json', JSON.stringify(results, null, 2));
})();

// time: real 2026-12-16T04:04:04.493Z  |  warped 2026-12-16T04:04:25.815Z (+00:00:13.107)  |  5.0x  |  saved 13.107s  |  real 00:00:06.553  |  modelled 00:00:19.660  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
