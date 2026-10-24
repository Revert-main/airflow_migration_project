// e2e-merge.cjs — รวม 3 models (mimo + longcat + sara) เป็นระบบ e2e
// ทุก request จะ: ส่ง prompt ไป 3 models → cross-check → merge คำตอบที่ดีที่สุด → คืนค่า
const http = require('http');
const { execSync } = require('child_process');

const PORT = 4098;
const BASE_URL = 'https://opencode.ai/zen/v1/chat/completions';

const MODELS = [
  { id: 'mimo',    name: 'mimo-v2.6-flash-free',      key: 'public',  url: BASE_URL },
  { id: 'longcat', name: 'longcat-2.5-preview-free', key: 'public',  url: BASE_URL },
  { id: 'sara',    name: 'sara-default',              key: 'sara-c81be443a5482559f4544bd8f7c9b1ad', url: 'https://api.aisara.com/v1/chat/completions' }
];

// --- GPU monitor ---
function pollGpu() {
  try {
    const vram = execSync('rocm-smi --showmemuse --csv 2>/dev/null', { encoding: 'utf8' }).trim();
    const temp = execSync('rocm-smi --showtemp 2>/dev/null', { encoding: 'utf8' }).trim();
    console.log(`[GPU] VRAM: ${vram.split('\n').pop() || 'N/A'} | TEMP: ${temp.split('\n').pop() || 'N/A'}`);
  } catch { /* ROCm not available */ }
}
setInterval(pollGpu, 10000);

// --- E2E Merge Logic ---
function mergeResponses(results) {
  const okResults = results.filter(r => r.ok);
  if (okResults.length === 0) return { error: 'all models failed', merge: 'failed' };

  // เลือกคำตอบที่ "ดีที่สุด" ตาม criteria:
  // 1. ความยาวเพียงพอ (ไม่สั้นเกิน)
  // 2. มี structure (มี bullet, code block, หรือ numbered list)
  // 3. ตอบภาษาไทย (สำหรับ prompt ไทย)
  const scored = okResults.map(r => {
    let text = r.text;
    let score = 0;
    if (text.length > 100) score += 1;
    if (text.length > 500) score += 1;
    if (/```|\n- |\n\d+\./.test(text)) score += 1;
    if (/[ก-๙]/.test(text)) score += 1; // มีอักษรไทย
    if (text.includes('cross_check')) score -= 1; // หลีกเลี่ยง nested JSON
    return { ...r, score, text };
  });

  scored.sort((a, b) => b.score - a.score);
  const winner = scored[0];

  return {
    merge: 'success',
    winner: winner.model,
    winner_score: winner.score,
    all_models: scored.map(s => ({ model: s.model, score: s.score, ok: s.ok, ms: s.ms })),
    response: winner.text
  };
}

// --- Proxy server ---
const server = http.createServer(async (req, res) => {
  if (req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, port: PORT, mode: 'e2e-merge', models: MODELS.map(m => m.name) }));
    return;
  }

  if (req.method !== 'POST') { res.writeHead(405); res.end(); return; }

  let body = '';
  for await (const chunk of req) body += chunk;

  let payload;
  try { payload = JSON.parse(body); } catch { res.writeHead(400); res.end('bad json'); return; }

  // ส่งไป 3 models พร้อมกัน
  const results = await Promise.all(MODELS.map(async (model) => {
    const start = Date.now();
    try {
      const upstream = await fetch(model.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${model.key}` },
        body: JSON.stringify({ ...payload, model: model.name })
      });
      const text = await upstream.text();
      return { model: model.id, ok: upstream.ok, status: upstream.status, ms: Date.now() - start, text };
    } catch (e) {
      return { model: model.id, ok: false, ms: Date.now() - start, error: e.message };
    }
  }));

  // Merge
  const merged = mergeResponses(results);

  if (merged.error) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: merged.error, details: results }));
    return;
  }

  // สร้าง response แบบ openai-compatible
  const response = {
    id: `e2e-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: `e2e-merge(${merged.winner})`,
    choices: [{
      index: 0,
      message: { role: 'assistant', content: merged.response },
      finish_reason: 'stop'
    }],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    e2e_merge: {
      winner: merged.winner,
      winner_score: merged.winner_score,
      all_models: merged.all_models,
      timestamp: new Date().toISOString()
    }
  };

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(response));
});

server.listen(PORT, () => {
  console.log(`e2e-merge :${PORT}`);
  console.log(`models: ${MODELS.map(m => m.name).join(' + ')}`);
  console.log(`mode: merge best response from 3 models`);
});
