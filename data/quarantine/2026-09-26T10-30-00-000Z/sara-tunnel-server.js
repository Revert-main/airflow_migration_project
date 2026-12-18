// sara-tunnel-server.js — public side of the SARA tunnel (our own ngrok/playit replacement).
//
// Single control+data port. The agent dials OUTBOUND here, so it needs no
// port-forward on its side. Public listeners forward inbound connections
// through pooled agent data channels to the agent's local target.
// No accounts, no cards, no dashboard — one shared secret.
//
// Usage:
//   node sara-tunnel-server.js --port 4100 --secret <secret> --tunnel smtp:4125 [--tunnel web:4180]
//
// Protocol (every header is one JSON line terminated by \n, then raw bytes):
//   agent -> server: {type:"register", secret, tunnels:[names], pool:N}
//   server -> agent: {type:"registered", ok:true} | {type:"error", error}
//   both ways:       {type:"ping"} / {type:"pong"} (agent pings every 20s, 60s timeout)
//   server -> agent: {type:"need-stream", tunnel, count} (pool empty, open more)
//   agent -> server: {type:"stream", id, tunnel} then raw bytes
//
// Deploy note: run this on any machine with a public IP. Open --port plus each
// public tunnel port in that machine's firewall.

const net = require('net');
const crypto = require('crypto');

function parseArgs(argv) {
  const o = { port: 4100, secret: '', tunnels: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') o.port = parseInt(argv[++i], 10) || 4100;
    else if (a === '--secret') o.secret = String(argv[++i] || '');
    else if (a === '--tunnel') {
      const t = String(argv[++i] || '').split(':');
      if (t.length !== 2 || !t[0] || !parseInt(t[1], 10)) {
        console.error('bad --tunnel, want name:publicPort, got: ' + argv[i]);
        process.exit(2);
      }
      o.tunnels.push({ name: t[0], publicPort: parseInt(t[1], 10) });
    } else if (a === '--help' || a === '-h') {
      console.log('usage: node sara-tunnel-server.js --port 4100 --secret <secret> --tunnel <name:publicPort> [...]');
      process.exit(0);
    }
  }
  if (!o.secret) { console.error('missing --secret'); process.exit(2); }
  if (!o.tunnels.length) { console.error('missing --tunnel <name:publicPort>'); process.exit(2); }
  return o;
}

const CFG = parseArgs(process.argv);

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  if (x.length !== y.length) return false;
  try { return crypto.timingSafeEqual(x, y); } catch (e) { return false; }
}

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}

// tunnelName -> { cfg, agents: Set<controlSock>, pool: Array<{sock, id, rest}>, waiting: Array<net.Socket> }
const tunnels = new Map();
for (const t of CFG.tunnels) {
  tunnels.set(t.name, { cfg: t, agents: new Set(), pool: [], waiting: [] });
}

function readHeader(sock, cb) {
  let buf = Buffer.alloc(0);
  const onData = (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    const i = buf.indexOf(10);
    if (i >= 0) {
      sock.removeListener('data', onData);
      let line = null;
      try { line = JSON.parse(buf.slice(0, i).toString('utf8')); } catch (e) { sock.destroy(); return; }
      cb(line, buf.slice(i + 1));
    }
  };
  sock.on('data', onData);
  sock.on('error', () => {});
}

function pipePair(a, b, label) {
  let closed = false;
  const done = () => {
    if (closed) return;
    closed = true;
    try { a.destroy(); } catch (e) {}
    try { b.destroy(); } catch (e) {}
  };
  a.on('error', done);
  b.on('error', done);
  a.on('close', done);
  b.on('close', done);
  a.pipe(b);
  b.pipe(a);
  log('pipe', label);
}

const POOL_MAX_IDLE_MS = 45000;

function assignWaiting(t) {
  const now = Date.now();
  t.pool = t.pool.filter(s => {
    if (s.sock.destroyed || (now - s.at) > POOL_MAX_IDLE_MS) {
      try { s.sock.destroy(); } catch (e) {}
      return false;
    }
    return true;
  });
  while (t.waiting.length && t.pool.length) {
    const inbound = t.waiting.shift();
    const slot = t.pool.shift();
    if (inbound.destroyed) continue;
    if (slot.sock.destroyed) continue;
    if (slot.rest && slot.rest.length) {
      try { inbound.write(slot.rest); } catch (e) {}
    }
    pipePair(inbound, slot.sock, t.cfg.name + '/' + slot.id);
  }
  if (t.waiting.length) {
    for (const ctl of t.agents) {
      try { ctl.write(JSON.stringify({ type: 'need-stream', tunnel: t.cfg.name, count: t.waiting.length }) + '\n'); } catch (e) {}
    }
  }
}

