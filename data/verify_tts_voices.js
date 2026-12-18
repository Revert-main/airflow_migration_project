'use strict';
const http = require('node:http');

const VOICES = [
  { id: 'th-TH-PremwadeeNeural', rate: '+0%', pitch: '+4Hz' },
  { id: 'th-TH-NiwatNeural', rate: '+0%', pitch: '-2Hz' },
  { id: 'th-TH-PremwadeeNeural', rate: '-8%', pitch: '+12Hz', style: 'sweet' },
  { id: 'th-TH-PremwadeeNeural', rate: '+18%', pitch: '+20Hz', style: 'chip' },
  { id: 'th-TH-NiwatNeural', rate: '-10%', pitch: '-18Hz', style: 'deep' },
  { id: 'th-TH-PremwadeeNeural', rate: '+8%', pitch: '-6Hz', style: 'robot' },
  { id: 'th-TH-NiwatNeural', rate: '+12%', pitch: '-10Hz', style: 'grumpy' },
  { id: 'th-TH-PremwadeeNeural', rate: '-4%', pitch: '+28Hz', style: 'child' },
  { id: 'en-US-GuyNeural', rate: '+0%', pitch: '+0Hz' },
  { id: 'en-US-JennyNeural', rate: '+0%', pitch: '+4Hz' },
];

function req(path) {
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: 80, path, method: 'GET', family: 4, timeout: 60000
    }, (x) => {
      const chunks = [];
      x.on('data', (c) => chunks.push(c));
      x.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({ s: x.statusCode, ct: x.headers['content-type'] || '', len: buf.length, buf });
      });
    });
    r.on('error', (e) => resolve({ s: 0, ct: '', len: 0, buf: Buffer.from(String(e.message)) }));
    r.on('timeout', () => { r.destroy(); resolve({ s: 0, ct: 'timeout', len: 0, buf: Buffer.from('timeout') }); });
    r.end();
  });
}

let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}

function looksLikeMp3(buf) {
  if (!buf || buf.length < 32) return false;
  // ID3 tag or MPEG frame sync
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true;
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  return false;
}

(async () => {
  const voices = await req('/api/whoisthis/tts/voices');
  ok('GET tts/voices 200', voices.s === 200, 'status=' + voices.s);
  let vd = {};
  try { vd = JSON.parse(voices.buf.toString('utf8')); } catch (e) { ok('voices json', false, e.message); }
  ok('voices list n>=10', Array.isArray(vd.voices) && vd.voices.length >= 10, 'n=' + (vd.voices && vd.voices.length));

  // Client parseVoiceId expectations — style voices must strip #style before API
  const text = 'ทดสอบเสียง';
  let i = 0;
  for (const v of VOICES) {
    i++;
    const label = v.id + (v.style ? '#' + v.style : '') + ' ' + v.rate + ' ' + v.pitch;
    const path = '/api/whoisthis/tts?text=' + encodeURIComponent(text) +
      '&voice=' + encodeURIComponent(v.id) +
      '&rate=' + encodeURIComponent(v.rate) +
      '&pitch=' + encodeURIComponent(v.pitch);
    const r = await req(path);
    const isAudio = r.s === 200 && (r.ct.includes('audio') || r.ct.includes('mpeg')) && looksLikeMp3(r.buf);
    ok('tts[' + i + '] ' + label, isAudio,
      'status=' + r.s + ' ct=' + r.ct + ' len=' + r.len +
      (isAudio ? '' : ' body=' + r.buf.toString('utf8').slice(0, 120)));
  }

  // bad params must 400 (not silent fail)
  const bad = await req('/api/whoisthis/tts?text=hi&voice=badvoice!&rate=+0%&pitch=+4Hz');
  ok('bad voice 400', bad.s === 400, 'status=' + bad.s);
  const badRate = await req('/api/whoisthis/tts?text=hi&voice=th-TH-PremwadeeNeural&rate=fast&pitch=+4Hz');
  ok('bad rate 400', badRate.s === 400, 'status=' + badRate.s);
  const badPitch = await req('/api/whoisthis/tts?text=hi&voice=th-TH-PremwadeeNeural&rate=+0%&pitch=loud');
  ok('bad pitch 400', badPitch.s === 400, 'status=' + badPitch.s);

  // page still exposes voice UI
  const page = await req('/whoisthis');
  ok('GET /whoisthis 200', page.s === 200, 'status=' + page.s);
  const html = page.buf.toString('utf8');
  ok('has voicePick', html.includes('id="voicePick"'));
  ok('has cycleVoice', html.includes('function cycleVoice'));
  ok('has speakViaServer', html.includes('function speakViaServer'));
  ok('has speakViaBrowser', html.includes('function speakViaBrowser'));
  ok('has TTS_VOICES n=10', (html.match(/id: '/g) || []).length >= 10);
  ok('parseVoiceId strips style', html.includes("m[2] || ''") || html.includes('styleMap'));
  ok('server fallback on fail', html.includes('if (!ok) await speakViaBrowser'));

  console.log(pass + '/' + (pass + fail) + (fail ? ' TTS_FAIL' : ' TTS_OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.582Z  |  warped 2026-12-16T04:04:32.083Z (+00:00:17.285)  |  5.0x  |  saved 17.285s  |  real 00:00:08.642  |  modelled 00:00:25.927  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
