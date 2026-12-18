let dfFolder = 'dags';
let dfCurrent = null;

function dfSizeFmt(n) {
  if (n == null) return '—';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

async function dfList(folder) {
  dfFolder = folder || 'dags';
  $('dfFolder').value = dfFolder;
  const pill = $('dfPill');
  pill.textContent = 'loading'; pill.className = 'pill run';
  try {
    const r = await fetch(apiUrl('/api/dagfiles?folder=' + encodeURIComponent(dfFolder)));
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || ('HTTP ' + r.status));
    dfPaint(j.files || []);
    pill.textContent = 'OK'; pill.className = 'pill pass';
    $('dfCount').textContent = (j.total || 0) + ' files';
    $('dfTime').textContent = new Date().toLocaleTimeString();
  } catch (e) {
    pill.textContent = 'ERROR'; pill.className = 'pill fail';
    $('dfTable').innerHTML = '<div class="empty" style="color:var(--red)">' + esc(e.message) + '</div>';
  }
}

function dfPaint(files) {
  if (!files.length) { $('dfTable').innerHTML = '<div class="empty">this folder is empty</div>'; return; }
  const other = dfFolder === 'dags' ? 'retired' : 'dags';
  const verb = dfFolder === 'dags' ? 'retire' : 'import';
  let h = '<table><thead><tr><th>file</th><th>ext</th><th>size</th><th>modified</th><th></th></tr></thead><tbody>';
  files.forEach(f => {
    const n = encodeURIComponent(f.name);
    const dl = apiUrl('/api/dagfiles/download?folder=' + dfFolder + '&name=' + encodeURIComponent(f.name));
    h += '<tr><td style="font-family:Consolas,monospace">' + esc(f.name) + '</td>' +
      '<td>' + esc(f.ext || '—') + '</td>' +
      '<td>' + dfSizeFmt(f.size) + '</td>' +
      '<td>' + new Date(f.mtime).toLocaleString() + '</td>' +
      '<td style="white-space:nowrap">' +
      '<button class="btn cyan" onclick="dfOpen(\'' + n + '\')">open</button> ' +
      '<a class="btn" href="' + dl + '">download</a> ' +
      '<button class="btn" onclick="dfMove(\'' + n + '\',\'' + other + '\')">' + verb + '</button> ' +
      '<button class="btn warn" onclick="dfDel(\'' + n + '\')">delete</button>' +
      '</td></tr>';
  });
  $('dfTable').innerHTML = h + '</tbody></table>';
}

async function dfOpen(encName) {
  const name = decodeURIComponent(encName);
  try {
    const r = await fetch(apiUrl('/api/dagfiles/read?folder=' + dfFolder + '&name=' + encodeURIComponent(name)));
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || ('HTTP ' + r.status));
    dfCurrent = { folder: dfFolder, name: name };
    $('dfEdit').style.display = 'block';
    $('dfName').textContent = dfFolder + '/' + name;
    $('dfSize').textContent = dfSizeFmt(j.size);
    $('dfText').value = j.content == null ? '' : j.content;
    $('dfText').disabled = !j.text;
    $('dfSaveBtn').disabled = !j.text;
    $('dfNote').textContent = j.text ? 'text file — edit and save' : 'binary file — download it instead';
    $('dfText').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) { toast(e.message, 'warn'); }
}

async function dfSave() {
  if (!dfCurrent) return;
  try {
    const r = await fetch(apiUrl('/api/dagfiles/save'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder: dfCurrent.folder, name: dfCurrent.name, content: $('dfText').value })
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || ('HTTP ' + r.status));
    $('dfSize').textContent = dfSizeFmt(j.size);
    toast('saved ' + dfCurrent.name, 'ok');
    dfList(dfCurrent.folder);
  } catch (e) { toast(e.message, 'warn'); }
}

function dfClose() { dfCurrent = null; $('dfEdit').style.display = 'none'; }

async function dfMove(encName, to) {
  const name = decodeURIComponent(encName);
  try {
    const r = await fetch(apiUrl('/api/dagfiles/move'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: dfFolder, to: to, name: name })
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || ('HTTP ' + r.status));
    toast((to === 'dags' ? 'imported ' : 'retired ') + name, 'ok');
    dfClose();
    dfList(dfFolder);
  } catch (e) { toast(e.message, 'warn'); }
}

async function dfDel(encName) {
  const name = decodeURIComponent(encName);
  if (!confirm('delete ' + dfFolder + '/' + name + ' ?')) return;
  try {
    const r = await fetch(apiUrl('/api/dagfiles?folder=' + dfFolder + '&name=' + encodeURIComponent(name)), { method: 'DELETE' });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || ('HTTP ' + r.status));
    toast('deleted ' + name, 'ok');
    dfClose();
    dfList(dfFolder);
  } catch (e) { toast(e.message, 'warn'); }
}

async function dfUpload(input) {
  const files = Array.from(input.files || []);
  if (!files.length) return;
  let done = 0;
  for (const f of files) {
    try {
      const buf = await f.arrayBuffer();
      const r = await fetch(apiUrl('/api/dagfiles/upload?folder=' + dfFolder + '&name=' + encodeURIComponent(f.name)), {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: buf
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || ('HTTP ' + r.status));
      done++;
    } catch (e) { toast(f.name + ': ' + e.message, 'warn'); }
  }
  input.value = '';
  if (done) { toast('uploaded ' + done + ' file(s)', 'ok'); dfList(dfFolder); }
}

function dfNew() {
  const name = prompt('file name (any extension)', 'new_dag.py');
  if (!name) return;
  fetch(apiUrl('/api/dagfiles/save'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder: dfFolder, name: name, content: '' })
  }).then(r => r.json()).then(j => {
    if (!j.ok) throw new Error(j.error || 'save failed');
    dfList(dfFolder);
    dfOpen(encodeURIComponent(name));
  }).catch(e => toast(e.message, 'warn'));
}

function dfZip() {
  location.href = apiUrl('/api/dagfiles/zip?folder=' + dfFolder);
}

dfList('dags');

// time: real 2026-12-16T04:04:05.193Z  |  warped 2026-12-16T04:04:27.915Z (+00:00:14.507)  |  5.0x  |  saved 14.507s  |  real 00:00:07.253  |  modelled 00:00:21.760  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
