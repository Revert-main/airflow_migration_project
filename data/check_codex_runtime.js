const fs = require('fs');
const html = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\codex.html', 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('no inline'); process.exit(1); }
const js = m[1];

function el(id) {
  return {
    id, textContent: '', innerHTML: '', value: '', style: {}, className: '',
    classList: { toggle(){}, add(){}, remove(){}, contains(){ return false; } },
    dataset: {}, children: [],
    appendChild(c){ this.children.push(c); return c; },
    addEventListener(){}, removeEventListener(){},
    focus(){}, blur(){},
    setSelectionRange(){}, getAttribute(){ return null; }, setAttribute(){},
    querySelector(){ return null; }, querySelectorAll(){ return []; },
    closest(){ return null; },
    scrollTop: 0, scrollLeft: 0, scrollHeight: 0,
    selectionStart: 0, selectionEnd: 0,
    checked: false
  };
}
const store = {};
const document = {
  getElementById(id){ if(!store[id]) store[id]=el(id); return store[id]; },
  querySelector(){ return null; },
  querySelectorAll(){ return []; },
  createElement(){ return el('div'); },
  addEventListener(){},
  readyState: 'complete'
};
const window = {
  SI: { debug:'x', undo:'x', redo:'x', find:'x', goto:'x', dag:'x', save:'x', ai:'x', newf:'x', del:'x', tree:'x', tools:'x', term:'x', folder:'x', file:'x' },
  __SARA_TOKEN__: 'tok'
};
const localStorage = { getItem(){ return null; }, setItem(){}, removeItem(){} };
const location = { search: '', pathname: '/codex' };
const URLSearchParams = require('url').URLSearchParams;
const fetch = async () => ({
  ok: true, status: 200,
  json: async () => ({ ok: true, tree: [], content: 'x', lines: 1, size: 1, report: { status:'PASS', checks:[] }, info: { isDag:false }, result: { output:'ok' } })
});
const prompt = () => null;
const confirm = () => false;
const alert = () => {};
const btoa = s => Buffer.from(s, 'binary').toString('base64');
const setTimeout = (fn) => { try { fn(); } catch(e) { console.error('timeout cb', e); } return 0; };
const clearTimeout = () => {};

let pass = 0, fail = 0;
function ok(n, c, d){
  if(c){ pass++; console.log('PASS '+n+(d?' · '+d:'')); }
  else { fail++; console.log('FAIL '+n+(d?' · '+d:'')); }
}

(async () => {
  try {
    const fn = new Function(
      'document','window','localStorage','location','URLSearchParams','fetch','prompt','confirm','alert','btoa','setTimeout','clearTimeout',
      js + '\n;return {loadTree,openFile,saveFile,switchTerm,editTool,runPs,dagCheck,debugRun,aiCheck,render,hlCode};'
    );
    const api = fn(document, window, localStorage, location, URLSearchParams, fetch, prompt, confirm, alert, btoa, setTimeout, clearTimeout);
    ok('script executes', true);
    for (const k of ['loadTree','openFile','saveFile','switchTerm','editTool','runPs','dagCheck','debugRun','aiCheck','render','hlCode']) {
      ok('export ' + k, typeof api[k] === 'function');
    }

    try { api.render(); ok('render empty', true); }
    catch(e) { ok('render empty', false, e.message); }

    for (const [code, ext] of [
      ['const x=1;\n// c\n/* block */\n', 'js'],
      ['function f(){return 1}\n', 'js'],
      ['def f():\n  pass\n', 'py'],
      ['<div id="a">x</div>', 'html'],
      ['body{color:red}/*c*/', 'css'],
      ['', 'text'],
      ['\n\n', 'json'],
      ['SELECT 1; -- q\n/* b */\n', 'sql'],
      ['a'.repeat(5000), 'js'],
      ['\\"'.repeat(100), 'js'],
      ['#{x}', 'yml'],
      ['public class A{}', 'java'],
      ['fn main(){}', 'rs'],
      ['print("x")', 'php'],
      ['rem hi', 'bat'],
      ['Write-Host x', 'ps1'],
      ['<!-- x -->', 'xml']
    ]) {
      try {
        const out = api.hlCode(code, ext);
        ok('hlCode ' + ext + ' len=' + code.length, typeof out === 'string');
      } catch(e) {
        ok('hlCode ' + ext, false, e.message);
      }
    }

    for (const v of ['term','ps','edit','missing']) {
      try { api.switchTerm(v); ok('switchTerm ' + v, true); }
      catch(e) { ok('switchTerm ' + v, false, e.message); }
    }

    for (const k of ['upper','lower','trim','sort','dedupe','comment','ws','crlf','psHeader','datetime','clearBuffer','nope']) {
      try { api.editTool(k); ok('editTool nofile ' + k, true); }
      catch(e) { ok('editTool nofile ' + k, false, e.message); }
    }

    try { await api.saveFile(); ok('saveFile nofile', true); } catch(e){ ok('saveFile nofile', false, e.message); }
    try { await api.dagCheck(); ok('dagCheck nofile', true); } catch(e){ ok('dagCheck nofile', false, e.message); }
    try { await api.debugRun(); ok('debugRun nofile', true); } catch(e){ ok('debugRun nofile', false, e.message); }
    try { await api.aiCheck(); ok('aiCheck nofile', true); } catch(e){ ok('aiCheck nofile', false, e.message); }
    try { await api.loadTree(); ok('loadTree', true); } catch(e){ ok('loadTree', false, e.message); }
    try { await api.openFile(null, 'pages/codex.html'); ok('openFile path', true); } catch(e){ ok('openFile path', false, e.message); }
    try { await api.openFile(null, 'no/such/file.js'); ok('openFile missing', true); } catch(e){ ok('openFile missing', false, e.message); }
    try { await api.openFile(null, '../../etc/passwd'); ok('openFile outside', true); } catch(e){ ok('openFile outside', false, e.message); }
    try { await api.runPs('Get-Date'); ok('runPs', true); } catch(e){ ok('runPs', false, e.message); }

    try {
      await api.openFile(null, 'pages/sara-icons.js');
      const st2 = document.getElementById('status').textContent;
      ok('open .js not read error', !/read error/i.test(st2), 'status=' + st2);
    } catch(e) { ok('open .js not read error', false, e.message); }

    // open a real .js path — must not show read error from hlCode throw
    try {
      await api.openFile(null, 'pages/i18n.js');
      const st3 = document.getElementById('status').textContent;
      ok('open i18n.js not read error', !/read error/i.test(st3), 'status=' + st3);
    } catch(e) { ok('open i18n.js not read error', false, e.message); }

    console.log('----');
    console.log('PASS=' + pass + ' FAIL=' + fail);
    if (fail) { console.log('CODEX_RUNTIME_FAILED=' + fail); process.exit(1); }
    console.log('CODEX_RUNTIME_OK');
  } catch (e) {
    console.error('EXEC FAIL', e);
    console.log('CODEX_RUNTIME_FAILED=1');
    process.exit(1);
  }
})();

// time: real 2026-12-16T04:04:05.003Z  |  warped 2026-12-16T04:04:27.345Z (+00:00:14.126)  |  5.0x  |  saved 14.126s  |  real 00:00:07.063  |  modelled 00:00:21.189  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
