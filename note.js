'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const PORT = Number(process.env.NOTE_PORT || 8098);
const HOST = process.env.NOTE_HOST || '0.0.0.0';
const NOTES_FILE = process.env.NOTES_FILE || path.join(__dirname, 'notes.json');

function loadNotes() {
  try {
    const raw = fs.readFileSync(NOTES_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function saveNotes(notes) {
  fs.writeFileSync(NOTES_FILE, JSON.stringify(notes, null, 2), 'utf8');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); }
      catch (err) { reject(Object.assign(new Error('invalid json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function now() {
  return new Date().toISOString();
}

function makeId() {
  return typeof randomUUID === 'function'
    ? randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function filterNotes(notes, q) {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle) return notes;
  return notes.filter(note => [
    note.title,
    note.body,
    note.id,
    note.done ? 'done' : 'open',
    note.pinned ? 'pinned' : '',
  ].some(value => String(value || '').toLowerCase().includes(needle)));
}

function renderPage(notes, q) {
  const filtered = filterNotes(notes, q);
  const list = filtered.length === 0
    ? '<p class="empty">No notes.</p>'
    : filtered.map(note => `
      <article class="note ${note.done ? 'done' : ''} ${note.pinned ? 'pinned' : ''}">
        <header>
          <h2>${escapeHtml(note.title)}</h2>
          <div class="meta">${escapeHtml(note.updated || note.created || '')}</div>
        </header>
        <div class="body">${escapeHtml(note.body)}</div>
        <div class="actions">
          <button data-act="toggle" data-id="${escapeHtml(note.id)}">${note.done ? 'Reopen' : 'Done'}</button>
          <button data-act="pin" data-id="${escapeHtml(note.id)}">${note.pinned ? 'Unpin' : 'Pin'}</button>
          <button data-act="delete" data-id="${escapeHtml(note.id)}" class="danger">Delete</button>
        </div>
      </article>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>note.js</title>
  <style>
    :root { color-scheme: light; --bg:#f4f7f6; --card:#fff; --ink:#24313a; --muted:#6b7a84; --accent:#3498db; --danger:#c0392b; }
    body { margin:0; background:var(--bg); color:var(--ink); font-family:"Segoe UI",system-ui,sans-serif; }
    main { max-width:980px; margin:0 auto; padding:32px 18px; }
    h1 { margin:0 0 6px; font-size:30px; }
    .sub { color:var(--muted); margin:0 0 22px; }
    form, .note { background:var(--card); border:1px solid #e3e9ed; border-radius:14px; padding:16px; box-shadow:0 8px 24px rgba(0,0,0,.04); }
    form { display:grid; gap:10px; margin-bottom:22px; }
    input, textarea, button { font:inherit; }
    input, textarea { width:100%; box-sizing:border-box; border:1px solid #d7e0e5; border-radius:9px; padding:10px 12px; background:#fff; color:inherit; }
    textarea { min-height:110px; resize:vertical; }
    button { border:0; border-radius:9px; padding:9px 13px; background:var(--accent); color:#fff; cursor:pointer; }
    button.danger { background:var(--danger); }
    .toolbar { display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:16px; }
    .toolbar input { flex:1; min-width:220px; }
    .notes { display:grid; gap:12px; }
    .note { display:grid; gap:10px; }
    .note.pinned { border-left:4px solid #f1c40f; }
    .note.done { opacity:.65; }
    .note.done h2 { text-decoration:line-through; }
    h2 { margin:0; font-size:18px; }
    .meta { color:var(--muted); font-size:12px; }
    .body { white-space:pre-wrap; line-height:1.5; }
    .actions { display:flex; gap:8px; flex-wrap:wrap; }
    .actions button { background:#34495e; }
    .actions button.danger { background:var(--danger); }
    .empty { color:var(--muted); text-align:center; padding:28px; }
    a { color:var(--accent); }
  </style>
</head>
<body>
  <main>
    <h1>note.js</h1>
    <p class="sub">Simple web notes · JSON API · search · no dependencies</p>
    <form id="add">
      <input name="title" placeholder="Title" required>
      <textarea name="body" placeholder="Write note..."></textarea>
      <button type="submit">Add note</button>
    </form>
    <div class="toolbar">
      <input id="q" value="${escapeHtml(q || '')}" placeholder="Search title/body..." oninput="location.href='/?q='+encodeURIComponent(this.value)">
      <a href="/">Clear</a>
      <a href="/api/notes">JSON</a>
      <a href="/health">Health</a>
    </div>
    <div class="notes">${list}</div>
  </main>
  <script>
    document.getElementById('add').addEventListener('submit', async event => {
      event.preventDefault();
      const form = new FormData(event.target);
      await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: form.get('title'), body: form.get('body') })
      });
      location.href = '/';
    });
    document.addEventListener('click', async event => {
      const button = event.target.closest('button[data-act]');
      if (!button) return;
      const id = button.dataset.id;
      const act = button.dataset.act;
      if (act === 'delete') {
        if (!confirm('Delete note?')) return;
        await fetch('/api/notes/' + encodeURIComponent(id), { method: 'DELETE' });
      } else if (act === 'toggle') {
        await fetch('/api/notes/' + encodeURIComponent(id) + '/toggle', { method: 'POST' });
      } else if (act === 'pin') {
        await fetch('/api/notes/' + encodeURIComponent(id) + '/pin', { method: 'POST' });
      }
      location.reload();
    });
  </script>
</body>
</html>`;
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;

  if (req.method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, { ok: true, service: 'note.js', port: PORT });
  }

  if (req.method === 'GET' && pathname === '/') {
    const notes = loadNotes();
    const body = renderPage(notes, url.searchParams.get('q') || '');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(body);
  }

  if (req.method === 'GET' && pathname === '/api/notes') {
    const notes = filterNotes(loadNotes(), url.searchParams.get('q') || '');
    return sendJson(res, 200, { ok: true, count: notes.length, notes });
  }

  if (req.method === 'POST' && pathname === '/api/notes') {
    const body = await readBody(req);
    const title = String(body.title || '').trim();
    const text = String(body.body || '').trim();
    if (!title && !text) return sendJson(res, 400, { ok: false, error: 'title or body required' });
    const notes = loadNotes();
    const timestamp = now();
    const note = {
      id: makeId(),
      title: title || 'Untitled',
      body: text,
      done: false,
      pinned: false,
      created: timestamp,
      updated: timestamp,
    };
    notes.unshift(note);
    saveNotes(notes);
    return sendJson(res, 201, { ok: true, note });
  }

  const match = pathname.match(/^\/api\/notes\/([^/]+)(?:\/(toggle|pin))?$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const action = match[2];
    const notes = loadNotes();
    const index = notes.findIndex(note => note.id === id);
    if (index === -1) return sendJson(res, 404, { ok: false, error: 'note not found' });

    if (req.method === 'PUT') {
      const body = await readBody(req);
      const note = notes[index];
      if (body.title !== undefined) note.title = String(body.title || '').trim() || 'Untitled';
      if (body.body !== undefined) note.body = String(body.body || '').trim();
      if (body.done !== undefined) note.done = Boolean(body.done);
      if (body.pinned !== undefined) note.pinned = Boolean(body.pinned);
      note.updated = now();
      saveNotes(notes);
      return sendJson(res, 200, { ok: true, note });
    }

    if (req.method === 'POST' && action === 'toggle') {
      notes[index].done = !notes[index].done;
      notes[index].updated = now();
      saveNotes(notes);
      return sendJson(res, 200, { ok: true, note: notes[index] });
    }

    if (req.method === 'POST' && action === 'pin') {
      notes[index].pinned = !notes[index].pinned;
      notes[index].updated = now();
      saveNotes(notes);
      return sendJson(res, 200, { ok: true, note: notes[index] });
    }

    if (req.method === 'DELETE' && !action) {
      const [removed] = notes.splice(index, 1);
      saveNotes(notes);
      return sendJson(res, 200, { ok: true, removed });
    }
  }

  sendJson(res, 404, { ok: false, error: 'not found' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(err => {
    sendJson(res, err.status || 500, { ok: false, error: err.message || 'internal error' });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`note.js listening on http://${HOST}:${PORT}`);
  console.log(`notes file: ${NOTES_FILE}`);
});
