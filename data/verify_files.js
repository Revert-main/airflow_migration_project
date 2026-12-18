const base = 'http://127.0.0.1';
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name + (detail ? ' · ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' · ' + detail : '')); }
}
async function get(path) {
  const r = await fetch(base + path);
  const text = await r.text();
  return { status: r.status, text };
}
async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  let d = null;
  try { d = await r.json(); } catch (e) { d = null; }
  return { status: r.status, d };
}
function extractInlineScript(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
  const chunks = [];
  for (const tag of m) {
    const inner = tag.replace(/^<script>/, '').replace(/<\/script>$/, '');
    if (inner.includes('openFileDetail') || inner.includes('const $=id=>')) chunks.push(inner);
  }
  return chunks.join('\n');
}
(async () => {
  const page = await get('/files');
  ok('F1 GET /files 200', page.status === 200, 'status=' + page.status);
  const t = page.text;

  /* in-page detail viewer (not broken codex nav) */
  ok('F2 openFileDetail', t.includes('async function openFileDetail'));
  ok('F3 closeFileDetail', t.includes('function closeFileDetail'));
  ok('F4 bindFileLinks', t.includes('function bindFileLinks'));
  ok('F5 file-link class', t.includes('class="file-link"') && t.includes('data-path='));
  ok('F6 no broken encodeURI codex link', !t.includes("encodeURI('/codex?path="));
  ok('F7 encodeURIComponent path read', t.includes("encodeURIComponent(p)") && t.includes('/ide/read?path='));
  ok('F8 attr helper', t.includes('function attr('));
  ok('F9 back button', t.includes('closeFileDetail()'));
  ok('F10 token query kept', t.includes('dataSearchToken') && t.includes('token=YOUR_TOKEN'));

  /* ext filter without injection-prone onclick string */
  ok('F11 data-ext attr', t.includes('data-ext='));
  ok('F12 filterExt still exists', t.includes('function filterExt'));

  /* sql search still present */
  ok('F13 search fn', t.includes('async function search'));
  ok('F14 rebuild endpoint', t.includes('/files/rebuild'));

  /* inline JS syntax */
  const js = extractInlineScript(t);
  ok('F15 inline extracted', js.length > 800, 'len=' + js.length);
  ok('F16 no Buffer in browser', !/\bBuffer\b/.test(js));
  try {
    new Function(js);
    ok('F17 inline new Function', true);
  } catch (e) {
    ok('F17 inline new Function', false, e.message);
  }

  /* API still live */
  const sql = await post('/sql/exec', {
    sql: "SELECT path FROM file_inventory LIMIT 1",
    mode: 'FILES'
  });
  ok('F18 sql/exec ok', sql.status === 200 && sql.d && sql.d.ok, 'status=' + sql.status);

  /* /ide/read returns 200 for a real indexed file (or 400/404 with JSON — not 500) */
  const sample = (sql.d && sql.d.rows && sql.d.rows[0] && sql.d.rows[0][0]) || 'server.cjs';
  const rd = await get('/ide/read?path=' + encodeURIComponent(sample));
  ok('F19 ide/read not 500', rd.status !== 500, 'status=' + rd.status + ' path=' + sample);
  ok('F20 ide/read 200 or 4xx JSON', rd.status === 200 || (rd.status >= 400 && rd.status < 500), 'status=' + rd.status);

  /* codex deep-link boot */
  const codex = await get('/codex');
  ok('F21 codex 200', codex.status === 200);
  ok('F22 codex bootCodex path', codex.text.includes('bootCodex') && codex.text.includes("get('path')"));

  /* ide deep-link boot */
  const ide = await get('/ide');
  ok('F23 ide 200', ide.status === 200);
  ok('F24 ide open path query', ide.text.includes("get('path')") && ide.text.includes('openFile(p)'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('FILES_FAILED=' + fail); process.exit(1); }
  console.log('FILES_OK');
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.496Z  |  warped 2026-12-16T04:04:31.825Z (+00:00:17.113)  |  5.0x  |  saved 17.113s  |  real 00:00:08.556  |  modelled 00:00:25.669  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
