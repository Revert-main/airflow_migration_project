'use strict';
/* verify memory review + E:\ backup + open latest chat */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const E_LATEST = 'E:\\whoisthis_db\\memory_backup\\latest.json';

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

  /* seed a memory key + a chat line */
  await request('POST', '/bot/api/memory', { key: 'e_backup_probe', value: '1' });
  await request('POST', '/api/whoisthis/chat/log', {
    user: 'memory-e-probe', reply: 'E backup ok', source: 'verify', channel: 'dark'
  });

  const help = await request('POST', '/api/whoisthis/chat', { message: 'help' });
  const helpTxt = (help.json && (help.json.response || help.json.reply)) || '';
  ok(/memory backup|ทบทวน|review/.test(helpTxt), 'help lists memory backup / ทบทวน', 'len=' + helpTxt.length);

  /* POST /api/whoisthis/memory/backup → writes E:\ */
  const b = await request('POST', '/api/whoisthis/memory/backup', {});
  ok(b.status === 200 && b.json && b.json.ok, 'POST memory/backup', 'status=' + b.status);
  ok(b.json && b.json.path === E_LATEST, 'backup path E:\\...latest.json', b.json && b.json.path);
  ok(fs.existsSync(E_LATEST), 'E:\\ latest.json exists on disk', E_LATEST);

  let bak = null;
  try { bak = JSON.parse(fs.readFileSync(E_LATEST, 'utf8')); } catch (e) { /* */ }
  ok(bak && Array.isArray(bak.memory) && bak.memory.length >= 1, 'backup has memory rows', 'n=' + (bak && bak.memory && bak.memory.length));
  ok(bak && Array.isArray(bak.history) && bak.history.length >= 1, 'backup has history rows', 'n=' + (bak && bak.history && bak.history.length));
  ok(bak && bak.backed_up_at, 'backup has backed_up_at', bak && bak.backed_up_at);
  ok(bak && bak.memory.some(r => r.key === 'e_backup_probe'), 'probe key in backup memory');

  const g = await request('GET', '/api/whoisthis/memory/backup');
  ok(g.status === 200 && g.json && g.json.ok && g.json.exists, 'GET memory/backup exists', 'status=' + g.status);
  ok(g.json && g.json.backup && g.json.backup.history, 'GET returns backup payload');

  /* chat command ทบทวน → cmd=memory-review + open + restore_history */
  const chat = await request('POST', '/api/whoisthis/chat', { message: 'ทบทวน' });
  ok(chat.status === 200 && chat.json && chat.json.cmd === 'memory-review', 'chat cmd memory-review', 'cmd=' + (chat.json && chat.json.cmd));
  ok(chat.json && chat.json.open === '/whoisthis', 'chat open /whoisthis', chat.json && chat.json.open);
  ok(chat.json && chat.json.restore_history === true, 'chat restore_history', chat.json && chat.json.restore_history);
  ok(chat.json && Array.isArray(chat.json.history) && chat.json.history.length >= 1, 'chat returns history array', 'n=' + (chat.json && chat.json.history && chat.json.history.length));
  ok(chat.json && Array.isArray(chat.json.memory) && chat.json.memory.length >= 1, 'chat returns memory array', 'n=' + (chat.json && chat.json.memory && chat.json.memory.length));
  ok(chat.json && /E:\\whoisthis_db\\memory_backup/.test(chat.json.response || chat.json.reply || ''), 'reply mentions E: backup path');

  /* memory backup subcommand */
  const mb = await request('POST', '/api/whoisthis/chat', { message: 'memory backup' });
  ok(mb.json && (mb.json.cmd === 'memory-review' || /backup/i.test(mb.json.meta || '')), 'memory backup cmd', 'cmd=' + (mb.json && mb.json.cmd) + ' meta=' + (mb.json && mb.json.meta));

  /* recall endpoint */
  const rc = await request('GET', '/api/whoisthis/memory/recall');
  ok(rc.status === 200 && rc.json && rc.json.ok, 'GET memory/recall', 'status=' + rc.status);
  ok(rc.json && rc.json.open === '/whoisthis', 'recall open /whoisthis', rc.json && rc.json.open);
  ok(rc.json && rc.json.restore_history === true, 'recall restore_history');
  ok(rc.json && Array.isArray(rc.json.history) && rc.json.history.length >= 1, 'recall history', 'n=' + (rc.json && rc.json.history && rc.json.history.length));
  ok(rc.json && rc.json.backup_path === E_LATEST, 'recall backup_path', rc.json && rc.json.backup_path);
  ok(rc.json && rc.json.last_message, 'recall last_message', rc.json && rc.json.last_message && rc.json.last_message.role);

  /* UI symbols */
  const page = await request('GET', '/whoisthis');
  const html = page.body || '';
  ok(page.status === 200, 'GET /whoisthis', 'status=' + page.status);
  ok(/reviewMemory/.test(html), 'UI has reviewMemory()');
  ok(/restoreHistoryRows/.test(html), 'UI has restoreHistoryRows()');
  ok(/ทบทวน/.test(html), 'UI has ทบทวน button/chip');
  ok(/memory-review|restore_history/.test(html), 'UI handles restore_history/memory-review');
  ok(/whoisthis_db.{1,4}memory_backup/.test(html), 'UI mentions E: backup path');

  /* day archive file */
  const day = String(new Date().toISOString()).slice(0, 10);
  const dayPath = path.join('E:\\whoisthis_db\\memory_backup', 'day_' + day + '.json');
  ok(fs.existsSync(dayPath), 'day archive exists', dayPath);

  console.log(process.exitCode ? 'MEME_FAIL' : 'MEME_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.537Z  |  warped 2026-12-16T04:04:31.946Z (+00:00:17.193)  |  5.0x  |  saved 17.193s  |  real 00:00:08.597  |  modelled 00:00:25.790  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
