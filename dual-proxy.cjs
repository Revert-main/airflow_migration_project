// dual-proxy.cjs — 3-model cross-check + AMD GPU monitor
// Models: mimo-v2.6-flash-free, longcat-2.5-preview-free, sara
const http = require('http');
const { execSync } = require('child_process');

const PORT = 4097;
const BASE_URL = 'https://opencode.ai/zen/v1/chat/completions';

const MODELS = [
  { id: 'mimo',    name: 'mimo-v2.6-flash-free',      key: 'public',  url: BASE_URL },
  { id: 'longcat', name: 'longcat-2.5-preview-free', key: 'public',  url: BASE_URL },
  { id: 'sara',    name: 'sara-default',              key: 'sara-c81be443a5482559f4544bd8f7c9b1ad', url: 'https://api.aisara.com/v1/chat/completions' }
];

// --- GPU monitor (AMD ROCm) ---
function pollGpu() {
  try {
    const vram = execSync('rocm-smi --showmemuse --csv 2>/dev/null', { encoding: 'utf8' }).trim();
    const temp = execSync('rocm-smi --showtemp 2>/dev/null', { encoding: 'utf8' }).trim();
    console.log(`[GPU] VRAM: ${vram.split('\n').pop() || 'N/A'} | TEMP: ${temp.split('\n').pop() || 'N/A'}`);
  } catch {
    console.log('[GPU] ROCm not available — skipping GPU metrics');
  }
}
setInterval(pollGpu, 10000);
pollGpu();

// --- Proxy server ---
const server = http.createServer(async (req, res) => {
  if (req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, port: PORT, models: MODELS.map(m => m.name), gpu: 'AMD ROCm' }));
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

  // Cross-check: เปรียบเทียบ output
  const okResults = results.filter(r => r.ok);
  let verdict = 'unknown';
  if (okResults.length === 0) verdict = 'all_failed';
  else if (okResults.length === 1) verdict = `only_${okResults[0].model}`;
  else {
    const texts = okResults.map(r => r.text.slice(0, 500));
    verdict = texts.every(t => t === texts[0]) ? 'identical' : 'divergent';
  }

  // เลือก primary = ตัวแรกที่ ok (mimo → longcat → sara)
  const primary = okResults[0];
  if (!primary) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'all models failed', details: results.map(r => ({ model: r.model, ok: r.ok, error: r.error })) }));
    return;
  }

  // รวม cross-check metadata ใน response
  let merged;
  try { merged = JSON.parse(primary.text); } catch { merged = { content: primary.text }; }
  merged.cross_check = {
    verdict,
    models: results.map(r => ({ model: r.model, ok: r.ok, status: r.status, ms: r.ms })),
    timestamp: new Date().toISOString()
  };

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(merged));
});

server.listen(PORT, () => {
  console.log(`dual-proxy :${PORT}`);
  console.log(`models: ${MODELS.map(m => m.name).join(' | ')}`);
  console.log(`GPU monitor: AMD ROCm (10s interval)`);
});
