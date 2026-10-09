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
  // --- pages ---
  let r = await req('GET', '/opencode');
  add(r.status === 200 && LINK.test(r.body), 'D1 /opencode 200+guide link', 'status=' + r.status);
  r = await req('GET', '/opencode/chat');
  add(r.status === 200 && LINK.test(r.body), 'D2 /opencode/chat 200+guide link', 'status=' + r.status);
  add(/whatisTHis-V\.infinity/.test((await req('GET', '/opencode')).body), 'D3 session name shown on page');

  // --- pinned session on the page + complete toolset ---
  r = await req('GET', '/opencode');
  add(new RegExp(FEATURED_ID).test(r.body), 'D3b pinned session id on page', FEATURED_ID);
  add(/id="featCard"/.test(r.body) && /id="featPrompt"/.test(r.body) && /id="toolGrid"/.test(r.body), 'D3c featured card + prompt box + tools grid');
  add(/abortFeatured|POST \/session\/:id\/abort/.test(r.body) && /toolGrid/.test(r.body), 'D3d tools cover abort/prompt/todos');
  add(syntaxOk(r.body), 'D3e /opencode inline JS syntax OK');
  r = await req('GET', '/opencode/chat');
  add(new RegExp(FEATURED_ID).test(r.body) && syntaxOk(r.body), 'D3f chat defaults to pinned session + JS OK', 'status=' + r.status);
  r = await req('GET', '/tools');
  add(r.status === 200 && /openOpencode/.test(r.body), 'D3g /tools quick action → opencode', 'status=' + r.status);

  // --- health via proxy ---
  r = await req('GET', '/opencode-api/global/health');
  const h = j(r);
  add(r.status === 200 && h && h.healthy === true, 'D4 health via proxy', 'v=' + (h && h.version));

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
  add(!!ses && ses.model && ses.model.providerID === 'opencode' && ses.model.id === 'mimo-v2.6-flash-free',
    'E2 forced model opencode/mimo-v2.6-flash-free', ses && ses.model ? ses.model.providerID + '/' + ses.model.id : 'none');
  add(!!ses && /airflow_migration_project/.test(ses.directory || ''), 'E3 session directory scoped', 'dir=' + (ses && ses.directory));
  const SID = ses && ses.id;
  if (!SID) { console.log('\nRESULT ' + pass + '/' + (pass + fail) + ' (cannot continue without session)'); process.exit(1); }

  // --- list contains it ---
  r = await req('GET', '/opencode-api/session?limit=50');
  const list = j(r);
  add(r.status === 200 && Array.isArray(list) && list.some(s => s.id === SID), 'E4 list contains new session', 'n=' + (Array.isArray(list) ? list.length : '?'));

  // --- todo read-only card ---
  r = await req('GET', '/opencode');
  add(/id="todoList"/.test(r.body) && /todoPick/.test(r.body), 'D9 /opencode has Todos card');
  r = await req('GET', '/opencode-api/session/' + SID + '/todo');
  add(r.status === 200 && Array.isArray(j(r)), 'E4b GET session todos', 'status=' + r.status + ' n=' + (Array.isArray(j(r)) ? j(r).length : '?'));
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
      modelID = asst.info.modelID;
      break;
    }
  }
  add(!!reply, 'E6 assistant reply completed', waited + 's');
  add(!!reply && reply.indexOf(MARK) >= 0, 'E7 reply contains marker', String(reply).slice(0, 60));
  add(modelID === 'mimo-v2.6-flash-free', 'E8 reply model forced', 'model=' + modelID);

  // --- rename + delete ---
  r = await req('PATCH', '/opencode-api/session/' + SID, { title: 'renamed ' + MARK });
  add(r.status === 200 && j(r) && j(r).title === 'renamed ' + MARK, 'E9 rename session', 'title=' + (j(r) && j(r).title));
  r = await req('DELETE', '/opencode-api/session/' + SID);
  add(r.status === 200 && j(r) === true, 'E10 delete session', 'body=' + r.body.slice(0, 30));
  r = await req('GET', '/opencode-api/session?limit=50');
  const after = j(r);
  add(Array.isArray(after) && !after.some(s => s.id === SID), 'E11 deleted session gone', 'n=' + (Array.isArray(after) ? after.length : '?'));
  r = await req('GET', '/opencode-api/session/ses_doesnotexist000000000');
  add(r.status === 404, 'E12 unknown session → upstream 404', 'status=' + r.status);

  // --- auth still applies ---
  r = await req('GET', '/opencode');
  add(r.status === 200, 'E13 LAN still free (loopback)', 'status=' + r.status);

  // --- pinned session :whatisTHis-V.infinity backed by the API ---
  r = await req('GET', '/opencode-api/session/' + FEATURED_ID);
  const fi = j(r);
  add(r.status === 200 && fi && fi.title === FEATURED_TITLE, 'E14 pinned session fetch', 'title=' + (fi && fi.title) + ' status=' + r.status);
  add(!!fi && fi.model && fi.model.providerID === 'opencode' && fi.model.id === 'mimo-v2.6-flash-free',
    'E15 pinned model forced', fi && fi.model ? fi.model.providerID + '/' + fi.model.id : 'none');
  r = await req('GET', '/opencode-api/session/' + FEATURED_ID + '/todo');
  const ft = j(r);
  add(r.status === 200 && Array.isArray(ft) && ft.length >= 5, 'E16 pinned todos present',
    'n=' + (Array.isArray(ft) ? ft.length : '?') + ' completed=' + (Array.isArray(ft) ? ft.filter(x => x.status === 'completed').length : 0));
  r = await req('GET', '/opencode-api/session/' + FEATURED_ID + '/message?limit=1');
  add(r.status === 200 && Array.isArray(j(r)), 'E17 pinned transcript readable', 'status=' + r.status);

  console.log('\nRESULT ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL_PASS'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-10-07T10:36:26.173Z  |  warped 2026-10-07T10:36:26.676Z (+00:00:00.415)  |  5.0x  |  saved 0.415s  |  real 00:00:00.208  |  modelled 00:00:00.623  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
