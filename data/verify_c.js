const { ownerPassword } = require('./_secrets.cjs');
const http = require('http');
const fs = require('fs');
const path = require('path');

function call(method, p, body, session) {
  return new Promise((resolve) => {
    const data = body !== undefined ? JSON.stringify(body) : null;
    const headers = { 'content-type': 'application/json' };
    if (data) headers['content-length'] = Buffer.byteLength(data);
    if (session) headers['x-mail-session'] = session;
    const r = http.request({ host: '127.0.0.1', port: 80, path: p, method, headers }, (res) => {
      let b = '';
      res.on('data', (d) => { if (b.length < 400000) b += d; });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(b); } catch (e) {}
        resolve({ status: res.statusCode, json: j, body: b });
      });
    });
    r.on('error', (e) => resolve({ status: 0, json: null, body: e.message }));
    r.setTimeout(30000, () => { r.destroy(); resolve({ status: 0, json: null, body: 'timeout' }); });
    if (data) r.write(data);
    r.end();
  });
}

const checks = [];
function add(name, ok, info) { checks.push({ name, ok: !!ok, info: String(info || '').slice(0, 220) }); }

const TS = Date.now().toString(36);
const MAIL_A = 'iso-a' + TS + '@sara.com';
const MAIL_B = 'iso-b' + TS + '@sara.com';
const PW = 'iso-test-pass-1';
const OWNER_MAIL = 'whatisthis@sara.com';
const OWNER_PW = require('./_secrets.cjs').ownerPassword();

let sessA = '', sessB = '', sessOwner = '';
let uidA = 0, uidB = 0;
let idA = '', idB = '';
let handleA = '', handleB = '';
let ownerLoginOk = false;

const PORTAL = 'E:\\whoisthis_db\\portal';
const PROJECT = 'F:\\Users\\User\\airflow_migration_project';

function has(hay, needle) { return String(hay || '').indexOf(needle) !== -1; }
function ids(json) { return ((json && json.todos) || []).map(t => t.id); }
function titles(json) { return ((json && json.todos) || []).map(t => t.title); }
function memKeys(json) { return ((json && json.items) || []).map(m => m.key); }

let idchatSnapshot = null;
try {
  const uf0 = path.join(PROJECT, 'infinity_memory', 'idchat_users.json');
  if (fs.existsSync(uf0)) idchatSnapshot = fs.readFileSync(uf0, 'utf8');
} catch (e) { /* snapshot optional */ }

async function cleanup() {
  const errs = [];
  const sqlRetry = (fn, tries) => {
    let last = null;
    for (let i = 0; i < (tries || 6); i++) {
      try { return fn(); } catch (e) { last = e; }
    }
    throw last;
  };
  // chat test rows (dedicated test channel only) + test memory rows
  try {
    const { DatabaseSync } = require('node:sqlite');
    sqlRetry(() => {
      const db = new DatabaseSync(path.join(PROJECT, 'infinity_memory', 'sara_sql.db'));
      try {
        db.exec("DELETE FROM chat_messages WHERE channel = 'iso_test'");
        if (uidA) db.prepare('DELETE FROM bot_memory WHERE user_id = ?').run(uidA);
        if (uidB) db.prepare('DELETE FROM bot_memory WHERE user_id = ?').run(uidB);
      } finally { db.close(); }
    });
  } catch (e) { errs.push('sql:' + e.message); }
  // todos test rows
  try {
    const tf = path.join(PROJECT, 'infinity_memory', 'todos.json');
    if (fs.existsSync(tf)) {
      const list = JSON.parse(fs.readFileSync(tf, 'utf8'));
      const keep = list.filter(t => !(t && typeof t.title === 'string' && t.title.indexOf('ISO_TODO_') === 0));
      if (keep.length !== list.length) fs.writeFileSync(tf, JSON.stringify(keep, null, 2), 'utf8');
    }
  } catch (e) { errs.push('todos:' + e.message); }
  // per-user sidecars + backups + profiles
  for (const uid of [uidA, uidB]) {
    if (!uid) continue;
    for (const f of ['prefs_u' + uid + '.json', 'search_history_u' + uid + '.json', 'sound_lab_u' + uid + '.json']) {
      try { const p = path.join(PORTAL, f); if (fs.existsSync(p)) fs.unlinkSync(p); } catch (e) { errs.push(f + ':' + e.message); }
    }
    try { const p = 'E:\\whoisthis_db\\memory_backup\\latest_u' + uid + '.json'; if (fs.existsSync(p)) fs.unlinkSync(p); } catch (e) { errs.push('mem:' + e.message); }
  }
  for (const m of [MAIL_A, MAIL_B]) {
    try { const p = path.join(PORTAL, 'profiles', m.toLowerCase().replace(/[^a-z0-9._@+-]/g, '_') + '.json'); if (fs.existsSync(p)) fs.unlinkSync(p); } catch (e) { errs.push('prof:' + e.message); }
  }
  // idchat users created by register (restore pre-test snapshot)
  try {
    const uf = path.join(PROJECT, 'infinity_memory', 'idchat_users.json');
    if (idchatSnapshot !== null && fs.existsSync(uf)) {
      fs.writeFileSync(uf, idchatSnapshot, 'utf8');
    }
  } catch (e) { errs.push('idchat:' + e.message); }
  // mail accounts + sessions
  try {
    const { DatabaseSync } = require('node:sqlite');
    sqlRetry(() => {
      const mdb = new DatabaseSync(path.join(PORTAL, 'mail.db'));
      try {
        for (const m of [MAIL_A, MAIL_B]) {
          mdb.prepare('DELETE FROM mail_sessions WHERE email = ?').run(m);
          mdb.prepare('DELETE FROM mail_accounts WHERE email = ?').run(m);
        }
      } finally { mdb.close(); }
    });
  } catch (e) { errs.push('mail:' + e.message); }
  return errs;
}

