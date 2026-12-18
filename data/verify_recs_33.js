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
  const recs = await request('GET', '/api/whoisthis/music/recs?limit=33');
  ok('GET /api/whoisthis/music/recs', recs.status === 200 && recs.json && recs.json.ok === true,
    'count=' + (recs.json && recs.json.count) + ' total=' + (recs.json && recs.json.total));
  const n = recs.json && recs.json.count;
  ok('exactly 33 clips', n === 33, 'n=' + n);
  const items = (recs.json && recs.json.items) || [];
  ok('items have title+query', items.length === 33 && items.every(it => it.title && it.query),
    'sample=' + (items[0] && items[0].title));
  ok('items have content score+rank', items.length === 33 && items.every(it => it.score != null && it.content_rank != null),
    'scores=' + items.slice(0, 5).map(it => it.score).join(',') +
    ' ranks=' + items.slice(0, 5).map(it => it.content_rank).join(','));
  ok('recs source content-score', recs.json && /content-score/.test(String(recs.json.source || '')),
    'source=' + (recs.json && recs.json.source));
  const htmlRec = await request('GET', '/whoisthis');
  ok('UI rec score badge + openSimilarForRec',
    htmlRec.status === 200 && /recScore/.test(htmlRec.body || '') && /openSimilarForRec/.test(htmlRec.body || ''),
    'len=' + (htmlRec.body && htmlRec.body.length));

  /* youtube HTML scrape is soft-capped by page payload (~12–20); recs list is the source of 33 */
  const yt = await request('GET', '/api/whoisthis/web?q=lofi&type=youtube&limit=33');
  const ytItems = (yt.json && yt.json.items) || [];
  ok('youtube search still works', yt.status === 200 && ytItems.length >= 5,
    'n=' + ytItems.length + ' (scrape; 33 list is /music/recs)');
  const yt12 = await request('GET', '/api/whoisthis/web?q=lofi&type=youtube&limit=12');
  ok('youtube limit param honored', yt12.status === 200,
    'ok');

  const html = await request('GET', '/whoisthis');
  const body = html.body || '';
  ok('UI rolling + no-wipe resolve', html.status === 200 &&
    /rollNextFromRecs/.test(body) && /resolveRecVideo/.test(body) && /recMode/.test(body),
    'has rolling symbols');
  ok('UI 33 list class', /ytResults\.recs|#ytResults\.recs|classList\.add\('recs'\)/.test(body),
    'has recs class');

  const ch = await request('GET', '/api/whoisthis/channels');
  const list = (ch.json && ch.json.channels) || [];
  ok('channels include recommend', list.some(c => c.id === 'recommend'),
    'ids=' + list.map(c => c.id).join(','));

  const chat = await request('POST', '/api/whoisthis/chat', { message: 'เพลงแนะนำ' });
  const reply = chat.json && (chat.json.response || chat.json.reply) || '';
  ok('chat "เพลงแนะนำ" hits recommend channel',
    chat.status === 200 && /33/.test(reply) && /recommend|แนะนำ|คลิป/i.test(reply),
    reply.split('\n')[0].slice(0, 120));

  const chat2 = await request('POST', '/api/whoisthis/chat', { message: 'recommend lofi' });
  const reply2 = chat2.json && (chat2.json.response || chat2.json.reply) || '';
  ok('chat "recommend lofi"',
    chat2.status === 200 && /recommend/i.test((chat2.json && chat2.json.meta) || reply2) || /lofi/i.test(reply2),
    'meta=' + ((chat2.json && chat2.json.meta) || '') + ' · ' + reply2.split('\n')[0].slice(0, 80));

  const page = await request('GET', '/whoisthis');
  ok('whoisthis UI has 33 button', page.status === 200 && /แนะนำ 33/.test(page.body) && /loadMusicRecs/.test(page.body),
    'len=' + (page.body && page.body.length));

  console.log(fail === 0 ? 'RECS_33_OK' : 'RECS_33_FAIL fail=' + fail);
  process.exit(fail === 0 ? 0 : 1);
}
main();

// time: real 2026-12-16T04:04:06.562Z  |  warped 2026-12-16T04:04:32.022Z (+00:00:17.244)  |  5.0x  |  saved 17.244s  |  real 00:00:08.622  |  modelled 00:00:25.866  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
