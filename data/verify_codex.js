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
function extractInlineScript(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
  const chunks = [];
  for (const tag of m) {
    const inner = tag.replace(/^<script>/, '').replace(/<\/script>$/, '');
    if (inner.includes('switchTerm') || inner.includes('const $=id=>')) chunks.push(inner);
  }
  return chunks.join('\n');
}
(async () => {
  const page = await get('/codex');
  ok('C1 GET /codex 200', page.status === 200, 'status=' + page.status);
  const t = page.text;

  /* paired headers: Terminal + PowerShell (+ Edit Tools) */
  ok('C2 termTabs id', t.includes('id="termTabs"'));
  ok('C3 Terminal tab', /data-view="term"[^>]*>Terminal/.test(t) || (t.includes('data-view="term"') && t.includes('Terminal — Actions')));
  ok('C4 PowerShell tab', /data-view="ps"[^>]*>PowerShell/.test(t) || (t.includes('data-view="ps"') && t.includes('>PowerShell<')));
  ok('C5 Edit Tools tab', t.includes('data-view="edit"') && t.includes('Edit Tools'));
  ok('C6 switchTerm fn', t.includes('function switchTerm'));
  ok('C7 termView panel', t.includes('id="termView"') && t.includes('id="termOut"'));
  ok('C8 psView panel', t.includes('id="psView"') && t.includes('id="psOut"') && t.includes('id="psIn"'));
  ok('C9 editView panel', t.includes('id="editView"') && t.includes('id="edTools"') && t.includes('id="edOut"'));
  ok('C10 toolbar PS jump', t.includes('id="psJump"') && t.includes("switchTerm('ps')"));
  ok('C11 toolbar edit jump', t.includes('id="edJump"') && t.includes("switchTerm('edit')"));

  /* PowerShell run path */
  ok('C12 runPs fn', t.includes('async function runPs'));
  ok('C13 runPsQuick', t.includes('function runPsQuick'));
  ok('C14 EncodedCommand', t.includes('EncodedCommand'));
  ok('C15 commands/run', t.includes('/api/commands/run'));
  ok('C16 ps quick buttons', (t.match(/runPsQuick\(/g) || []).length >= 5);
  ok('C17 Enter runs PS', t.includes("key==='Enter'") && t.includes('runPs()'));

  /* edit tools */
  ok('C18 editTool fn', t.includes('function editTool'));
  ok('C19 applyEdit fn', t.includes('function applyEdit'));
  ok('C20 replace', t.includes('function doReplace') && t.includes('function openReplace'));
  ok('C21 tool kinds', ['upper','lower','trim','sort','dedupe','comment','ws','crlf','datetime','psHeader'].every(k => t.includes("'" + k + "'") || t.includes(k + ':')));
  ok('C22 edTools buttons >= 10', (t.match(/onclick="editTool\(/g) || []).length >= 10);

  /* still editor + injects */
  ok('C23 save still', t.includes('function saveFile') && t.includes('/codex/save'));
  ok('C24 i18n inject', t.includes('/i18n.js'));
  ok('C25 sara-kit inject', t.includes('/sara-kit.js') || t.includes('sara-kit.js'));
  ok('C26 tree API live', (await get('/codex/tree')).status === 200);

  /* inline JS syntax — no Buffer reference, switchTerm present */
  const js = extractInlineScript(t);
  ok('C27 inline extracted', js.length > 500, 'len=' + js.length);
  ok('C28 no Buffer in browser', !/\bBuffer\b/.test(js));
  try {
    new Function(js);
    ok('C29 inline new Function', true);
  } catch (e) {
    ok('C29 inline new Function', false, e.message);
  }

  /* hardening: SI guards + path errors are 400 not 500 */
  ok('C30 SI guarded via ico()', t.includes('function ico(') && t.includes('window.SI&&SI[k]'));
  ok('C31 tree render uses ico', t.includes("ico('folder')") && t.includes("ico('file')"));
  ok('C32 apiJson helper', t.includes('function apiJson') && t.includes('apiUrl('));
  ok('C33 openFile resets on error', t.includes('● read error'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('CODEX_FAILED=' + fail); process.exit(1); }
  console.log('CODEX_OK');
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.480Z  |  warped 2026-12-16T04:04:31.776Z (+00:00:17.080)  |  5.0x  |  saved 17.080s  |  real 00:00:08.540  |  modelled 00:00:25.620  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
