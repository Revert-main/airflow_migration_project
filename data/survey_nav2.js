const fs = require('fs');
const path = require('path');
const dir = path.join('F:\\Users\\User\\airflow_migration_project', 'pages');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort();
for (const f of files) {
  const h = fs.readFileSync(path.join(dir, f), 'utf8');
  const lines = h.split(/\r?\n/);
  const tbLine = lines.findIndex(l => /id="toolbar"/.test(l));
  const stLine = lines.findIndex(l => /<div[^>]*id="status"/.test(l));
  const stIdx = stLine >= 0 ? (stLine + 1) : '-';
  let cls = 'btn';
  if (tbLine >= 0) {
    const seg = lines.slice(tbLine, Math.min(lines.length, tbLine + 40)).join('\n');
    if (/class="btn/.test(seg)) cls = 'btn';
    else if (/toolbar-btn/.test(seg)) cls = 'toolbar-btn';
    else if (/class="tool-btn|class="tbtn/.test(seg)) cls = 'tool-btn?';
    else cls = 'NO-btn-class';
  }
  console.log(f.padEnd(24) + ' tb=' + (tbLine >= 0 ? tbLine + 1 : '-') +
    ' status@' + stIdx + (stLine >= 0 && tbLine >= 0 && stLine > tbLine ? ' (in tb)' : (stLine >= 0 ? ' (NOT-in-tb!)' : '')) +
    ' cls=' + cls);
}
// visit + whatisthis detail
for (const f of ['visit.html', 'whatisthis.html']) {
  const lines = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/);
  console.log('\n---- ' + f + ' nav-ish lines ----');
  lines.forEach((l, i) => { if (/(\/hub|id="bar"|<nav|class="right")/.test(l)) console.log((i + 1) + ': ' + l.trim().slice(0, 130)); });
}

// time: real 2026-11-25T08:34:06.529Z  |  warped 2026-11-25T08:34:52.371Z (+00:00:04.560)  |  5.0x  |  saved 4.560s  |  real 00:00:02.281  |  modelled 00:00:06.841  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
