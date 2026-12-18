'use strict';
/* verify E: storage · local server · local HTML update */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const STORE = 'E:\\whoisthis_db\\storage';

function request(method, p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1', port: 80, path: p, method, family: 4,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(buf); } catch (e) { /* plain */ }
        resolve({ status: res.statusCode, body: buf, json });
      });
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
    if (data) req.write(data);
    req.end();
  });
}

function ok(cond, label, detail) {
  if (!cond) {
    console.log('FAIL · ' + label + (detail ? ' · ' + detail : ''));
    process.exitCode = 1;
    return false;
  }
  console.log('OK · ' + label + (detail ? ' · ' + detail : ''));
  return true;
}

async function main() {
  await request('GET', '/tools/health');

  ok(fs.existsSync(STORE), 'E storage root exists', STORE);

  const page = await request('GET', '/estore');
  ok(page.status === 200, 'GET /estore', 'status=' + page.status);
  const html = page.body || '';
  ok(/estore|e-storage/i.test(html), 'page is estore');
  ok(/api\/estore/.test(html), 'page calls /api/estore');
  ok(/saveFile|append/.test(html), 'page has save/append update');
  ok(/data\.json|JSON records/i.test(html), 'page has JSON records');
  ok(/whoisthis_db\\storage|whoisthis_db.storage/.test(html.replace(/\\\\/g, '\\')), 'page mentions E storage path');

  const page2 = await request('GET', '/e');
  ok(page2.status === 200, 'GET /e alias', 'status=' + page2.status);

  /* overview */
  const ov = await request('GET', '/api/estore');
  ok(ov.status === 200 && ov.json && ov.json.ok, 'GET /api/estore');
  ok(ov.json && ov.json.root === STORE || (ov.json && /whoisthis_db.storage/.test(String(ov.json.root).replace(/\\\\/g,'\\'))), 'root is E storage', ov.json && ov.json.root);
  ok(ov.json && ov.json.counts && ov.json.counts.files >= 1, 'has files', ov.json && ov.json.counts && ov.json.counts.files);
  ok(ov.json && ov.json.drive && ov.json.drive.drive === 'E:', 'drive E: stats', ov.json && ov.json.drive && ov.json.drive.free_gb);
  ok(Array.isArray(ov.json && ov.json.db_top), 'db_top listing');

  /* list root */
  const ls = await request('GET', '/api/estore/list?path=');
  ok(ls.status === 200 && ls.json && ls.json.ok, 'list root');
  ok(ls.json && Array.isArray(ls.json.entries) && ls.json.entries.length >= 1, 'root entries', ls.json && ls.json.entries && ls.json.entries.length);

  /* write via server (HTML update path) */
  const name = 'verify_e_' + Date.now().toString(36) + '.txt';
  const w = await request('POST', '/api/estore/write', { path: name, content: 'hello E storage\n' });
  ok(w.status === 200 && w.json && w.json.ok, 'write file', w.json && w.json.path);
  ok(fs.existsSync(path.join(STORE, name)), 'file on E: disk', name);
  ok(fs.readFileSync(path.join(STORE, name), 'utf8').includes('hello E'), 'file content on disk');

  /* read back */
  const r1 = await request('GET', '/api/estore/read?path=' + encodeURIComponent(name));
  ok(r1.status === 200 && r1.json && r1.json.ok, 'read file');
  ok(r1.json && /hello E/.test(r1.json.content), 'read content', r1.json && r1.json.content && r1.json.content.slice(0, 20));

  /* append update */
  const ap = await request('POST', '/api/estore/write', { path: name, content: 'appended\n', append: true });
  ok(ap.json && ap.json.ok, 'append update');
  const r2 = await request('GET', '/api/estore/read?path=' + encodeURIComponent(name));
  ok(/appended/.test(r2.json && r2.json.content || ''), 'append visible on disk');

  /* mkdir + nested write */
  const mk = await request('POST', '/api/estore/mkdir', { path: 'docs/verify' });
  ok(mk.status === 200 && mk.json && mk.json.ok, 'mkdir docs/verify');
  const nw = await request('POST', '/api/estore/write', { path: 'docs/verify/inner.json', content: '{"a":1}' });
  ok(nw.json && nw.json.ok, 'nested write', nw.json && nw.json.path);
  ok(fs.existsSync(path.join(STORE, 'docs', 'verify', 'inner.json')), 'nested file on disk');

  /* path traversal blocked */
  const bad = await request('GET', '/api/estore/read?path=../../../Windows/win.ini');
  ok(bad.status >= 400 || (bad.json && bad.json.error), 'traversal blocked', bad.json && bad.json.error);

  /* JSON records CRUD */
  const push = await request('POST', '/api/estore/data', { op: 'push', record: { title: 'estore-verify' } });
  ok(push.status === 200 && push.json && push.json.ok, 'data push', 'count=' + (push.json && push.json.count));
  ok(push.json && push.json.records.some(r => r.title === 'estore-verify'), 'record present');
  const id = push.json.records[push.json.records.length - 1].id;
  const ups = await request('POST', '/api/estore/data', { op: 'upsert', id, record: { title: 'updated' } });
  ok(ups.json && ups.json.records.find(r => r.id === id && r.title === 'updated'), 'data upsert');
  const getData = await request('GET', '/api/estore/data');
  ok(getData.json && getData.json.count >= 1, 'data get', 'count=' + (getData.json && getData.json.count));
  ok(fs.existsSync(path.join(STORE, 'data.json')), 'data.json on disk');
  ok(fs.existsSync('E:\\whoisthis_db\\data.json'), 'mirror E:\\whoisthis_db\\data.json');
  const del = await request('POST', '/api/estore/data', { op: 'delete', id });
  ok(del.json && !del.json.records.find(r => r.id === id), 'data delete');

  /* delete file */
  const delF = await request('DELETE', '/api/estore?path=' + encodeURIComponent(name));
  ok(delF.status === 200 && delF.json && delF.json.ok, 'delete file');
  ok(!fs.existsSync(path.join(STORE, name)), 'file gone from disk');

  /* help + hub */
  const help = await request('POST', '/api/whoisthis/chat', { message: 'help' });
  const helpTxt = (help.json && (help.json.response || help.json.reply)) || '';
  ok(/estore|storage/i.test(helpTxt), 'help lists estore');

  const hub = await request('GET', '/hub');
  ok(/estore/.test(hub.body || ''), 'hub links estore');

  /* chat open estore */
  const open = await request('POST', '/api/whoisthis/chat', { message: 'open estore' });
  ok(open.json && /estore|\/estore/.test(String(open.json.response || open.json.reply || '') + String(open.json.open || '')), 'chat open estore',
    'reply=' + String((open.json && (open.json.response || open.json.reply)) || '').slice(0, 60));

  console.log(process.exitCode ? 'ESTORE_FAIL' : 'ESTORE_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.490Z  |  warped 2026-12-16T04:04:31.807Z (+00:00:17.102)  |  5.0x  |  saved 17.102s  |  real 00:00:08.550  |  modelled 00:00:25.652  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
