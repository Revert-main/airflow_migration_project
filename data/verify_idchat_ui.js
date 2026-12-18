const base = 'http://localhost';
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name + (detail ? ' · ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' · ' + detail : '')); }
}
async function get(path) {
  const r = await fetch(base + path);
  const text = await r.text();
  return { status: r.status, text };
}
(async () => {
  const page = await get('/idchat');
  ok('UI1 status 200', page.status === 200, 'status=' + page.status);
  const t = page.text;
  ok('UI2 emojiPop html', t.includes('id="emojiPop"'));
  ok('UI3 emojiBtn onclick', t.includes('toggleEmojiPop'));
  ok('UI4 emojiCats header', t.includes('id="emojiCats"'));
  ok('UI5 emojiGrid', t.includes('id="emojiGrid"'));
  ok('UI6 closeEmojiPop footer', t.includes('closeEmojiPop'));
  ok('UI7 notifBtn', t.includes('id="notifBtn"') && t.includes('toggleNotif'));
  ok('UI8 EMO_CATS defined', t.includes('const EMO_CATS'));
  ok('UI9 toggleEmojiPop fn', t.includes('function toggleEmojiPop'));
  ok('UI10 closeEmojiPop fn', t.includes('function closeEmojiPop'));
  ok('UI11 setEmoCat fn', t.includes('function setEmoCat'));
  ok('UI12 pickEmoji fn', t.includes('function pickEmoji'));
  ok('UI13 toggleNotif fn', t.includes('function toggleNotif'));
  ok('UI14 paintNotif fn', t.includes('function paintNotif'));
  ok('UI15 beep fn', t.includes('function beep'));
  ok('UI16 notifyNew fn', t.includes('function notifyNew'));
  ok('UI17 notifOn localStorage', t.includes("idchatNotif"));
  ok('UI18 Esc closes popup', t.includes("e.key === 'Escape'"));
  ok('UI19 loadHistory notif hook', t.includes('notifyNew(notifFrom)'));
  ok('UI20 boot paintNotif', t.includes('paintNotif()'));
  ok('UI21 no orphan insertEmoji call', !/onclick="insertEmoji\(/.test(t));
  ok('UI22 emoji cats count', (t.match(/people:|nature:|food:|objects:|symbols:|flags:/g) || []).length >= 6);
  ok('UI23 API users still 200', (await get('/idchat/api/users?q=')).status === 200);
  ok('UI24 pickPeer parsePeer', t.includes('function parsePeer') && t.includes('JSON.parse(u)'));
  ok('UI25 resolvePeerHandle', t.includes('function resolvePeerHandle'));
  ok('UI26 liveLocalBtn', t.includes('id="liveLocalBtn"'));
  ok('UI27 toggleLiveLocal', t.includes('function toggleLiveLocal'));
  ok('UI28 enterLiveLocal', t.includes('function enterLiveLocal'));
  ok('UI29 exitLiveLocal', t.includes('function exitLiveLocal'));
  ok('UI30 loadLiveLocal', t.includes('function loadLiveLocal'));
  ok('UI31 sendLiveLocal', t.includes('function sendLiveLocal'));
  ok('UI32 live api path', t.includes('/idchat/api/live/local'));
  ok('UI33 send uses resolvePeerHandle', /resolvePeerHandle\(\)/.test(t) && t.includes('const to = resolvePeerHandle'));
  ok('UI34 me local flag paint', t.includes('ME_LOCAL') && t.includes('d.local'));
  ok('UI35 pickPeer guards string peer', t.includes("typeof peer === 'string'") || t.includes('parsePeer(peer)'));
  ok('UI36 liveVideoBar', t.includes('id="liveVideoBar"'));
  ok('UI37 goLiveBtn startLiveCam', t.includes('id="goLiveBtn"') && t.includes('function startLiveCam'));
  ok('UI38 stopLiveCam', t.includes('function stopLiveCam'));
  ok('UI39 liveWatch video el', t.includes('id="liveWatch"'));
  ok('UI40 livePreview video el', t.includes('id="livePreview"'));
  ok('UI41 RTCPeerConnection', t.includes('RTCPeerConnection'));
  ok('UI42 hostOfferTo', t.includes('function hostOfferTo'));
  ok('UI43 handleLiveOffer', t.includes('function handleLiveOffer'));
  ok('UI44 pollLiveSignals', t.includes('function pollLiveSignals'));
  ok('UI45 enterLiveLocal starts live poll', /function enterLiveLocal\(\)[\s\S]{0,600}startLivePoll/.test(t));
  ok('UI46 attachHtml video', t.includes("kind === 'video'") && t.includes('<video'));
  ok('UI47 file input accepts video', /id="fileInput"[^>]*accept="[^"]*video\//.test(t));
  ok('UI48 liveFileBtn', t.includes('id="liveFileBtn"'));
  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('IDCHAT_UI_FAILED=' + fail); process.exit(1); }
  console.log('IDCHAT_UI_OK');
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.517Z  |  warped 2026-12-16T04:04:31.888Z (+00:00:17.155)  |  5.0x  |  saved 17.155s  |  real 00:00:08.577  |  modelled 00:00:25.732  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