// ---------- single agent port: first header decides control vs stream ----------
const agentServer = net.createServer((sock) => {
  sock.setNoDelay(true);
  sock.on('error', () => {});
  readHeader(sock, (msg, rest) => {
    if (!msg || typeof msg.type !== 'string') { sock.destroy(); return; }
    if (msg.type === 'stream') return handleStream(sock, msg, rest);
    if (msg.type === 'register') return handleControl(sock, msg);
    sock.destroy();
  });
});

function handleControl(sock, msg) {
  if (!safeEqual(msg.secret, CFG.secret)) {
    try { sock.write(JSON.stringify({ type: 'error', error: 'bad auth' }) + '\n'); } catch (e) {}
    sock.destroy();
    log('control rejected (bad auth)');
    return;
  }
  const names = Array.isArray(msg.tunnels) ? msg.tunnels : [];
  const registered = [];
  for (const n of names) {
    const t = tunnels.get(String(n));
    if (t) { t.agents.add(sock); registered.push(t.cfg.name); }
  }
  let aliveTimer = null;
  const touch = () => {
    if (aliveTimer) clearTimeout(aliveTimer);
    aliveTimer = setTimeout(() => { try { sock.destroy(); } catch (e) {} }, 60000);
  };
  touch();
  sock.on('close', () => {
    if (aliveTimer) clearTimeout(aliveTimer);
    for (const t of tunnels.values()) t.agents.delete(sock);
  });
  try { sock.write(JSON.stringify({ type: 'registered', ok: true, tunnels: registered }) + '\n'); } catch (e) {}
  log('agent registered tunnels=[' + registered.join(',') + ']');
  let buf = Buffer.alloc(0);
  sock.on('data', (chunk) => {
    touch();
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      const i = buf.indexOf(10);
      if (i < 0) break;
      let m = null;
      try { m = JSON.parse(buf.slice(0, i).toString('utf8')); } catch (e) {}
      buf = buf.slice(i + 1);
      if (m && m.type === 'ping') {
        try { sock.write(JSON.stringify({ type: 'pong' }) + '\n'); } catch (e) {}
      }
    }
  });
}

function handleStream(sock, msg, rest) {
  if (!msg.id || !msg.tunnel) { sock.destroy(); return; }
  const t = tunnels.get(String(msg.tunnel));
  if (!t) { sock.destroy(); return; }
  t.pool.push({ sock, id: String(msg.id), rest, at: Date.now() });
  sock.on('close', () => {
    t.pool = t.pool.filter(s => s.sock !== sock);
  });
  assignWaiting(t);
}

// ---------- public listeners ----------
for (const t of CFG.tunnels) {
  const st = tunnels.get(t.name);
  const pub = net.createServer((inbound) => {
    inbound.setNoDelay(true);
    inbound.on('error', () => {});
    if (!st.pool.length && st.agents.size === 0) {
      inbound.destroy();
      return;
    }
    st.waiting.push(inbound);
    const timer = setTimeout(() => {
      st.waiting = st.waiting.filter(s => s !== inbound);
      try { inbound.destroy(); } catch (e) {}
    }, 15000);
    inbound.on('close', () => {
      clearTimeout(timer);
      st.waiting = st.waiting.filter(s => s !== inbound);
    });
    assignWaiting(st);
  });
  pub.on('error', (e) => log('public listen error', t.name, e.message));
  pub.listen(t.publicPort, '0.0.0.0', () => log('public', t.name, 'listening 0.0.0.0:' + t.publicPort));
}

agentServer.on('error', (e) => { console.error('agent listen error: ' + e.message); process.exit(1); });
agentServer.listen(CFG.port, '0.0.0.0', () => log('agent listening 0.0.0.0:' + CFG.port));
log('sara-tunnel-server up · tunnels=' + CFG.tunnels.map(t => t.name + ':' + t.publicPort).join(','));

// time: real 2026-12-16T04:04:06.077Z  |  warped 2026-12-16T04:04:30.567Z (+00:00:16.274)  |  5.0x  |  saved 16.274s  |  real 00:00:08.137  |  modelled 00:00:24.411  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
