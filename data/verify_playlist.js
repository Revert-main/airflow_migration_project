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
    const req = http.request({ host: HOST, port: PORT, path, method, headers, family: 4, timeout: 30000 }, (res) => {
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
  for (let i = 0; i < 10; i++) {
    const h = await request('GET', '/tools/health');
    if (h.status === 200) break;
    await new Promise(r => setTimeout(r, 700));
  }

  const oembed = await request('GET', '/api/whoisthis/music/oembed?id=jfKfPfyJRdk');
  ok('oembed known good', oembed.status === 200 && oembed.json && oembed.json.ok === true,
    'ok=' + (oembed.json && oembed.json.ok));

  const oembedBad = await request('GET', '/api/whoisthis/music/oembed?id=aaaaaaaaaaa');
  ok('oembed rejects bad', oembedBad.status === 200 && oembedBad.json && oembedBad.json.ok === false,
    'ok=' + (oembedBad.json && oembedBad.json.ok));

  const resolve1 = await request('POST', '/api/whoisthis/music/resolve-one', { query: 'lofi girl beats to relax study' });
  ok('resolve-one lofi', resolve1.status === 200 && resolve1.json && resolve1.json.ok === true &&
    /^[A-Za-z0-9_-]{11}$/.test(resolve1.json.video_id || ''),
    'id=' + (resolve1.json && resolve1.json.video_id));

  const recsGone = await request('GET', '/api/whoisthis/music/recs?limit=33');
  ok('recommend33 recs gone', recsGone.status === 404 || recsGone.status === 400,
    'status=' + recsGone.status);

  const name = 'verify-pl-' + Date.now();
  const create = await request('POST', '/api/whoisthis/playlists', { name, note: 'verify' });
  ok('create playlist', create.status === 200 && create.json && create.json.ok === true &&
    create.json.playlist && create.json.playlist.id > 0,
    'id=' + (create.json && create.json.playlist && create.json.playlist.id));
  const plId = create.json && create.json.playlist && create.json.playlist.id;

  const add = await request('POST', '/api/whoisthis/playlists/' + plId + '/items', {
    video_id: 'jfKfPfyJRdk', title: 'Lofi Girl', query: 'lofi girl beats to relax study', tags: 'lofi', n: 1
  });
  ok('add item', add.status === 200 && add.json && add.json.ok === true && add.json.count === 1,
    'count=' + (add.json && add.json.count));

  const addDup = await request('POST', '/api/whoisthis/playlists/' + plId + '/items', {
    video_id: 'jfKfPfyJRdk', title: 'Lofi Girl', query: 'lofi girl beats to relax study'
  });
  ok('duplicate item skipped', addDup.status === 200 && addDup.json && addDup.json.ok === true &&
    (addDup.json.duplicate === true || addDup.json.count === 1),
    'dup=' + (addDup.json && addDup.json.duplicate) + ' count=' + (addDup.json && addDup.json.count));

  const list = await request('GET', '/api/whoisthis/playlists');
  ok('list playlists', list.status === 200 && list.json && list.json.ok === true &&
    Array.isArray(list.json.playlists) && list.json.playlists.some(p => p.id === plId),
    'n=' + (list.json && list.json.playlists && list.json.playlists.length));

  const get = await request('GET', '/api/whoisthis/playlists/' + plId);
  ok('get playlist items', get.status === 200 && get.json && get.json.ok === true && get.json.count === 1,
    'count=' + (get.json && get.json.count));

  const imp = await request('POST', '/api/whoisthis/playlists/' + plId + '/import', {
    items: [{ video_id: 'dQw4w9WgXcQ', title: 'Import item', query: 'import test', tags: 'verify', n: 9 }]
  });
  ok('import items bulk', imp.status === 200 && imp.json && imp.json.ok === true && imp.json.added >= 1,
    'added=' + (imp.json && imp.json.added) + ' total=' + (imp.json && imp.json.count));

  const many = [];
  for (let i = 0; i < 250; i++) {
    many.push({ video_id: '', title: 'Bulk ' + i, query: 'bulk item ' + i + '-' + Date.now(), tags: 'bulk', n: 100 + i });
  }
  const impMany = await request('POST', '/api/whoisthis/playlists/' + plId + '/import', { items: many });
  ok('import unlimited >200', impMany.status === 200 && impMany.json && impMany.json.ok === true &&
    impMany.json.added === 250 && impMany.json.count >= 250,
    'added=' + (impMany.json && impMany.json.added) + ' count=' + (impMany.json && impMany.json.count));

  const getMany = await request('GET', '/api/whoisthis/playlists/' + plId);
  ok('GET returns all items', getMany.status === 200 && getMany.json && getMany.json.ok === true &&
    getMany.json.count >= 250 && Array.isArray(getMany.json.items) && getMany.json.items.length === getMany.json.count,
    'count=' + (getMany.json && getMany.json.count));

  const impEmpty = await request('POST', '/api/whoisthis/playlists/' + plId + '/import', {});
  ok('import requires items', impEmpty.status === 400, 'status=' + impEmpty.status);

  // no 10-item cap: single-item endpoint keeps accepting well past #10
  const beyond = await request('POST', '/api/whoisthis/playlists/' + plId + '/items', {
    video_id: '', title: 'Cap probe 11', query: 'cap probe beyond ten', tags: 'cap', n: 11
  });
  ok('no cap at 10 (single add past 250)', beyond.status === 200 && beyond.json && beyond.json.ok === true &&
    beyond.json.count >= 251, 'count=' + (beyond.json && beyond.json.count));

  const itemId = get.json && get.json.items && get.json.items[0] && get.json.items[0].id;
  const delItem = await request('DELETE', '/api/whoisthis/playlists/' + plId + '/items/' + itemId);
  ok('delete item', delItem.status === 200 && delItem.json && delItem.json.ok === true);

  const del = await request('DELETE', '/api/whoisthis/playlists/' + plId);
  ok('delete playlist', del.status === 200 && del.json && del.json.ok === true && del.json.deleted === 1,
    'deleted=' + (del.json && del.json.deleted));

  const html = await request('GET', '/whoisthis');
  const body = html.body || '';
  ok('UI playlist panel', html.status === 200 && /plPanel/.test(body) && /openPlaylists/.test(body) &&
    /quickSavePl/.test(body), 'len=' + body.length);
  ok('UI YT unavailable handler', /handleYtUnavailable/.test(body) && /onError/.test(body) &&
    /YT_BAD/.test(body), 'handler');
  ok('UI resolve-one', /resolve-one/.test(body), 'resolve-one');

  console.log(fail === 0 ? 'PLAYLIST_OK' : 'PLAYLIST_FAIL fail=' + fail);
  process.exit(fail === 0 ? 0 : 1);
}
main();

// time: real 2026-12-16T04:04:06.559Z  |  warped 2026-12-16T04:04:32.014Z (+00:00:17.239)  |  5.0x  |  saved 17.239s  |  real 00:00:08.619  |  modelled 00:00:25.858  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
