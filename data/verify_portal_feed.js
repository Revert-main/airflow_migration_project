const http = require('http');
const fs = require('fs');
let fail = 0;
function ok(c, m) { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; }
function get(p) {
    return new Promise(res => {
        const r = http.get({ host: '127.0.0.1', port: 80, path: p, timeout: 30000 }, x => {
            let b = ''; x.on('data', d => b += d);
            x.on('end', () => res({ s: x.statusCode, b, loc: x.headers.location || '' }));
        });
        r.on('error', e => res({ s: 0, b: e.message, loc: '' }));
        r.on('timeout', () => { r.destroy(); res({ s: 0, b: 'timeout', loc: '' }); });
    });
}

(async () => {
    console.log('== feed endpoint ==');
    const f = await get('/api/portal-feed');
    ok(f.s === 200, 'GET /api/portal-feed -> ' + f.s);
    let feed = null;
    try { feed = JSON.parse(f.b); } catch (e) {}
    ok(!!(feed && feed.ok), 'feed.ok');
    const afD = await get('/airflow-api/dags?limit=1');
    const afA = await get('/airflow-api/assets?limit=1');
    let liveDags = -1, liveAssets = -1;
    try { liveDags = JSON.parse(afD.b).total_entries; } catch (e) {}
    try { liveAssets = JSON.parse(afA.b).total_entries; } catch (e) {}
    if (feed) {
        ok(feed.airflow && feed.airflow.dags === liveDags, 'dags=' + (feed.airflow && feed.airflow.dags) + ' live=' + liveDags);
        /* accounts/tokens grow as people register — assert internal consistency, not a frozen count */
        const pAcc = feed.portal || {};
        const accList = Array.isArray(pAcc.list) ? pAcc.list.length : -1;
        ok(typeof pAcc.accounts === 'number' && pAcc.accounts >= 0 && pAcc.accounts === accList,
            'accounts=' + pAcc.accounts + ' list=' + accList);
        ok(typeof pAcc.tokens === 'number' && pAcc.tokens >= pAcc.tokens_active,
            'tokens=' + pAcc.tokens + ' active=' + pAcc.tokens_active);
        ok(feed.files && feed.files.dir === 'E:\\sara_sync', 'dir=' + (feed.files && feed.files.dir));
        ok(feed.files.written.length === 9, 'files=' + feed.files.written.join(','));
        ok(feed.airflow.assets === liveAssets, 'assets=' + feed.airflow.assets + ' live=' + liveAssets);
        ok(feed.airflow.asset_events === 0, 'asset_events=' + feed.airflow.asset_events);
    }
    const rf = await get('/api/portal-feed?refresh=1');
    ok(rf.s === 200 && JSON.parse(rf.b).ok, 'refresh=1 -> ' + rf.s);

    console.log('\n== E:\\sara_sync on disk ==');
    ['users.json', 'tokens.json', 'dags.json', 'dags.csv', 'assets.json', 'assets.csv', 'pools.json', 'summary.json', 'feed.json'].forEach(n => {
        const p = 'E:\\sara_sync\\' + n;
        const e = fs.existsSync(p);
        ok(e, n + (e ? ' ' + fs.statSync(p).size + ' bytes' : ' MISSING'));
    });
    if (fs.existsSync('E:\\sara_sync\\dags.csv')) {
        const csv = fs.readFileSync('E:\\sara_sync\\dags.csv', 'utf8');
        const lines = csv.trim().split(/\r?\n/);
        ok(lines[0].indexOf('dag_id') === 0, 'csv header -> ' + lines[0].slice(0, 60));
        const expDags = feed && feed.airflow ? feed.airflow.dags : -1;
        ok(lines.length - 1 === expDags, 'csv rows=' + (lines.length - 1) + ' feed=' + expDags);
    }
    if (fs.existsSync('E:\\sara_sync\\assets.json')) {
        const expAssets = feed && feed.airflow ? feed.airflow.assets : -1;
        const ast = JSON.parse(fs.readFileSync('E:\\sara_sync\\assets.json', 'utf8'));
        ok(ast.count === expAssets, 'assets.json count=' + ast.count + ' feed=' + expAssets);
        ok(Array.isArray(ast.assets) && ast.assets.length === expAssets, 'assets.json rows=' + (ast.assets ? ast.assets.length : 0));
        ok(Array.isArray(ast.assets) && ast.assets.length > 0 && !!ast.assets[0].uri, 'assets.json has uri');
    }
    if (fs.existsSync('E:\\sara_sync\\assets.csv')) {
        const expAssets = feed && feed.airflow ? feed.airflow.assets : -1;
        const csv = fs.readFileSync('E:\\sara_sync\\assets.csv', 'utf8');
        const lines = csv.trim().split(/\r?\n/);
        ok(lines[0].indexOf('id,name,uri,group') === 0, 'assets csv header -> ' + lines[0].slice(0, 60));
        ok(lines.length - 1 === expAssets, 'assets csv rows=' + (lines.length - 1) + ' feed=' + expAssets);
    }

    console.log('\n== /airflow login bar removed ==');
    const af = await get('/airflow');
    ok(af.s === 200, 'GET /airflow -> ' + af.s);
    ok(af.b.indexOf('/airflow-ui/login') === -1, 'no link to Airflow own login form');
    ok(af.b.indexOf('id="afSignIn"') === -1, 'no afSignIn button');
    ok(af.b.indexOf('Signed in as:') === -1, 'no Signed in as label');
    ok(af.b.indexOf('whoami()') === -1, 'no whoami() left');
    ok(af.b.indexOf('id="whoBar"') !== -1, 'whoBar still present');
    ok(af.b.indexOf('id="pill"') !== -1, 'health pill still present');
    ok(af.b.indexOf('/pages/sara-logo.svg') !== -1, 'new SARA logo on the page');

    console.log('\n== assets tools present ==');
    for (const p of ['/airflow-toolkit', '/airflow-board']) {
        const r = await get(p);
        ok(r.s === 200, 'GET ' + p + ' -> ' + r.s);
        ok(r.b.toLowerCase().indexOf('assets') !== -1, p + ' mentions assets');
        ok(r.b.indexOf('/pages/sara-logo.svg') !== -1, p + ' uses SARA logo');
    }
    const tk = await get('/airflow-toolkit');
    ok(tk.b.indexOf('loadAssets') !== -1, 'toolkit has loadAssets tool');
    ok(tk.b.indexOf('Asset catalog') !== -1, 'toolkit has Asset catalog heading');

    console.log('\n== sara-feed.js injected on every page ==');
    const pages = ['/', '/hub', '/airflow', '/airflow-board', '/airflow-toolkit', '/guide', '/ops', '/bot', '/mail', '/apidb', '/docs-manual', '/files', '/console', '/mixed', '/tools', '/system'];
    let withFeed = 0;
    for (const p of pages) {
        let r = await get(p);
        if (r.s === 302 && r.loc) {
            const hop = await get(r.loc);
            if (hop.s === 200) r = { s: hop.s, b: hop.b };
        }
        const has = r.s === 200 && r.b.indexOf('/pages/sara-feed.js') !== -1;
        if (has) withFeed++;
        if (!has) console.log('    missing on ' + p + ' status=' + r.s);
    }
    ok(withFeed === pages.length, 'feed script on ' + withFeed + '/' + pages.length + ' pages');

    console.log('\n== feed script itself ==');
    const js = await get('/pages/sara-feed.js');
    ok(js.s === 200, 'GET /pages/sara-feed.js -> ' + js.s);
    ok(js.b.indexOf('SARA_FEED') !== -1, 'exposes window.SARA_FEED');
    ok(js.b.indexOf('sara:feed') !== -1, 'dispatches sara:feed event');
    ok(js.b.indexOf('saraFeedLine') !== -1, 'paints into the rail footer');

    console.log('\n' + (fail ? 'FEED_VERIFY FAILURES: ' + fail : 'FEED_VERIFY ALL PASS'));
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.561Z  |  warped 2026-12-16T04:04:32.018Z (+00:00:17.241)  |  5.0x  |  saved 17.241s  |  real 00:00:08.621  |  modelled 00:00:25.862  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
