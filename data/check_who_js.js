const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const p = path.join(__dirname, '..', 'pages', 'whoisthis.html');
const html = fs.readFileSync(p, 'utf8');
console.log('len=' + html.length);
const keys = ['BOT_FORMS','FORM_QUIPS','formQuick','voicePick','cycleVoice','setFormByName','speakViaServer','parseVoiceId','transformBot','buildFormQuick','updateFormBadge','rate=','pitch=','FORM_LABELS','quipFor','hasThaiChars'];
for (const k of keys) console.log(k + '=' + (html.split(k).length - 1));

const re = /<script>([\s\S]*?)<\/script>/g;
let m;
let i = 0;
let fail = 0;
while ((m = re.exec(html)) !== null) {
  i++;
  const js = m[1];
  if (js.length < 40) continue;
  const tmp = path.join(os.tmpdir(), 'who_js_' + i + '.js');
  fs.writeFileSync(tmp, js, 'utf8');
  try {
    execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
    console.log('JS_BLOCK_' + i + '_OK len=' + js.length);
  } catch (e) {
    fail++;
    console.log('JS_BLOCK_' + i + '_FAIL');
    const msg = String((e.stderr && e.stderr.toString()) || e.message || e);
    console.log(msg.slice(0, 800));
  }
}
console.log(fail === 0 ? 'WHO_HIS_JS_OK' : 'WHO_HIS_JS_FAIL n=' + fail);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-12-16T04:04:05.176Z  |  warped 2026-12-16T04:04:27.865Z (+00:00:14.473)  |  5.0x  |  saved 14.473s  |  real 00:00:07.236  |  modelled 00:00:21.709  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
