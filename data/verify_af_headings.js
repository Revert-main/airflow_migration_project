const fs = require('fs');
const http = require('http');
const P = 'F:/Users/User/airflow_migration_project/pages/';
const THAI = /[\u0E00-\u0E7F]/;
let fail = 0;
function ok(c, m) { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; }

function get(path) {
  return new Promise(res => {
    const r = http.get({ host: '127.0.0.1', port: 80, path, timeout: 30000 }, x => {
      let b = ''; x.on('data', d => b += d); x.on('end', () => res({ s: x.statusCode, b }));
    });
    r.on('error', e => res({ s: 0, b: e.message }));
    r.on('timeout', () => { r.destroy(); res({ s: 0, b: 'timeout' }); });
  });
}

function headings(h) {
  const out = [];
  [...h.matchAll(/<(title|h1|h2)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].forEach(m => {
    const t = m[2].replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    if (t) out.push({ tag: m[1].toLowerCase(), text: t });
  });
  return out;
}

(async () => {
  const cases = [
    { f: 'airflow.html', route: '/airflow', ids: ['whoBar', 'pill', 'sbToggle'], absent: ['whoName', 'whoHint', 'whoPill', 'afSignIn'] },
    { f: 'airflow_toolkit.html', route: '/airflow-toolkit', ids: ['liveWhen', 'scanPill', 'bagPill', 'bagCount'] },
    { f: 'airflow_board.html', route: '/airflow-board', ids: ['s-api', 's-dags', 's-pools', 'dags', 'pools'] }
  ];

  for (const c of cases) {
    console.log('\n== ' + c.f + ' ==');
    const h = fs.readFileSync(P + c.f, 'utf8');

    const title = (h.match(/<title>([\s\S]*?)<\/title>/) || [, ''])[1].trim();
    ok(title.includes(':8091'), 'title has :8091 -> ' + title);
    ok(!/localhost:80[^0-9]/.test(title), 'title has no localhost:80');

    const hs = headings(h);
    hs.forEach(x => console.log('    <' + x.tag + '> ' + x.text));
    hs.forEach(x => ok(!THAI.test(x.text), 'no Thai in <' + x.tag + '> "' + x.text + '"'));
    const all = hs.map(x => x.text).join(' ');
    ok(!/localhost:80[^0-9]/.test(all), 'no localhost:80 in headings');

    c.ids.forEach(id => ok(new RegExp('id="' + id + '"').test(h), 'id ' + id + ' present'));
    (c.absent || []).forEach(id => ok(h.indexOf('id="' + id + '"') === -1, 'no leftover id ' + id));

    const r = await get(c.route);
    ok(r.s === 200, 'HTTP ' + r.s + ' ' + c.route);
    if (r.s === 200) {
      ok(r.b.includes(':8091'), 'served HTML mentions :8091');
      ok(!/<title>[^<]*localhost:80[^0-9]/.test(r.b), 'served title clean');
      c.ids.forEach(id => ok(r.b.includes('id="' + id + '"'), 'served id ' + id));
      (c.absent || []).forEach(id => ok(r.b.indexOf('id="' + id + '"') === -1, 'served no leftover id ' + id));
      ['sara-account', 'sara-side', 'font-guard', 'tool-layout'].forEach(k =>
        ok(r.b.includes(k), 'served inject ' + k));
    }
  }

  console.log('\n' + (fail ? 'VERIFY FAILURES: ' + fail : 'VERIFY ALL PASS'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.466Z  |  warped 2026-12-16T04:04:31.733Z (+00:00:17.052)  |  5.0x  |  saved 17.052s  |  real 00:00:08.526  |  modelled 00:00:25.578  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
