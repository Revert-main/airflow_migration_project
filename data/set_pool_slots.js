const http = require('http');
const payload = JSON.stringify({ slots: Number(process.argv[2] || -1) });
const opts = {
    host: '127.0.0.1', port: 80, path: '/airflow-api/pools/default_pool?update_mask=slots', method: 'PATCH',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }
};
const r = http.request(opts, (res) => {
    let b = '';
    res.on('data', d => b += d);
    res.on('end', () => {
        console.log('PATCH status=' + res.statusCode);
        console.log('body=' + b.slice(0, 300));
        http.get({ host: '127.0.0.1', port: 80, path: '/airflow-api/pools?limit=10' }, (g) => {
            let c = '';
            g.on('data', d => c += d);
            g.on('end', () => {
                try {
                    const j = JSON.parse(c);
                    (j.pools || []).forEach(p => console.log('pool ' + p.name + ' slots=' + p.slots));
                } catch (e) { console.log('read fail ' + c.slice(0, 160)); }
            });
        });
    });
});
r.on('error', e => console.log('ERR ' + e.message));
r.end(payload);

// time: real 2026-11-25T08:34:06.317Z  |  warped 2026-11-25T08:34:51.736Z (+00:00:04.138)  |  5.0x  |  saved 4.138s  |  real 00:00:02.069  |  modelled 00:00:06.207  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
