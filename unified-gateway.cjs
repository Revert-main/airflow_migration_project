// unified-gateway.cjs — Unified Gateway รวมทุก services + memory commands
// Port 4099
const http = require('http');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 4099;
const MEMORY_DIR = path.join(process.env.USERPROFILE, 'airflow_migration_project', 'data', 'agent_memory');
const MEMORY_INDEX = path.join(MEMORY_DIR, 'index.json');

// Services registry
const SERVICES = {
  'e2e-merge': { url: 'http://localhost:4098/v1', models: ['mimo', 'longcat', 'sara'] },
  'dual-proxy': { url: 'http://localhost:4097/v1', models: ['mimo', 'longcat', 'sara'] },
  'whatisthis': { url: 'http://localhost:8788', models: ['chat', 'terminal'] },
  'airflow': { url: 'http://localhost:8091', models: ['dag', 'task'] },
  'mode-chat': { url: 'http://localhost:8022', models: ['chat'] },
  'infinity': { url: 'http://localhost:5000', models: ['memory', 'search'] },
  'chocolate': { url: 'http://localhost:80', models: ['portal', 'registry'] }
};

// --- Memory Commands ---
function loadIndex() {
  try {
    if (fs.existsSync(MEMORY_INDEX)) {
      return JSON.parse(fs.readFileSync(MEMORY_INDEX, 'utf8'));
    }
  } catch {}
  return { memories: [], version: 1 };
}

function saveIndex(idx) {
  fs.mkdirSync(MEMORY_DIR, { recursive: true });
  fs.writeFileSync(MEMORY_INDEX, JSON.stringify(idx, null, 2));
}

function memoryStore(key, content, tags = []) {
  const idx = loadIndex();
  const entry = {
    key,
    content,
    tags,
    created: new Date().toISOString(),
    updated: new Date().toISOString()
  };
  idx.memories = idx.memories.filter(m => m.key !== key);
  idx.memories.push(entry);
  saveIndex(idx);
  return entry;
}

function memoryGet(key) {
  const idx = loadIndex();
  return idx.memories.find(m => m.key === key) || null;
}

function memorySearch(query, limit = 10) {
  const idx = loadIndex();
  const q = query.toLowerCase();
  return idx.memories
    .filter(m => m.key.toLowerCase().includes(q) ||
                 m.content.toLowerCase().includes(q) ||
                 m.tags.some(t => t.toLowerCase().includes(q)))
    .slice(-limit)
    .reverse();
}

function memoryList(limit = 50) {
  const idx = loadIndex();
  return idx.memories.slice(-limit).reverse();
}

function memoryDelete(key) {
  const idx = loadIndex();
  const before = idx.memories.length;
  idx.memories = idx.memories.filter(m => m.key !== key);
  saveIndex(idx);
  return { deleted: before !== idx.memories.length, key };
}

// --- GPU Monitor ---
function pollGpu() {
  try {
    const vram = execSync('rocm-smi --showmemuse --csv 2>/dev/null', { encoding: 'utf8' }).trim();
    const temp = execSync('rocm-smi --showtemp 2>/dev/null', { encoding: 'utf8' }).trim();
    console.log(`[GPU] VRAM: ${vram.split('\n').pop() || 'N/A'} | TEMP: ${temp.split('\n').pop() || 'N/A'}`);
  } catch { /* ROCm not available */ }
}
setInterval(pollGpu, 10000);

// --- Forward request to upstream ---
async function forwardRequest(targetUrl, reqBody, reqHeaders = {}) {
  const response = await fetch(targetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...reqHeaders },
    body: JSON.stringify(reqBody)
  });
  const text = await response.text();
  return { ok: response.ok, status: response.status, text };
}

