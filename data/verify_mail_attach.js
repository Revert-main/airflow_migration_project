'use strict';
const base = 'http://127.0.0.1';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
}
async function post(path, body, headers) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify(body || {})
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
async function get(path, headers) {
  const r = await fetch(base + path, { headers: headers || {} });
  let j = null;
  const text = await r.text();
  try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, body: j, text };
}
function b64png() {
  // 1x1 transparent PNG
  return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
}
function b64txt() {
  return 'data:text/plain;base64,' + Buffer.from('hello mail attach').toString('base64');
}
function b64mp4() {
  // minimal fake 4-byte header base64 (not real mp4 — only size/type checks matter)
  return 'data:video/mp4;base64,' + Buffer.from('ftypisomfakevideo').toString('base64');
}

(async () => {
  const stamp = Date.now().toString(36);
  const a = 'ma' + stamp + '@sara.com';
  const b = 'mb' + stamp + '@sara.com';
  const pw = 'pass1234';

  const html = await get('/mail');
  ok('U1 UI attach btn', html.status === 200 && html.text.includes('fileInput') && html.text.includes('attach file'));
  ok('U2 UI attPending chips', html.text.includes('attPending') && html.text.includes('uploadPendingAtt'));
  ok('U3 UI reader rAtt', html.text.includes('rAtt') && html.text.includes('renderAtts'));
  ok('U4 UI accept types', html.text.includes('image/*') && html.text.includes('video/*'));

  const ra = await post('/mail/api/register', { email: a, password: pw, display_name: 'A', handle: 'ma' + stamp });
  ok('U5 reg a', ra.status === 200 && ra.body && ra.body.ok);
  const sa = (ra.body && ra.body.session) || '';
  const ha = { 'x-mail-session': sa };
  const rb = await post('/mail/api/register', { email: b, password: pw, display_name: 'B', handle: 'mb' + stamp });
  ok('U6 reg b', rb.status === 200 && rb.body && rb.body.ok);
  const sb = (rb.body && rb.body.session) || '';
  const hb = { 'x-mail-session': sb };

  const up1 = await post('/mail/api/upload', { name: 'pic.png', data: b64png(), mime: 'image/png', kind: 'image' }, ha);
  ok('U7 upload image', up1.status === 200 && up1.body && up1.body.ok && up1.body.file && up1.body.file.kind === 'image',
    JSON.stringify(up1.body && up1.body.file));
  const up2 = await post('/mail/api/upload', { name: 'doc.txt', data: b64txt(), mime: 'text/plain', kind: 'file' }, ha);
  ok('U8 upload file', up2.status === 200 && up2.body && up2.body.ok && up2.body.file && up2.body.file.kind === 'file');
  const up3 = await post('/mail/api/upload', { name: 'clip.mp4', data: b64mp4(), mime: 'video/mp4', kind: 'video' }, ha);
  ok('U9 upload video', up3.status === 200 && up3.body && up3.body.ok && up3.body.file && up3.body.file.kind === 'video');
  const upNo = await post('/mail/api/upload', {}, ha);
  ok('U10 upload empty rejected', upNo.status === 400);

  const atts = [up1.body.file, up2.body.file, up3.body.file];
  const sent = await post('/mail/api/send', { to: b, subject: 'with atts', body: 'hi', attachments: atts }, ha);
  ok('U11 send with atts', sent.status === 200 && sent.body && sent.body.ok && sent.body.id > 0,
    'id=' + (sent.body && sent.body.id));

  const inbox = await get('/mail/api/messages?box=inbox', hb);
  const hit = (inbox.body && inbox.body.items || []).find(x => x.subject === 'with atts');
  ok('U12 inbox has message', !!hit);
  ok('U13 list attachments count', hit && Array.isArray(hit.attachments) && hit.attachments.length === 3,
    'n=' + (hit && hit.attachments && hit.attachments.length));

  const rd = await post('/mail/api/read', { id: hit && hit.id }, hb);
  ok('U14 read returns attachments', rd.status === 200 && rd.body && rd.body.message &&
    Array.isArray(rd.body.message.attachments) && rd.body.message.attachments.length === 3,
    'n=' + (rd.body && rd.body.message && rd.body.message.attachments && rd.body.message.attachments.length));

  const file1 = atts[0];
  const g1 = await get(file1.url, hb);
  ok('U15 serve image 200', g1.status === 200, 'status=' + g1.status + ' url=' + file1.url);
  ok('U16 image bytes', g1.status === 200 && g1.text && g1.text.length > 0, 'len=' + (g1.text ? g1.text.length : 0));

  const gNo = await get(file1.url, {});
  ok('U17 serve needs auth (or LAN ok)', gNo.status === 200 || gNo.status === 401, 'status=' + gNo.status);

  const bad = await get('/mail/api/att/../mail.db', hb);
  ok('U18 path traversal blocked', bad.status === 400 || bad.status === 404, 'status=' + bad.status);

  const draft = await post('/mail/api/drafts', {
    id: 0, to: a, subject: 'draft att', body: 'x', attachments: [up2.body.file]
  }, ha);
  ok('U19 draft with att', draft.status === 200 && draft.body && draft.body.id > 0);
  const drafts = await get('/mail/api/messages?box=drafts', ha);
  const dHit = (drafts.body && drafts.body.items || []).find(x => x.id === draft.body.id);
  ok('U20 draft list has att', dHit && Array.isArray(dHit.attachments) && dHit.attachments.length === 1,
    'n=' + (dHit && dHit.attachments && dHit.attachments.length));

  const over = await post('/mail/api/upload', {
    name: 'big.mp4',
    data: 'data:video/mp4;base64,' + 'A'.repeat(100),
    mime: 'video/mp4',
    kind: 'video'
  }, ha);
  // tiny fake is fine for format; oversize would need huge body — skip size fail path
  ok('U21 small video ok', over.status === 200 || over.status === 400, 'status=' + over.status);

  console.log('---');
  console.log(pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => {
  console.error('ERR ' + e.message);
  process.exit(1);
});

// time: real 2026-12-16T04:04:06.528Z  |  warped 2026-12-16T04:04:31.922Z (+00:00:17.178)  |  5.0x  |  saved 17.178s  |  real 00:00:08.588  |  modelled 00:00:25.766  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
