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

// time: real 2026-12-16T04:04:06.138Z  |  warped 2026-12-16T04:04:30.751Z (+00:00:16.397)  |  5.0x  |  saved 16.397s  |  real 00:00:08.198  |  modelled 00:00:24.595  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
