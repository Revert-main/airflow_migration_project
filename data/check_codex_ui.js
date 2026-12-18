const fs = require('fs');
const html = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\codex.html', 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('no script'); process.exit(1); }
const js = m[1];
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name + (detail ? ' · ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' · ' + detail : '')); }
}

// collect onclick handlers from HTML
const calls = new Set();
const re = /onclick="([^"]+)"/g;
let mm;
while ((mm = re.exec(html))) {
  const body = mm[1];
  // extract function names called
  const fre = /([A-Za-z_$][\w$]*)\s*\(/g;
  let fm;
  while ((fm = fre.exec(body))) calls.add(fm[1]);
}
// also inline from JS-generated HTML strings
const re2 = /onclick=\\?"([A-Za-z_$][\w$]*)\(/g;
while ((mm = re2.exec(js))) calls.add(mm[1]);

const knownGlobals = new Set([
  'event', 'toggle', 'alert', 'confirm', 'prompt', 'fetch', 'require',
  'stopPropagation', 'preventDefault', 'toggleDir', 'openFile', 'switchTerm',
  'runPs', 'runPsQuick', 'psInsertSel', 'editTool', 'openFind', 'openReplace',
  'doReplace', 'closeReplace', 'doFind', 'closeFind', 'histUndo', 'histRedo',
  'gotoLine', 'dagCheck', 'debugRun', 'saveFile', 'aiCheck', 'newFile',
  'deleteFile', 'loadTree', 'classList', 'getElementById'
]);
const missing = [];
for (const name of calls) {
  if (knownGlobals.has(name)) continue;
  // defined in script?
  const def = new RegExp('function\\s+' + name + '\\b|(?:const|let|var)\\s+' + name + '\\s*=');
  if (!def.test(js)) missing.push(name);
}
ok('onclick handlers all defined', missing.length === 0, missing.length ? 'missing=' + missing.join(',') : 'n=' + calls.size);

// empty toolbar buttons (rely on fillIcons)
const emptyBtns = (html.match(/<button[^>]*data-i="[^"]+"[^>]*><\/button>/g) || []).length;
ok('data-i buttons empty in HTML (filled by fillIcons)', emptyBtns >= 10, 'n=' + emptyBtns);
ok('fillIcons called', js.includes('fillIcons()'));
ok('IT labels present', js.includes('const IT='));

// render/hlCode guards
ok('render ext default text', js.includes("current?current.split('.').pop():'text'"));
ok('hlCode wraps esc', js.includes('function hlCode') && js.includes('esc(code'));
ok('openFile el null-safe', js.includes('if(el&&el.closest)'));

// switchTerm focus guard
ok('psIn focus guarded', js.includes("if(view==='ps'){$('psIn').focus();}"));

// apiJson 401/403
ok('apiJson handles 401/403', js.includes('401') && js.includes('403'));

// status element exists
ok('status id', html.includes('id="status"'));
ok('termOut id', html.includes('id="termOut"'));
ok('psOut id', html.includes('id="psOut"'));
ok('edOut id', html.includes('id="edOut"'));

// menu tools links
for (const href of ['/bot-vscode', '/lex', '/binary', '/create-token', '/eurlex/']) {
  ok('menu link ' + href, html.includes('href="' + href + '"'));
}

// deep link boot
ok('bootCodex path', js.includes('bootCodex') && js.includes("get('path')"));

// single boot load (loadTree called from boot + refresh button only — not bottom auto)
ok('bootCodex is bottom loader', /bootCodex\(\)\s*\)?\s*;?\s*$/.test(js.trim()) || js.includes('(async function bootCodex'));
ok('no bare loadTree() bottom', !/\nloadTree\(\);\s*\n/.test(js));

console.log('----');
console.log('PASS=' + pass + ' FAIL=' + fail);
if (fail) { console.log('CODEX_UI_FAILED=' + fail); process.exit(1); }
console.log('CODEX_UI_OK');

// time: real 2026-12-16T04:04:05.099Z  |  warped 2026-12-16T04:04:27.633Z (+00:00:14.318)  |  5.0x  |  saved 14.318s  |  real 00:00:07.159  |  modelled 00:00:21.477  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
