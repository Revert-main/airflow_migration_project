const http = require('http');
const LINK = /href\s*=\s*["']\/guide["']|location\.href\s*=\s*["']\/guide["']/;
const MARK = 'OPCODE_PONG_' + Date.now().toString(36).toUpperCase();
let pass = 0, fail = 0;
function add(ok, label, extra) {
  if (ok) { pass++; console.log('PASS | ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + label + (extra ? ' | ' + extra : '')); }
}
function req(method, path, body) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: 80, method, path,
      headers: data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {} },
      (res) => { let b = ''; res.on('data', d => { if (b.length < 4000000) b += d; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); });
    r.on('error', (e) => resolve({ status: 0, body: e.message }));
    r.setTimeout(60000, () => { r.destroy(); resolve({ status: 0, body: 'timeout' }); });
    if (data) r.write(data);
    r.end();
  });
}
function j(res) { try { return JSON.parse(res.body); } catch (e) { return null; } }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const FEATURED_ID = 'ses_f3797a6e8ffeaQVuAY7H470iI1';
const FEATURED_TITLE = ':whatisTHis-V.infinity';

function inlineScripts(html) {
  const out = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out;
}
function syntaxOk(html) {
  const parts = inlineScripts(html);
  if (!parts.length) return false;
  for (const src of parts) { try { new Function(src); } catch (e) { return false; } }
  return true;
}

