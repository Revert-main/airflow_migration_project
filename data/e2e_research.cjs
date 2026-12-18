#!/usr/bin/env node
'use strict';
// Asks the local e2e merge gateway (4098) questions in Thai, streams the answer,
// and commits score+sources into the gateway's own evidence ledger
// (infinity_memory/e2e_research_ledger.jsonl) so the answer is reproducible.
//
//   node data/e2e_research.cjs [question ...]
//
// Each answer prints ANSWER:/SCORE:/CITED: lines. Exit 0 when every question got
// a cited answer.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MEMORY = path.join(ROOT, 'infinity_memory');
const LEDGER = path.join(MEMORY, 'e2e_research_ledger.jsonl');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:4098';
const MODEL = process.env.E2E_MODEL || 'e2e/qwen3.4-9b';
const PER_QUESTION_MS = Number(process.env.E2E_TIMEOUT_MS || 150000);

function log(obj) {
  fs.mkdirSync(MEMORY, { recursive: true });
  fs.appendFileSync(LEDGER, JSON.stringify({ ts: new Date().toISOString(), ...obj }) + '\n');
}

function readSseStream(res) {
  const dec = new TextDecoder();
  let buf = '';
  const events = [];
  return new Promise((resolve, reject) => {
    res.on('data', (chunk) => {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) !== -1) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        for (const line of block.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          try { events.push(JSON.parse(line.slice(6))); } catch { }
        }
      }
    });
    res.on('end', () => resolve(events));
    res.on('error', reject);
  });
}

async function ask(question, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(`${BASE}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          {
            role: 'system',
            content:
              'You are Sara-Infinity assistant. Answer ONLY from the local codebase evidence in the context. ' +
              'Cite files as [file:line]. If the evidence does not answer it, say so instead of guessing. Reply in Thai.',
          },
          { role: 'user', content: question },
        ],
      }),
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${await res.text()}`);
    const events = await readSseStream(res);
    const ms = Date.now() - t0;

    let answer = '';
    const usage = events.find((e) => e.usage)?.usage || null;
    const final = events.filter((e) => Array.isArray(e.sources) || typeof e.score === 'number').pop() || null;
    const deltaText = events.map((e) => {
      if (!e || !Array.isArray(e.choices)) return '';
      return e.choices.map((c) => c?.delta?.content || '').join('');
    }).join('');
    answer = deltaText.trim();

    return { answer, usage, score: final?.score ?? null, sources: final?.sources || null, ms };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const questions = process.argv.slice(2);
  if (!questions.length) {
    console.log('usage: node data/e2e_research.cjs "<question>" ["<question2>" ...]');
    process.exit(2);
  }

  let health;
  try {
    health = await (await fetch(`${BASE}/health`)).json();
  } catch (e) {
    console.log(`E2E_GATEWAY_DOWN: ${e.message}`);
    log({ type: 'gateway_down', error: String(e.message) });
    process.exit(1);
  }
  console.log(`GATEWAY ${BASE} models=${(health.models || []).length} model=${MODEL}`);

  let ok = 0;
  for (const q of questions) {
    console.log(`\nQUESTION: ${q}`);
    try {
      const r = await ask(q, PER_QUESTION_MS);
      console.log(`MS: ${r.ms} SCORE: ${r.score} TOKENS: ${r.usage?.completion_tokens ?? '?'}`);
      console.log(`ANSWER: ${r.answer}`);
      if (Array.isArray(r.sources)) {
        for (const s of r.sources.slice(0, 6)) {
          console.log(`CITED: ${s.file || s.path || s.id} score=${s.score ?? '?'}`);
        }
      }
      const cited = /\[\s*[\w.\\/-]+\s*:\s*\d+/.test(r.answer);
      if (cited && r.answer) ok++;
      log({ type: 'research', question: q, model: MODEL, ms: r.ms, usage: r.usage, score: r.score, sources: r.sources, cited, answer: r.answer });
    } catch (e) {
      console.log(`QUESTION_FAILED: ${q} -> ${e.message}`);
      log({ type: 'research_failed', question: q, model: MODEL, error: String(e.message) });
    }
  }
  console.log(`\nRESULT: ${ok}/${questions.length} cited answers (ledger: ${path.relative(ROOT, LEDGER)})`);
  process.exit(ok === questions.length ? 0 : 1);
}

main().catch((e) => { console.error('FATAL:', e); process.exit(1); });

// time: real 2026-12-16T04:04:05.383Z  |  warped 2026-12-16T04:04:28.484Z (+00:00:14.885)  |  5.0x  |  saved 14.885s  |  real 00:00:07.443  |  modelled 00:00:22.328  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
