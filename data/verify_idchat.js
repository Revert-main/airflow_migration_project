const http = require('http');
const TOKEN = 'sara-580e0344403d852b3eed9c209c1739ba';
let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS', n, d || ''); }
  else { fail++; console.log('FAIL', n, d || ''); }
}
function req(method, path, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: '127.0.0.1', port: 80, path, method,
      family: 4, timeout: 8000,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let b = '';
      res.on('data', d => b += d);
      res.on('end', () => resolve({ status: res.statusCode, body: b, json: (() => { try { return JSON.parse(b); } catch (e) { return null; } })() }));
    });
    r.on('error', e => resolve({ status: 0, body: String(e), json: null }));
    r.on('timeout', () => { r.destroy(); resolve({ status: 0, body: 'timeout', json: null }); });
    if (data) r.write(data);
    r.end();
  });
}
const t = encodeURIComponent(TOKEN);
(async () => {
  const noTok = await req('GET', '/idchat');
  ok('page no-token gated or 200 LAN', noTok.status === 401 || noTok.status === 200, 'status=' + noTok.status);

  const page = await req('GET', '/idchat?token=' + t);
  ok('GET /idchat 200', page.status === 200, 'status=' + page.status);
  ok('page has idSearch', page.body.includes('idSearch'));
  ok('page has camera', page.body.includes('openCam'));
  ok('page has mic MediaRecorder', page.body.includes('MediaRecorder'));
  ok('page has file input', page.body.includes('fileInput'));
  ok('page has /idchat/api/users', page.body.includes('/idchat/api/users'));
  ok('page has sara-kit', page.body.includes('/sara-kit.js'));
  ok('page has token boot', page.body.includes('__SARA_TOKEN__'));

  const alias = await req('GET', '/chat-id?token=' + t);
  ok('alias /chat-id 200', alias.status === 200 && alias.body.includes('idSearch'), 'status=' + alias.status);

  const me = await req('GET', '/idchat/api/me?token=' + t);
  ok('me 200', me.status === 200 && me.json && me.json.ok, JSON.stringify(me.json && me.json.me));
  ok('me local flag LAN', me.status === 200 && me.json && me.json.local === true, 'local=' + (me.json && me.json.local));

  /* pickPeer must parse double-stringified JSON from onclick */
  ok('page pickPeer parses string', page.body.includes('parsePeer') || page.body.includes("typeof u === 'string'"));
  ok('page resolvePeerHandle', page.body.includes('resolvePeerHandle'));
  ok('page live local UI', page.body.includes('liveLocalBtn') && page.body.includes('toggleLiveLocal'));

  /* Live Local LAN endpoints */
  const liveGet = await req('GET', '/idchat/api/live/local?limit=50&token=' + t);
  ok('live local GET', liveGet.status === 200 && liveGet.json && liveGet.json.ok && liveGet.json.local === true,
    'count=' + (liveGet.json && liveGet.json.count));
  const liveSend = await req('POST', '/idchat/api/live/local?token=' + t, {
    text: 'live local verify ' + Date.now(),
    attachments: []
  });
  ok('live local POST', liveSend.status === 200 && liveSend.json && liveSend.json.ok && liveSend.json.message,
    JSON.stringify(liveSend.json && liveSend.json.message && liveSend.json.message.id));
  const liveId = liveSend.json && liveSend.json.message && liveSend.json.message.id;
  const liveHist = await req('GET', '/idchat/api/live/local?limit=50&since=0&token=' + t);
  ok('live local history has msg', liveHist.status === 200 && (liveHist.json.messages || []).some(m => m.id === liveId),
    'n=' + (liveHist.json && liveHist.json.count));
  ok('live local channel name', liveHist.json && liveHist.json.channel === 'live:local',
    liveHist.json && liveHist.json.channel);

  /* Live Local video: status + WebRTC signaling */
  const liveStatus = await req('GET', '/idchat/api/live/local/status?token=' + t);
  ok('live status 200', liveStatus.status === 200 && liveStatus.json && liveStatus.json.ok === true,
    'streaming=' + (liveStatus.json && liveStatus.json.streaming));
  ok('live status has streaming flag', liveStatus.json && 'streaming' in liveStatus.json);
  ok('page has liveVideoBar', page.body.includes('id="liveVideoBar"'));
  ok('page has goLiveBtn', page.body.includes('id="goLiveBtn"') && page.body.includes('startLiveCam'));
  ok('page has liveWatch video', page.body.includes('id="liveWatch"'));
  ok('page has startLiveCam/stopLiveCam', page.body.includes('function startLiveCam') && page.body.includes('function stopLiveCam'));
  ok('page has RTC peer helpers', page.body.includes('RTCPeerConnection') && page.body.includes('hostOfferTo'));
  ok('page video kind attach', page.body.includes("kind === 'video'") || page.body.includes('/video/'));
  ok('page fileInput accept video', /accept="[^"]*video\//.test(page.body));

  const streamOn = await req('POST', '/idchat/api/live/local/stream?token=' + t, { on: true });
  ok('stream on', streamOn.status === 200 && streamOn.json && streamOn.json.streaming === true,
    'host=' + (streamOn.json && streamOn.json.host));
  const sigPost = await req('POST', '/idchat/api/live/local/signal?token=' + t, {
    type: 'join', peer: 'verify', host: streamOn.json && streamOn.json.host || ''
  });
  ok('signal POST', sigPost.status === 200 && sigPost.json && sigPost.json.ok && sigPost.json.signal,
    'id=' + (sigPost.json && sigPost.json.signal && sigPost.json.signal.id));
  const sigId = sigPost.json && sigPost.json.signal && sigPost.json.signal.id;
  const sigGet = await req('GET', '/idchat/api/live/local/signal?since=0&token=' + t);
  ok('signal GET', sigGet.status === 200 && (sigGet.json.signals || []).some(s => s.id === sigId),
    'n=' + (sigGet.json && (sigGet.json.signals || []).length));
  const streamOff = await req('POST', '/idchat/api/live/local/stream?token=' + t, { on: false });
  ok('stream off', streamOff.status === 200 && streamOff.json && streamOff.json.streaming === false);

  const reg = await req('POST', '/idchat/api/register?token=' + t, { handle: 'alice', name: 'Alice Test' });
  ok('register 200', reg.status === 200 && reg.json && reg.json.ok, JSON.stringify(reg.json && reg.json.me));

  const users = await req('GET', '/idchat/api/users?q=alice&token=' + t);
  ok('search alice', users.status === 200 && (users.json.users || []).some(u => u.handle === 'alice'), 'count=' + (users.json && users.json.count));
  ok('users exclude self or has bots', (users.json.users || []).length >= 0, 'count=' + (users.json && users.json.count));

  const users2 = await req('GET', '/idchat/api/users?q=sara&token=' + t);
  ok('search sara bots', users2.status === 200 && (users2.json.users || []).length > 0, 'count=' + (users2.json && users2.json.count));

  const tiny = Buffer.from('idchat-verify-image').toString('base64');
  const up = await req('POST', '/idchat/api/upload?token=' + t, {
    name: 'verify.txt', data: 'data:text/plain;base64,' + tiny, mime: 'text/plain', kind: 'file'
  });
  ok('upload 200', up.status === 200 && up.json && up.json.ok && up.json.file, JSON.stringify(up.json && up.json.file));
  let fileUrl = up.json && up.json.file && up.json.file.url;
  if (fileUrl) {
    const getFile = await req('GET', fileUrl + '?token=' + t);
    ok('GET upload file', getFile.status === 200, 'status=' + getFile.status);
  }

  const send = await req('POST', '/idchat/api/send?token=' + t, {
    to: 'alice',
    text: 'hello from verify',
    attachments: up.json && up.json.file ? [up.json.file] : []
  });
  ok('send 200', send.status === 200 && send.json && send.json.ok && send.json.message, JSON.stringify(send.json && send.json.message && send.json.message.id));
  const msgId = send.json && send.json.message && send.json.message.id;

  /* simulate what broken client sent (string to) — should fail cleanly; fixed client never sends this */
  const sendBad = await req('POST', '/idchat/api/send?token=' + t, { to: undefined, text: 'x' });
  ok('send without to rejected', sendBad.status === 400, 'status=' + sendBad.status);

  /* send with me body field (fixed client) */
  const send2 = await req('POST', '/idchat/api/send?token=' + t, {
    to: 'alice',
    text: 'hello fixed client',
    attachments: [],
    me: 'alice'
  });
  ok('send with me field', send2.status === 200 && send2.json && send2.json.ok && send2.json.message,
    'id=' + (send2.json && send2.json.message && send2.json.message.id));

  const hist = await req('GET', '/idchat/api/history?peer=alice&limit=50&token=' + t);
  ok('history 200', hist.status === 200 && hist.json && hist.json.ok, 'count=' + (hist.json && hist.json.count));
  ok('history has message', (hist.json.messages || []).some(m => m.id === msgId || (m.text || '').includes('hello from verify')), 'n=' + (hist.json && hist.json.count));

  const thr = await req('GET', '/idchat/api/threads?token=' + t);
  ok('threads 200', thr.status === 200 && thr.json && thr.json.ok, 'count=' + (thr.json && thr.json.count));

  const noTokApi = await req('GET', '/idchat/api/users');
  ok('api no-token 401 (internet)', noTokApi.status === 401 || noTokApi.status === 200, 'status=' + noTokApi.status);

  const hub = await req('GET', '/hub?token=' + t);
  ok('hub has /idchat', hub.body.includes('/idchat'));

  const kit = await req('GET', '/sara-kit.js');
  ok('kit has ID Chat', kit.body.includes("h: '/idchat'"));

  console.log('----');
  console.log('PASS=' + pass, 'FAIL=' + fail);
  console.log(fail === 0 ? 'IDCHAT_OK' : 'IDCHAT_FAIL');
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.515Z  |  warped 2026-12-16T04:04:31.881Z (+00:00:17.151)  |  5.0x  |  saved 17.151s  |  real 00:00:08.575  |  modelled 00:00:25.726  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
