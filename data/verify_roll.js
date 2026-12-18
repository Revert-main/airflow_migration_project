const http = require('http');
const HOST = '127.0.0.1';
const PORT = 80;
function request(method, path, body) {
  return new Promise((resolve) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = { Host: HOST };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({ host: HOST, port: PORT, path, method, headers, family: 4, timeout: 20000 }, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        let j = null; try { j = JSON.parse(d); } catch (e) {}
        resolve({ status: res.statusCode, json: j, body: d });
      });
    });
    req.on('error', e => resolve({ status: 0, json: null, body: String(e.message) }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, json: null, body: 'timeout' }); });
    if (payload) req.write(payload);
    req.end();
  });
}
async function main() {
  let fail = 0;
  const ok = (label, cond, detail) => {
    if (cond) console.log('OK  ' + label + (detail ? ' · ' + detail : ''));
    else { fail++; console.log('ERR ' + label + (detail ? ' · ' + detail : '')); }
  };
  for (let i = 0; i < 8; i++) {
    const h = await request('GET', '/tools/health');
    if (h.status === 200) break;
    await new Promise(r => setTimeout(r, 700));
  }

  const post = await request('POST', '/api/whoisthis/music/roll', {
    idx: 12, cycle: 3, open: true, last_n: 13,
    ids: { '1': 'jfKfPfyJRdk', '13': 'aaaaaaaaaaa' }
  });
  ok('POST roll save', post.status === 200 && post.json && post.json.ok === true &&
    post.json.state.idx === 12 && post.json.state.cycle === 3,
    'idx=' + (post.json && post.json.state && post.json.state.idx));

  const get = await request('GET', '/api/whoisthis/music/roll');
  ok('GET roll restore', get.status === 200 && get.json && get.json.state &&
    get.json.state.idx === 12 && get.json.state.ids && get.json.state.ids['1'] === 'jfKfPfyJRdk',
    'idx=' + (get.json && get.json.state && get.json.state.idx) +
    ' ids=' + JSON.stringify(get.json && get.json.state && get.json.state.ids));

  const recsGone = await request('GET', '/api/whoisthis/music/recs?limit=33');
  ok('recommend33 endpoint removed', recsGone.status === 404 || recsGone.status === 400,
    'status=' + recsGone.status);

  const html = await request('GET', '/whoisthis');
  const body = html.body || '';
  ok('UI rolling window 8', html.status === 200 &&
    /ROLL_WIN\s*=\s*8/.test(body) && /rollWindowItems/.test(body) &&
    /saveRollStateLocal/.test(body) && /restoreRollState/.test(body) &&
    /rollWindowBy/.test(body),
    'len=' + body.length);
  ok('UI no roll buttons', !/rollPrevBtn/.test(body) && !/rollNextBtn/.test(body) &&
    !/id="rollHud"/.test(body) && !/◀ roll/.test(body) && !/roll ▶/.test(body),
    'roll buttons removed from panelFoot');
  ok('UI no recommend33 button', !/แนะนำ 33/.test(body) && !/loadMusicRecs/.test(body),
    'recommend33 UI gone');

  console.log(fail === 0 ? 'ROLL_OK' : 'ROLL_FAIL fail=' + fail);
  process.exit(fail === 0 ? 0 : 1);
}
main();

// time: real 2026-12-16T04:04:06.564Z  |  warped 2026-12-16T04:04:32.028Z (+00:00:17.248)  |  5.0x  |  saved 17.248s  |  real 00:00:08.624  |  modelled 00:00:25.872  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
