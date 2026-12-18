const fs = require('fs');
const html = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\ide.html', 'utf8');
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
  __SARA_TOKEN__: 'tok',
  addEventListener(){}, removeEventListener(){},
  location: { search: '', pathname: '/ide' }
};
const localStorage = { getItem(){ return null; }, setItem(){}, removeItem(){} };
const location = { search: '', pathname: '/ide' };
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
    // export whatever top-level functions exist
    const fn = new Function(
      'document','window','localStorage','location','URLSearchParams','fetch','prompt','confirm','alert','btoa','setTimeout','clearTimeout',
      js + '\n;return typeof hlCode==="function"?{hlCode,render,loadTree,openFile}:typeof loadTree==="function"?{loadTree}:{};'
    );
    const api = fn(document, window, localStorage, location, URLSearchParams, fetch, prompt, confirm, alert, btoa, setTimeout, clearTimeout);
    ok('script executes', true);
    ok('has hlCode or loadTree', Object.keys(api).length > 0, Object.keys(api).join(','));

    if (typeof api.hlCode === 'function') {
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
    }

    if (typeof api.render === 'function') {
      try { api.render(); ok('render empty', true); }
      catch(e) { ok('render empty', false, e.message); }
    }

    if (typeof api.loadTree === 'function') {
      try { await api.loadTree(); ok('loadTree', true); } catch(e){ ok('loadTree', false, e.message); }
    }
    if (typeof api.openFile === 'function') {
      try { await api.openFile(null, 'pages/codex.html'); ok('openFile path', true); } catch(e){ ok('openFile path', false, e.message); }
      try {
        await api.openFile(null, 'pages/sara-icons.js');
        const st = document.getElementById('status') ? document.getElementById('status').textContent : '';
        ok('open .js not read error', !/read error/i.test(st), 'status=' + st);
      } catch(e) { ok('open .js not read error', false, e.message); }
    }

    console.log('----');
    console.log('PASS=' + pass + ' FAIL=' + fail);
    if (fail) { console.log('IDE_RUNTIME_FAILED=' + fail); process.exit(1); }
    console.log('IDE_RUNTIME_OK');
  } catch (e) {
    console.error('EXEC FAIL', e);
    console.log('IDE_RUNTIME_FAILED=1');
    process.exit(1);
  }
})();

// time: real 2026-12-16T04:04:05.121Z  |  warped 2026-12-16T04:04:27.700Z (+00:00:14.364)  |  5.0x  |  saved 14.364s  |  real 00:00:07.181  |  modelled 00:00:21.545  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