// --- Route request ---
async function routeRequest(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  // Health / status
  if (pathname === '/status') {
    const checks = await Promise.all(Object.entries(SERVICES).map(async ([name, svc]) => {
      try {
        const r = await fetch(`${svc.url}/status`, { method: 'GET', signal: AbortSignal.timeout(2000) });
        return { service: name, ok: r.ok, url: svc.url };
      } catch { return { service: name, ok: false, url: svc.url }; }
    }));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, gateway: 'unified', port: PORT, services: checks, memory_dir: MEMORY_DIR }));
    return;
  }

  // Memory commands
  if (pathname.startsWith('/memory/')) {
    const cmd = pathname.split('/memory/')[1];
    let body = '';
    for await (const chunk of req) body += chunk;
    const payload = body ? JSON.parse(body) : {};

    let result;
    switch (cmd) {
      case 'store':
        result = memoryStore(payload.key, payload.content, payload.tags || []);
        break;
      case 'get':
        result = memoryGet(payload.key);
        break;
      case 'search':
        result = memorySearch(payload.query, payload.limit);
        break;
      case 'list':
        result = memoryList(payload.limit);
        break;
      case 'delete':
        result = memoryDelete(payload.key);
        break;
      default:
        res.writeHead(404); res.end('memory command not found'); return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, command: cmd, result }));
    return;
  }

  // Chat completions → route to e2e-merge
  if (pathname === '/v1/chat/completions' || pathname === '/chat/completions') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);

    // Optional: inject memory context
    if (payload.inject_memory) {
      const mem = memorySearch(payload.inject_memory, 5);
      if (mem.length) {
        const contextMsg = { role: 'system', content: `Relevant memory:\n${mem.map(m => `- ${m.key}: ${m.content}`).join('\n')}` };
        payload.messages = [contextMsg, ...(payload.messages || [])];
      }
    }

    const result = await forwardRequest(`${SERVICES['e2e-merge'].url}/chat/completions`, payload);
    if (!result.ok) {
      res.writeHead(result.status, { 'Content-Type': 'application/json' });
      res.end(result.text);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(result.text);
    return;
  }

  // Models list → aggregate from all services
  if (pathname === '/v1/models' || pathname === '/models') {
    const allModels = [];
    for (const [svcName, svc] of Object.entries(SERVICES)) {
      try {
        const r = await fetch(`${svc.url}/models`, { method: 'GET', signal: AbortSignal.timeout(2000) });
        if (r.ok) {
          const data = await r.json();
          if (data.data) allModels.push(...data.data.map(m => ({ ...m, source: svcName })));
        }
      } catch {}
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: allModels }));
    return;
  }

  // Proxy other paths to appropriate service
  const serviceMap = {
    '/airflow': 'airflow',
    '/whatisthis': 'whatisthis',
    '/mode-chat': 'mode-chat',
    '/infinity': 'infinity',
    '/chocolate': 'chocolate',
    '/portal': 'chocolate',
    '/registry': 'chocolate',
    '/opencode': 'e2e-merge',
    '/dual-proxy': 'dual-proxy'
  };

  let targetService = null;
  for (const [prefix, svc] of Object.entries(serviceMap)) {
    if (pathname.startsWith(prefix)) {
      targetService = svc;
      break;
    }
  }

  if (!targetService) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found', path: pathname, available: Object.keys(serviceMap) }));
    return;
  }

  let body = '';
  for await (const chunk of req) body += chunk;
  const payload = body ? JSON.parse(body) : {};

  const targetUrl = `${SERVICES[targetService].url}${pathname.replace(`/${targetService}`, '') || '/'}`;
  const result = await forwardRequest(targetUrl, payload);

  res.writeHead(result.ok ? 200 : result.status, { 'Content-Type': 'application/json' });
  res.end(result.text);
}

// --- Server ---
const server = http.createServer(async (req, res) => {
  try {
    await routeRequest(req, res);
  } catch (e) {
    console.error('Gateway error:', e);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'gateway error', message: e.message }));
  }
});

server.listen(PORT, () => {
  console.log(`unified-gateway :${PORT}`);
  console.log(`Services: ${Object.keys(SERVICES).join(', ')}`);
  console.log(`Memory: ${MEMORY_DIR}`);
  console.log(`Memory commands: POST /memory/{store|get|search|list|delete}`);
  console.log(`Chat: POST /v1/chat/completions (→ e2e-merge)`);
  console.log(`Models: GET /v1/models (aggregated)`);
  console.log(`Status: GET /status`);
});