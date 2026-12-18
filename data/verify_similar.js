'use strict';
/* verify similar/content command: near + low-dup ranked search */
const http = require('node:http');

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1',
      port: 80,
      path,
      method,
      family: 4,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(buf); } catch (e) { /* plain */ }
        resolve({ status: res.statusCode, body: buf, json });
      });
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
    if (data) req.write(data);
    req.end();
  });
}

function ok(cond, label, detail) {
  if (!cond) {
    console.log('FAIL · ' + label + (detail ? ' · ' + detail : ''));
    process.exitCode = 1;
    return false;
  }
  console.log('OK · ' + label + (detail ? ' · ' + detail : ''));
  return true;
}

function normTitle(t) {
  return String(t || '').toLowerCase().replace(/[^a-z0-9ก-๙]+/g, ' ').trim();
}
function jac(a, b) {
  const A = new Set(normTitle(a).split(/\s+/).filter(Boolean));
  const B = new Set(normTitle(b).split(/\s+/).filter(Boolean));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

async function main() {
  await request('GET', '/tools/health');
  const help = await request('POST', '/api/whoisthis/chat', { message: 'help' });
  const helpTxt = (help.json && (help.json.response || help.json.reply)) || '';
  ok(/similar|คล้าย|เนื้อหา/.test(helpTxt), 'help lists similar', 'len=' + helpTxt.length);

  const r = await request('POST', '/api/whoisthis/chat', { message: 'similar lofi rain' });
  const d = r.json || {};
  const reply = d.response || d.reply || '';
  const s = d.search || {};
  const items = s.items || [];
  ok(r.status === 200, 'chat similar status', 'status=' + r.status);
  ok(d.cmd === 'content-similar' || /content-similar|similar/i.test(d.meta || '') || /\[content\]/.test(reply),
    'cmd/meta content-similar', 'cmd=' + d.cmd + ' meta=' + d.meta);
  ok(s.ranked === true && s.mode === 'similar', 'search.ranked + mode', JSON.stringify({ ranked: s.ranked, mode: s.mode }));
  ok(items.length >= 3 && items.length <= 8, 'items count [3,8]', 'n=' + items.length);
  ok(items.every(x => x.title && x.score != null && x.rank != null), 'items have title+score+rank',
    'sample=' + JSON.stringify(items[0] && { r: items[0].rank, sc: items[0].score, t: items[0].title }));
  const ranks = items.map(x => x.rank);
  ok(ranks.join(',') === ranks.slice().sort((a, b) => a - b).join(','), 'ranks ascending', ranks.join(','));

  let nearDup = 0;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (jac(items[i].title, items[j].title) >= 0.88) nearDup++;
    }
  }
  ok(nearDup === 0, 'no near-dup titles (jac>=0.88)', 'nearDup=' + nearDup);

  const page = await request('GET', '/whoisthis');
  const body = page.body || '';
  ok(page.status === 200 && /renderContentSimilar/.test(body) && /ccard/.test(body),
    'UI content cards symbols', 'len=' + body.length);

  const recsGone = await request('GET', '/api/whoisthis/music/recs?limit=33');
  ok(recsGone.status === 404 || recsGone.status === 400, 'recommend33 recs gone',
    'status=' + recsGone.status);

  const chatRec = await request('POST', '/api/whoisthis/chat', { message: 'recommend lofi' });
  const replyRec = String((chatRec.json && chatRec.json.reply) || '');
  ok(chatRec.status === 200 && /ถูกถอด|playlist|music next/i.test(replyRec),
    'recommend chat no longer 33', replyRec.slice(0, 120));

  console.log(process.exitCode ? 'SIMILAR_FAIL' : 'SIMILAR_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.566Z  |  warped 2026-12-16T04:04:32.035Z (+00:00:17.253)  |  5.0x  |  saved 17.253s  |  real 00:00:08.626  |  modelled 00:00:25.879  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