(async () => {
  // ---- setup: register 2 users + owner login ----
  let r = await call('POST', '/mail/api/register', { email: MAIL_A, password: PW, display_name: 'IsoA' });
  add('SETUP register A', r.status === 200 && r.json && r.json.ok && r.json.session, 'status=' + r.status + ' id=' + (r.json && r.json.id));
  if (r.json && r.json.session) { sessA = r.json.session; uidA = Number(r.json.id) || 0; idA = r.json.id; handleA = r.json.handle || ''; }

  r = await call('POST', '/mail/api/register', { email: MAIL_B, password: PW, display_name: 'IsoB' });
  add('SETUP register B', r.status === 200 && r.json && r.json.ok && r.json.session, 'status=' + r.status + ' id=' + (r.json && r.json.id));
  if (r.json && r.json.session) { sessB = r.json.session; uidB = Number(r.json.id) || 0; idB = r.json.id; handleB = r.json.handle || ''; }

  add('SETUP distinct uids', uidA > 0 && uidB > 0 && uidA !== uidB, 'uidA=' + uidA + ' uidB=' + uidB);

  r = await call('POST', '/mail/api/login', { email: OWNER_MAIL, password: OWNER_PW });
  ownerLoginOk = r.status === 200 && r.json && r.json.ok && !!r.json.session;
  if (ownerLoginOk) sessOwner = r.json.session;
  add('SETUP owner login', ownerLoginOk, 'status=' + r.status + (ownerLoginOk ? ' session ok' : ' ' + String(r.body).slice(0, 80)));

  // ---- health ----
  r = await call('GET', '/api/whoisthis/status');
  add('H1 status 200', r.status === 200, 'status=' + r.status);

  // ---- chat isolation ----
  const anon = undefined;
  r = await call('POST', '/api/whoisthis/chat/log', { channel: 'iso_test', user: 'MARK_A_' + TS, reply: 'RA_' + TS }, sessA);
  add('C1 A logs chat', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);
  r = await call('POST', '/api/whoisthis/chat/log', { channel: 'iso_test', user: 'MARK_B_' + TS, reply: 'RB_' + TS }, sessB);
  add('C2 B logs chat', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);
  r = await call('POST', '/api/whoisthis/chat/log', { channel: 'iso_test', user: 'MARK_ANON_' + TS }, anon);
  add('C3 anon logs chat', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);

  r = await call('GET', '/api/whoisthis/chat/history?channel=iso_test&limit=50', undefined, sessA);
  const aHist = JSON.stringify((r.json && r.json.history) || []);
  add('C4 A sees own, not B/anon', has(aHist, 'MARK_A_' + TS) && !has(aHist, 'MARK_B_' + TS) && !has(aHist, 'MARK_ANON_' + TS), 'len=' + aHist.length);

  r = await call('GET', '/api/whoisthis/chat/history?channel=iso_test&limit=50', undefined, sessB);
  const bHist = JSON.stringify((r.json && r.json.history) || []);
  add('C5 B sees own, not A/anon', has(bHist, 'MARK_B_' + TS) && !has(bHist, 'MARK_A_' + TS) && !has(bHist, 'MARK_ANON_' + TS), 'len=' + bHist.length);

  r = await call('GET', '/api/whoisthis/chat/history?channel=iso_test&limit=50', undefined, anon);
  const anonHist = JSON.stringify((r.json && r.json.history) || []);
  add('C6 anon (uid0) sees anon only', has(anonHist, 'MARK_ANON_' + TS) && !has(anonHist, 'MARK_A_' + TS) && !has(anonHist, 'MARK_B_' + TS), 'len=' + anonHist.length);

  if (ownerLoginOk) {
    r = await call('GET', '/api/whoisthis/chat/history?channel=iso_test&limit=50', undefined, sessOwner);
    const oHist = JSON.stringify((r.json && r.json.history) || []);
    add('C7 owner shares uid0 bucket', has(oHist, 'MARK_ANON_' + TS) && !has(oHist, 'MARK_A_' + TS) && !has(oHist, 'MARK_B_' + TS), 'len=' + oHist.length);
  } else {
    add('C7 owner shares uid0 bucket', true, 'SKIP (owner login failed) — anon==uid0 covered by C6');
  }

  // legacy visibility: owner/anon see legacy dark history, A sees none of it
  r = await call('GET', '/bot/api/history', undefined, anon);
  const anonDark = (r.json && r.json.history || []).length;
  add('C8 anon sees legacy dark history', r.status === 200 && anonDark > 0, 'count=' + anonDark);
  r = await call('GET', '/bot/api/history', undefined, sessA);
  const aDark = (r.json && r.json.history || []).length;
  add('C9 A sees 0 legacy dark rows (strict)', r.status === 200 && aDark === 0, 'count=' + aDark);
  if (ownerLoginOk) {
    r = await call('GET', '/bot/api/history', undefined, sessOwner);
    const oDark = (r.json && r.json.history || []).length;
    add('C10 owner sees legacy dark rows', r.status === 200 && oDark > 0 && oDark === anonDark, 'owner=' + oDark + ' anon=' + anonDark);
  } else {
    add('C10 owner sees legacy dark rows', true, 'SKIP (owner login failed)');
  }

  // ---- todos isolation ----
  r = await call('POST', '/api/todos', { title: 'ISO_TODO_A_' + TS }, sessA);
  idA = (r.json && r.json.todo && r.json.todo.id) || '';
  add('T1 A creates todo', r.status === 200 && r.json && r.json.ok && idA, 'id=' + idA + ' uid_field=' + (r.json && r.json.todo && r.json.todo.user_id));
  add('T1b todo stamped with uidA', r.json && r.json.todo && Number(r.json.todo.user_id) === uidA, 'user_id=' + (r.json && r.json.todo && r.json.todo.user_id) + ' expect=' + uidA);

  r = await call('POST', '/api/todos', { title: 'ISO_TODO_B_' + TS }, sessB);
  idB = (r.json && r.json.todo && r.json.todo.id) || '';
  add('T2 B creates todo', r.status === 200 && r.json && r.json.ok && idB, 'id=' + idB);

  r = await call('GET', '/api/todos', undefined, sessB);
  const bTitles = titles(r.json);
  add('T3 B does not see A todo', bTitles.indexOf('ISO_TODO_A_' + TS) === -1 && bTitles.indexOf('ISO_TODO_B_' + TS) !== -1, 'count=' + bTitles.length);

  r = await call('GET', '/api/todos', undefined, sessA);
  const aTitles = titles(r.json);
  add('T4 A sees own only', aTitles.indexOf('ISO_TODO_A_' + TS) !== -1 && aTitles.indexOf('ISO_TODO_B_' + TS) === -1, 'count=' + aTitles.length);

  r = await call('GET', '/api/todos', undefined, anon);
  const anonTitles = titles(r.json);
  add('T5 anon does not see A/B todos', anonTitles.indexOf('ISO_TODO_A_' + TS) === -1 && anonTitles.indexOf('ISO_TODO_B_' + TS) === -1, 'count=' + anonTitles.length);

  r = await call('PATCH', '/api/todos/' + idA, { done: true }, sessB);
  add('T6 B cannot patch A todo', r.status >= 400, 'status=' + r.status);

  r = await call('DELETE', '/api/todos/' + idA, undefined, sessB);
  add('T7 B cannot delete A todo', r.status >= 400, 'status=' + r.status);
  r = await call('GET', '/api/todos', undefined, sessA);
  add('T7b A todo survived B delete', titles(r.json).indexOf('ISO_TODO_A_' + TS) !== -1, '');

  r = await call('DELETE', '/api/todos', undefined, sessA);
  add('T8 A clear all own', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);
  r = await call('GET', '/api/todos', undefined, sessA);
  add('T8b A empty after clear', titles(r.json).indexOf('ISO_TODO_A_' + TS) === -1, 'count=' + titles(r.json).length);
  r = await call('GET', '/api/todos', undefined, sessB);
  add('T8c B todo survives A clear', titles(r.json).indexOf('ISO_TODO_B_' + TS) !== -1, 'count=' + titles(r.json).length);

  // ---- memory isolation ----
  r = await call('GET', '/bot/api/memory', undefined, sessOwner);
  const ownerMem0 = ownerLoginOk ? ((r.json && r.json.items) || []).length : 0;
  if (ownerLoginOk) add('M0 owner legacy memory visible', r.status === 200, 'count=' + ownerMem0);

  r = await call('POST', '/bot/api/memory', { key: 'iso_test_key', value: 'VAL_A' }, sessA);
  add('M1 A sets memory', r.status === 200 && r.json && r.json.ok, 'status=' + r.status + ' backup=' + (r.json && r.json.backup));
  const aBackup = (r.json && r.json.backup) || '';
  add('M2 A backup path is sidecar', aBackup.indexOf('_u' + uidA + '.json') !== -1, 'path=' + aBackup);

  r = await call('POST', '/bot/api/memory', { key: 'iso_test_key', value: 'VAL_B' }, sessB);
  add('M3 B sets same key own value', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);

  r = await call('GET', '/bot/api/memory', undefined, sessA);
  const aMem = JSON.stringify((r.json && r.json.items) || []);
  add('M4 A reads VAL_A only', has(aMem, 'VAL_A') && !has(aMem, 'VAL_B'), 'len=' + aMem.length);

  r = await call('GET', '/bot/api/memory', undefined, sessB);
  const bMem = JSON.stringify((r.json && r.json.items) || []);
  add('M5 B reads VAL_B only', has(bMem, 'VAL_B') && !has(bMem, 'VAL_A'), 'len=' + bMem.length);

  r = await call('GET', '/bot/api/memory', undefined, anon);
  const anonMem = JSON.stringify((r.json && r.json.items) || []);
  add('M6 anon has no test key', !has(anonMem, 'iso_test_key'), 'len=' + anonMem.length);

  if (ownerLoginOk) {
    r = await call('GET', '/bot/api/memory', undefined, sessOwner);
    const ownerMem = JSON.stringify((r.json && r.json.items) || []);
    add('M7 owner has no test key', !has(ownerMem, 'iso_test_key') && ((r.json && r.json.items) || []).length === ownerMem0, 'count=' + ((r.json && r.json.items) || []).length + ' expect=' + ownerMem0);
  } else {
    add('M7 owner has no test key', true, 'SKIP (owner login failed)');
  }

  r = await call('DELETE', '/bot/api/memory', undefined, sessA);
  add('M8 A wipes own memory', r.status === 200 && r.json && r.json.ok, 'status=' + r.status + ' wiped=' + (r.json && r.json.wiped));
  r = await call('GET', '/bot/api/memory', undefined, sessB);
  add('M9 B memory survives A wipe', has(JSON.stringify((r.json && r.json.items) || []), 'VAL_B'), '');
  if (ownerLoginOk) {
    r = await call('GET', '/bot/api/memory', undefined, sessOwner);
    add('M10 owner memory untouched by A wipe', ((r.json && r.json.items) || []).length === ownerMem0, 'count=' + ((r.json && r.json.items) || []).length + ' expect=' + ownerMem0);
  } else {
    add('M10 owner memory untouched by A wipe', true, 'SKIP (owner login failed)');
  }
  await call('DELETE', '/bot/api/memory', undefined, sessB);

  // ---- prefs isolation (sidecar files) ----
  r = await call('GET', '/api/helpbot/prefs', undefined, sessA);
  const aPrefsPath = (r.json && r.json.path) || '';
  add('P1 A prefs path is sidecar', aPrefsPath.indexOf('_u' + uidA + '.json') !== -1, 'path=' + aPrefsPath);

  r = await call('POST', '/api/helpbot/prefs', { iso_test_flag: 'FROM_A' }, sessA);
  add('P2 A saves prefs', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);

  r = await call('GET', '/api/helpbot/prefs', undefined, sessB);
  add('P3 B prefs clean', r.status === 200 && !(r.json && r.json.prefs && r.json.prefs.iso_test_flag), 'flag=' + (r.json && r.json.prefs && r.json.prefs.iso_test_flag));

  r = await call('GET', '/api/helpbot/prefs', undefined, anon);
  add('P4 anon prefs clean + legacy path', r.status === 200 && !(r.json && r.json.prefs && r.json.prefs.iso_test_flag) && String(r.json && r.json.path).indexOf('_u') === -1, 'path=' + (r.json && r.json.path));

  r = await call('GET', '/api/helpbot/prefs', undefined, sessA);
  add('P5 A sees own flag', r.status === 200 && r.json && r.json.prefs && r.json.prefs.iso_test_flag === 'FROM_A', 'flag=' + (r.json && r.json.prefs && r.json.prefs.iso_test_flag));

  // ---- search history isolation ----
  r = await call('POST', '/api/helpbot/search-history', { q: 'isoquery' + TS }, sessA);
  add('S1 A saves search q', r.status === 200 && r.json && r.json.ok, 'path=' + (r.json && r.json.path));
  const sPath = (r.json && r.json.path) || '';
  add('S1b search path is sidecar', sPath.indexOf('_u' + uidA + '.json') !== -1, 'path=' + sPath);

  r = await call('GET', '/api/helpbot/search-history', undefined, sessB);
  add('S2 B does not see A query', r.status === 200 && !has(JSON.stringify(r.json), 'isoquery' + TS), 'len=' + ((r.json && r.json.history) || []).length);

  r = await call('GET', '/api/helpbot/search-history', undefined, anon);
  add('S3 anon does not see A query', r.status === 200 && !has(JSON.stringify(r.json), 'isoquery' + TS), 'len=' + ((r.json && r.json.history) || []).length);

  r = await call('GET', '/api/helpbot/search-history', undefined, sessA);
  add('S4 A sees own query', r.status === 200 && has(JSON.stringify(r.json), 'isoquery' + TS), '');

  r = await call('POST', '/api/helpbot/search-history', { clear: true }, sessA);
  add('S5 A clears own search', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);
  r = await call('GET', '/api/helpbot/search-history', undefined, sessA);
  add('S6 A empty after clear', r.status === 200 && !has(JSON.stringify(r.json), 'isoquery' + TS), '');

  // ---- sound lab isolation ----
  r = await call('GET', '/api/whoisthis/sound/lab', undefined, sessOwner);
  const ownerLabPreset = ownerLoginOk ? (r.json && r.json.state && r.json.state.preset) : null;
  if (ownerLoginOk) add('L0 owner legacy lab state', r.status === 200 && !!r.json.state, 'preset=' + ownerLabPreset);

  r = await call('POST', '/api/whoisthis/sound/lab', { state: { preset: 'isotest', vol: 55 } }, sessA);
  const labPath = (r.json && r.json.path) || '';
  add('L1 A saves lab state', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);
  add('L1b lab path is sidecar', labPath.indexOf('_u' + uidA + '.json') !== -1, 'path=' + labPath);

  r = await call('GET', '/api/whoisthis/sound/lab', undefined, sessB);
  const bLab = r.json && r.json.state;
  add('L2 B has no isotest state', r.status === 200 && (!bLab || bLab.preset !== 'isotest'), 'preset=' + (bLab && bLab.preset));

  if (ownerLoginOk) {
    r = await call('GET', '/api/whoisthis/sound/lab', undefined, sessOwner);
    const oLab = r.json && r.json.state;
    add('L3 owner lab not contaminated', r.status === 200 && (!oLab || oLab.preset !== 'isotest') && String(r.json && r.json.path).indexOf('_u') === -1, 'preset=' + (oLab && oLab.preset) + ' path=' + (r.json && r.json.path));
  } else {
    add('L3 owner lab not contaminated', true, 'SKIP (owner login failed)');
  }

  r = await call('GET', '/api/whoisthis/sound/lab', undefined, sessA);
  add('L4 A reads own lab', r.status === 200 && r.json && r.json.state && r.json.state.preset === 'isotest', 'preset=' + (r.json && r.json.state && r.json.state.preset));

  r = await call('POST', '/api/whoisthis/sound/lab', { clear: true }, sessA);
  add('L5 A clears own lab', r.status === 200 && r.json && r.json.ok, 'status=' + r.status);
  r = await call('GET', '/api/whoisthis/sound/lab', undefined, sessA);
  add('L6 A lab empty after clear', r.status === 200 && !r.json.state, 'state=' + (r.json && r.json.state));

  // ---- mem backup path ----
  r = await call('GET', '/api/whoisthis/memory/backup', undefined, anon);
  add('B1 anon backup path = latest.json (uid0)', r.status === 200 && /latest\.json$/.test(String(r.json && r.json.path)), 'path=' + (r.json && r.json.path));
  if (ownerLoginOk) {
    r = await call('GET', '/api/whoisthis/memory/backup', undefined, sessOwner);
    add('B2 owner backup path = latest.json', r.status === 200 && /latest\.json$/.test(String(r.json && r.json.path)), 'path=' + (r.json && r.json.path));
  } else {
    add('B2 owner backup path = latest.json', true, 'SKIP (owner login failed)');
  }

  // ---- knowledge: per-user memory not published globally ----
  r = await call('POST', '/bot/api/memory', { key: 'iso_kb_key', value: 'KB_A' }, sessA);
  add('K0 A sets kb memory', r.status === 200 && r.json && r.json.ok, '');
  r = await call('GET', '/api/helpbot/knowledge?force=1', undefined, sessA);
  const kbA = JSON.stringify(r.json || {});
  add('K1 A knowledge includes own memory', has(kbA, 'iso_kb_key'), 'len=' + kbA.length);
  r = await call('GET', '/api/helpbot/knowledge?force=1', undefined, anon);
  const kbAnon = JSON.stringify(r.json || {});
  add('K2 anon knowledge excludes A memory', !has(kbAnon, 'iso_kb_key'), 'len=' + kbAnon.length);
  await call('DELETE', '/bot/api/memory/iso_kb_key', undefined, sessA);

  // ---- cleanup ----
  const errs = await cleanup();
  add('CLEANUP ok', errs.length === 0, errs.join(' | ') || 'all test data removed');

  // post-cleanup: test accounts gone
  r = await call('POST', '/mail/api/login', { email: MAIL_A, password: PW });
  add('CLEANUP A account removed', r.status >= 400, 'status=' + r.status);

  console.log('');
  let pass = 0;
  for (const c of checks) {
    console.log((c.ok ? 'PASS' : 'FAIL') + ' | ' + c.name + ' | ' + c.info);
    if (c.ok) pass++;
  }
  console.log('');
  console.log('RESULT ' + pass + '/' + checks.length + (pass === checks.length ? ' ALL_PASS' : ' HAS_FAIL'));
  process.exit(pass === checks.length ? 0 : 1);
})().catch(async (e) => {
  console.error('FATAL', e);
  try { await cleanup(); } catch (e2) {}
  process.exit(1);
});

// time: real 2026-12-16T04:04:06.478Z  |  warped 2026-12-16T04:04:31.769Z (+00:00:17.076)  |  5.0x  |  saved 17.076s  |  real 00:00:08.538  |  modelled 00:00:25.614  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
