'use strict';
const http = require('node:http');
function req(path) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path, method: 'GET' }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({ s: x.statusCode, b }));
    });
    r.on('error', (e) => resolve({ s: 0, b: e.message }));
    r.setTimeout(20000, () => r.destroy(new Error('timeout')));
    r.end();
  });
}
function post(path, body) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body || {});
    const r = http.request({
      host: '127.0.0.1', port: 80, path, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
    }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({ s: x.statusCode, b }));
    });
    r.on('error', (e) => resolve({ s: 0, b: e.message }));
    r.setTimeout(20000, () => r.destroy(new Error('timeout')));
    r.write(data);
    r.end();
  });
}
let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}
(async () => {
  const page = await req('/whoisthis');
  ok('GET /whoisthis 200', page.s === 200, 'status=' + page.s);
  const need = [
    ['soundLab html', 'id="soundLab"'],
    ['slToggle', 'id="slToggle"'],
    ['slBody', 'id="slBody"'],
    ['slSpec', 'id="slSpec"'],
    ['slVol', 'id="slVol"'],
    ['slRate', 'id="slRate"'],
    ['slBal', 'id="slBal"'],
    ['slEq', 'id="slEq"'],
    ['slHp', 'id="slHp"'],
    ['slLp', 'id="slLp"'],
    ['slThr', 'id="slThr"'],
    ['slRatio', 'id="slRatio"'],
    ['slComp', 'id="slComp"'],
    ['slMono', 'id="slMono"'],
    ['slMuteBtn', 'id="slMuteBtn"'],
    ['slPresets', 'id="slPresets"'],
    ['preset flat', "data-preset=\"flat\""],
    ['preset bass', "data-preset=\"bass\""],
    ['preset nightcore', "data-preset=\"nightcore\""],
    ['preset radio', "data-preset=\"radio\""],
    ['toggleSoundLab fn', 'function toggleSoundLab'],
    ['slSetVol fn', 'function slSetVol'],
    ['slSetEq fn', 'function slSetEq'],
    ['slPreset fn', 'function slPreset'],
    ['slApplyYt fn', 'function slApplyYt'],
    ['slApplyLocal fn', 'function slApplyLocal'],
    ['slAttachMedia fn', 'function slAttachMedia'],
    ['slEnsureCtx fn', 'function slEnsureCtx'],
    ['slSaveLocal fn', 'function slSaveLocal'],
    ['slLoadLocal fn', 'function slLoadLocal'],
    ['slReset fn', 'function slReset'],
    ['SL_PRESETS', 'const SL_PRESETS'],
    ['whoSoundLab', 'whoSoundLab'],
    ['Web Audio', 'createBiquadFilter'],
    ['compressor', 'createDynamicsCompressor'],
    ['EQ peaking', "type = 'peaking'"],
    ['stereo pan', 'createStereoPanner'],
    ['analyser', 'createAnalyser'],
    ['slFxYtOn', 'function slFxYtOn'],
    ['slSynthSpec', 'function slSynthSpec'],
    ['yt spectrum fallback', 'energy < n * 1.5 && ytOn'],
    ['youtube setVolume', 'setVolume'],
    ['yt rate snap', 'SL_YT_RATES'],
    ['duck on tts', 'slSetDucked(true)'],
    ['duck reacts song', 'function slReactToNowPlaying'],
    ['duck set level', 'function slSetDuckLevel'],
    ['duck set on', 'function slSetDuck'],
    ['duck level state', 'duckLevel: 50'],
    ['duck factor', 'function slDuckFactor01'],
    ['duck slider html', 'id="slDuckLv"'],
    ['duck to label', 'duck to'],
    ['attach in speak', 'slAttachMedia(a)'],
    ['onReady apply', 'slApplyAll()'],
    ['playYt apply', 'slApplyYt()'],
    ['chat --sound', "cmd === 'sound'"],
    ['chat --vol', "cmd === 'vol'"],
    ['chat --eq', "cmd === 'eq'"],
    ['soundLabFromCmd', 'function soundLabFromCmd'],
    ['help lists sound', '--sound'],
    ['help lists eq', '--eq'],
    ['css soundLab', '#soundLab'],
    ['css sl-body', '.sl-body'],
    ['css sl-eq', '.sl-eq'],
    ['css slBand', '.sl-band'],
    ['css slPresets', '.sl-presets'],
    ['boot load local', 'slLoadLocal()'],
    ['slTtsVol01', 'function slTtsVol01'],
    ['slApplyLocalMedia', 'function slApplyLocalMedia'],
    ['server tts volume', 'a.volume = slTtsVol01()'],
    ['browser tts volume', 'u.volume = slTtsVol01()'],
    ['local html5 badge', 'local HTML5 synced'],
    ['boot ensure ctx', 'slEnsureCtx();'],
    ['local media query', "querySelectorAll('audio, video')"],
    ['compose under input', 'id="composer"'],
    ['label music', 'ปรับแต่งเสียงเพลง'],
    ['10 bands', 'data-eq="9"'],
    ['cmd regex sound', 'sound|vol|eq'],
    ['slLoadServer', 'function slLoadServer'],
    ['slSaveServer', 'function slSaveServer'],
    ['slMergeStyles', 'function slMergeStyles'],
    ['slRenderStyles', 'function slRenderStyles'],
    ['slNormStyle', 'function slNormStyle'],
    ['slStylePick', 'id="slStylePick"'],
    ['styles endpoint client', '/api/whoisthis/sound/styles'],
    ['lab endpoint client', '/api/whoisthis/sound/lab'],
    ['apply endpoint client', '/api/whoisthis/sound/apply'],
    ['boot load server', 'slLoadServer(false)'],
    ['cloud save btn', 'slSaveServer()'],
    ['cloud load btn', 'slLoadServer(true)'],
    ['styles cmd', "a1 === 'styles'"],
    ['slYtCmd', 'function slYtCmd'],
    ['slApplyYt postMessage', "func: func"],
    ['slStartYtPoll', 'function slStartYtPoll'],
    ['slStopYtPoll', 'function slStopYtPoll'],
    ['slSyncFromYt', 'function slSyncFromYt'],
    ['slYtTogglePlay', 'function slYtTogglePlay'],
    ['slRefreshYtBar', 'function slRefreshYtBar'],
    ['slToggleTestTone', 'function slToggleTestTone'],
    ['slToneBtn', 'id="slToneBtn"'],
    ['sl-ytbar', 'class="sl-ytbar"'],
    ['slYtState chip', 'id="slYtState"'],
    ['slYtVol chip', 'id="slYtVol"'],
    ['slYtRate chip', 'id="slYtRate"'],
    ['slYtTime chip', 'id="slYtTime"'],
    ['toggle starts poll', 'slStartYtPoll()'],
    ['toggle stops poll', 'slStopYtPoll()'],
    ['infoDelivery volume', 'typeof info.volume'],
    ['label under yt', 'ปรับเสียง YT'],
    ['soundLab after ytPlayer', 'id="ytPlayerWrap"'],
  ];
  for (const [n, s] of need) ok(n, page.b.indexOf(s) !== -1);

  const styles = await req('/api/whoisthis/sound/styles');
  ok('GET sound/styles 200', styles.s === 200, 'status=' + styles.s);
  let sd = {};
  try { sd = JSON.parse(styles.b); } catch (e) { ok('styles json', false, e.message); }
  ok('styles ok', sd.ok === true);
  ok('styles count >= 40', typeof sd.count === 'number' && sd.count >= 40, 'count=' + sd.count);
  ok('styles has flat', Array.isArray(sd.names) && sd.names.indexOf('flat') !== -1);
  ok('styles has nightcore', Array.isArray(sd.names) && sd.names.indexOf('nightcore') !== -1);
  ok('styles has podcast', Array.isArray(sd.names) && sd.names.indexOf('podcast') !== -1);
  ok('styles has metal', Array.isArray(sd.names) && sd.names.indexOf('metal') !== -1);
  ok('styles has smile', Array.isArray(sd.names) && sd.names.indexOf('smile') !== -1);
  ok('styles cats', sd.cats && typeof sd.cats === 'object');
  ok('styles fields', Array.isArray(sd.fields) && sd.fields.indexOf('eq') !== -1);

  const one = await req('/api/whoisthis/sound/styles/nightcore');
  ok('GET style nightcore 200', one.s === 200, 'status=' + one.s);
  let od = {};
  try { od = JSON.parse(one.b); } catch (e) {}
  ok('nightcore ok', od.ok === true);
  ok('nightcore rate 150', od.style && Number(od.style.rate) === 150, 'rate=' + (od.style && od.style.rate));

  const apply = await post('/api/whoisthis/sound/apply', { name: 'bass', save: true });
  ok('POST sound/apply 200', apply.s === 200, 'status=' + apply.s);
  let ad = {};
  try { ad = JSON.parse(apply.b); } catch (e) {}
  ok('apply ok', ad.ok === true);
  ok('apply name bass', ad.name === 'bass');
  ok('apply has eq', Array.isArray(ad.state && ad.state.eq) && ad.state.eq.length === 10);
  ok('apply saved', ad.saved === true);

  const lab = await req('/api/whoisthis/sound/lab');
  ok('GET sound/lab 200', lab.s === 200, 'status=' + lab.s);
  let ld = {};
  try { ld = JSON.parse(lab.b); } catch (e) {}
  ok('lab ok', ld.ok === true);
  ok('lab has state', ld.state && typeof ld.state === 'object');
  ok('lab state preset', ld.state && typeof ld.state.preset === 'string', 'preset=' + (ld.state && ld.state.preset));

  const save = await post('/api/whoisthis/sound/lab', {
    state: { preset: 'vocal', vol: 90, eq: [0,0,0,2,4,5,4,2,0,0], hp: 90, lp: 14000 },
    force: true
  });
  ok('POST sound/lab 200', save.s === 200, 'status=' + save.s);
  let vd = {};
  try { vd = JSON.parse(save.b); } catch (e) {}
  ok('lab save ok', vd.ok === true);
  ok('lab save preset vocal', vd.state && vd.state.preset === 'vocal', 'preset=' + (vd.state && vd.state.preset));
  ok('lab path E portal', typeof vd.path === 'string' && vd.path.indexOf('sound_lab.json') !== -1, vd.path);

  console.log(pass + '/' + (pass + fail) + (fail ? ' SOUNDLAB_FAIL' : ' SOUNDLAB_OK'));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.591Z  |  warped 2026-12-16T04:04:32.110Z (+00:00:17.303)  |  5.0x  |  saved 17.303s  |  real 00:00:08.651  |  modelled 00:00:25.954  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
