const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = 'F:\\Users\\User\\airflow_migration_project';
let pass = 0, fail = 0;
function ok(c, m) { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) pass++; else fail++; }

function req(method, urlPath, body, headers) {
    return new Promise((resolve) => {
        const opts = { host: '127.0.0.1', port: 80, path: urlPath, method: method, headers: headers || {} };
        const r = http.request(opts, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve({
                status: res.statusCode,
                headers: res.headers,
                buf: Buffer.concat(chunks),
                get text() { return Buffer.concat(chunks).toString('utf8'); }
            }));
        });
        r.on('error', (e) => resolve({ status: 0, headers: {}, buf: Buffer.from(e.message), text: e.message }));
        if (body) r.write(body);
        r.end();
    });
}

function json(res) { try { return JSON.parse(res.text); } catch (e) { return null; } }

const PROBES = ['zz_probe.py', 'zz_probe.json', 'zz_probe.sql', 'zz_probe.yaml', 'zz_probe.csv', 'zz_probe.bin'];

(async () => {
    const list0 = json(await req('GET', '/api/dagfiles?folder=dags'));
    ok(list0 && list0.ok, 'list dags ok total=' + (list0 && list0.total));

    for (const name of PROBES) {
        const bin = name.endsWith('.bin');
        const payload = bin ? Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01, 0x02, 0x00, 0x00, 0x00]) : Buffer.from('# probe ' + name + '\nprint("hi")\n', 'utf8');
        const up = json(await req('POST', '/api/dagfiles/upload?folder=dags&name=' + encodeURIComponent(name), payload, {
            'content-type': 'application/octet-stream',
            'content-length': payload.length
        }));
        ok(up && up.ok && fs.existsSync(path.join(ROOT, 'dags', name)), 'upload ' + name + ' size=' + (up && up.size));
    }

    const rd = json(await req('GET', '/api/dagfiles/read?folder=dags&name=zz_probe.py'));
    ok(rd && rd.ok && rd.text && rd.content.indexOf('zz_probe.py') !== -1, 'read text file');

    const rdb = json(await req('GET', '/api/dagfiles/read?folder=dags&name=zz_probe.bin'));
    ok(rdb && rdb.ok && rdb.text === false && rdb.content === null, 'read binary detected');

    const body = JSON.stringify({ folder: 'dags', name: 'zz_probe.py', content: '# rewritten by save\n' });
    const sv = json(await req('POST', '/api/dagfiles/save', body, { 'content-type': 'application/json' }));
    ok(sv && sv.ok && fs.readFileSync(path.join(ROOT, 'dags', 'zz_probe.py'), 'utf8').indexOf('rewritten by save') !== -1, 'save really writes');

    for (const name of PROBES) {
        const dl = await req('GET', '/api/dagfiles/download?folder=dags&name=' + encodeURIComponent(name));
        ok(dl.status === 200 && dl.buf.length > 0 &&
            String(dl.headers['content-disposition'] || '').indexOf('attachment') === 0, 'download ' + name);
    }

    const z = await req('GET', '/api/dagfiles/zip?folder=dags');
    ok(z.status === 200 && z.buf.slice(0, 2).toString() === 'PK' && z.buf.length > 200,
        'zip export magic=PK size=' + z.buf.length + ' type=' + z.headers['content-type']);

    const mv = json(await req('POST', '/api/dagfiles/move', JSON.stringify({ from: 'dags', to: 'retired', name: 'zz_probe.py' }), { 'content-type': 'application/json' }));
    ok(mv && mv.ok && fs.existsSync(path.join(ROOT, 'dags_retired', 'zz_probe.py')), 'import/retire move');

    const back = json(await req('POST', '/api/dagfiles/move', JSON.stringify({ from: 'retired', to: 'dags', name: 'zz_probe.py' }), { 'content-type': 'application/json' }));
    ok(back && back.ok && fs.existsSync(path.join(ROOT, 'dags', 'zz_probe.py')), 'move back into dags');

    const bad = await req('POST', '/api/dagfiles/upload?folder=dags&name=' + encodeURIComponent('../escape.py'), Buffer.from('x'), { 'content-type': 'application/octet-stream' });
    ok(bad.status === 400 && !fs.existsSync(path.join(ROOT, 'dags', 'escape.py')),
        'path traversal rejected status=' + bad.status);

    const bad2 = await req('GET', '/api/dagfiles?folder=/etc');
    ok(bad2.status === 400, 'unknown folder rejected status=' + bad2.status);

    for (const name of PROBES) {
        const d = json(await req('DELETE', '/api/dagfiles?folder=dags&name=' + encodeURIComponent(name)));
        ok(d && d.ok && !fs.existsSync(path.join(ROOT, 'dags', name)), 'delete ' + name);
    }

    const list1 = json(await req('GET', '/api/dagfiles?folder=dags'));
    ok(list1 && list1.files.every((f) => f.name.indexOf('zz_probe') === -1), 'dags folder clean after cleanup');

    const retired = json(await req('GET', '/api/dagfiles?folder=retired'));
    ok(retired && retired.ok && retired.files.every((f) => f.name.indexOf('zz_probe') === -1), 'retired folder clean');

    console.log('');
    console.log('RESULT ' + pass + '/' + (pass + fail) + (fail ? ' HAS_FAIL' : ' ALL_PASS'));
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.485Z  |  warped 2026-12-16T04:04:31.792Z (+00:00:17.092)  |  5.0x  |  saved 17.092s  |  real 00:00:08.545  |  modelled 00:00:25.637  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
