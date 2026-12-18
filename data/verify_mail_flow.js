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
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
async function del(path, headers) {
  const r = await fetch(base + path, { method: 'DELETE', headers: headers || {} });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}

(async () => {
  const stamp = Date.now().toString(36);
  const alice = 'fa' + stamp + '@sara.com';
  const bob = 'fb' + stamp + '@sara.com';
  const pw = 'pass1234';

  const html = await (await fetch(base + '/mail')).text();
  ok('M1 drafts nav', html.includes('navDrafts') && html.includes("loadBox('drafts')"));
  ok('M2 trash nav', html.includes('navTrash') && html.includes("loadBox('trash')"));
  ok('M3 save draft btn', html.includes('doSaveDraft') && html.includes('save draft'));
  ok('M4 restore/purge', html.includes('restoreCurrent') && html.includes('purgeCurrent'));
  ok('M5 domain wired', html.includes('let DOMAIN') && html.includes('d.domain') && html.includes('applyDomainLabels'));
  ok('M6 E: storage note', html.includes('whoisthis_db') && html.includes('mail.db') && html.includes('portal'));

  const ra = await post('/mail/api/register', { email: alice, password: pw, display_name: 'Alice', handle: 'fa' + stamp });
  ok('R1 register alice', ra.status === 200 && ra.body && ra.body.ok, 'email=' + alice);
  const sa = (ra.body && ra.body.session) || '';
  const ha = { 'x-mail-session': sa };

  const rb = await post('/mail/api/register', { email: bob, password: pw, display_name: 'Bob', handle: 'fb' + stamp });
  ok('R2 register bob', rb.status === 200 && rb.body && rb.body.ok, 'email=' + bob);
  const sb = (rb.body && rb.body.session) || '';
  const hb = { 'x-mail-session': sb };

  const sent = await post('/mail/api/send', { to: bob, subject: 'hello bob', body: 'from alice' }, ha);
  ok('S1 send alice→bob', sent.status === 200 && sent.body && sent.body.ok && sent.body.id > 0 && sent.body.to === bob,
    'id=' + (sent.body && sent.body.id) + ' to=' + (sent.body && sent.body.to));

  const inbox = await get('/mail/api/messages?box=inbox', hb);
  const hitIn = (inbox.body && inbox.body.items || []).find(x => x.subject === 'hello bob');
  ok('S2 bob inbox', inbox.status === 200 && !!hitIn, 'n=' + (inbox.body && inbox.body.items && inbox.body.items.length));
  ok('S3 counts trash/drafts', inbox.body && inbox.body.counts && 'trash' in inbox.body.counts && 'drafts' in inbox.body.counts,
    JSON.stringify(inbox.body && inbox.body.counts));

  const outbox = await get('/mail/api/messages?box=outbox', ha);
  const hitOut = (outbox.body && outbox.body.items || []).find(x => x.subject === 'hello bob');
  ok('S4 alice outbox', outbox.status === 200 && !!hitOut);

  const draft = await post('/mail/api/drafts', { id: 0, to: bob, subject: 'draft sub', body: 'draft body' }, ha);
  ok('D1 save draft', draft.status === 200 && draft.body && draft.body.id > 0, 'id=' + (draft.body && draft.body.id));
  const drafts = await get('/mail/api/messages?box=drafts', ha);
  const hitDraft = (drafts.body && drafts.body.items || []).find(x => x.id === draft.body.id);
  ok('D2 list drafts', drafts.status === 200 && !!hitDraft, 'n=' + (drafts.body && drafts.body.items && drafts.body.items.length));

  const dUpd = await post('/mail/api/drafts', { id: draft.body.id, to: bob, subject: 'draft sub2', body: 'draft body2' }, ha);
  ok('D3 upsert draft', dUpd.status === 200 && dUpd.body && dUpd.body.id === draft.body.id && dUpd.body.updated === true);

  const sendDraft = await post('/mail/api/send', { to: bob, subject: 'from draft', body: 'sent via draft', draft_id: draft.body.id }, ha);
  ok('S5 send deletes draft', sendDraft.status === 200 && sendDraft.body && sendDraft.body.draft_deleted === true);
  const drafts2 = await get('/mail/api/messages?box=drafts', ha);
  ok('D4 draft gone after send', !(drafts2.body && drafts2.body.items || []).some(x => x.id === draft.body.id));

  const dDelDraft = await post('/mail/api/drafts', { id: 0, to: bob, subject: 'tmp', body: 'x' }, ha);
  const delDraft = await del('/mail/api/drafts/' + dDelDraft.body.id, ha);
  ok('D5 DELETE draft', delDraft.status === 200 && delDraft.body && delDraft.body.deleted === 1);

  const read = await post('/mail/api/read', { id: hitIn.id }, hb);
  ok('R3 read as bob', read.status === 200 && read.body && read.body.message && read.body.message.id === hitIn.id);

  const delIn = await post('/mail/api/delete', { id: hitIn.id, box: 'inbox' }, hb);
  ok('T1 delete→trash', delIn.status === 200 && delIn.body && delIn.body.trash === true && delIn.body.counts.trash >= 1);

  const trash = await get('/mail/api/messages?box=trash', hb);
  const hitTrash = (trash.body && trash.body.items || []).find(x => x.id === hitIn.id);
  ok('T2 trash list', trash.status === 200 && !!hitTrash && hitTrash.side === 'to', 'side=' + (hitTrash && hitTrash.side));

  const inbox2 = await get('/mail/api/messages?box=inbox', hb);
  ok('T3 gone from inbox', !(inbox2.body && inbox2.body.items || []).some(x => x.id === hitIn.id));

  const restore = await post('/mail/api/restore', { id: hitIn.id }, hb);
  ok('T4 restore', restore.status === 200 && restore.body && restore.body.restored >= 1);
  const inbox3 = await get('/mail/api/messages?box=inbox', hb);
  ok('T5 back in inbox', (inbox3.body && inbox3.body.items || []).some(x => x.id === hitIn.id));

  const delOut = await post('/mail/api/delete', { id: hitOut.id, box: 'outbox' }, ha);
  ok('T6 outbox delete', delOut.status === 200 && delOut.body && delOut.body.trash === true);
  const trash2 = await get('/mail/api/messages?box=trash', ha);
  ok('T7 outbox in alice trash', (trash2.body && trash2.body.items || []).some(x => x.id === hitOut.id));

  const purge = await post('/mail/api/purge', { id: hitIn.id }, hb);
  ok('P1 purge (2 sides → hard)', purge.status === 200 && purge.body && purge.body.purged >= 1);
  const trash3 = await get('/mail/api/messages?box=trash', hb);
  ok('P2 purged from trash', !(trash3.body && trash3.body.items || []).some(x => x.id === hitIn.id));

  const boot = await get('/mail/api/bootstrap');
  ok('B1 bootstrap db path', boot.status === 200 && boot.body && boot.body.db && boot.body.db.indexOf('mail.db') !== -1,
    boot.body && boot.body.db);

  const accounts = await get('/mail/api/accounts');
  ok('B2 accounts on E db', accounts.status === 200 && accounts.body && accounts.body.db && accounts.body.db.indexOf('mail.db') !== -1);

  try { await post('/mail/api/logout', {}, ha); } catch (e) {}
  try { await post('/mail/api/logout', {}, hb); } catch (e) {}

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'MAIL_FLOW_OK' : 'MAIL_FLOW_FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.532Z  |  warped 2026-12-16T04:04:31.933Z (+00:00:17.185)  |  5.0x  |  saved 17.185s  |  real 00:00:08.592  |  modelled 00:00:25.777  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