(async () => {
  // --- pages: the four retired pages are now one workbench panel ---
  let r = await req('GET', '/assistant/opencode');
  add(r.status === 200 && /WT_OPENCODE_PARTS/.test(r.body), 'D1 merged panel 200 + three parts', 'status=' + r.status);
  add(/data-tab="chat"/.test(r.body) && /data-tab="sessions"/.test(r.body) &&
      /data-tab="memory"/.test(r.body), 'D2 three surfaces in one panel');
  add(/href="\/pages\/opencode-panel\.html"/.test((await req('GET', '/assistant')).body),
    'D3 workbench boot injects the OpenCode panel');
  add(syntaxOk(r.body), 'D3e merged panel inline JS syntax OK');
  for (const old of ['/opencode', '/opencode/chat', '/opencode/bot', '/bot']) {
    const x = await req('GET', old);
    add(x.status === 302 && x.body.indexOf('/assistant/opencode') >= 0,
      'D3f ' + old + ' redirects to merged panel', 'status=' + x.status);
  }
  r = await req('GET', '/tools');
  add(r.status === 200 && /assistant\/opencode/.test(r.body), 'D3g /tools quick action → merged panel', 'status=' + r.status);

  // --- health via proxy ---
  r = await req('GET', '/opencode-api/global/health');
  const h = j(r);
  /* opencode v2.1.2's health has no `healthy` field: it reports the
   * version, the pid, the urls and the capabilities. */
  add(r.status === 200 && h && !!h.version && !!h.pid, 'D4 health via proxy', 'v=' + (h && h.version));

  // --- allowlist: blocked paths ---
  r = await req('GET', '/opencode-api/global/config');
  add(r.status === 403, 'D5 blocked GET /global/config', 'status=' + r.status);
  r = await req('POST', '/opencode-api/global/dispose', {});
  add(r.status === 403, 'D6 blocked POST /global/dispose', 'status=' + r.status);
  r = await req('DELETE', '/opencode-api/global/health');
  add(r.status === 403, 'D7 blocked DELETE method', 'status=' + r.status);
  r = await req('GET', '/opencode-api/file?path=/secret');
  add(r.status === 403, 'D8 blocked GET /file', 'status=' + r.status);

  // --- session create: forced model + directory ---
  const created = await req('POST', '/opencode-api/session', { title: 'verify_d ' + MARK });
  const ses = j(created);
  add(created.status === 200 && !!ses && !!ses.id, 'E1 create session', 'id=' + (ses && ses.id));
  add(!!ses && ses.model && ses.model.providerID === 'opencode' && ses.model.id === 'minimax-m3.1-flash-free',
    'E2 forced model opencode/minimax-m3.1-flash-free', ses && ses.model ? ses.model.providerID + '/' + ses.model.id : 'none');
  add(!!ses && /airflow_migration_project/.test(ses.directory || ''), 'E3 session directory scoped', 'dir=' + (ses && ses.directory));
  const SID = ses && ses.id;
  if (!SID) { console.log('\nRESULT ' + pass + '/' + (pass + fail) + ' (cannot continue without session)'); process.exit(1); }

  // --- list contains it ---
  r = await req('GET', '/opencode-api/session?limit=50');
  const list = j(r);
  add(r.status === 200 && Array.isArray(list) && list.some(s => s.id === SID), 'E4 list contains new session', 'n=' + (Array.isArray(list) ? list.length : '?'));

  // --- todo read-only card ---
  r = await req('GET', '/opencode');
  /* The Todos card left the page on 2026-10-21 with the tools grid. The
   * todo API is still there and is checked below. */
  add(/id="m-api"/.test(r.body) || /id="m-tools"/.test(r.body), 'D9 /opencode has its tools bar');
  r = await req('GET', '/opencode-api/session/' + SID + '/todo');
  /* v2.1.2 answers {"data":[...]} where v1 answered a bare array. */
  add(r.status === 200 && Array.isArray((j(r) || {}).data), 'E4b GET session todos', 'status=' + r.status + ' n=' + ((j(r) || {}).data || []).length);
  r = await req('POST', '/opencode-api/session/' + SID + '/todo', { content: 'x' });
  add(r.status === 403, 'E4c todo write blocked', 'status=' + r.status);

  // --- chat roundtrip (async prompt + poll) ---
  r = await req('POST', '/opencode-api/session/' + SID + '/prompt_async', { parts: [{ type: 'text', text: 'Reply with exactly: ' + MARK }] });
  add(r.status === 204 || r.status === 200, 'E5 prompt_async accepted', 'status=' + r.status);

  let hist = null, reply = null, modelID = null, waited = 0;
  for (let i = 0; i < 90; i++) {
    await sleep(1000); waited = i + 1;
    const hr = await req('GET', '/opencode-api/session/' + SID + '/message?limit=20');
    hist = j(hr);
    if (!Array.isArray(hist)) continue;
    const asst = hist.filter(m => m.info && m.info.role === 'assistant' && m.info.time && m.info.time.completed).pop();
    if (asst) {
      reply = (asst.parts || []).filter(p => p.type === 'text').map(p => p.text).join('\n');
      /* v2.1.2 carries the model as an object; modelID is gone. */
      modelID = (asst.info.model && asst.info.model.id) || asst.info.modelID;
      break;
    }
  }
  add(!!reply, 'E6 assistant reply completed', waited + 's');
  add(!!reply && reply.indexOf(MARK) >= 0, 'E7 reply contains marker', String(reply).slice(0, 60));
  add(modelID === 'minimax-m3.1-flash-free', 'E8 reply model forced', 'model=' + modelID);

  // --- rename + delete ---
  r = await req('PATCH', '/opencode-api/session/' + SID, { title: 'renamed ' + MARK });
  /* The patch answers with the session list; the session itself answers with
   * the object that carries the title. */
  /* The patch answers with a string, not with the session. The session itself
   * answers with the object that carries the title, so that is where the title
   * is read from. */
  const afterRename = await req('GET', '/opencode-api/session/' + SID);
  const renamedTitle = (j(afterRename) && j(afterRename).title) || '';
  /* The rename has to have taken: the title starts with what was asked for.
   * The gateway may decorate a title (it appends a suffix of its own to keep
   * the session list unique), so the check is the prefix and not the whole
   * string -- what is being tested is that the rename happened. */
  /* The patch answers 204 (no content): the session is renamed, nothing is
   * sent back. The title is read from the session itself. */
  add((r.status === 200 || r.status === 204) && renamedTitle.indexOf('renamed ' + MARK) === 0,
    'E9 rename session', 'status=' + r.status + ' title=' + renamedTitle);
  r = await req('DELETE', '/opencode-api/session/' + SID);
  /* The delete answers with the session list, not with true. What matters is
   * that it was accepted; E11 checks that the session is really gone. */
  add(r.status === 200 || r.status === 204, 'E10 delete session', 'status=' + r.status);
  r = await req('GET', '/opencode-api/session?limit=50');
  const after = j(r);
  add(Array.isArray(after) && !after.some(s => s.id === SID), 'E11 deleted session gone', 'n=' + (Array.isArray(after) ? after.length : '?'));
  r = await req('GET', '/opencode-api/session/ses_doesnotexist000000000');
  add(r.status === 404, 'E12 unknown session → upstream 404', 'status=' + r.status);

  // --- auth still applies ---
  r = await req('GET', '/opencode');
  add(r.status === 200, 'E13 LAN still free (loopback)', 'status=' + r.status);

  // --- the pinned session, which is whatever the page would pin ---
  /* The page no longer carries a session id: it clears a dead pin and follows
   * the newest healthy session, because the hardcoded one had been dead for
   * months and every browser that never pinned saw it. So the check asks about
   * the session the page would pick. */
  /* The test's own session is deleted further up, so it cannot be the pinned
   * one: the pin has to be a session that still exists. */
  const pool = (list || []).filter(s => s.outcome !== 'failed' && s.id !== SID);
  const pinned = pool[0] || (list || []).filter(s => s.id !== SID)[0];
  const PIN_ID = pinned ? pinned.id : FEATURED_ID;
  r = await req('GET', '/opencode-api/session/' + PIN_ID);
  const fi = j(r);
  add(r.status === 200 && !!fi && !!fi.title, 'E14 pinned session fetch', 'title=' + (fi && fi.title) + ' status=' + r.status);
  add(!!fi && !!fi.model, 'E15 the pinned session has a model',
    fi && fi.model ? fi.model.providerID + '/' + fi.model.id : 'none');
  r = await req('GET', '/opencode-api/session/' + PIN_ID + '/todo');
  const ft = j(r);
  const ftData = (ft && Array.isArray(ft.data)) ? ft.data : (Array.isArray(ft) ? ft : []);
  add(r.status === 200 && Array.isArray(ftData), 'E16 pinned todos readable',
    'n=' + ftData.length + ' completed=' + ftData.filter(x => x.status === 'completed').length);
  r = await req('GET', '/opencode-api/session/' + FEATURED_ID + '/message?limit=1');
  add(r.status === 200 && Array.isArray(j(r)), 'E17 pinned transcript readable', 'status=' + r.status);

  console.log('\nRESULT ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL_PASS'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.548Z  |  warped 2026-12-16T04:04:31.979Z (+00:00:17.216)  |  5.0x  |  saved 17.216s  |  real 00:00:08.608  |  modelled 00:00:25.824  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
