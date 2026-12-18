// verify help bot: injection + knowledge endpoints + chat page context
const base = 'http://127.0.0.1';
let fail = 0;
function ok(name, cond, extra) {
  if (cond) console.log('PASS ' + name + (extra ? ' · ' + extra : ''));
  else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
}
(async () => {
  // 1 status
  try {
    const r = await fetch(base + '/api/whoisthis/status');
    ok('status', r.status === 200, 'HTTP ' + r.status);
  } catch (e) { ok('status', false, e.message); }

  // 2 helpbot.js served
  try {
    const r = await fetch(base + '/helpbot.js');
    const t = await r.text();
    ok('helpbot.js', r.status === 200 && t.includes('helpBotRoot') && t.includes('api/whoisthis/chat'),
      'HTTP ' + r.status + ' len=' + t.length);
  } catch (e) { ok('helpbot.js', false, e.message); }

  // 3 HTML injection on hub
  try {
    const r = await fetch(base + '/hub');
    const t = await r.text();
    ok('inject /hub', r.status === 200 && t.includes('/helpbot.js'),
      'HTTP ' + r.status + ' injected=' + t.includes('/helpbot.js'));
  } catch (e) { ok('inject /hub', false, e.message); }

  // 4 HTML injection on tools
  try {
    const r = await fetch(base + '/tools');
    const t = await r.text();
    ok('inject /tools', r.status === 200 && t.includes('/helpbot.js'), 'HTTP ' + r.status);
  } catch (e) { ok('inject /tools', false, e.message); }

  // 5 knowledge
  try {
    const r = await fetch(base + '/api/helpbot/knowledge?force=1');
    const j = await r.json();
    ok('knowledge', r.status === 200 && j.ok && j.counts.pages >= 20,
      'pages=' + (j.counts && j.counts.pages) + ' disk=' + (j.counts && j.counts.disk_pages));
  } catch (e) { ok('knowledge', false, e.message); }

  // 6 search
  try {
    const r = await fetch(base + '/api/helpbot/search?q=hub');
    const j = await r.json();
    ok('search hub', r.status === 200 && j.ok && j.hits.length > 0, 'hits=' + (j.hits || []).length);
  } catch (e) { ok('search hub', false, e.message); }

  // 7 search thai
  try {
    const r = await fetch(base + '/api/helpbot/search?q=' + encodeURIComponent('เวลา'));
    const j = await r.json();
    ok('search เวลา', r.status === 200 && j.ok && (j.hits || []).length > 0,
      'hits=' + (j.hits || []).length);
  } catch (e) { ok('search เวลา', false, e.message); }

  // 8 learn rebuild
  try {
    const r = await fetch(base + '/api/helpbot/learn', { method: 'POST' });
    const j = await r.json();
    ok('learn', r.status === 200 && j.ok && j.counts, JSON.stringify(j.counts));
  } catch (e) { ok('learn', false, e.message); }

  // 9 chat with page context — local command (fast)
  try {
    const r = await fetch(base + '/api/whoisthis/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'help', page: '/hub', title: 'HOME — Page Hub' })
    });
    const j = await r.json();
    ok('chat help+ctx', r.status === 200 && j.ok && String(j.reply || '').includes('commands'),
      'page_context=' + j.page_context + ' cmd=' + j.cmd);
  } catch (e) { ok('chat help+ctx', false, e.message); }

  // 10 chat open page via knowledge-aware local
  try {
    const r = await fetch(base + '/api/whoisthis/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'open system', page: '/whoisthis', title: 'WhoisThis' })
    });
    const j = await r.json();
    ok('chat open system', r.status === 200 && j.ok && j.open === '/system',
      'open=' + j.open + ' cmd=' + j.cmd + ' reply=' + j.reply);
  } catch (e) { ok('chat open system', false, e.message); }

  // 11 disk pages unchanged (no helpbot written into files)
  try {
    const fs = require('fs');
    const disk = fs.readFileSync('F:/Users/User/airflow_migration_project/pages/hub.html', 'utf8');
    ok('disk hub clean', !disk.includes('/helpbot.js'), 'hub.html unchanged');
  } catch (e) { ok('disk hub clean', false, e.message); }

  // 12 portal memory on E:\ — write then read (live portal may overwrite with newer state)
  try {
    const sample = { id: 'verify123', title: 'E-MEM-TEST', pos: 42, vol: 70, muted: false, playing: false, idx: 0, q: [], t: Date.now() };
    const w = await fetch(base + '/api/helpbot/music-state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: sample })
    });
    const wj = await w.json();
    const r = await fetch(base + '/api/helpbot/music-state');
    const rj = await r.json();
    const fs = require('fs');
    const onDisk = fs.existsSync('E:/whoisthis_db/portal/music_state.json');
    const got = rj.ok && rj.state && rj.state.id;
    const wrote = wj.ok && (wj.state && wj.state.id === 'verify123' || wj.kept === true);
    ok('E: music-state', w.status === 200 && wrote && got && onDisk,
      'path=' + (wj.path || '') + ' disk=' + onDisk + ' get_id=' + got + ' kept=' + !!wj.kept);
  } catch (e) { ok('E: music-state', false, e.message); }

  // 13 portal prefs on E:\
  try {
    const w = await fetch(base + '/api/helpbot/prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: 'pastel', music_mem: true })
    });
    const wj = await w.json();
    const r = await fetch(base + '/api/helpbot/prefs');
    const rj = await r.json();
    ok('E: prefs', w.status === 200 && wj.ok && rj.ok && rj.prefs && rj.prefs.theme === 'pastel',
      'path=' + (rj.path || ''));
  } catch (e) { ok('E: prefs', false, e.message); }

  // 14 helpbot.js has server-memory sync
  try {
    const r = await fetch(base + '/helpbot.js');
    const t = await r.text();
    ok('helpbot E: sync', r.status === 200 && t.includes('hydrateRemoteState') && t.includes('/api/helpbot/music-state'),
      'len=' + t.length);
  } catch (e) { ok('helpbot E: sync', false, e.message); }

  // 15 search history on E:\ — push then read back
  try {
    const w = await fetch(base + '/api/helpbot/search-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: 'lofi chill verify15', mode: 'music' })
    });
    const wj = await w.json();
    const r = await fetch(base + '/api/helpbot/search-history');
    const rj = await r.json();
    const fs = require('fs');
    const onDisk = fs.existsSync('E:/whoisthis_db/portal/search_history.json');
    ok('E: search-history', w.status === 200 && wj.ok && rj.ok && (rj.history || []).indexOf('lofi chill verify15') !== -1 && onDisk,
      'n=' + (rj.history || []).length + ' disk=' + onDisk);
  } catch (e) { ok('E: search-history', false, e.message); }

  // 16 helpbot.js has search history hydrate
  try {
    const r = await fetch(base + '/helpbot.js');
    const t = await r.text();
    ok('helpbot hist UI', r.status === 200 && t.includes('hydrateSearchHistory') && t.includes('rememberQuery') && t.includes('hb-hist'),
      'len=' + t.length);
  } catch (e) { ok('helpbot hist UI', false, e.message); }

  // 17 auto-next same genre + scroll rail
  try {
    const r = await fetch(base + '/helpbot.js');
    const t = await r.text();
    ok('auto-next+scroll', r.status === 200 && t.includes('refillQueueSameGenre') && t.includes('lastMusicQuery') &&
      t.includes('hbScrollRail') && t.includes('playNextTrack') && t.includes('auto-refill'),
      'len=' + t.length);
  } catch (e) { ok('auto-next+scroll', false, e.message); }

  // 18 whoisthis page: 18 forms + playful morph + voice picker
  try {
    const r = await fetch(base + '/whoisthis');
    const t = await r.text();
    const forms = (t.match(/'form-[a-z]+'/g) || []).length;
    ok('who forms+voice', r.status === 200 && t.includes('BOT_FORMS') && t.includes('FORM_QUIPS') &&
      t.includes('voicePick') && t.includes('cycleVoice') && t.includes('setFormByName') &&
      t.includes('formQuick') && forms >= 18,
      'HTTP ' + r.status + ' formTokens=' + forms + ' len=' + t.length);
  } catch (e) { ok('who forms+voice', false, e.message); }

  // 19 TTS voices list has multi presets + rate/pitch in server TTS endpoint
  try {
    const r = await fetch(base + '/api/whoisthis/tts/voices');
    const j = await r.json();
    ok('tts voices', r.status === 200 && j.ok && (j.voices || []).length >= 8,
      'n=' + (j.voices || []).length);
  } catch (e) { ok('tts voices', false, e.message); }

  // 20 server TTS synthesizes with rate/pitch params (short Thai sample)
  try {
    const r = await fetch(base + '/api/whoisthis/tts?text=' + encodeURIComponent('ทดสอบเสียง') +
      '&voice=th-TH-PremwadeeNeural&rate=-8%25&pitch=%2B12Hz');
    const buf = Buffer.from(await r.arrayBuffer());
    ok('tts rate+pitch', r.status === 200 && r.headers.get('content-type') === 'audio/mpeg' && buf.length > 32,
      'HTTP ' + r.status + ' bytes=' + buf.length +
      ' rate=' + r.headers.get('x-tts-rate') + ' pitch=' + r.headers.get('x-tts-pitch'));
  } catch (e) { ok('tts rate+pitch', false, e.message); }

  // 21 chat local --form / --help lists forms + say
  try {
    const r = await fetch(base + '/api/whoisthis/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '--bot', page: '/whoisthis', title: 'WhoisThis' })
    });
    const j = await r.json();
    const reply = String(j.reply || j.response || '');
    ok('chat --bot forms', r.status === 200 && /18|slime|ninja/.test(reply) && /voice/.test(reply),
      'cmd=' + j.cmd + ' reply=' + reply.slice(0, 120));
  } catch (e) { ok('chat --bot forms', false, e.message); }

  // 22 whoisthis.js / server help text mentions --form --say
  try {
    const r = await fetch(base + '/whoisthis');
    const t = await r.text();
    ok('local --form --say', t.includes('--form') && t.includes('--say') && t.includes('quipFor'),
      'len=' + t.length);
  } catch (e) { ok('local --form --say', false, e.message); }

  console.log(fail === 0 ? 'EVERYTHING_OK' : 'FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.505Z  |  warped 2026-12-16T04:04:31.851Z (+00:00:17.130)  |  5.0x  |  saved 17.130s  |  real 00:00:08.565  |  modelled 00:00:25.696  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
