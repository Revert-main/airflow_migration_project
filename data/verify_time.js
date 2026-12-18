'use strict';
/* verify online time · triple TZ · primary UTC-5 */
const http = require('node:http');
const fs = require('node:fs');

function request(method, p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1', port: 80, path: p, method, family: 4,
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

async function main() {
  await request('GET', '/tools/health');

  const page = await request('GET', '/time');
  ok(page.status === 200, 'GET /time', 'status=' + page.status);
  const html = page.body || '';
  ok(/UTC-5/.test(html), 'page has UTC-5');
  ok(/UTC-4/.test(html), 'page has UTC-4');
  ok(/UTC\+7/.test(html), 'page has UTC+7');
  ok(/primary/i.test(html), 'page marks primary');
  ok(/international standard/i.test(html), 'page mentions international standard');
  ok(/api\/time/.test(html), 'page calls /api/time');
  ok(/mainClock|tick\(/.test(html), 'page has live clock');

  const page2 = await request('GET', '/clock');
  ok(page2.status === 200, 'GET /clock alias', 'status=' + page2.status);

  const api = await request('GET', '/api/time');
  ok(api.status === 200 && api.json && api.json.ok, 'GET /api/time');
  ok(api.json && api.json.primary === 'UTC-5', 'primary=UTC-5', api.json && api.json.primary);
  ok(api.json && /international standard/.test(api.json.primary_note || ''), 'primary_note international standard');
  ok(typeof api.json.epoch_ms === 'number' && api.json.epoch_ms > 0, 'epoch_ms number', api.json && api.json.epoch_ms);

  const z = api.json.zones || {};
  ok(z.utc_minus_5 && z.utc_minus_5.offset_hours === -5, 'zone utc_minus_5 offset -5');
  ok(z.utc_minus_4 && z.utc_minus_4.offset_hours === -4, 'zone utc_minus_4 offset -4');
  ok(z.utc_plus_7 && z.utc_plus_7.offset_hours === 7, 'zone utc_plus_7 offset 7');
  ok(z.utc_minus_5 && z.utc_minus_5.role === 'primary', 'utc_minus_5 role primary');
  ok(z.utc_minus_4 && z.utc_minus_4.role === 'secondary', 'utc_minus_4 role secondary');
  ok(z.utc_plus_7 && z.utc_plus_7.role === 'local', 'utc_plus_7 role local');

  ok(/^UTC-5 /.test(api.json.utc_minus_5 || ''), 'top utc_minus_5 label', api.json && api.json.utc_minus_5);
  ok(/^UTC-4 /.test(api.json.utc_minus_4 || ''), 'top utc_minus_4 label');
  ok(/^UTC\+7 /.test(api.json.utc_plus_7 || ''), 'top utc_plus_7 label');

  /* wall times differ by expected offsets (same second ±1) */
  const t5 = Date.parse((z.utc_minus_5.wall || '').replace(' ', 'T') + 'Z');
  const t4 = Date.parse((z.utc_minus_4.wall || '').replace(' ', 'T') + 'Z');
  const t7 = Date.parse((z.utc_plus_7.wall || '').replace(' ', 'T') + 'Z');
  ok(Number.isFinite(t5) && Number.isFinite(t4) && Number.isFinite(t7), 'walls parse as UTC instants');
  ok(Math.abs((t4 - t5) - 3600000) <= 1500, 'UTC-4 − UTC-5 = 1h', (t4 - t5));
  ok(Math.abs((t7 - t5) - 12 * 3600000) <= 1500, 'UTC+7 − UTC-5 = 12h', (t7 - t5));

  /* dual_time still present and UTC-5 first key order in primary_first */
  ok(api.json.dual_time && api.json.dual_time.utc_minus_5, 'dual_time.utc_minus_5');
  const keys = Object.keys(api.json.dual_time_primary_first || {});
  ok(keys[0] === 'utc_minus_5' && keys[1] === 'utc_minus_4' && keys[2] === 'utc_plus_7',
    'primary_first key order', keys.join(','));

  /* epoch matches server now ±2s */
  ok(Math.abs(api.json.epoch_ms - Date.now()) < 2000, 'epoch near client now',
    Math.abs(api.json.epoch_ms - Date.now()) + 'ms');

  /* chat time */
  const chat = await request('POST', '/api/whoisthis/chat', { message: 'กี่โมง' });
  const chatTxt = String((chat.json && (chat.json.response || chat.json.reply)) || '');
  ok(/UTC-5/.test(chatTxt), 'chat has UTC-5');
  ok(/UTC-4/.test(chatTxt), 'chat has UTC-4');
  ok(/UTC\+7/.test(chatTxt), 'chat has UTC+7');
  ok(/primary/i.test(chatTxt), 'chat marks primary');
  ok(/\/time/.test(chatTxt), 'chat opens /time');

  const help = await request('POST', '/api/whoisthis/chat', { message: 'help' });
  const helpTxt = (help.json && (help.json.response || help.json.reply)) || '';
  ok(/time/i.test(helpTxt) && /UTC-5/.test(helpTxt), 'help lists time + UTC-5');

  const hub = await request('GET', '/hub');
  ok(/\/time/.test(hub.body || ''), 'hub links /time');

  /* HTML scripts parse */
  const re = /<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/gi;
  let m; let i = 0; let fail = 0;
  while ((m = re.exec(html)) !== null) {
    i++;
    try { new Function(m[1]); } catch (e) { fail++; console.log('FAIL script_' + i + ' ' + e.message); }
  }
  ok(fail === 0 && i >= 1, 'page scripts parse', 'scripts=' + i);

  console.log(process.exitCode ? 'TIME_FAIL' : 'TIME_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.570Z  |  warped 2026-12-16T04:04:32.047Z (+00:00:17.261)  |  5.0x  |  saved 17.261s  |  real 00:00:08.630  |  modelled 00:00:25.891  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
