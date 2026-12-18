(function(){try{var h=location.hostname||"",q=location.search||"";if(/^\d{1,3}(\.\d{1,3}){3}$/.test(h)&&!/^127\./.test(h)&&!/nohostredir=1/.test(q)){var prt=location.port?":"+location.port:"";location.replace(location.protocol+"//"+h+".nip.io"+prt+location.pathname+q+(location.hash||""));}}catch(e){}})();




const $ = id => document.getElementById(id);
(function initToken(){
  const q = new URLSearchParams(location.search).get('token');
  if (q) localStorage.setItem('whoToken', q);
})();
const TOKEN = localStorage.getItem('whoToken') || localStorage.getItem('saraWebToken') || localStorage.getItem('hubToken') || localStorage.getItem('botChatToken') || localStorage.getItem('toolsToken') || window.__SARA_TOKEN__ || '';
function apiUrl(p){
  if (!TOKEN) return p;
  return p + (p.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(TOKEN);
}
function esc(s){ return (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

let busy = false;
let history = [];
const feed = $('feed');
const input = $('input');
const sendBtn = $('sendBtn');
const statusEl = $('status');
const QUICK = ['สวัสดี','เล่าเรื่องตลก','ทำนายวันนี้','หาคลิปน่ารัก','who are you','time','help','🧠 ทบทวน'];

/* ---- speech · Thai female (edge-tts Premwadee first, browser th-TH female fallback) ---- */
let speakOn = localStorage.getItem('whoSpeak') !== '0';
let ttsVoice = localStorage.getItem('whoTtsVoice') || 'th-TH-PremwadeeNeural';
let activeAudio = null;
const TTS_VOICES = [
  { id: 'th-TH-PremwadeeNeural', name: 'Premwadee · หญิง', short: '👩 Prem', rate: '+0%', pitch: '+4Hz' },
  { id: 'th-TH-NiwatNeural', name: 'Niwat · ชาย', short: '👨 Niwat', rate: '+0%', pitch: '-2Hz' },
  { id: 'th-TH-PremwadeeNeural#sweet', name: 'Sweet · หวาน', short: '🍬 Sweet', rate: '-8%', pitch: '+12Hz' },
  { id: 'th-TH-PremwadeeNeural#chip', name: 'Chip · แก้ว', short: '🪀 Chip', rate: '+18%', pitch: '+20Hz' },
  { id: 'th-TH-NiwatNeural#deep', name: 'Deep · เบส', short: '🎯 Deep', rate: '-10%', pitch: '-18Hz' },
  { id: 'th-TH-PremwadeeNeural#robot', name: 'Robot · หุ่น', short: '🤖 Bot', rate: '+8%', pitch: '-6Hz' },
  { id: 'th-TH-NiwatNeural#grumpy', name: 'Grumpy · กวน', short: '😒 Grumpy', rate: '+12%', pitch: '-10Hz' },
  { id: 'th-TH-PremwadeeNeural#child', name: 'Child · เด็ก', short: '🧒 Child', rate: '-4%', pitch: '+28Hz' },
  { id: 'en-US-GuyNeural', name: 'Guy · EN male', short: '🗣 Guy', rate: '+0%', pitch: '+0Hz' },
  { id: 'en-US-JennyNeural', name: 'Jenny · EN female', short: '🗣 Jenny', rate: '+0%', pitch: '+4Hz' }
];
function parseVoiceId(raw){
  const base = String(raw || 'th-TH-PremwadeeNeural').slice(0, 80);
  const m = base.match(/^([a-zA-Z0-9\-]+)(?:#([a-z]+))?$/);
  if (!m) return { voice: 'th-TH-PremwadeeNeural', rate: '+0%', pitch: '+4Hz' };
  const id = m[1];
  const style = m[2] || '';
  const preset = TTS_VOICES.find(v => v.id === raw || v.id === base);
  if (preset && (preset.rate || preset.pitch)) return { voice: id, rate: preset.rate, pitch: preset.pitch };
  const styleMap = {
    sweet: { rate: '-8%', pitch: '+12Hz' },
    chip: { rate: '+18%', pitch: '+20Hz' },
    deep: { rate: '-10%', pitch: '-18Hz' },
    robot: { rate: '+8%', pitch: '-6Hz' },
    grumpy: { rate: '+12%', pitch: '-10Hz' },
    child: { rate: '-4%', pitch: '+28Hz' }
  };
  return Object.assign({ voice: id }, styleMap[style] || { rate: '+0%', pitch: '+4Hz' });
}
function refreshSpeakUI(){
  $('speakToggle').textContent = speakOn ? '🔊 พูด: ON' : '🔇 พูด: OFF';
}
function setTtsVoice(id){
  ttsVoice = id;
  localStorage.setItem('whoTtsVoice', id);
  const sel = $('voicePick');
  if (sel) sel.value = id;
}
function cycleVoice(){
  const i = TTS_VOICES.findIndex(v => v.id === ttsVoice);
  const next = TTS_VOICES[(i + 1) % TTS_VOICES.length];
  setTtsVoice(next.id);
  showBubble('เปลี่ยนเสียง → ' + next.short);
  sayText('เสียง ' + next.name + ' พร้อมพูดแล้ว', 'th');
}
function initVoicePicker(){
  const sel = $('voicePick');
  if (!sel) return;
  sel.innerHTML = TTS_VOICES.map(v =>
    '<option value="' + esc(v.id) + '">' + esc(v.short + ' — ' + v.name) + '</option>'
  ).join('');
  sel.value = ttsVoice;
  sel.onchange = function(){
    setTtsVoice(sel.value);
    const v = TTS_VOICES.find(x => x.id === sel.value);
    showBubble('ลองเสียง: ' + (v ? v.short : sel.value));
    sayText('นี่คือเสียงใหม่ ทดสอบหนึ่งสองสาม', 'th');
  };
}
refreshSpeakUI();
initVoicePicker();
function toggleSpeak(){
  speakOn = !speakOn;
  localStorage.setItem('whoSpeak', speakOn ? '1' : '0');
  refreshSpeakUI();
  if (speakOn) sayText('เปิดเสียงพูดแล้วจ้า', 'th');
}
function hasThaiChars(s){ return /[฀-๿]/.test(String(s || '')); }
function pickVoice(langPrefix){
  const vs = speechSynthesis.getVoices();
  const femaleTH = /prem|preaw|aom|kanya|piyanun|ting|female|หญิง|google ไทย|google thai|thai|นิวัฒน์|narat|siri/i;
  const maleTH = /male|david|mark|niwat|ชาย/i;
  const th = vs.filter(v => v.lang && v.lang.toLowerCase().startsWith('th'));
  const en = vs.filter(v => v.lang && v.lang.toLowerCase().startsWith('en'));
  if (langPrefix === 'th' || th.length){
    const female = th.find(v => femaleTH.test(v.name || '')) ||
                   th.find(v => !maleTH.test(v.name || '')) ||
                   th[0];
    if (female) return female;
  }
  const pool = langPrefix === 'th' ? th : langPrefix === 'en' ? en : vs;
  return pool.find(v => femaleTH.test(v.name || '')) ||
         pool.find(v => !maleTH.test(v.name || '')) ||
         pool[0] ||
         th[0] || en[0] ||
         vs.find(v => v.lang && v.lang.toLowerCase().startsWith(langPrefix)) ||
         vs[0] || null;
}
function stopSpeech(){
  try{ speechSynthesis.cancel(); }catch(e){}
  slActiveUtter = null;
  if (activeAudio){ try{ activeAudio.pause(); }catch(e){} activeAudio = null; }
  slSetDucked(false);
}
function markTalking(on){
  const w = $('walker');
  if (!w) return;
  if (on) w.classList.add('talking');
  else w.classList.remove('talking');
}
function speakViaServer(text){
  return new Promise((resolve) => {
    try{
      stopSpeech();
      markTalking(true);
      showBubble(String(text).slice(0, 80));
      const vs = parseVoiceId(ttsVoice);
      const u = apiUrl('/api/whoisthis/tts?text=' + encodeURIComponent(String(text).slice(0, 480)) +
        '&voice=' + encodeURIComponent(vs.voice) +
        '&rate=' + encodeURIComponent(vs.rate || '+0%') +
        '&pitch=' + encodeURIComponent(vs.pitch || '+4Hz'));
      const a = new Audio(u);
      activeAudio = a;
      a.volume = slTtsVolEl();
      slAttachMedia(a);
      slSetDucked(true);
      a.onended = () => { markTalking(false); activeAudio = null; slSetDucked(false); resolve(true); };
      a.onerror = () => { markTalking(false); activeAudio = null; slSetDucked(false); resolve(false); };
      a.play().then(() => resolve(true)).catch(() => { markTalking(false); slSetDucked(false); resolve(false); });
    }catch(e){ markTalking(false); resolve(false); }
  });
}
function speakViaBrowser(text, isThai){
  return new Promise((resolve) => {
    try{
      if (!('speechSynthesis' in window)){ resolve(false); return; }
      stopSpeech();
      const u = new SpeechSynthesisUtterance(String(text).slice(0, 480));
      const vs = parseVoiceId(ttsVoice);
      u.lang = vs.voice.startsWith('en') ? 'en-US' : 'th-TH';
      const v = pickVoice(u.lang.startsWith('th') ? 'th' : 'en');
      if (v) u.voice = v;
      const rateNum = parseFloat(String(vs.rate || '+0%').replace('%', '')) / 100;
      const pitchNum = parseFloat(String(vs.pitch || '+4Hz').replace('Hz', '')) / 20;
      u.rate = Math.min(2, Math.max(0.5, 1 + (isNaN(rateNum) ? 0 : rateNum)));
      u.pitch = Math.min(2, Math.max(0.1, 1 + (isNaN(pitchNum) ? 0 : pitchNum)));
      u.volume = slTtsVol01();
      slActiveUtter = u;
      markTalking(true);
      showBubble(String(text).slice(0, 80));
      slSetDucked(true);
      u.onend = () => { markTalking(false); slActiveUtter = null; slSetDucked(false); resolve(true); };
      u.onerror = () => { markTalking(false); slActiveUtter = null; slSetDucked(false); resolve(false); };
      speechSynthesis.speak(u);
      resolve(true);
    }catch(e){ markTalking(false); resolve(false); }
  });
}
async function sayText(text, forceLang){
  if (!speakOn) return;
  const t = String(text || '');
  if (!t.trim()) return;
  /* Thai female voice always (user request) */
  const isThai = forceLang === 'th' || hasThaiChars(t);
  showBubble(t.slice(0, 80));
  const ok = await speakViaServer(t);
  if (!ok) await speakViaBrowser(t, isThai || true);
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => {};

/* ---- walker bot ---- */
const walker = $('walker');
const bubble = $('bubble');
let walkTimer = null;
function showBubble(t){
  bubble.textContent = t;
  bubble.classList.add('show');
  clearTimeout(showBubble._t);
  showBubble._t = setTimeout(() => bubble.classList.remove('show'), 4200);
}
function walkerHop(){
  walker.classList.add('hop');
  sparkBurst();
  setTimeout(() => walker.classList.remove('hop'), 600);
  showBubble('Yay~!');
  sayText('เย้!', 'th');
}
let tornadoBusy = false;
function walkerTornado(){
  if (tornadoBusy) return;
  if (walker.classList.contains('tornado')) return;
  tornadoBusy = true;
  const wasTalking = walker.classList.contains('talking');
  walker.classList.remove('hop', 'morphing');
  walker.classList.add('tornado');
  sparkBurst();
  showBubble('🌪️ หมุนเป็นพายุ!');
  sayText('หมุนเป็นพายุเลย!', 'th');
  addSys('walker · tornado spin');
  const tb = $('tornadoBtn');
  if (tb){ tb.classList.add('mint'); tb.disabled = true; }
  /* stronger spark trail while spinning */
  const trail = setInterval(sparkBurst, 180);
  setTimeout(() => {
    clearInterval(trail);
    walker.classList.remove('tornado');
    if (wasTalking) walker.classList.add('talking');
    tornadoBusy = false;
    if (tb){ tb.classList.remove('mint'); tb.disabled = false; }
    showBubble('หยุดพายุแล้ว ~ 🌀');
  }, 2800);
}
/* ---- anim styles (ground + air) ---- */
const GROUND_STYLES = ['walk','sneak','dance','tiptoe','shuffle','creep'];
const AIR_STYLES = ['hover','zig','jet','balloon','super','dive','orbit'];
const GROUND_LABELS = { walk:'🚶 เดิน', sneak:'🥷 ย่อง', dance:'💃 เต้น', tiptoe:'🩰 เขย่ง', shuffle:'🕺 shuffle', creep:'👣 คืบ' };
const AIR_LABELS = { hover:'☁️ hover', zig:'📐 zigzag', jet:'🚀 jetpack', balloon:'🎈 balloon', super:'🦸 superman', dive:'🌊 dive', orbit:'🛰️ orbit' };
const GROUND_INTERVAL = { walk:4500, sneak:5500, dance:3200, tiptoe:2500, shuffle:3000, creep:7000 };
let groundStyle = localStorage.getItem('whoGroundAnim') || 'walk';
let airStyle = localStorage.getItem('whoAirAnim') || 'hover';
function applyGroundStyle(s){
  if (GROUND_STYLES.indexOf(s) === -1) s = 'walk';
  GROUND_STYLES.forEach(c => walker.classList.remove('anim-' + c));
  walker.classList.add('anim-' + s);
  groundStyle = s;
  localStorage.setItem('whoGroundAnim', s);
  const sel = $('groundAnim'); if (sel) sel.value = s;
  if (!walker.classList.contains('fly')) startWalk();
  updateStyleBadge();
}
function applyAirStyle(s){
  if (AIR_STYLES.indexOf(s) === -1) s = 'hover';
  AIR_STYLES.forEach(c => walker.classList.remove('air-' + c));
  if (s !== 'hover') walker.classList.add('air-' + s);
  airStyle = s;
  localStorage.setItem('whoAirAnim', s);
  const sel = $('airAnim'); if (sel) sel.value = s;
  updateStyleBadge();
}
function updateStyleBadge(){
  const el = $('styleBadge');
  if (el) el.textContent = '· ' + (GROUND_LABELS[groundStyle] || groundStyle) + ' / ' + (AIR_LABELS[airStyle] || airStyle);
}
function cycleAnimStyle(){
  if (walker.classList.contains('fly')){
    const i = AIR_STYLES.indexOf(airStyle);
    const next = AIR_STYLES[(i + 1) % AIR_STYLES.length];
    applyAirStyle(next);
    showBubble('เหาะแบบ ' + AIR_LABELS[next]);
    sayText('เปลี่ยนเป็น ' + AIR_LABELS[next], 'th');
  } else {
    const i = GROUND_STYLES.indexOf(groundStyle);
    const next = GROUND_STYLES[(i + 1) % GROUND_STYLES.length];
    applyGroundStyle(next);
    showBubble('เดินแบบ ' + GROUND_LABELS[next]);
    sayText('เปลี่ยนเป็น ' + GROUND_LABELS[next], 'th');
  }
}
(function initAnimStyles(){
  const g = $('groundAnim'); const a = $('airAnim');
  if (g){ g.value = groundStyle; g.onchange = () => applyGroundStyle(g.value); }
  if (a){ a.value = airStyle; a.onchange = () => applyAirStyle(a.value); }
  applyGroundStyle(groundStyle);
  applyAirStyle(airStyle);
})();
/* ---- fly / transform ---- */
const BOT_FORMS = ['form-robot', 'form-cat', 'form-ghost', 'form-cyber', 'form-star', 'form-slime', 'form-ninja', 'form-banana', 'form-dino', 'form-wizard', 'form-pirate', 'form-angel', 'form-demon', 'form-melon', 'form-astro', 'form-witch', 'form-cow', 'form-panda'];
const FORM_LABELS = {
  'form-robot': '🤖 robot',
  'form-cat': '🐱 cat',
  'form-ghost': '👻 ghost',
  'form-cyber': '💠 cyber',
  'form-star': '🌟 star',
  'form-slime': '🟢 slime',
  'form-ninja': '🥷 ninja',
  'form-banana': '🍌 banana',
  'form-dino': '🦖 dino',
  'form-wizard': '🧙 wizard',
  'form-pirate': '🏴‍☠️ pirate',
  'form-angel': '😇 angel',
  'form-demon': '😈 demon',
  'form-melon': '🍉 melon',
  'form-astro': '🚀 astro',
  'form-witch': '🧙‍♀️ witch',
  'form-cow': '🐄 cow',
  'form-panda': '🐼 panda'
};
const FORM_QUIPS = {
  'form-robot': ['บีป-บูป กำลังประมวลผล… ร่างหุ่นยนต์!', 'สแกนเสร็จ! ตัวนี้แข็งแกร่งเหมือนเหล็ก'],
  'form-cat': ['เหมียว~ ร่างนี้ซนหน่อยนะ 🐾', 'เหมียวๆ ขออุ้งเท้าต้อนรับ!'],
  'form-ghost': ['อ๊า… ฉันล่องผ่านกำแพงได้แล้ว 👻', 'ฟู่~ ร่างนี้ไม่มีขาแต่ลอยได้!'],
  'form-cyber': ['>> ไซเบอร์โหมด ACTIVATED 💠', 'แฮ็กเข้าร่างสำเร็จ! นีออนเริ่มทำงาน'],
  'form-star': ['สตาร์ไลท์! ✨ ฉันเปล่งประกาย!', 'เป็นดาวได้แล้ว~ เงาวิบวับเลย'],
  'form-slime': ['โจบ โจบ~ ร่างสไลม์เด้งดึ๋ง! 🟢', 'ยืดหดได้! นุ่มเหมือนเจลลี่'],
  'form-ninja': ['ชิ้ว… หายตัวได้แล้วนินจา 🥷', 'เงียบเชียบ… ไม่มีใครเห็นฉัน'],
  'form-banana': ['กล้วย! 🍌 งับ ๆ หวานมาก', 'ฉันคือ… กล้วยนินจา!'],
  'form-dino': ['roar~! 🦖 ไดโนเสาร์มาแล้ว', 'กินหญ้า… เอ้ย กินแอปเปิ้ล!'],
  'form-wizard': ['คาถา… อาบรากาดาบรา! 🧙', 'ไม้เท้าเวทมนตร์เรืองแสงแล้ว'],
  'form-pirate': ['อา哈 หัวเราะโจรสลัด! 🏴‍☠️', 'ขุดสมบัติที่ซ่อนไว้กันเถอะ'],
  'form-angel': ['ฮัลโหล~ สวรรค์ส่งฉันมา 😇', 'ปีกขาวโปรยแสงลงมา'],
  'form-demon': ['ฮึฮึ ปีศาจตัวน้อยมาแล้ว 😈', 'เปลวเพลิงลุกโชนในร่างนี้'],
  'form-melon': ['แตงโมสดชื่น~ 🍉', 'แช่เย็นฉ่ำ พร้อมเสิร์ฟ!'],
  'form-astro': ['เปิดระบบขับเคลื่อน… ทะยาน! 🚀', 'อวกาศเรียกชื่อฉัน'],
  'form-witch': ['คาถาแม่มด… เฮกซ์! 🧙‍♀️', 'หม้อต้มยาเดือดปุด ๆ'],
  'form-cow': ['มู~! 🐄 นมสดใหม่', 'มูมู อยากกินหญ้า'],
  'form-panda': ['แพนด้ากลิ้งได้แล้ว 🐼', 'กินไผ่สบายใจจัง']
};
let botForm = localStorage.getItem('whoBotForm') || 'form-robot';
function applyForm(cls){
  BOT_FORMS.forEach(c => walker.classList.remove(c));
  walker.classList.add(cls);
  botForm = cls;
  localStorage.setItem('whoBotForm', cls);
  const earL = walker.querySelector('.catEarL');
  const earR = walker.querySelector('.catEarR');
  const crown = walker.querySelector('.starCrown');
  if (earL) earL.setAttribute('opacity', cls === 'form-cat' ? '1' : '0');
  if (earR) earR.setAttribute('opacity', cls === 'form-cat' ? '1' : '0');
  if (crown) crown.setAttribute('opacity', cls === 'form-star' ? '1' : '0');
  updateFormBadge();
}
function updateFormBadge(){
  let el = document.getElementById('formBadge');
  if (!el){
    el = document.createElement('span');
    el.id = 'formBadge';
    el.style.cssText = 'font-size:11px;color:var(--lav);margin-left:6px';
    const host = document.getElementById('morphBtn');
    if (host && host.parentNode) host.parentNode.appendChild(el);
  }
  el.textContent = '· ' + (FORM_LABELS[botForm] || botForm);
}
function quipFor(form){
  const arr = FORM_QUIPS[form] || ['แปลงร่างแล้ว!'];
  return arr[Math.floor(Math.random() * arr.length)];
}
applyForm(botForm);
function buildFormQuick(){
  const host = document.getElementById('formQuick');
  if (!host) return;
  BOT_FORMS.forEach(f => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.style.padding = '3px 7px';
    b.style.fontSize = '10px';
    b.textContent = FORM_LABELS[f];
    b.title = 'แปลงเป็น ' + FORM_LABELS[f];
    b.onclick = () => setFormByName(f.replace(/^form-/, ''));
    host.appendChild(b);
  });
}
buildFormQuick();
function transformBot(){
  const i = BOT_FORMS.indexOf(botForm);
  const next = BOT_FORMS[(i + 1) % BOT_FORMS.length];
  walker.classList.add('morphing');
  sparkBurst();
  const quip = quipFor(next);
  setTimeout(() => {
    applyForm(next);
    walker.classList.remove('morphing');
    walkerHop();
    showBubble(FORM_LABELS[next] + ' — ' + quip);
    sayText(quip, 'th');
  }, 680);
}
function setFormByName(name){
  const key = 'form-' + String(name || '').toLowerCase().replace(/^form-/, '');
  if (BOT_FORMS.indexOf(key) === -1) return false;
  if (key === botForm) return true;
  walker.classList.add('morphing');
  sparkBurst();
  setTimeout(() => {
    applyForm(key);
    walker.classList.remove('morphing');
    showBubble(FORM_LABELS[key] + ' — ' + quipFor(key));
    sayText(quipFor(key), 'th');
  }, 400);
  return true;
}
function toggleFly(){
  const on = walker.classList.toggle('fly');
  if (on){
    applyAirStyle(airStyle);
    walker.classList.add('takingoff');
    sparkBurst();
    setTimeout(() => walker.classList.remove('takingoff'), 950);
    const left = 40 + Math.random() * Math.max(80, window.innerWidth - 260);
    walker.style.left = left + 'px';
    showBubble('เหาะขึ้นไปเลย~ 🪁 · ' + (AIR_LABELS[airStyle] || airStyle));
    sayText('เหาะแล้วจ้า!', 'th');
    sparkBurst();
    clearInterval(flyTimer);
    flyTimer = setInterval(() => {
      if (!walker.classList.contains('fly')) return;
      const x = 30 + Math.random() * Math.max(60, window.innerWidth - 200);
      walker.style.left = x + 'px';
      if (Math.random() < 0.4) walker.classList.add('hop');
      setTimeout(() => walker.classList.remove('hop'), 550);
      if (Math.random() < 0.25) sparkBurst();
    }, airStyle === 'zig' ? 2400 : airStyle === 'jet' ? 2800 : 3200);
  } else {
    clearInterval(flyTimer);
    AIR_STYLES.forEach(c => walker.classList.remove('air-' + c));
    walker.classList.add('landing');
    sparkBurst();
    setTimeout(() => walker.classList.remove('landing'), 750);
    applyGroundStyle(groundStyle);
    showBubble('ลงพื้นแล้ว~ 💤 · ' + (GROUND_LABELS[groundStyle] || groundStyle));
    sayText('ลงพื้นแล้ว', 'th');
  }
  const fb = $('flyBtn');
  if (fb) fb.textContent = on ? '🛬 ลงพื้น' : '🪁 เหาะ';
}
let flyTimer = null;
walker.addEventListener('click', () => {
  walker.classList.add('hop');
  sparkBurst();
  setTimeout(() => walker.classList.remove('hop'), 600);
  showBubble('โบกมือ~ Hi!');
  sayText('สวัสดีจ้า!', 'th');
});
function randomWalk(){
  if (walker.classList.contains('fly')) return;
  const w = window.innerWidth - 160;
  const x = 20 + Math.random() * Math.max(40, w - 40);
  const prev = parseFloat(walker.style.left || '24');
  walker.style.left = x + 'px';
  if (x < prev) walker.classList.add('flip'); else walker.classList.remove('flip');
  if (groundStyle === 'dance' || Math.random() < 0.18){
    walker.classList.add('hop');
    setTimeout(() => walker.classList.remove('hop'), 550);
  }
}
function startWalk(){
  clearInterval(walkTimer);
  walkTimer = setInterval(randomWalk, GROUND_INTERVAL[groundStyle] || 4500);
}
startWalk();

const JOKES = [
  'เดินวนอยู่งี้ทั้งวันเลยเหรอ? เมื่อยนะ 😴',
  'ไม่มีอะไรทำหรอ? มาคุยกับฉันสิ!',
  'หัวเราะใหญ่เลย ตลกตรงไหนอะ 😂',
  'เดินไปเดินมา... ได้ step เยอะอยู่นะ',
  'เบื่อไหม? ฉันก็เบื่อ 😎',
  'คลิกฉันสิ โบกมือให้!',
  'System OK... แต่คนดูยังนิ่งอยู่',
  'ระวังนะ เดินชนกำแพง!',
  'ฉัน dark mode เลยไม่ต้องกลัวแสง',
  'ถามอะไรก็ได้ ฉันตอบได้หมด (บางที)',
  'เดินหนีปัญหา... เหมือนคนทั่วไป 😏',
  'ตาเขียวๆ นี่ ส่องนะ ไม่ใช่ดุ',
  'อย่ากดรีเฟรตสิ เดี๋ยวฉันหาย!',
  'ยืนรออะไรอยู่? กดปุ่มสักทีสิ',
  'YOLO! ...แต่ฉัน bot นะ',
];
let jokeTimer = null;
function scheduleJoke(){
  clearTimeout(jokeTimer);
  jokeTimer = setTimeout(() => {
    if (!bubble.classList.contains('show')){
      showBubble(JOKES[Math.floor(Math.random() * JOKES.length)]);
    }
    scheduleJoke();
  }, 9000 + Math.random() * 11000);
}
scheduleJoke();
window.addEventListener('resize', () => { walker.style.left = '24px'; });

function sparkBurst(){
  for (let i = 0; i < 10; i++){
    const s = document.createElement('div');
    s.className = 'spark';
    const r = walker.getBoundingClientRect();
    s.style.left = (r.left + 40 + (Math.random()-0.5)*60) + 'px';
    s.style.top = (r.top + 30 + (Math.random()-0.5)*50) + 'px';
    s.style.background = ['#ff8fb8','#b39dff','#7ddbc8','#8ecfff'][i%4];
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 950);
  }
}

/* boot: restore mix queue if present */
(function bootMix(){
  try{
    if (loadMixLocal()){
      mixMode = true;
      renderMixQueue();
      updateAutoBadge();
      const mb = $('mixBtn');
      if (mb) mb.classList.add('mint');
      addSys('mix restored · ' + mixQueue.length + ' tracks · seed=' + (mixSeed || '?'));
    }
  }catch(e){ /* soft */ }
})();

/* ---- skill slide panel ---- */
function getSkills(){
  try{ return JSON.parse(localStorage.getItem('whoSkills') || '[]'); }catch(e){ return []; }
}
function setSkills(list){ localStorage.setItem('whoSkills', JSON.stringify(list)); }
function renderSkills(){
  const box = $('skillList');
  const list = getSkills();
  box.innerHTML = list.length ? '' : '<div class="empty">ยังไม่มี skill ที่บันทึกไว้</div>';
  list.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'skillItem';
    d.innerHTML = '<b>' + esc(s.name) + '</b><span style="color:var(--dim);font-size:10px">' + (s.code||'').length + ' ch</span>';
    const x = document.createElement('button');
    x.textContent = '✕'; x.title = 'ลบ';
    x.onclick = () => { const l = getSkills(); l.splice(i,1); setSkills(l); renderSkills(); };
    d.appendChild(x);
    box.appendChild(d);
  });
}
function openSkills(){ $('plPanel').classList.remove('open'); $('skillPanel').classList.add('open'); $('scrim').classList.add('open'); renderSkills(); }
function closeSkills(){ $('skillPanel').classList.remove('open'); if(!$('plPanel').classList.contains('open')) $('scrim').classList.remove('open'); }
function saveSkill(){
  const name = ($('skillName').value || 'skill').trim().slice(0,40);
  const code = $('skillCode').value || '';
  if (!code.trim()) return;
  const list = getSkills().filter(s => s.name !== name);
  list.push({ name, code, at: new Date().toISOString() });
  setSkills(list);
  renderSkills();
  showBubble('เพิ่มสกิล ' + name + ' แล้ว!');
  sayText('บันทึกสกิล ' + name + ' แล้ว', 'th');
  addSys('saved skill ✓ ' + name);
}
function exportSkills(){
  const blob = new Blob([JSON.stringify(getSkills(), null, 2)], { type:'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'whoisthis_skills.json'; a.click();
  URL.revokeObjectURL(a.href);
}
function runSkills(msg){
  const list = getSkills();
  for (const s of list){
    try{
      const fn = new Function('msg', 'registerSkill', s.code + '\n;return (typeof __r!=="undefined")?__r:null;');
      let out = null;
      const registerSkill = (name, handler) => {
        if (typeof handler === 'function') {
          const r = handler(msg);
          if (r) out = r;
        }
      };
      const result = fn(msg, registerSkill);
      if (result) return String(result);
      if (out) return String(out);
    }catch(e){ /* skill error skip */ }
  }
  return null;
}

/* ---- web search Google / YouTube / Wiki (all in-page) ---- */
let webMode = 'youtube';
let ytMeta = { id: '', title: '' };
let ytApiReady = false;
let ytPlayerObj = null;
function setTab(mode){
  webMode = mode;
  $('tabYt').classList.toggle('on', mode === 'youtube');
  $('tabG').classList.toggle('on', mode === 'google');
  $('tabW').classList.toggle('on', mode === 'wiki');
  $('ytResults').style.display = mode === 'youtube' ? 'flex' : 'none';
  $('gResults').style.display = mode === 'google' ? 'flex' : 'none';
  $('wResults').style.display = mode === 'wiki' ? 'flex' : 'none';
  /* keep player visible whenever something is playing — never yank layout on --next */
  const playing = !!(ytMeta.id && ($('ytPlayerWrap').classList.contains('on') || ytPlayerObj));
  if (playing){
    $('ytPlayerWrap').classList.add('on');
    const f0 = $('ytPlayer');
    if (f0) f0.style.display = 'block';
  } else {
    $('ytPlayerWrap').classList.toggle('on', mode === 'youtube' && playing);
  }
  if (mode === 'youtube') openYtSide();
  else closeYtSide();
}
function toggleYtSide(){
  const c = $('ytRecCol');
  if(c) c.scrollIntoView({ behavior:'smooth', block:'start' });
}
function openYtSide(){ /* side recommendation column is always present */ }
function closeYtSide(){ /* side recommendation column is always present */ }
/* music recommendations live inline in the right-hand column (#ytRecCol) —
   these three only exist so the menubar 🎵 button and setTab() never hit a missing node */
function toggleMusicSide(){ openMusicSide(); }
function openMusicSide(){
  const c = $('ytRecCol'), list = $('musicRecoList');
  if(c) c.scrollIntoView({ behavior:'smooth', block:'start' });
  if(!list || !list.children.length) musicRecoLoad();
}
function closeMusicSide(){
  const list = $('musicRecoList'); if(list) list.innerHTML = '';
  const m = $('musicRecoMeta'); if(m) m.textContent = '';
  const r = $('recMeta'); if(r) r.textContent = 'พื้นที่ว่าง';
}
/* ---- recommendations rail -------------------------------------------------
   v2 (2026-11-20): every mode now goes through GET /api/whoisthis/music/smart
   — time-of-day seed, "just heard" penalty, never-played bonus — instead of
   shuffling the same flat list. qty is ×1/×2/×3 = 12/24/36 cards.            */
let recoQty = 24;
let recoMode = 'auto';
let recoZone = '';
let recoSeq = 0;

function setRecoZone(z){
  recoZone = String(z || '');
  document.querySelectorAll('#recoModes .chipBtn.zone').forEach(b => {
    const on = (b.dataset.zone || '') === recoZone;
    b.classList.toggle('on', on);
    if (on){ b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 420); }
  });
  musicRecoLoad(recoMode);
}

function setRecoQty(n){
  recoQty = Number(n) || 24;
  document.querySelectorAll('.chipBtn.qty').forEach(b => {
    b.classList.toggle('on', Number(b.dataset.qty) === recoQty);
    b.classList.add('flash');
    setTimeout(() => b.classList.remove('flash'), 420);
  });
  musicRecoLoad(recoMode);
}
function setRecoModeChip(mode){
  recoMode = mode;
  document.querySelectorAll('#recoModes .chipBtn[data-mode]').forEach(b => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('on', on);
    if (on){ b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 420); }
  });
}

async function musicRecoLoad(mode){
  const list = $('musicRecoList');
  if(!list) return;
  const kind = String(mode || 'auto');
  setRecoModeChip(kind);
  const seq = ++recoSeq;
  const prog = $('recoProgress');
  if(prog) prog.classList.add('on');
  list.innerHTML = '<div class="empty">กำลังจัดเพลงให้…</div>';
  const meta = $('musicRecoMeta'), head = $('recMeta');
  try{
    const url = '/api/whoisthis/music/smart?mode=' + encodeURIComponent(kind) +
      '&limit=' + recoQty + (recoZone ? '&region=' + encodeURIComponent(recoZone) : '');
    const r = await fetch(apiUrl(url));
    const j = await r.json();
    if (seq !== recoSeq) return;               /* a newer press superseded this one */
    if(!r.ok || !j.ok || !Array.isArray(j.items) || !j.items.length){
      list.innerHTML = '<div class="empty">ไม่พบเพลงแนะนำ</div>';
      if(head) head.textContent = 'ว่าง';
      return;
    }
    const picks = j.items;
    const note = 'smart · ' + kind + ' · ' + (j.tod || '') + ' · ' + picks.length + ' เพลง';
    if(meta) meta.textContent = note + ' · ' + (j.play_log || 0) + ' plays';
    if(head) head.textContent = picks.length + ' tracks';
    list.innerHTML = picks.map((it,i) => recoCardHtml(it, i)).join('');
    /* stagger is CSS-driven (animation-delay inline) — just nudge the rail */
    list.scrollTop = 0;
  }catch(e){
    if (seq === recoSeq) list.innerHTML = '<div class="empty">โหลดเพลงแนะนำไม่สำเร็จ</div>';
  }finally{
    if (seq === recoSeq && prog) prog.classList.remove('on');
  }
}

function recoCardHtml(it, i){
  const vid = String(it.video_id || '');
  const title = String(it.title || it.query || 'track');
  const q = String(it.query || it.title || '');
  const tags = String(it.tags || '');
  const why = String(it.reason || '');
  const plays = Number(it.play_count) || 0;
  const thumb = vid ? apiUrl('/api/whoisthis/thumb/' + vid) : '';   /* server proxy → never 404s */
  const delay = Math.min(i, 18) * 35;
  const img = thumb
    ? '<img class="th" loading="lazy" src="' + esc(thumb) + '" alt="" onerror="this.outerHTML=\'<div class=\\\'th ph\\\'>🎵</div>\'">'
    : '<div class="th ph">🎵</div>';
  /* every card is playable: direct when it has a clip, resolve-by-query when it
     only has a search phrase (server /music/resolve-one → playYt)            */
  const playBtn = '<button class="go" type="button" title="' + (vid ? 'เล่น' : 'ค้นคลิปแล้วเล่น') +
    '" onclick="event.stopPropagation(); recoPlay(\'' + esc(vid) + '\',' + i + ');">▶</button>';
  const tagList = tags.split(/[,\s|/]+/).filter(Boolean).slice(0, 3)
    .map(t => '<span class="tag">' + esc(t) + '</span>').join('');
  const zone = String(it.zone || '');
  const zoneTag = zone && zone !== 'สากล' ? '<span class="tag zone">🌏 ' + esc(zone) + '</span>' : '';
  return '<div class="recoCard" style="animation-delay:' + delay + 'ms" data-i="' + i + '" data-vid="' + esc(vid) + '" data-q="' + esc(q) + '"' +
    ' onclick="recoPlay(\'' + esc(vid) + '\',' + i + ')">' +
    img +
    '<div class="body">' +
      '<div class="t">' + esc(title) + '</div>' +
      '<div class="m">' +
        (why ? '<span class="tag why">' + esc(why) + '</span>' : '') + zoneTag +
        '<span class="tag plays">▶ ' + plays + '</span>' + tagList +
      '</div>' +
    '</div>' + playBtn + '</div>';
}

let recoResolving = false;
async function recoPlay(vid, i){
  if (recoResolving) return;
  document.querySelectorAll('#musicRecoList .recoCard').forEach(c => c.classList.remove('playing'));
  const card = document.querySelector('#musicRecoList .recoCard[data-i="' + i + '"]');
  if (card) card.classList.add('playing');
  const title = (card && card.querySelector('.t')) ? card.querySelector('.t').textContent : 'track';
  if (vid){ playYt(vid, title); return; }
  /* no clip on the row — resolve the query to a real video first */
  const q = card ? (card.dataset.q || title) : title;
  if (!q) return;
  recoResolving = true;
  const go = card ? card.querySelector('.go') : null;
  if (go) go.textContent = '…';
  try{
    const rr = await fetch(apiUrl('/api/whoisthis/music/resolve-one'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q })
    });
    const dd = await rr.json();
    if (rr.ok && dd.ok && dd.video_id){
      playYt(dd.video_id, dd.title || title);
      logMusicPlay(dd.video_id, dd.title || title, q, 'reco-resolve');
      if (card) card.dataset.vid = dd.video_id;
    } else {
      addSys('resolve ไม่พบคลิป: ' + q);
      showBubble('ไม่พบคลิปสำหรับเพลงนี้');
    }
  }catch(e){
    addSys('reco resolve: ' + e.message);
  }finally{
    recoResolving = false;
    if (go) go.textContent = '▶';
  }
}
function openViewer(url){
  const u = String(url || '').trim();
  if (!u || !/^https?:\/\//i.test(u)) return;
  closeViewer();
  $('pageViewer').src = u;
  $('pageViewer').style.display = 'block';
  $('viewerBar').style.display = 'flex';
  $('viewerUrl').textContent = u;
  $('ytPlayerWrap').classList.remove('on');
  closeGlobalSearch();
}
function closeViewer(){
  $('pageViewer').src = 'about:blank';
  $('pageViewer').style.display = 'none';
  $('viewerBar').style.display = 'none';
  $('viewerUrl').textContent = '';
}
/* ---- player plumbing ------------------------------------------------------
   The IFrame API is NOT used by default. Building new YT.Player() on our iframe
   replaced the element and then removed it (its own code threw "cannot set
   className of null"), which is why a second track never loaded — the page ended
   up with no <iframe id="ytPlayer"> at all and every later call failed on
   frame.style. The widget embed already speaks the postMessage protocol the page
   uses everywhere else (playVideo / getCurrentTime / getVolume / onStateChange),
   so the player is driven directly and the API is opt-in via ?ytapi=1. */
let ytMode = 'embed';
try { if (new URLSearchParams(location.search).get('ytapi') === '1') ytMode = 'api'; } catch (e) {}
let ytApiTriedAt = 0;
let ytSwitchBusy = false, ytPending = null;
const ytMuteRetry = {};
function ytFrame(){
  let f = $('ytPlayer');
  if (f) return f;
  const wrap = $('ytPlayerWrap');
  if (!wrap) return null;
  f = document.createElement('iframe');
  f.id = 'ytPlayer';
  f.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; playback');
  f.setAttribute('allowfullscreen', '');
  f.setAttribute('playsinline', '');
  var _isIpHost = /^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname||'') && !/^127\./.test(location.hostname||'');
  f.setAttribute('referrerpolicy', _isIpHost ? 'no-referrer' : 'strict-origin-when-cross-origin');
  f.setAttribute('title', 'youtube player');
  f.src = 'about:blank';
  wrap.appendChild(f);
  return f;
}
function ytUseApi(){
  if (ytMode !== 'api' || !ytApiReady) return false;
  if (!ytPlayerObj) wrapYtToApi();
  return !!(ytPlayerObj && ytPlayerObj.loadVideoById);
}
function ytFlushPending(){
  if (!ytPending) return;
  const nx = ytPending; ytPending = null;
  playYt(nx.id, nx.title, nx.opts);
}
/* The widget can sit in "loading" forever on a heavy machine, and a stalled
   switch used to eat the track. If the API has not come back within 6s the
   iframe is reloaded directly, which always works.
 *
 * The reload restarts the track from 0, so this may only fire when the switch is
 * genuinely stuck. It used to fire 6 seconds into *every* track: ytSwitchBusy is
 * cleared by the API's onReady/onStateChange and by handleYtUnavailable, and in the
 * default embed mode neither ever runs — so the flag stayed true after the iframe
 * had long since started playing, and the watchdog threw the playing track away and
 * reloaded it. That is the "plays a few seconds, then jumps back to the start"
 * behaviour. So the check is on actual playback, not just the flag, and a track
 * that is already advancing is never touched. */
function ytArmWatchdog(id, muted){
  setTimeout(() => {
    if (!ytSwitchBusy) return;
    /* Playback that has already started proves the switch landed, whatever the
       flag says. Resetting here would cut the song off mid-way.
       The reload restarts the track from 0, so it may only fire on a switch that is
       genuinely stuck. */
    try{
      if (ytPlayerObj && ytPlayerObj.getCurrentTime){
        const st = ytPlayerObj.getPlayerState();
        const t = Number(ytPlayerObj.getCurrentTime()) || 0;
        /* PLAYING or BUFFERING counts as switched. So does a position that has
           genuinely advanced — but only well clear of the start, because a player that
           has just begun reports a small non-zero time before its state settles.
           CUED is deliberately not accepted: a cued player is loaded but has not
           started, which is exactly the stall this fallback exists to rescue. */
        if (st === 1 || st === 3 || t > 1){ ytSwitchBusy = false; return; }
      }
    }catch(e){}
    ytSwitchBusy = false;
    addSys('player did not switch in time · reload iframe direct · ' + id);
    ytMode = 'embed';
    try{ ytPlayerObj && ytPlayerObj.destroy(); }catch(e){}
    ytPlayerObj = null;
    if (ytMeta.id === id){ const fr = ytFrame(); if (fr) try{var _i=/^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname||'')&&!/^127\./.test(location.hostname||'');fr.setAttribute('referrerpolicy',_i?'no-referrer':'strict-origin-when-cross-origin');}catch(e){} fr.src = ytEmbedSrc(id, muted); }
    ytFlushPending();
  }, 6000);
}
function ytEmbedSrc(id, muted, ovr){
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname||'') && !/^127\./.test(location.hostname||'');
  const realOrigin = (location.protocol === 'http:' || location.protocol === 'https:')
    ? location.origin : 'http://localhost';
  const hostOrigin = location.protocol + '//this-pc' + (location.port ? ':' + location.port : '');
  const wref = isIp ? (hostOrigin + location.pathname) : location.href;
  const host = (ovr && ovr.host) ? ovr.host : 'www.youtube-nocookie.com';
  const originMode = (ovr && ovr.originMode) ? ovr.originMode : (isIp ? 'omit' : 'real');
  let params = 'autoplay=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&enablejsapi=1';
  if (originMode === 'real') params += '&origin=' + encodeURIComponent(realOrigin);
  else if (originMode === 'host') params += '&origin=' + encodeURIComponent(hostOrigin);
  /* omit => no origin param (avoids IP-origin 153) */
  if (muted) params += '&mute=1';
  params += '&widget_referrer=' + encodeURIComponent(wref);
  return 'https://' + host + '/embed/' + encodeURIComponent(id) + '?' + params;
}
function playYt(id, title, opts){
  if (id && YT_BAD.has(String(id))){ handleYtUnavailable(100); return; }
  /* one switch at a time — a queued request is flushed when the current one lands */
  if (ytSwitchBusy){ ytPending = { id: id, title: title, opts: opts }; return; }
  const t = String(title || 'WhoisThis · YouTube');
  const prevQuery = ytMeta.query || '';
  const muted = !!(opts && opts.mute);
  ytSwitchBusy = true;
  ytMeta = { id: id, title: t, query: prevQuery };
  closeViewer();
  setTab('youtube');
  const frame = ytFrame();
  const wrap = $('ytPlayerWrap');
  wrap.classList.add('on');
  frame.style.display = 'block';
  if (!ytApiTriedAt) ytApiTriedAt = Date.now();
  if (ytMode === 'api') loadYtApi();
  slApplyYt();
  let loaded = false;
  if (ytUseApi()){
    try{
      ytPlayerObj.loadVideoById({ videoId: id, startSeconds: 0 });
      loaded = true;
    }catch(e){
      /* the API object exists but is not usable — stop trusting it for good */
      console.warn('YT API load failed, falling back to plain embed:', e && e.message);
      ytMode = 'embed';
      try{ ytPlayerObj.destroy(); }catch(x){}
      ytPlayerObj = null;
    }
  }
  if (!loaded){
    ytMode = 'embed';
    try{ var _isIpHost=/^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname||'')&&!/^127\./.test(location.hostname||''); frame.setAttribute('referrerpolicy', _isIpHost?'no-referrer':'strict-origin-when-cross-origin'); }catch(e){}
    frame.src = ytEmbedSrc(id, muted);
    /* Pointing the iframe at the new video *is* the switch in this mode. Leaving the
       flag set meant nothing could ever report the switch complete, which is what let
       the watchdog reload a track that was already playing. */
    ytSwitchBusy = false;
  }
  $('ytBgBadge').style.display = 'block';
  /* if the API script never showed up (blocked), stop waiting for it */
  if (ytMode === 'api' && Date.now() - ytApiTriedAt > 6000 && !ytApiReady) ytMode = 'embed';
  ytArmWatchdog(id, muted);
  updateAutoBadge();
  ytListen();
  markPlaying(id);
  refreshBgTools();
  logMusicPlay(id, t, $('webQ').value.trim() || prevQuery, 'playYt');
  if (autoNext) prefetchNextHint();
  try{
    if ('mediaSession' in navigator){
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t,
        artist: 'WhoisThis',
        album: 'dark lock'
      });
      navigator.mediaSession.setActionHandler('play', () => slYtTogglePlay(true));
      navigator.mediaSession.setActionHandler('pause', () => slYtTogglePlay(false));
      navigator.mediaSession.setActionHandler('nexttrack', () => { playNextFromSkills(true); });
      try { navigator.mediaSession.setActionHandler('previoustrack', () => bgPrev()); } catch (e) {}
    }
  }catch(e){ /* media session optional */ }
  showBubble('▶ เล่นในหน้านี้ · ดับจอเสียงยังดัง');
  setTimeout(() => {
    if (slOpen || ytMeta.id === id){
      slApplyYt();
      slRefreshYtBar();
      if (slOpen) slSyncFromYt(false);
    }
  }, 350);
}

/* ---- auto next / random via E:\whoisthis_db music skills ---- */
let autoNext = localStorage.getItem('whoAutoNext') !== '0';
let playMode = localStorage.getItem('whoPlayMode') === 'random' ? 'random' : 'next';
let nextBusy = false;
let lastNextId = '';
let lastEndedAt = 0;
let ytLastTime = 0;
let ytLastAdvance = Date.now();
ytMeta.query = '';

/* ---- YouTube-style MIX: seed → related queue → continuous auto-next ---- */
let mixMode = false;
let mixQueue = [];
let mixIdx = 0;
let mixSeed = '';
let mixBusy = false;
let mixExtendAt = 3;

function mixExcludeIds(){
  return mixQueue.map(x => x.video_id).filter(Boolean).join(',');
}

async function fetchMixItems(seed, videoId, exclude, limit){
  const u = '/api/whoisthis/music/mix?seed=' + encodeURIComponent(seed || '') +
    '&video_id=' + encodeURIComponent(videoId || '') +
    '&exclude=' + encodeURIComponent(exclude || '') +
    '&limit=' + (limit || 12);
  const r = await fetch(apiUrl(u));
  const d = await r.json();
  if (!r.ok || !d.ok) throw new Error(d.error || 'mix failed');
  return d.items || [];
}

function mixNormalize(list, seen){
  const out = [];
  for (const it of list || []){
    const id = String(it.video_id || '');
    const q = String(it.query || it.title || '').trim();
    if (!q) continue;
    if (id && (YT_BAD.has(id) || seen.has(id))) continue;
    if (!id && seen.has('q:' + q)) continue;
    if (id) seen.add(id); else seen.add('q:' + q);
    out.push({ video_id: id || '', title: it.title || q, query: q, tags: it.tags || '', score: it.score });
  }
  return out;
}

function renderMixQueue(){
  const host = $('mixQueue');
  if (!host) return;
  if (!mixMode || !mixQueue.length){
    host.classList.remove('on');
    host.innerHTML = '';
    return;
  }
  host.classList.add('on');
  const head =
    '<div class="mix-bar">' +
    '<span>🎛 MIX · seed <b>' + esc(mixSeed || 'current') + '</b> · ' + (mixIdx + 1) + '/' + mixQueue.length + '</span>' +
    '<span>' + mixQueue.filter(x => x.video_id).length + ' resolved</span>' +
    '</div>' +
    '<div class="mixControls">' +
    '<button class="btn" type="button" onclick="mixShuffle()" title="สุ่มลำดับคิว">🔀 shuffle</button>' +
    '<button class="btn" type="button" onclick="mixAdvance(-1)" title="เพลงก่อนหน้า">⏮ prev</button>' +
    '<button class="btn" type="button" onclick="mixAdvance(1)" title="เพลงถัดไปใน mix">⏭ next</button>' +
    '<button class="btn" type="button" onclick="extendMix(true)" title="เติม related จาก seed">➕ extend</button>' +
    '<button class="btn" type="button" onclick="exitMix()" title="ปิด mix">✕ exit</button>' +
    '</div>' +
    '<div class="mixSeed">seed: ' + esc(mixSeed || ytMeta.query || ytMeta.title || '-') + '</div>';
  const rows = mixQueue.map((it, i) => {
    const id = it.video_id || ('q' + i);
    const title = String(it.title || it.query || '').replace(/'/g, '&#39;');
    const q = String(it.query || '').replace(/'/g, '&#39;');
    const cls = i === mixIdx ? ' playing' : (i === mixIdx + 1 ? ' roll-next' : '') +
      (it.video_id && YT_BAD.has(it.video_id) ? ' unavail' : '');
    const thumb = it.video_id
      ? 'https://i.ytimg.com/vi/' + esc(it.video_id) + '/hqdefault.jpg'
      : 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg';
    const sc = (it.score != null && isFinite(it.score)) ? Number(it.score).toFixed(2) : '';
    return '<div class="vid' + cls + '" data-id="' + esc(id) + '" data-i="' + i + '" ' +
      'onclick="mixPlayAt(' + i + ')" title="' + esc(q) + '">' +
      '<img src="' + thumb + '" alt="" loading="lazy">' +
      '<div class="vt"><span style="opacity:.55;margin-right:6px">' + (i + 1) + '</span>' + title +
      (sc ? '<span class="recScore">' + esc(sc) + '</span>' : '') + '</div></div>';
  }).join('');
  host.innerHTML = head + rows;
}

function saveMixLocal(){
  try{
    localStorage.setItem('whoMix', JSON.stringify({
      seed: mixSeed, idx: mixIdx, at: Date.now(),
      items: mixQueue.slice(0, 150).map(x => ({ video_id: x.video_id, title: x.title, query: x.query, score: x.score }))
    }));
  }catch(e){ /* quota */ }
}

function loadMixLocal(){
  try{
    const s = JSON.parse(localStorage.getItem('whoMix') || 'null');
    if (!s || !Array.isArray(s.items) || !s.items.length) return false;
    mixSeed = String(s.seed || '');
    mixQueue = s.items.filter(x => x && (x.query || x.video_id));
    mixIdx = Math.min(Math.max(parseInt(s.idx, 10) || 0, 0), Math.max(0, mixQueue.length - 1));
    return mixQueue.length > 0;
  }catch(e){ return false; }
}

async function extendMix(force){
  if (!mixMode) return false;
  if (!force && mixQueue.length > mixIdx + mixExtendAt) return false;
  try{
    const cur = mixQueue[mixIdx] || {};
    const seed = mixSeed || cur.query || $('webQ').value.trim() || ytMeta.query || '';
    const items = await fetchMixItems(seed, ytMeta.id || cur.video_id || '', mixExcludeIds(), 12);
    const seen = new Set(mixQueue.map(x => x.video_id).filter(Boolean));
    mixQueue.forEach(x => { if (!x.video_id) seen.add('q:' + x.query); });
    const add = mixNormalize(items, seen);
    if (add.length){
      mixQueue = mixQueue.concat(add);
      renderMixQueue();
      saveMixLocal();
      addSys('mix extend +' + add.length + ' → ' + mixQueue.length + ' tracks');
      return true;
    }
  }catch(e){
    addSys('mix extend: ' + e.message);
  }
  return false;
}

async function mixPlayAt(i){
  if (!mixQueue.length) return;
  mixIdx = ((i % mixQueue.length) + mixQueue.length) % mixQueue.length;
  const it = mixQueue[mixIdx];
  if (!it) return;
  renderMixQueue();
  saveMixLocal();
  updateAutoBadge();
  if (it.video_id && !YT_BAD.has(it.video_id)){
    ytMeta.query = it.query || mixSeed;
    if ($('webQ') && it.query) $('webQ').value = it.query;
    playYt(it.video_id, it.title || it.query);
    logMusicPlay(it.video_id, it.title || '', it.query || mixSeed, 'mix');
    if (mixQueue.length <= mixIdx + mixExtendAt) extendMix(false);
    return;
  }
  /* resolve missing video_id via server */
  try{
    const qq = String(it.query || it.title || '').trim();
    const r = await fetch(apiUrl('/api/whoisthis/music/resolve-one'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: qq })
    });
    const d = await r.json();
    if (r.ok && d.ok && d.video_id && !YT_BAD.has(d.video_id)){
      it.video_id = d.video_id;
      if (d.title) it.title = d.title;
      renderMixQueue();
      saveMixLocal();
      ytMeta.query = it.query || mixSeed;
      if ($('webQ') && it.query) $('webQ').value = it.query;
      playYt(d.video_id, it.title || qq);
      logMusicPlay(d.video_id, it.title || '', it.query || mixSeed, 'mix-resolve');
      if (mixQueue.length <= mixIdx + mixExtendAt) extendMix(false);
      return;
    }
  }catch(e){ addSys('mix resolve: ' + e.message); }
  /* fallback: youtube search for this query */
  const qq = String(it.query || it.title || '').trim();
  if (qq){
    try{
      const r = await fetch(apiUrl('/api/whoisthis/web?q=' + encodeURIComponent(qq) + '&type=youtube&limit=5'));
      const d = await r.json();
      const hit = (d.items || []).find(x => x.id && !YT_BAD.has(x.id));
      if (hit){
        it.video_id = hit.id;
        if (hit.title) it.title = hit.title;
        renderMixQueue();
        saveMixLocal();
        playYt(hit.id, it.title || qq);
        logMusicPlay(hit.id, it.title || '', it.query || mixSeed, 'mix-search');
        return;
      }
    }catch(e){ /* soft */ }
  }
  /* skip unresolvable */
  if (mixQueue.length > 1) mixAdvance(1);
}

async function mixAdvance(delta){
  if (!mixMode || !mixQueue.length) return;
  const step = Number(delta) >= 0 ? 1 : -1;
  let next = mixIdx + step;
  /* wrap like YouTube mix (infinite loop) */
  if (next >= mixQueue.length){
    await extendMix(true);
    next = mixIdx + 1;
    if (next >= mixQueue.length) next = 0;
  }
  if (next < 0) next = mixQueue.length - 1;
  await mixPlayAt(next);
}

function mixShuffle(){
  if (mixQueue.length < 2) return;
  const cur = mixQueue[mixIdx];
  for (let i = mixQueue.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    const t = mixQueue[i]; mixQueue[i] = mixQueue[j]; mixQueue[j] = t;
  }
  const again = cur ? mixQueue.findIndex(x => x === cur) : 0;
  mixIdx = again >= 0 ? again : 0;
  renderMixQueue();
  saveMixLocal();
  updateAutoBadge();
  showBubble('🔀 mix shuffled · ' + mixQueue.length + ' tracks');
  addSys('mix shuffle · n=' + mixQueue.length);
}

function exitMix(){
  mixMode = false;
  mixQueue = [];
  mixIdx = 0;
  mixSeed = '';
  try{ localStorage.removeItem('whoMix'); }catch(e){}
  const host = $('mixQueue');
  if (host){ host.classList.remove('on'); host.innerHTML = ''; }
  const mb = $('mixBtn');
  if (mb) mb.classList.remove('mint');
  updateAutoBadge();
  showBubble('🎛 MIX off');
  addSys('mix exit');
}

async function startMixFromUi(){
  const seedInput = ($('webQ') && $('webQ').value.trim()) || ytMeta.query || ytMeta.title || '';
  const seed = String(seedInput).trim();
  if (!seed){
    showBubble('พิมพ์คำค้นก่อน แล้วกด MIX');
    addSys('mix: empty seed — type a query first');
    return;
  }
  await startMix(seed, ytMeta.id || '');
}

async function startMix(seed, videoId){
  if (mixBusy) return;
  mixBusy = true;
  try{
    exitRecMode();
    mixMode = true;
    mixSeed = String(seed || '').slice(0, 200);
    mixIdx = 0;
    mixQueue = [];
    const items = await fetchMixItems(mixSeed, videoId || '', '', 16);
    const seen = new Set();
    if (videoId) seen.add(videoId);
    mixQueue = mixNormalize(items, seen);
    if (!mixQueue.length){
      /* fallback: youtube search seed → first hit as queue seed */
      try{
        const r = await fetch(apiUrl('/api/whoisthis/web?q=' + encodeURIComponent(mixSeed) + '&type=youtube&limit=12'));
        const d = await r.json();
        const yt = (d.items || []).map(x => ({ video_id: x.id, title: x.title, query: mixSeed }));
        mixQueue = mixNormalize(yt, seen);
      }catch(e){ /* soft */ }
    }
    if (!mixQueue.length){
      mixMode = false;
      addSys('mix: no tracks for seed "' + mixSeed + '"');
      showBubble('🎛 ไม่เจอเพลงสำหรับ mix');
      return;
    }
    const mb = $('mixBtn');
    if (mb) mb.classList.add('mint');
    if ($('webQ')) $('webQ').value = mixSeed;
    ytMeta.query = mixSeed;
    setTab('youtube');
    renderMixQueue();
    saveMixLocal();
    updateAutoBadge();
    addBot('🎛 YouTube-style MIX · seed "' + mixSeed + '"\n' +
      'คิว ' + mixQueue.length + ' เพลง · เล่นต่อเนื่องอัตโนมัติ · shuffle/prev/next ได้\n' +
      'ใกล้จบคิวจะ extend related จาก music skills DB อัตโนมัติ',
      'mix · music/mix · E:\\whoisthis_db');
    showBubble('🎛 MIX ' + mixQueue.length + ' tracks');
    if (speakOn) sayText('เริ่มมิกซ์ ' + mixSeed + ' แล้ว', 'th');
    await mixPlayAt(0);
    extendMix(false);
  }catch(e){
    mixMode = false;
    addSys('mix start: ' + e.message);
    showBubble('🎛 mix error · ' + e.message);
  }finally{
    mixBusy = false;
  }
}

function updateAutoBadge(){
  const on = autoNext && !!ytMeta.id;
  const b = $('autoBadge');
  if (b) b.classList.toggle('on', on || mixMode);
  if (b){
    b.classList.toggle('mode-random', !mixMode && playMode === 'random');
    b.classList.toggle('mode-next', !mixMode && playMode === 'next');
    b.classList.toggle('mode-mix', mixMode);
    b.textContent = mixMode ? ('🎛 MIX ' + (mixIdx + 1) + '/' + mixQueue.length) :
      (playMode === 'random' ? '🎲 RANDOM' : '⏭ AUTO NEXT');
  }
  const st = $('autoState');
  if (st) st.textContent = autoNext ? 'ON' : 'OFF';
  const btn = $('autoBtn');
  if (btn) btn.classList.toggle('off', !autoNext);
  const ms = $('modeState');
  if (ms) ms.textContent = playMode === 'random' ? 'RANDOM' : 'NEXT';
}
function toggleAuto(){
  autoNext = !autoNext;
  localStorage.setItem('whoAutoNext', autoNext ? '1' : '0');
  updateAutoBadge();
  addSys('auto ' + (autoNext ? 'ON' : 'OFF') + ' · mode=' + playMode + ' · E:\\whoisthis_db');
  showBubble(autoNext ? '⏭ AUTO ON' : '⏸ AUTO OFF');
  if (autoNext) prefetchNextHint();
  refreshBgTools();
}

/* ---- BG player tools popup-slidebar (stays in page) ---- */
let bgMode = true;
try { bgMode = localStorage.getItem('whoBgMode') !== '0'; } catch (e) {}
let bgSyncAt = 0;
function toggleBgTools(force){
  const p = $('bgTools'), s = $('bgScrim');
  if (!p || !s) return;
  const open = (typeof force === 'boolean') ? force : !p.classList.contains('open');
  p.classList.toggle('open', open);
  s.classList.toggle('open', open);
  document.body.classList.toggle('tools-open', open);
  if (open) refreshBgTools();
}
function refreshBgTools(){
  const mb = $('bgModeBtn'), ab = $('bgAutoBtn'), ms = $('bgModeState');
  if (mb) mb.textContent = 'BG: ' + (bgMode ? 'ON' : 'OFF');
  if (ab) ab.textContent = 'auto: ' + (autoNext ? 'ON' : 'OFF');
  if (ms) ms.textContent = bgMode ? 'BG on · keeps playing when tab hidden' : 'BG off · audio follows the tab';
  const t = (ytMeta && (ytMeta.title || ytMeta.id)) || '';
  const nw = $('bgNow'), cl = $('bgClip');
  if (nw) nw.textContent = t ? '▶ ' + t : 'no clip playing';
  if (cl) cl.textContent = t ? t : 'open a clip first';
  const vs = $('bgVol');
  if (vs && document.activeElement !== vs) vs.value = (slState && slState.vol) || 80;
}
function bgToggleMode(){
  bgMode = !bgMode;
  try { localStorage.setItem('whoBgMode', bgMode ? '1' : '0'); } catch (e) {}
  refreshBgTools();
  addSys('BG mode ' + (bgMode ? 'ON · keeps playing when hidden' : 'OFF'));
}
function bgPlayPause(){
  if (!ytMeta || !ytMeta.id){ showBubble('ยังไม่มีคลิปใน player'); return; }
  slYtTogglePlay();
  setTimeout(refreshBgTools, 400);
}
function bgTrackStep(dir){
  if (mixMode && mixQueue.length){ mixAdvance(dir); setTimeout(refreshBgTools, 600); return true; }
  if (recMode && musicRecs.length){
    const idx = (((recRollIdx + dir) % musicRecs.length) + musicRecs.length) % musicRecs.length;
    const v = musicRecs[idx];
    if (v){ playRec(v.n); setTimeout(refreshBgTools, 600); return true; }
  }
  return false;
}
function bgNext(){
  if (!bgTrackStep(1)) playNextFromSkills(true);
  setTimeout(refreshBgTools, 600);
}
function bgPrev(){
  if (!bgTrackStep(-1)) showBubble('ไม่มีเพลงก่อนหน้าในคิวนี้');
  setTimeout(refreshBgTools, 600);
}
function bgSpeed(v){
  slSetRate(v);
  const r = $('rate');
  if (r) r.value = v;
}
function bgCopyLink(){
  if (!ytMeta || !ytMeta.id){ showBubble('ยังไม่มีคลิป'); return; }
  const url = 'https://www.youtube.com/watch?v=' + ytMeta.id;
  const done = () => showBubble('copy ลิงก์แล้ว');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => showBubble('copy ไม่ได้'));
  else showBubble('copy ไม่ได้');
}
function bgOpenYT(){
  if (!ytMeta || !ytMeta.id){ showBubble('ยังไม่มีคลิป'); return; }
  window.open('https://www.youtube.com/watch?v=' + ytMeta.id, '_blank', 'noopener');
}
function togglePlayMode(){
  playMode = playMode === 'random' ? 'next' : 'random';
  localStorage.setItem('whoPlayMode', playMode);
  updateAutoBadge();
  addSys('play mode → ' + playMode);
  showBubble(playMode === 'random' ? '🎲 mode RANDOM' : '⏭ mode NEXT');
  if (autoNext) prefetchNextHint();
}
function markPlaying(id){
  document.querySelectorAll('#ytResults .vid, #mixQueue .vid').forEach(el => {
    el.classList.toggle('playing', el.getAttribute('data-id') === id);
  });
}

/* ---- Sound Lab · full music/sound customizer (under bot command) ---- */
const SL_EQ_HZ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const SL_YT_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
/* Bot volume ceiling. Above 100% the overshoot is applied by the Web Audio gain
   node, since an element's own `volume` is pinned at 1 by the platform. */
const SL_TTS_VOL_MAX = 150;
const SL_PRESETS = {
  flat:     { eq: [0,0,0,0,0,0,0,0,0,0], hp: 20,  lp: 20000, bal: 0,   thr: -24, ratio: 4,  atk: 10,  rel: 250, makeup: 0,  comp: true,  mono: false, vol: 80,  rate: 100, duck: true,  ttsVol: 100 },
  bass:     { eq: [9,8,6,3,1,0,0,0,0,0], hp: 20,  lp: 20000, bal: 0,   thr: -22, ratio: 5,  atk: 10,  rel: 250, makeup: 1,  comp: true,  mono: false, vol: 85,  rate: 100, duck: true,  ttsVol: 100 },
  treble:   { eq: [0,0,0,0,0,1,3,5,7,8], hp: 80,  lp: 20000, bal: 0,   thr: -24, ratio: 3,  atk: 8,   rel: 200, makeup: 0,  comp: true,  mono: false, vol: 80,  rate: 100, duck: true,  ttsVol: 100 },
  vocal:    { eq: [-3,-2,0,2,4,5,4,2,0,-1], hp: 90, lp: 14000, bal: 0, thr: -26, ratio: 4,  atk: 6,   rel: 180, makeup: 2,  comp: true,  mono: false, vol: 85,  rate: 100, duck: true,  ttsVol: 100 },
  club:     { eq: [7,6,3,1,0,1,3,4,3,1], hp: 30,  lp: 16000, bal: 0,   thr: -20, ratio: 6,  atk: 12,  rel: 300, makeup: 2,  comp: true,  mono: false, vol: 95,  rate: 100, duck: true,  ttsVol: 100 },
  nightcore: { eq: [2,2,1,0,0,1,3,4,5,6], hp: 60, lp: 18000, bal: 0,  thr: -18, ratio: 5,  atk: 5,   rel: 120, makeup: 3,  comp: true,  mono: false, vol: 100, rate: 150, duck: true,  ttsVol: 100 },
  lofi:     { eq: [4,3,1,0,-1,-1,0,1,0,-2], hp: 120, lp: 12000, bal: 0, thr: -28, ratio: 3, atk: 20,  rel: 400, makeup: 0,  comp: true,  mono: false, vol: 75,  rate: 100, duck: true,  ttsVol: 100 },
  radio:    { eq: [-6,-4,-1,3,5,5,3,1,-2,-5], hp: 300, lp: 4500, bal: 0, thr: -24, ratio: 8, atk: 4,   rel: 150, makeup: 4,  comp: true,  mono: true,  vol: 90,  rate: 100, duck: true,  ttsVol: 100 },
  cinema:   { eq: [5,4,2,0,-1,0,1,3,5,6], hp: 28,  lp: 18000, bal: 0,   thr: -22, ratio: 4,  atk: 15,  rel: 350, makeup: 2,  comp: true,  mono: false, vol: 100, rate: 100, duck: true,  ttsVol: 100 },
  soft:     { eq: [2,2,1,0,0,0,0,1,1,1], hp: 50,  lp: 14000, bal: 0,   thr: -30, ratio: 2,  atk: 30,  rel: 500, makeup: 0,  comp: true,  mono: false, vol: 55,  rate: 90,  duck: true,  ttsVol: 80 },
  loud:     { eq: [3,3,2,1,1,2,3,3,2,2], hp: 35,  lp: 18000, bal: 0,   thr: -16, ratio: 8,  atk: 5,   rel: 120, makeup: 6,  comp: true,  mono: false, vol: 130, rate: 100, duck: false, ttsVol: 100 }
};
let slOpen = false;
let slState = {
  preset: 'flat',
  vol: 80, rate: 100, bal: 0, ttsVol: 100,
  duck: true, duckLevel: 50, mute: false,
  eq: [0,0,0,0,0,0,0,0,0,0],
  hp: 20, lp: 20000,
  thr: -24, ratio: 4, atk: 10, rel: 250, makeup: 0,
  comp: true, mono: false
};
let slCtx = null;
let slG = null;
let slSources = new WeakSet();
let slDucked = false;
let slSpecRaf = 0;
let slSpecBuf = null;
let slActiveUtter = null;

/* Bot volume as a linear gain factor, now able to exceed 1.
 *
 * It used to be clamped here, which capped the bot at 0–100% no matter what the
 * knob said. Past 100% cannot be done with an element's `volume` — the platform
 * pins that to 1 — so the overshoot is applied in the Web Audio chain instead.
 * The two halves multiply to the requested factor:
 *   f <= 1  →  element 1 × gain f   = f
 *   f  > 1  →  element 1 × gain f   = f   (element is pinned at its 1 ceiling)
 */
function slTtsVol01(){
  if (slState && slState.mute) return 0;
  const n = Number(slState && slState.ttsVol);
  return Math.max(0, Math.min(SL_TTS_VOL_MAX, (n != null && !isNaN(n) ? n : 100) / 100));
}
/* What the element itself can take; anything above 1 is left to the gain node. */
function slTtsVolEl(){
  return Math.max(0, Math.min(1, slTtsVol01()));
}
/* The gain node's share: only the part an element cannot deliver. */
function slTtsVolGain(){
  const f = slTtsVol01();
  return f > 1 ? f : 1;
}
function slDuckFactor01(){
  if (!slState || !slState.duck || !slDucked) return 1;
  const n = Number(slState.duckLevel);
  const pct = isFinite(n) ? Math.max(10, Math.min(100, n)) : 50;
  return pct / 100;
}

function slLoadLocal(){
  try{
    const raw = localStorage.getItem('whoSoundLab');
    if (!raw) return;
    const d = JSON.parse(raw);
    if (d && typeof d === 'object') slState = Object.assign({}, slState, d);
    if (!Array.isArray(slState.eq) || slState.eq.length !== 10) slState.eq = [0,0,0,0,0,0,0,0,0,0];
  }catch(e){}
}
function slSaveLocal(){
  try{ localStorage.setItem('whoSoundLab', JSON.stringify(slState)); }catch(e){}
  showBubble('💾 sound lab saved');
  slSaveServer();
}
function slNormStyle(p){
  if (!p || typeof p !== 'object') return null;
  const eq = Array.isArray(p.eq) ? p.eq.slice(0,10).map(x => Number(x)||0) : [0,0,0,0,0,0,0,0,0,0];
  while (eq.length < 10) eq.push(0);
  return {
    label: String(p.label || p.name || '').slice(0, 40),
    th: String(p.th || '').slice(0, 40),
    cat: String(p.cat || 'other').slice(0, 24),
    desc: String(p.desc || '').slice(0, 120),
    eq: eq,
    hp: Number(p.hp) || 20,
    lp: Number(p.lp) || 20000,
    bal: Number(p.bal) || 0,
    thr: Number(p.thr) || -24,
    ratio: Number(p.ratio) || 4,
    atk: Number(p.atk) || 10,
    rel: Number(p.rel) || 250,
    makeup: Number(p.makeup) || 0,
    comp: p.comp !== false,
    mono: !!p.mono,
    vol: Number(p.vol) || 80,
    rate: Number(p.rate) || 100,
    duck: p.duck !== false,
    duckLevel: p.duckLevel != null ? Math.max(10, Math.min(100, Number(p.duckLevel) || 50)) : 50,
    /* Clamped to the same ceiling as the knob, or a style saved above 100% could load
       back in as a value the slider cannot represent. */
    ttsVol: p.ttsVol != null ? Math.max(0, Math.min(SL_TTS_VOL_MAX, Number(p.ttsVol) || 0)) : 100,
    mute: !!p.mute
  };
}
function slMergeStyles(obj){
  if (!obj || typeof obj !== 'object') return;
  Object.keys(obj).forEach(k => {
    const n = slNormStyle(obj[k]);
    if (!n) return;
    SL_PRESETS[k] = n;
  });
  slRenderStyles();
}
function slRenderStyles(){
  const host = $('slPresets');
  const pick = $('slStylePick');
  const names = Object.keys(SL_PRESETS);
  if (host){
    const top = ['flat','bass','treble','vocal','club','nightcore','lofi','radio','cinema','soft','loud'];
    const show = names.filter(n => top.indexOf(n) >= 0).concat(names.filter(n => top.indexOf(n) < 0));
    host.innerHTML = show.map(n => {
      const p = SL_PRESETS[n];
      const label = (p && p.label) || n;
      const on = slState.preset === n ? ' on' : '';
      return '<button type="button" class="' + on.trim() + '" data-preset="' + esc(n) + '" onclick="slPreset(\'' + esc(n) + '\')">' + esc(label) + '</button>';
    }).join('');
  }
  if (pick){
    const groups = {};
    names.forEach(n => {
      const p = SL_PRESETS[n] || {};
      const c = p.cat || 'other';
      if (!groups[c]) groups[c] = [];
      groups[c].push(n);
    });
    let html = '';
    Object.keys(groups).sort().forEach(c => {
      html += '<optgroup label="' + esc(c) + '">';
      groups[c].forEach(n => {
        const p = SL_PRESETS[n] || {};
        const label = (p.label || n) + (p.th ? ' · ' + p.th : '');
        const sel = slState.preset === n ? ' selected' : '';
        html += '<option value="' + esc(n) + '"' + sel + '>' + esc(label) + '</option>';
      });
      html += '</optgroup>';
    });
    pick.innerHTML = html;
    pick.value = slState.preset || 'flat';
  }
}
async function slLoadServer(verbose){
  try{
    const r = await fetch(apiUrl('/api/whoisthis/sound/styles'));
    const d = await r.json();
    if (r.ok && d.ok && d.styles) slMergeStyles(d.styles);
    if (verbose) showBubble('☁ styles · ' + (d.count || Object.keys(SL_PRESETS).length));
  }catch(e){ if (verbose) showBubble('☁ styles offline · ' + e.message); }
  try{
    const r = await fetch(apiUrl('/api/whoisthis/sound/lab'));
    const d = await r.json();
    if (r.ok && d.ok && d.state && typeof d.state === 'object'){
      const localT = 0;
      const st = d.state;
      const localRaw = localStorage.getItem('whoSoundLab');
      let local = null;
      try{ local = localRaw ? JSON.parse(localRaw) : null; }catch(e){}
      const localAt = (local && local.updated_at) || 0;
      const serverAt = st.updated_at || 0;
      if (serverAt >= localAt){
        slState = Object.assign({}, slState, st);
        if (!Array.isArray(slState.eq) || slState.eq.length !== 10) slState.eq = [0,0,0,0,0,0,0,0,0,0];
        try{ localStorage.setItem('whoSoundLab', JSON.stringify(slState)); }catch(e){}
        slSyncHud();
        slApplyAll();
        if (verbose) showBubble('☁ loaded server lab · ' + (slState.preset || 'flat'));
      } else if (verbose){
        showBubble('local newer · kept');
      }
    } else if (verbose) showBubble('cloud lab empty');
  }catch(e){ if (verbose) showBubble('☁ lab offline · ' + e.message); }
  slRenderStyles();
}
async function slSaveServer(){
  try{
    const r = await fetch(apiUrl('/api/whoisthis/sound/lab'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: slState, force: true })
    });
    const d = await r.json();
    if (r.ok && d.ok){
      slState.updated_at = (d.state && d.state.updated_at) || Date.now();
      try{ localStorage.setItem('whoSoundLab', JSON.stringify(slState)); }catch(e){}
      showBubble('☁ saved server · ' + (slState.preset || 'flat'));
      return true;
    }
    showBubble('☁ save failed · ' + (d.error || r.status));
    return false;
  }catch(e){
    showBubble('☁ save offline · ' + e.message);
    return false;
  }
}
function slEnsureCtx(){
  if (slCtx) {
    if (slCtx.state === 'suspended') slCtx.resume().catch(()=>{});
    return slCtx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  slCtx = new AC();
  const g = {};
  g.hp = slCtx.createBiquadFilter(); g.hp.type = 'highpass'; g.hp.frequency.value = slState.hp;
  g.eq = SL_EQ_HZ.map((hz, i) => {
    const n = slCtx.createBiquadFilter();
    n.type = 'peaking'; n.frequency.value = hz; n.Q.value = 1.1; n.gain.value = slState.eq[i] || 0;
    return n;
  });
  g.lp = slCtx.createBiquadFilter(); g.lp.type = 'lowpass'; g.lp.frequency.value = slState.lp;
  g.comp = slCtx.createDynamicsCompressor();
  g.split = slCtx.createChannelSplitter(2);
  g.mLL = slCtx.createGain(); g.mLR = slCtx.createGain();
  g.mRL = slCtx.createGain(); g.mRR = slCtx.createGain();
  g.merge = slCtx.createChannelMerger(2);
  g.pan = slCtx.createStereoPanner ? slCtx.createStereoPanner() : null;
  g.makeup = slCtx.createGain();
  g.master = slCtx.createGain();
  g.tts = slCtx.createGain();
  g.an = slCtx.createAnalyser();
  g.an.fftSize = 256;
  g.master.connect(g.an);
  g.an.connect(slCtx.destination);
  /* The bot's own gain stage feeds the same chain as everything else, so the bot
     goes through the EQ, filters, compressor and duck like the music does. Wired
     this way previously it connected straight to the destination, which meant bot
     volume above 100% had nowhere to go and the knob topped out at unity. */
  g.tts.connect(g.hp);
  g.hp.connect(g.eq[0]);
  for (let i = 0; i < g.eq.length - 1; i++) g.eq[i].connect(g.eq[i + 1]);
  g.eq[g.eq.length - 1].connect(g.lp);
  g.lp.connect(g.comp);
  g.comp.connect(g.split);
  g.split.connect(g.mLL, 0); g.split.connect(g.mLR, 0);
  g.split.connect(g.mRL, 1); g.split.connect(g.mRR, 1);
  g.mLL.connect(g.merge, 0, 0); g.mRL.connect(g.merge, 0, 0);
  g.mLR.connect(g.merge, 0, 1); g.mRR.connect(g.merge, 0, 1);
  if (g.pan){
    g.merge.connect(g.pan);
    g.pan.connect(g.makeup);
    g.makeup.connect(g.master);
  } else {
    g.merge.connect(g.makeup);
    g.makeup.connect(g.master);
  }
  slG = g;
  slApplyLocal();
  return slCtx;
}
function slApplyLocalMedia(){
  const s = slState;
  /* The element carries what it can; the gain node carries the overshoot. */
  const ttsV = slTtsVolEl();
  const duckF = slDuckFactor01();
  const rate = Math.max(0.25, Math.min(4, (Number(s.rate) || 100) / 100));
  if (activeAudio){
    try{ activeAudio.volume = ttsV; }catch(e){}
    try{ slAttachMedia(activeAudio); }catch(e){}
  }
  if (slActiveUtter){
    try{
      /* speechSynthesis has no gain stage of its own and its volume is pinned at 1,
         so the browser voice simply cannot exceed 100%. Left honest rather than
         silently reporting a louder bot than it delivers. */
      if (s.mute && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
      else slActiveUtter.volume = ttsV;
    }catch(e){}
  }
  try{
    document.querySelectorAll('audio, video').forEach(el => {
      if (!el || el === activeAudio) return;
      if (!slSources.has(el)) return;
      try{
        el.volume = Math.max(0, Math.min(1, ttsV * duckF));
        if (typeof el.playbackRate === 'number') el.playbackRate = rate;
      }catch(e){}
    });
  }catch(e){}
}
function slApplyLocal(){
  const ctx = slEnsureCtx();
  if (!ctx || !slG || !slCtx) return;
  const s = slState;
  const t = slCtx.currentTime;
  const ramp = (p, v) => { try{ p.setTargetAtTime(v, t, 0.02); }catch(e){ try{ p.value = v; }catch(e2){} } };
  ramp(slG.hp.frequency, Math.max(20, Number(s.hp) || 20));
  ramp(slG.lp.frequency, Math.max(200, Number(s.lp) || 20000));
  for (let i = 0; i < slG.eq.length; i++) ramp(slG.eq[i].gain, Number(s.eq[i]) || 0);
  const thr = s.comp ? Number(s.thr) : 0;
  const ratio = s.comp ? Number(s.ratio) : 1;
  ramp(slG.comp.threshold, thr);
  ramp(slG.comp.ratio, ratio);
  ramp(slG.comp.attack, Math.max(0, Number(s.atk) || 10) / 1000);
  ramp(slG.comp.release, Math.max(0.02, Number(s.rel) || 250) / 1000);
  ramp(slG.comp.knee, s.comp ? 18 : 0);
  ramp(slG.makeup.gain, Math.pow(10, (Number(s.makeup) || 0) / 20));
  ramp(slG.master.gain, (s.mute ? 0 : 1) * (Number(s.vol) || 0) / 100 * slDuckFactor01());
  if (slG.tts) ramp(slG.tts.gain, slTtsVolGain());
  if (slG.pan) ramp(slG.pan.pan, Math.max(-1, Math.min(1, (Number(s.bal) || 0) / 100)));
  const mono = !!s.mono;
  slG.mLL.gain.value = mono ? 0.5 : 1;
  slG.mLR.gain.value = mono ? 0.5 : 0;
  slG.mRL.gain.value = mono ? 0.5 : 0;
  slG.mRR.gain.value = mono ? 0.5 : 1;
  slApplyLocalMedia();
}
function slYtRate(){
  const r = (Number(slState.rate) || 100) / 100;
  let best = SL_YT_RATES[0];
  for (const x of SL_YT_RATES){ if (Math.abs(x - r) < Math.abs(best - r)) best = x; }
  return best;
}
function slYtCmd(func, args){
  args = args || [];
  if (ytPlayerObj && typeof ytPlayerObj[func] === 'function'){
    try{ ytPlayerObj[func].apply(ytPlayerObj, args); return true; }catch(e){}
  }
  try{
    const f = $('ytPlayer');
    if (f && f.contentWindow && f.src && f.src !== 'about:blank'){
      f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: args }), '*');
      return true;
    }
  }catch(e){}
  return false;
}
function slApplyYt(){
  try{
    if (!ytMeta.id) return;
    const vol = Math.max(0, Math.min(100, Math.round(Number(slState.vol) || 0)));
    const use = Math.round(vol * slDuckFactor01());
    if (slState.mute) slYtCmd('mute');
    else slYtCmd('unMute');
    slYtCmd('setVolume', [use]);
    slYtCmd('setPlaybackRate', [slYtRate()]);
  }catch(e){}
}
function slYtFmt(sec){
  sec = Math.max(0, Number(sec) || 0);
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return m + ':' + (s < 10 ? '0' : '') + s;
}
function slYtStateName(st){
  if (!ytPlayerObj) return 'idle';
  try{
    if (st == null && ytPlayerObj.getPlayerState) st = ytPlayerObj.getPlayerState();
  }catch(e){ return 'idle'; }
  if (st === 1) return 'playing';
  if (st === 2) return 'paused';
  if (st === 3) return 'buffering';
  if (st === 0) return 'ended';
  if (st === 5) return 'cued';
  return st == null ? 'idle' : ('state ' + st);
}
function slRefreshYtBar(){
  /* YouTube is the authority on volume, so what it reports is what the quick bar
     shows. Without this the bar drifts from the actual player whenever the two are
     changed from different places. */
  slSyncQuick(true);
  const set = (id, v) => { const el = $(id); if (el) el.textContent = String(v); };
  let stName = 'idle';
  let vol = '—';
  let rate = '—';
  let t = '0:00 / 0:00';
  let title = ytMeta && ytMeta.id ? (ytMeta.title || ytMeta.id) : '—';
  try{
    if (ytPlayerObj && ytPlayerObj.getPlayerState){
      stName = slYtStateName();
      if (ytPlayerObj.isMuted && ytPlayerObj.isMuted()) vol = 'muted';
      else if (ytPlayerObj.getVolume) vol = ytPlayerObj.getVolume() + '%';
      if (ytPlayerObj.getPlaybackRate) rate = ytPlayerObj.getPlaybackRate() + 'x';
      const cur = ytPlayerObj.getCurrentTime ? ytPlayerObj.getCurrentTime() : 0;
      const dur = ytPlayerObj.getDuration ? ytPlayerObj.getDuration() : 0;
      t = slYtFmt(cur) + ' / ' + slYtFmt(dur);
      try{
        const vd = ytPlayerObj.getVideoData && ytPlayerObj.getVideoData();
        if (vd && vd.title) title = vd.title;
      }catch(e){}
    } else if (ytMeta && ytMeta.id){
      stName = (ytLastAdvance && ytLastTime > 0 && slYtLastTick && slYtLastTick !== ytLastTime) ? 'iframe·live' : 'iframe';
      vol = (slState.mute ? 'muted' : slState.vol + '%') + ' (panel)';
      rate = ((slState.rate || 100) / 100) + 'x';
      t = slYtFmt(ytLastTime) + ' / ?';
      slYtLastTick = ytLastTime;
    }
  }catch(e){ stName = 'err'; }
  set('slYtState', stName);
  /* Drive the square indicator from the same state name shown in the chip:
     only an actually-playing track (YouTube state 1, or a live iframe tick)
     is green; paused / buffering / ended / idle fall back to black. */
  {
    const dot = $('slYtState');
    if (dot){
      const live = stName === 'playing' || /iframe.?live/i.test(stName);
      dot.classList.toggle('is-live', live);
      dot.classList.toggle('is-idle', !live);
      dot.title = 'player: ' + stName;
    }
  }
  set('slYtTrack', title);
  set('slYtVol', 'vol ' + vol);
  set('slYtRate', 'rate ' + rate);
  set('slYtTime', t);
}
let slYtLastTick = 0;
let slPollIv = 0;
function slStartYtPoll(){
  if (slPollIv) return;
  slPollIv = setInterval(() => {
    if (!slOpen){ slStopYtPoll(); return; }
    if (!ytPlayerObj && ytApiReady && ytMeta && ytMeta.id) wrapYtToApi();
    if (ytPlayerObj && ytPlayerObj.getVolume && slLastSyncFromYtAt < Date.now() - 1200){
      try{
        const yv = ytPlayerObj.isMuted && ytPlayerObj.isMuted() ? null : Number(ytPlayerObj.getVolume());
        if (yv != null && !isNaN(yv) && Math.abs(yv - Number(slState.vol)) > 1){
          slState.vol = Math.max(0, Math.min(150, yv));
          slSyncHud();
        }
        if (ytPlayerObj.getPlaybackRate){
          const yr = Math.round((Number(ytPlayerObj.getPlaybackRate()) || 1) * 100);
          if (yr && Math.abs(yr - Number(slState.rate)) > 1){
            slState.rate = yr;
            slSyncHud();
          }
        }
      }catch(e){}
    }
    slRefreshYtBar();
    try{
      if (ytApiReady && !ytPlayerObj && ytMeta && ytMeta.id) wrapYtToApi();
    }catch(e){}
    if (ytPlayerObj && ytPlayerObj.getVolume && !slYtPrefetched){
      slYtPrefetched = true;
      slSyncFromYt(false);
    }
  }, 1000);
}
function slStopYtPoll(){
  if (slPollIv){ clearInterval(slPollIv); slPollIv = 0; }
}
let slYtPrefetched = false;
let slLastSyncFromYtAt = 0;
function slSyncFromYt(verbose){
  slLastSyncFromYtAt = Date.now();
  if (!ytPlayerObj || !ytPlayerObj.getVolume){
    if (ytMeta && ytMeta.id){
      slYtCmd('getVolume');
      slYtCmd('getPlaybackRate');
      slYtCmd('isMuted');
      slYtCmd('getCurrentTime');
      slYtCmd('getDuration');
      slRefreshYtBar();
      if (verbose) {
        setTimeout(() => {
          showBubble('↻ sync YT · vol=' + (slState.mute ? 0 : slState.vol) + '% · ' + ((slState.rate || 100) / 100) + 'x');
        }, 1500);
      }
      return true;
    }
    if (verbose) showBubble('ยังไม่มีคลิป YouTube — เล่นคลิปก่อน');
    slRefreshYtBar();
    return false;
  }
  try{
    if (ytPlayerObj.isMuted && ytPlayerObj.isMuted()) slState.mute = true;
    else {
      slState.mute = false;
      slState.vol = Math.max(0, Math.min(150, Number(ytPlayerObj.getVolume()) || slState.vol));
    }
    if (ytPlayerObj.getPlaybackRate){
      const r = Number(ytPlayerObj.getPlaybackRate()) || 1;
      slState.rate = Math.max(25, Math.min(200, Math.round(r * 100)));
    }
    slApplyLocal();
    slSaveLocal();
    slSyncHud();
    slRefreshYtBar();
    if (verbose) showBubble('↻ sync YT · vol=' + (slState.mute ? 0 : slState.vol) + '% · ' + ((slState.rate||100)/100) + 'x');
    return true;
  }catch(e){
    if (verbose) showBubble('sync YT err · ' + e.message);
    return false;
  }
}
let slYtPlaying = false;
function slYtTogglePlay(force){
  try{
    if (!ytMeta || !ytMeta.id){
      showBubble('ยังไม่มีคลิปใน YouTube player');
      return;
    }
    let playing;
    if (force === true) playing = true;
    else if (force === false) playing = false;
    else if (ytPlayerObj && ytPlayerObj.getPlayerState){
      try { playing = (ytPlayerObj.getPlayerState() !== 1); }
      catch (e) { playing = !slYtPlaying; }
    }
    else playing = !slYtPlaying;
    if (playing) slYtCmd('playVideo');
    else slYtCmd('pauseVideo');
    slYtPlaying = playing;
    showBubble(playing ? '▶ เล่น' : '⏸ หยุดชั่วคราว');
    setTimeout(slRefreshYtBar, 250);
  }catch(e){ showBubble('YT control err · ' + e.message); }
}
let slTone = null;
function slToggleTestTone(){
  const ctx = slEnsureCtx();
  if (!ctx || !slG){
    showBubble('Web Audio ไม่พร้อม');
    return;
  }
  try{ if (ctx.state === 'suspended') ctx.resume(); }catch(e){}
  if (slTone){
    try{ slTone.osc.stop(); }catch(e){}
    try{ slTone.osc.disconnect(); }catch(e){}
    try{ slTone.g.disconnect(); }catch(e){}
    slTone = null;
    const b = $('slToneBtn');
    if (b) b.classList.remove('mint');
    showBubble('🧪 test tone OFF');
    return;
  }
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 440;
  g.gain.value = 0.0001;
  g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.05);
  osc.connect(g);
  g.connect(slG.hp);
  osc.start();
  slTone = { osc, g };
  const b = $('slToneBtn');
  if (b) b.classList.add('mint');
  showBubble('🧪 test tone 440Hz → EQ chain · ปรับ slider แล้วฟังเลย');
}
function slApplyAll(){
  slApplyYt();
  slApplyLocal();
  slApplyLocalMedia();
  slSaveLocal();
  slSyncHud();
  slRefreshYtBar();
}
function slSyncHud(){
  const hud = $('slHud');
  const cur = SL_PRESETS[slState.preset] || null;
  const nice = cur ? (cur.label || cur.th || slState.preset) : (slState.preset || 'flat');
  if (hud) hud.textContent = nice + ' · ' + (slState.mute ? '0' : slState.vol) + '% (' + slDb(slState.mute ? 0 : slState.vol) + ') · ' + ((slState.rate || 100) / 100).toFixed(2) + 'x' + (slState.mono ? ' · mono' : '') + ' · ' + Object.keys(SL_PRESETS).length + ' styles';
  const set = (id, v) => { const el = $(id); if (el) el.textContent = String(v); };
  set('slVolV', slState.mute ? 0 : slState.vol);
  set('slRateV', ((slState.rate || 100) / 100).toFixed(2));
  set('slBalV', slState.bal);
  set('slDuckV', slState.duck ? 'ON' : 'OFF');
  set('slDuckLvV', slState.duckLevel || 50);
  set('slTtsV', slState.ttsVol);
  set('slHpV', slState.hp);
  set('slLpV', slState.lp);
  set('slThrV', slState.thr);
  set('slRatioV', slState.ratio);
  set('slAtkV', slState.atk);
  set('slRelV', slState.rel);
  set('slMkV', slState.makeup);
  for (let i = 0; i < 10; i++) set('slEq' + i, slState.eq[i]);
  /* Keep the always-visible quick bar in step whenever state changes from any other
     route — a preset, a server load, or YouTube reporting a new volume. */
  slSyncQuick();
  const sync = (id, v) => { const el = $(id); if (el && String(el.value) !== String(v)) el.value = v; };
  sync('slVol', slState.vol); sync('slRate', slState.rate); sync('slBal', slState.bal);
  sync('slTtsVol', slState.ttsVol); sync('slDuckLv', slState.duckLevel || 50); sync('slHp', slState.hp); sync('slLp', slState.lp);
  sync('slThr', slState.thr); sync('slRatio', slState.ratio); sync('slAtk', slState.atk);
  sync('slRel', slState.rel); sync('slMk', slState.makeup);
  syncKnobs();
  const c = $('slComp'); if (c) c.checked = !!slState.comp;
  const m = $('slMono'); if (m) m.checked = !!slState.mono;
  const d = $('slDuck'); if (d) d.checked = !!slState.duck;
  const mb = $('slMuteBtn');
  if (mb) mb.textContent = slState.mute ? '🔊 unmute' : '🔇 mute';
  document.querySelectorAll('#slPresets button').forEach(b => {
    b.classList.toggle('on', b.getAttribute('data-preset') === slState.preset);
  });
}

/* ---- rotary knobs (circular controls) — same slState fields as the sliders ---- */
function slDb(v){
  v = Number(v);
  if (!(v > 0)) return '-inf';
  return (20 * Math.log10(v / 100)).toFixed(1) + 'dB';
}
const KNOB_DEFS = {
  vol:    { min: 0, max: 150, step: 1, def: 80, get: () => slState.vol, set: v => slSetVol(v) },
  bal:    { min: -100, max: 100, step: 1, def: 0, get: () => slState.bal, set: v => slSetBal(v) },
  ducklv: { min: 10, max: 100, step: 5, def: 50, get: () => (slState.duckLevel || 50), set: v => slSetDuckLevel(v) },
  ttsvol: { min: 0, max: SL_TTS_VOL_MAX, step: 1, def: 100, get: () => slState.ttsVol, set: v => slSetTtsVol(v) },
  hp:     { min: 20, max: 1000, step: 1, def: 20, log: true, get: () => slState.hp, set: v => slSetHp(v) },
  lp:     { min: 200, max: 20000, step: 100, def: 20000, log: true, get: () => slState.lp, set: v => slSetLp(v) },
  mk:     { min: 0, max: 18, step: 0.5, def: 0, get: () => slState.makeup, set: v => slSetMakeup(v) },
  rate:   { min: 25, max: 200, step: 5, def: 100, get: () => slState.rate, set: v => slSetRate(v) },
  thr:    { min: -60, max: 0, step: 1, def: -24, get: () => slState.thr, set: v => slSetThr(v) },
  ratio:  { min: 1, max: 20, step: 0.5, def: 4, get: () => slState.ratio, set: v => slSetRatio(v) },
  atk:    { min: 0, max: 200, step: 1, def: 10, get: () => slState.atk, set: v => slSetAtk(v) },
  rel:    { min: 20, max: 1000, step: 10, def: 250, get: () => slState.rel, set: v => slSetRel(v) }
};
const KNOBS = {};
function knobNorm(def, v){
  v = Math.max(def.min, Math.min(def.max, Number(v)));
  if (def.log) return Math.log(v / def.min) / Math.log(def.max / def.min);
  return (v - def.min) / (def.max - def.min);
}
function knobDenorm(def, n){
  n = Math.max(0, Math.min(1, n));
  let v = def.log ? def.min * Math.pow(def.max / def.min, n) : def.min + n * (def.max - def.min);
  v = Math.round(v / def.step) * def.step;
  v = Math.max(def.min, Math.min(def.max, v));
  return Math.abs(v) < 1e-9 ? 0 : v;
}
function knobDraw(cv, def, value){
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 7;
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
  const n = knobNorm(def, value);
  ctx.clearRect(0, 0, W, H);
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1c1c30';
  ctx.beginPath();
  ctx.arc(cx, cy, R, a0, a0 + sweep);
  ctx.stroke();
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#39f0c8');
  g.addColorStop(1, '#ff3d8a');
  ctx.strokeStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, a0, a0 + sweep * n);
  ctx.stroke();
  const ang = a0 + sweep * n;
  const nx = cx + Math.cos(ang) * R, ny = cy + Math.sin(ang) * R;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(nx, ny, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a0a14';
  ctx.beginPath();
  ctx.arc(cx, cy, R - 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2a2a44';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 12, 0, Math.PI * 2);
  ctx.stroke();
  cv.setAttribute('aria-valuenow', String(value));
}
function knobAttach(cv){
  const key = cv.getAttribute('data-knob');
  const def = KNOB_DEFS[key];
  if (!def) return;
  const inst = { cv, def, norm: knobNorm(def, def.get()), num: null };
  KNOBS[key] = inst;
  const commit = (norm) => {
    inst.norm = Math.max(0, Math.min(1, norm));
    const v = knobDenorm(def, inst.norm);
    knobDraw(cv, def, v);
    if (inst.num && document.activeElement !== inst.num) inst.num.value = v;
    def.set(v);
  };
  try {
    const num = document.createElement('input');
    num.type = 'number';
    num.className = 'knobNum';
    num.min = def.min;
    num.max = def.max;
    num.step = def.step;
    num.value = def.get();
    num.setAttribute('aria-label', (cv.getAttribute('aria-label') || key) + ' value');
    num.title = 'พิมพ์ตัวเลขแล้ว Enter';
    num.addEventListener('change', () => {
      let v = parseFloat(num.value);
      if (!isFinite(v)) { num.value = def.get(); return; }
      v = Math.max(def.min, Math.min(def.max, v));
      commit(knobNorm(def, v));
      num.value = def.get();
    });
    num.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); num.blur(); }
      e.stopPropagation();
    });
    cv.insertAdjacentElement('afterend', num);
    inst.num = num;
  } catch (e) {}
  let dragging = false, startY = 0, startNorm = 0;
  cv.addEventListener('pointerdown', (e) => {
    dragging = true;
    startY = e.clientY;
    startNorm = knobNorm(def, def.get());
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    commit(startNorm + (startY - e.clientY) / 160);
  });
  const endDrag = () => { dragging = false; };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const cur = knobNorm(def, def.get());
    const stepN = def.log ? 0.04 : (def.step / (def.max - def.min) || 0.02);
    commit(cur + (e.deltaY < 0 ? stepN : -stepN));
  }, { passive: false });
  cv.addEventListener('dblclick', () => commit(knobNorm(def, def.def)));
  cv.addEventListener('keydown', (e) => {
    const cur = knobNorm(def, def.get());
    const stepN = def.log ? 0.04 : (def.step / (def.max - def.min) || 0.02);
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); commit(cur + stepN); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); commit(cur - stepN); }
  });
  knobDraw(cv, def, def.get());
}
function syncKnobs(){
  for (const k of Object.keys(KNOBS)) {
    try {
      const inst = KNOBS[k];
      const v = inst.def.get();
      inst.norm = knobNorm(inst.def, v);
      knobDraw(inst.cv, inst.def, v);
      if (inst.num && document.activeElement !== inst.num) inst.num.value = v;
    } catch (e) {}
  }
}
document.querySelectorAll('canvas.knob').forEach(knobAttach);
if (typeof slTab === 'function') slTab('yt');
if (typeof slSyncQuick === 'function') slSyncQuick();
function toggleSoundLab(){
  slOpen = !slOpen;
  const body = $('slBody');
  if (body) body.style.display = slOpen ? 'block' : 'none';
  /* The tab strip and the YT knobs live outside the body, so they follow the panel's
     open state by hand rather than through the body's display. */
  const tabs = $('slTabs');
  if (tabs) tabs.style.display = slOpen ? '' : 'none';
  const knobs = $('slYtKnobs');
  const onTab = (document.querySelector('#slTabs button.on') || {}).dataset;
  if (knobs) knobs.hidden = !slOpen || !onTab || onTab.slt !== 'yt';
  slSyncQuick();
  if (slOpen){
    slLoadLocal();
    slSyncHud();
    slEnsureCtx();
    slApplyAll();
    slStartSpec();
    slYtPrefetched = false;
    slRefreshYtBar();
    slSyncFromYt(false);
    slStartYtPoll();
    try{ if (slCtx && slCtx.state === 'suspended') slCtx.resume(); }catch(e){}
  } else {
    slStopSpec();
    slStopYtPoll();
    if (slTone){
      try{ slTone.osc.stop(); }catch(e){}
      slTone = null;
      const b = $('slToneBtn');
      if (b) b.classList.remove('mint');
    }
  }
}
function slSetVol(v){ slState.vol = Math.max(0, Math.min(150, Number(v) || 0)); slState.mute = false; slApplyAll(); }
function slSetRate(v){ slState.rate = Math.max(25, Math.min(200, Number(v) || 100)); slApplyAll(); }
/* ---- quick bar + tabs ----
   The quick bar duplicates slSetVol/slSetRate on purpose: it has to work with the
   panel closed, so it drives the same state and the same apply path rather than
   reaching into the knobs. */
function slQuickVol(v){
  const n = Math.max(0, Math.min(150, Number(v) || 0));
  const el = $('slQuickVol'); if (el && document.activeElement !== el) el.value = String(n);
  const out = $('slQuickVolV'); if (out) out.textContent = String(n);
  slSetVol(n);
}
function slQuickRate(v){
  const n = Math.max(25, Math.min(200, Number(v) || 100));
  const el = $('slQuickRate'); if (el && document.activeElement !== el) el.value = String(n);
  const out = $('slQuickRateV'); if (out) out.textContent = slYtRate().toFixed(2);
  slSetRate(n);
}
function slTab(name){
  document.querySelectorAll('#slTabs button').forEach(b => {
    const on = b.dataset.slt === name;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('#slBody [data-slpane]').forEach(p => {
    p.hidden = p.dataset.slpane !== name;
  });
  /* The YT knobs follow the YouTube tab. Left visible on every tab they stacked a
     block of channel controls above the EQ and Dynamics panes, which is the long
     scroll this layout exists to remove. */
  const knobs = $('slYtKnobs');
  if (knobs) knobs.hidden = (name !== 'yt') || !slOpen;
  if (name === 'yt') slSyncQuick();
}
/* `live` means "take YouTube's value when there is one". YouTube is the authority on
   volume, but only once a video is loaded — reading from it earlier would blank the
   bar, because the player reports 0 while idle. So fall back to our own state until
   the player has something real to say. */
function slSyncQuick(live){
  const fromYt = live && ytPlayerObj && ytPlayerObj.getVolume;
  let vol = Number(slState.vol) || 0;
  if (fromYt){
    try{
      const muted = ytPlayerObj.isMuted && ytPlayerObj.isMuted();
      const v = muted ? 0 : Number(ytPlayerObj.getVolume());
      if (!isNaN(v)){ vol = v; slState.vol = Math.max(0, Math.min(150, v)); }
    }catch(e){}
  }
  const volN = Math.round(Math.max(0, Math.min(150, vol)));
  const volEl = $('slQuickVol'); if (volEl && document.activeElement !== volEl) volEl.value = String(volN);
  const volV = $('slQuickVolV'); if (volV) volV.textContent = String(volN);
  const rateN = Math.max(25, Math.min(200, Number(slState.rate) || 100));
  const rateEl = $('slQuickRate'); if (rateEl && document.activeElement !== rateEl) rateEl.value = String(Math.round(rateN));
  const rateV = $('slQuickRateV'); if (rateV) rateV.textContent = slYtRate().toFixed(2);
  const mb = $('slQuickMute');
  if (mb){ mb.setAttribute('aria-pressed', slState.mute ? 'true' : 'false'); mb.textContent = slState.mute ? '🔇' : '🔊'; }
}
function slSetBal(v){ slState.bal = Math.max(-100, Math.min(100, Number(v) || 0)); slApplyAll(); }
function slSetTtsVol(v){ slState.ttsVol = Math.max(0, Math.min(SL_TTS_VOL_MAX, Number(v) || 0)); slApplyAll(); }
function slSetDuckLevel(v){
  slState.duckLevel = Math.max(10, Math.min(100, Number(v) || 50));
  slApplyAll();
}
function slSetDuck(on){
  slState.duck = !!on;
  slApplyAll();
  if (on) slReactToNowPlaying('duck-on');
}
function slSetHp(v){ slState.hp = Math.max(20, Math.min(1000, Number(v) || 20)); slApplyAll(); }
function slSetLp(v){ slState.lp = Math.max(200, Math.min(20000, Number(v) || 20000)); slApplyAll(); }
function slSetThr(v){ slState.thr = Math.max(-60, Math.min(0, Number(v) || -24)); slState.preset = 'custom'; slApplyAll(); }
function slSetRatio(v){ slState.ratio = Math.max(1, Math.min(20, Number(v) || 4)); slState.preset = 'custom'; slApplyAll(); }
function slSetAtk(v){ slState.atk = Math.max(0, Math.min(200, Number(v) || 10)); slState.preset = 'custom'; slApplyAll(); }
function slSetRel(v){ slState.rel = Math.max(20, Math.min(1000, Number(v) || 250)); slState.preset = 'custom'; slApplyAll(); }
function slSetMakeup(v){ slState.makeup = Math.max(0, Math.min(18, Number(v) || 0)); slState.preset = 'custom'; slApplyAll(); }
function slSetComp(on){ slState.comp = !!on; slApplyAll(); }
function slSetMono(on){ slState.mono = !!on; slApplyAll(); }
function slSetEq(i, v){
  i = Number(i) | 0;
  if (i < 0 || i > 9) return;
  slState.eq[i] = Math.max(-12, Math.min(12, Number(v) || 0));
  slState.preset = 'custom';
  slApplyAll();
}
function slToggleMute(){
  slState.mute = !slState.mute;
  slApplyAll();
  slSyncQuick();
}
function slPreset(name){
  const key = String(name || 'flat').toLowerCase();
  const p = SL_PRESETS[key] || SL_PRESETS.flat;
  slState = Object.assign({}, slState, {
    preset: SL_PRESETS[key] ? key : 'flat',
    eq: (p.eq || [0,0,0,0,0,0,0,0,0,0]).slice(),
    hp: p.hp, lp: p.lp, bal: p.bal,
    thr: p.thr, ratio: p.ratio, atk: p.atk, rel: p.rel, makeup: p.makeup,
    comp: p.comp, mono: p.mono, vol: p.vol, rate: p.rate, duck: p.duck, ttsVol: p.ttsVol,
    duckLevel: (p.duckLevel != null ? Number(p.duckLevel) : (slState.duckLevel != null ? Number(slState.duckLevel) : 50)) || 50,
    mute: false, updated_at: Date.now()
  });
  if (!Array.isArray(slState.eq) || slState.eq.length !== 10) slState.eq = [0,0,0,0,0,0,0,0,0,0];
  slApplyAll();
  slRenderStyles();
  showBubble('🎛 style · ' + ((SL_PRESETS[slState.preset] && (SL_PRESETS[slState.preset].label || SL_PRESETS[slState.preset].th)) || slState.preset));
  /* fire-and-forget cloud sync */
  try{
    fetch(apiUrl('/api/whoisthis/sound/apply'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: slState.preset, save: true, state: slState })
    }).catch(() => {});
  }catch(e){}
}
function slReset(){ slPreset('flat'); }
function slAttachMedia(el){
  if (!el || slSources.has(el)) return;
  const ctx = slEnsureCtx();
  if (!ctx || !slG) return;
  try{
    if (ctx.state === 'suspended') ctx.resume();
    const n = ctx.createMediaElementSource(el);
    /* `via` decides which stage an element enters the chain at. The bot speaks
       through slG.tts so its volume can go past unity; everything else enters at
       the filter stage, as before. */
    n.connect(el === activeAudio ? slG.tts : slG.hp);
    slSources.add(el);
  }catch(e){ /* already routed or CORS */ }
}
function slSetDucked(on){
  try{
    if (slDucked === !!on) return;
    slDucked = !!on;
    slApplyYt();
    slApplyLocal();
    slApplyLocalMedia();
    slSyncHud();
  }catch(e){ /* TDZ-safe before sound-lab boot */ }
}
/* duck ON / bot กำลังพูด → อ่านเพลงปัจจุบัน แล้วพิมพ์ความรู้สึก/แซวผู้ฟัง */
function slReactToNowPlaying(reason){
  try{
    if (!slState || !slState.duck) return;
    const title = String((ytMeta && ytMeta.title) || '').trim();
    const query = String((ytMeta && ytMeta.query) || '').trim();
    const seed = String(mixSeed || '').trim();
    const song = title || query || seed;
    if (!song){
      addBot('ยังไม่มีเพลงเล่นอยู่~ เปิดเพลงก่อนแล้วค่อยติ๊ก duck นะ จะได้แซวถูก 🎧', 'duck · now playing');
      showBubble('ยังไม่มีเพลง~');
      return;
    }
    if (reason === 'duck-on' && slReactToNowPlaying._last === song && Date.now() - (slReactToNowPlaying._at || 0) < 8000){
      return;
    }
    slReactToNowPlaying._last = song;
    slReactToNowPlaying._at = Date.now();
    const low = song.toLowerCase();
    const vibes = [];
    if (/(lofi|chill|study|relax|rain|sleep|ambient)/.test(low)) vibes.push('ฟังเพลงชิลแบบนี้ กำลังจะทำการบ้านหรือแอบงีบ 😴');
    if (/(sad|heart|break|miss|cry|lonely|love)/.test(low)) vibes.push('เพลงนี้ดราม่าอีกแล้ว… กำลังนึกถึงใครอยู่หรือเปล่า 💔');
    if (/(nightcore|edm|dance|party|club|bass|drop)/.test(low)) vibes.push('จังหวะมันเดือด! กำลังเต้นในใจอยู่ใช่ไหม 🕺');
    if (/(rock|metal|punk|guitar)/.test(low)) vibes.push('ร็อกมาแล้ว~ หูฟังแทบระเบิด 🔥');
    if (/(thai|ลูกทุ่ง|หมอลำ|pop thai|irus)/.test(low) || /[฀-๿]/.test(song)) vibes.push('เพลงไทยนี่เข้าถึงอารมณ์สุด ๆ เลยนะ 🎤');
    if (/(rap|hip|trap|freestyle)/.test(low)) vibes.push('สายแร็ป! กำลังซ้อมท่อนฮุกในหัวอยู่ป่ะ 🎙');
    if (vibes.length === 0) vibes.push('ได้ยินเพลงนี้แล้วรู้สึกอารมณ์ดีขึ้นมาทันที ✨');
    const teases = [
      'กำลังแอบโยกกันอยู่ใช่ไหม ฉันเห็นแล้วนะ 👀',
      'หูฟังแน่นขนาดนั้น ไม่กลัวหูแตกเหรอ 😏',
      'เปิดดังขนาดนี้ ข้างบ้านได้ยินด้วยป่ะ 🔊',
      'ฟังเพลงนี้ทั้งวันได้ไหม ไม่เบื่อเหรอ 🎧',
      'มีความสุขกับเพลงขนาดนี้ กำลังมีความรักอยู่ป่ะ 💘'
    ];
    const tease = teases[Math.floor(Math.random() * teases.length)];
    const msg = '🎵 เข้าใจแล้ว~ 「' + song + '」\n' + vibes[0] + '\n' + tease + '\n(duck ON → ลดเพลงเหลือ ' + (slState.duckLevel || 50) + '% ตอนฉันพูด แล้วคืนเท่าเดิมเมื่อจบ)';
    addBot(msg, 'duck · reacts to song');
    history.push({ role: 'assistant', text: msg });
    showBubble(vibes[0].slice(0, 60));
    sparkBurst();
    setPoseMood('happy');
    if (speakOn && reason === 'duck-on') sayText(vibes[0] + ' ' + tease, 'th');
  }catch(e){ /* soft fail */ }
}
function slFxYtOn(){
  try{
    if (ytPlayerObj && ytPlayerObj.getPlayerState){
      const st = ytPlayerObj.getPlayerState();
      if (st === 1) return true;
      if (st === 2 || st === 0 || st === 5) return false;
    }
  }catch(e){}
  try{
    const wrap = $('ytPlayerWrap');
    return !!(ytMeta && ytMeta.id && wrap && wrap.classList.contains('on'));
  }catch(e){ return false; }
}
function slSynthSpec(data, tSec, vol01){
  const n = data.length;
  const rate = Math.max(0.25, Math.min(4, (Number(slState.rate) || 100) / 100));
  const t = (Number(tSec) || 0) * rate;
  for (let i = 0; i < n; i++){
    const f = i / n;
    const beat = 0.55 + 0.45 * Math.sin(t * Math.PI * 2 * (1.15 + f * 0.35));
    const wave = 0.5 + 0.5 * Math.sin(t * (2.5 + f * 17) + i * 0.65);
    const shape = Math.exp(-f * 2.1) * 0.88 + 0.12;
    let v = shape * (0.32 * beat + 0.68 * wave) * vol01;
    v *= 0.72 + 0.28 * Math.abs(Math.sin(t * 0.83 + i * 0.11));
    data[i] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }
}
let slSpecModeCur = 'bars';
try { slSpecModeCur = localStorage.getItem('whoSpecMode') || 'bars'; } catch (e) {}
if (['bars', 'circle', 'wave', 'mirror', 'peaks', 'rings', 'dots', 'fire'].indexOf(slSpecModeCur) < 0) slSpecModeCur = 'bars';
let slSpecTime = null;
let slMirrorPeaks = null;
let slPeakHold = null;
function slSpecHeight(m){
  if (m === 'circle' || m === 'rings') return 150;
  if (m === 'mirror') return 110;
  return 64;
}
function slSpecMode(m){
  if (['bars', 'circle', 'wave', 'mirror', 'peaks', 'rings', 'dots', 'fire'].indexOf(m) < 0) return;
  slSpecModeCur = m;
  try { localStorage.setItem('whoSpecMode', m); } catch (e) {}
  const cv = $('slSpec');
  if (cv) cv.height = slSpecHeight(m);
  document.querySelectorAll('[data-specmode]').forEach(b => {
    b.classList.toggle('on', b.getAttribute('data-specmode') === m);
  });
}
function slDrawBars(ctx2d, data, n, w, h){
  const bars = 48;
  const bw = w / bars;
  for (let i = 0; i < bars; i++){
    const v = data[Math.floor(i * n / bars)] / 255;
    const bh = Math.max(2, v * (h - 4));
    ctx2d.fillStyle = 'rgb(' + Math.round(57 + v * 200) + ',' + Math.round(240 - v * 40) + ',' + Math.round(200 - v * 80) + ')';
    ctx2d.fillRect(i * bw + 1, h - bh - 2, bw - 2, bh);
  }
}
function slDrawCircle(ctx2d, data, n, w, h){
  const cx = w / 2, cy = h / 2 + 4;
  const R = Math.max(20, Math.min(w, h) / 2 - 10);
  const N = 64;
  ctx2d.lineCap = 'round';
  ctx2d.lineWidth = Math.max(2, (2 * Math.PI * R / N) * 0.55);
  let peak = 0;
  for (let i = 0; i < N; i++){
    const v = data[Math.floor(i * n / N)] / 255;
    if (v > peak) peak = v;
    const a = -Math.PI / 2 + (i / N) * Math.PI * 2;
    const r0 = R * 0.42, r1 = r0 + v * R * 0.55;
    ctx2d.strokeStyle = 'rgb(' + Math.round(57 + v * 200) + ',' + Math.round(240 - v * 40) + ',' + Math.round(200 - v * 80) + ')';
    ctx2d.beginPath();
    ctx2d.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx2d.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx2d.stroke();
  }
  ctx2d.fillStyle = '#39f0c8';
  ctx2d.font = '11px Consolas,\'Kanit\',monospace';
  ctx2d.textAlign = 'center';
  ctx2d.fillText(Math.round(peak * 100) + '%', cx, cy + 4);
  ctx2d.textAlign = 'left';
}
function slDrawWave(ctx2d, w, h){
  const N = 256;
  if (!slSpecTime || slSpecTime.length !== N) slSpecTime = new Uint8Array(N);
  try { slG.an.getByteTimeDomainData(slSpecTime); } catch (e) { return; }
  ctx2d.strokeStyle = '#39f0c8';
  ctx2d.lineWidth = 1.5;
  ctx2d.beginPath();
  for (let i = 0; i < N; i++){
    const x = (i / (N - 1)) * w;
    const y = h / 2 + ((slSpecTime[i] - 128) / 128) * (h / 2 - 3);
    if (i === 0) ctx2d.moveTo(x, y);
    else ctx2d.lineTo(x, y);
  }
  ctx2d.stroke();
  ctx2d.strokeStyle = 'rgba(155,123,255,.25)';
  ctx2d.lineWidth = 1;
  ctx2d.beginPath();
  ctx2d.moveTo(0, h / 2);
  ctx2d.lineTo(w, h / 2);
  ctx2d.stroke();
}
function slDrawMirror(ctx2d, data, n, w, h){
  const bars = 40;
  const bw = w / bars;
  const mid = h / 2;
  if (!slMirrorPeaks || slMirrorPeaks.length !== bars) slMirrorPeaks = new Array(bars).fill(0);
  for (let i = 0; i < bars; i++){
    const v = data[Math.floor(i * n / bars)] / 255;
    if (v > slMirrorPeaks[i]) slMirrorPeaks[i] = v;
    else slMirrorPeaks[i] = Math.max(0, slMirrorPeaks[i] - 0.025);
    const bh = Math.max(2, v * (mid - 2));
    ctx2d.fillStyle = 'rgb(' + Math.round(57 + v * 200) + ',' + Math.round(240 - v * 40) + ',' + Math.round(200 - v * 80) + ')';
    ctx2d.fillRect(i * bw + 1, mid - bh, bw - 2, bh);
    ctx2d.fillRect(i * bw + 1, mid, bw - 2, bh);
    const pk = Math.max(2, slMirrorPeaks[i] * (mid - 2));
    ctx2d.fillStyle = '#fff';
    ctx2d.fillRect(i * bw + 1, mid - pk, bw - 2, 2);
    ctx2d.fillRect(i * bw + 1, mid + pk - 2, bw - 2, 2);
  }
}
function slFireColor(t){
  t = Math.max(0, Math.min(1, t));
  if (t < 0.25) { const k = t / 0.25; return 'rgb(' + Math.round(k * 120) + ',0,0)'; }
  if (t < 0.5) { const k = (t - 0.25) / 0.25; return 'rgb(' + Math.round(120 + k * 135) + ',' + Math.round(k * 60) + ',0)'; }
  if (t < 0.75) { const k = (t - 0.5) / 0.25; return 'rgb(255,' + Math.round(60 + k * 140) + ',' + Math.round(k * 40) + ')'; }
  const k = (t - 0.75) / 0.25;
  return 'rgb(255,' + Math.round(200 + k * 55) + ',' + Math.round(40 + k * 215) + ')';
}
function slDrawPeaks(ctx2d, data, n, w, h){
  const bars = 48;
  const bw = w / bars;
  if (!slPeakHold || slPeakHold.length !== bars) slPeakHold = new Array(bars).fill(0);
  for (let i = 0; i < bars; i++){
    const v = data[Math.floor(i * n / bars)] / 255;
    if (v > slPeakHold[i]) slPeakHold[i] = v;
    else slPeakHold[i] = Math.max(0, slPeakHold[i] - 0.03);
    const bh = Math.max(2, v * (h - 4));
    ctx2d.fillStyle = 'rgb(' + Math.round(57 + v * 200) + ',' + Math.round(240 - v * 40) + ',' + Math.round(200 - v * 80) + ')';
    ctx2d.fillRect(i * bw + 1, h - bh - 2, bw - 2, bh);
    const py = h - Math.max(2, slPeakHold[i] * (h - 4)) - 2;
    ctx2d.fillStyle = '#fff';
    ctx2d.fillRect(i * bw + 1, py, bw - 2, 2);
  }
}
function slDrawRings(ctx2d, data, n, w, h, tSec){
  const cx = w / 2, cy = h / 2 + 4;
  const R = Math.max(20, Math.min(w, h) / 2 - 8);
  const avg = (a, b) => {
    let s = 0, c = 0;
    for (let i = a; i < b && i < n; i++){ s += data[i] / 255; c++; }
    return c ? s / c : 0;
  };
  const bands = [
    { v: avg(0, 10), col: '57,240,200' },
    { v: avg(10, 32), col: '155,123,255' },
    { v: avg(32, 64), col: '255,61,138' }
  ];
  const t = tSec || 0;
  bands.forEach((bd, k) => {
    const rr = R * (0.35 + 0.22 * k) * (1 + 0.12 * bd.v * Math.sin(t * 2 + k * 2));
    ctx2d.strokeStyle = 'rgba(' + bd.col + ',' + (0.25 + 0.75 * bd.v).toFixed(2) + ')';
    ctx2d.lineWidth = 3 + bd.v * 7;
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, Math.max(4, rr), 0, Math.PI * 2);
    ctx2d.stroke();
  });
  ctx2d.fillStyle = '#e8e6f2';
  ctx2d.font = '11px Consolas,\'Kanit\',monospace';
  ctx2d.textAlign = 'center';
  ctx2d.fillText('LIVE', cx, cy + 4);
  ctx2d.textAlign = 'left';
}
function slDrawDots(ctx2d, data, n, w, h){
  const cols = 48, rows = 10;
  const cw = w / cols, ch = h / rows;
  for (let i = 0; i < cols; i++){
    const v = data[Math.floor(i * n / cols)] / 255;
    const lit = Math.round(v * rows);
    for (let r = 0; r < rows; r++){
      const on = (rows - 1 - r) < lit;
      const k = 1 - r / rows;
      ctx2d.fillStyle = on
        ? 'rgb(' + Math.round(57 + v * 200) + ',' + Math.round(240 - v * 40) + ',' + Math.round(200 - v * 80) + ')'
        : 'rgba(60,60,90,.35)';
      ctx2d.beginPath();
      ctx2d.arc(i * cw + cw / 2, r * ch + ch / 2, Math.min(cw, ch) * (on ? 0.32 : 0.18) * k + 0.6, 0, Math.PI * 2);
      ctx2d.fill();
    }
  }
}
function slDrawFire(ctx2d, data, n, w, h){
  const bars = 48;
  const bw = w / bars;
  for (let i = 0; i < bars; i++){
    const v = data[Math.floor(i * n / bars)] / 255;
    const bh = Math.max(2, v * (h - 4));
    ctx2d.fillStyle = slFireColor(v);
    ctx2d.fillRect(i * bw + 1, h - bh - 2, bw - 2, bh);
  }
}
function slUpdateMeters(){
  let gr = 0, peak = 0;
  try {
    if (slG && slG.comp && isFinite(slG.comp.reduction)) gr = Math.max(0, -Number(slG.comp.reduction));
  } catch (e) {}
  try {
    if (slG && slG.an) {
      const N = 256;
      if (!slSpecTime || slSpecTime.length !== N) slSpecTime = new Uint8Array(N);
      slG.an.getByteTimeDomainData(slSpecTime);
      for (let i = 0; i < N; i += 2) {
        const v = Math.abs(slSpecTime[i] - 128) / 128;
        if (v > peak) peak = v;
      }
    }
  } catch (e) {}
  if (peak < 0.02 && slFxYtOn() && !slState.mute && (Number(slState.vol) || 0) > 0){
    const tt = performance.now() / 1000;
    const vv = Math.max(0, Math.min(1, (Number(slState.vol) || 0) / 100));
    peak = (0.30 + 0.25 * Math.abs(Math.sin(tt * 2.1)) + 0.15 * Math.abs(Math.sin(tt * 5.7))) * vv;
  }
  const gf = $('slGrFill'), gv = $('slGrV'), of = $('slOutFill'), ov = $('slOutV');
  if (gf) gf.style.width = Math.min(100, (gr / 20) * 100) + '%';
  if (gv) gv.textContent = gr.toFixed(1) + 'dB';
  const outDb = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
  const outTxt = peak > 0 ? outDb.toFixed(1) + 'dB' : '-inf';
  if (of) of.style.width = (peak > 0 ? Math.max(0, Math.min(100, ((outDb + 60) / 60) * 100)) : 0) + '%';
  if (ov) ov.textContent = outTxt;
  return peak;
}
function slStartSpec(){
  const cv = $('slSpec');
  if (!cv || slSpecRaf) return;
  cv.height = slSpecHeight(slSpecModeCur);
  document.querySelectorAll('[data-specmode]').forEach(b => {
    b.classList.toggle('on', b.getAttribute('data-specmode') === slSpecModeCur);
  });
  const ctx2d = cv.getContext('2d');
  const draw = () => {
    slSpecRaf = requestAnimationFrame(draw);
    const w = cv.width, h = cv.height;
    ctx2d.fillStyle = '#05050a';
    ctx2d.fillRect(0, 0, w, h);
    if (!slG || !slG.an){
      ctx2d.fillStyle = '#3a3654';
      ctx2d.font = '11px Segoe UI,Kanit';
      ctx2d.fillText('spectrum · เปิดเสียง / ใช้ TTS เพื่อดู waveform', 10, h / 2 + 4);
      slUpdateMeters();
      return;
    }
    const n = slG.an.frequencyBinCount;
    if (!slSpecBuf || slSpecBuf.length !== n) slSpecBuf = new Uint8Array(n);
    const data = slSpecBuf;
    slG.an.getByteFrequencyData(data);
    let energy = 0;
    for (let i = 0; i < n; i++) energy += data[i];
    const vol01 = slState.mute ? 0 : Math.max(0, Math.min(1, (Number(slState.vol) || 0) / 100));
    const ytOn = slFxYtOn();
    if (energy < n * 1.5 && ytOn && vol01 > 0){
      let tSec = performance.now() / 1000;
      try{
        if (ytPlayerObj && ytPlayerObj.getCurrentTime){
          const ct = Number(ytPlayerObj.getCurrentTime());
          if (isFinite(ct) && ct > 0) tSec = ct;
        }
      }catch(e){}
      slSynthSpec(data, tSec, vol01);
    } else if (slState.mute){
      for (let i = 0; i < n; i++) data[i] = 0;
    }
    if (slSpecModeCur === 'circle') slDrawCircle(ctx2d, data, n, w, h);
    else if (slSpecModeCur === 'wave') slDrawWave(ctx2d, w, h);
    else if (slSpecModeCur === 'mirror') slDrawMirror(ctx2d, data, n, w, h);
    else if (slSpecModeCur === 'peaks') slDrawPeaks(ctx2d, data, n, w, h);
    else if (slSpecModeCur === 'rings') slDrawRings(ctx2d, data, n, w, h, performance.now() / 1000);
    else if (slSpecModeCur === 'dots') slDrawDots(ctx2d, data, n, w, h);
    else if (slSpecModeCur === 'fire') slDrawFire(ctx2d, data, n, w, h);
    else slDrawBars(ctx2d, data, n, w, h);
    slUpdateMeters();
  };
  draw();
}
function slStopSpec(){
  if (slSpecRaf){ cancelAnimationFrame(slSpecRaf); slSpecRaf = 0; }
}
function soundLabFromCmd(parts){
  const cmd = (parts[0] || '').toLowerCase();
  const a1 = (parts[1] || '').toLowerCase();
  if (cmd === 'sound'){
    if (a1 === 'open' || a1 === 'on'){ if (!slOpen) toggleSoundLab(); return '🎛 sound lab OPEN · vol=' + slState.vol + '% · preset=' + slState.preset; }
    if (a1 === 'close' || a1 === 'off'){ if (slOpen) toggleSoundLab(); return '🎛 sound lab CLOSED'; }
    if (a1 === 'reset'){ slReset(); return '🎛 sound lab reset → flat'; }
    if (a1 === 'save'){ slSaveLocal(); return '💾 whoSoundLab + server saved'; }
    if (a1 === 'styles' || a1 === 'list'){ return '🎭 styles (' + Object.keys(SL_PRESETS).length + '): ' + Object.keys(SL_PRESETS).join(' | '); }
    toggleSoundLab();
    return '🎛 sound lab → ' + (slOpen ? 'OPEN' : 'CLOSED');
  }
  if (cmd === 'vol'){
    if (a1){
      const n = Math.max(0, Math.min(150, parseInt(a1, 10) || 0));
      slState.mute = false; slState.vol = n; slApplyAll();
      return '🔊 vol → ' + n + '% · rate=' + ((slState.rate || 100) / 100).toFixed(2) + 'x';
    }
    return '🔊 vol=' + (slState.mute ? 0 : slState.vol) + '% · mute=' + (slState.mute ? 'ON' : 'OFF');
  }
  if (cmd === 'eq'){
    if (SL_PRESETS[a1]){ slPreset(a1); return '🎛 eq preset → ' + a1 + ' · ' + Object.keys(SL_PRESETS).length + ' styles (server catalog)'; }
    return '🎛 eq presets (' + Object.keys(SL_PRESETS).length + '): ' + Object.keys(SL_PRESETS).join(' | ');
  }
  if (cmd === 'sound' && a1 === 'styles'){
    return '🎭 styles (' + Object.keys(SL_PRESETS).length + '): ' + Object.keys(SL_PRESETS).join(' | ');
  }
  return '';
}

/* ---- YT unavailable (error 100/101/150/2/5) → skip + re-resolve ---- */
const YT_BAD = new Set();
let ytErrBusy = false;
let ytErrCount = 0;
let ytSearchItems = [];

function setYtSearchItems(items){
  ytSearchItems = (items || []).filter(x => x && x.id && !YT_BAD.has(String(x.id)));
}

function nextYtSearchItem(badId){
  if (!ytSearchItems.length) return null;
  const bid = String(badId || '');
  const start = Math.max(0, ytSearchItems.findIndex(x => String(x.id) === bid));
  for (let i = 1; i <= ytSearchItems.length; i++){
    const it = ytSearchItems[(start + i) % ytSearchItems.length];
    if (it && it.id && !YT_BAD.has(String(it.id)) && String(it.id) !== bid) return it;
  }
  return null;
}

function markUnavail(id){
  YT_BAD.add(String(id || ''));
  document.querySelectorAll('#ytResults .vid').forEach(el => {
    if (el.getAttribute('data-id') === id) el.classList.add('unavail');
  });
  ytSearchItems = ytSearchItems.filter(x => String(x.id) !== String(id || ''));
}

async function handleYtUnavailable(code){
  ytSwitchBusy = false;
  /* SAFE single retry for embed-config 153/150/101 on IP: try once with hostname origin + youtube.com.
     Strict guards prevent the flashing loop: per-video flag, global lock, only these codes. */
  try{
    var _id = (ytMeta && ytMeta.id) ? String(ytMeta.id) : '';
    var _isCfg = (code==153||code==150||code==101);
    var _onIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname||'') && !/^127\./.test(location.hostname||'');
    window._yt153 = window._yt153 || {};
    if (_id && _isCfg && _onIp && !window._yt153[_id] && !window._yt153Lock){
      window._yt153[_id] = 1; window._yt153Lock = 1;
      try{ if (typeof addSys==='function') addSys('player config error '+code+' · ลองใหม่ 1 ครั้ง (hostname origin) · '+_id); }catch(e){}
      setTimeout(function(){
        try{
          window._yt153Lock = 0;
          if (!ytMeta || String(ytMeta.id)!==_id) return;
          var fr = (typeof ytFrame==='function') ? ytFrame() : document.getElementById('ytPlayer');
          if (fr){
            var _isIp2=/^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname||'')&&!/^127\./.test(location.hostname||'');
            try{ fr.setAttribute('referrerpolicy', _isIp2?'no-referrer':'strict-origin-when-cross-origin'); }catch(e){}
            fr.src = ytEmbedSrc(_id, false, { host: 'www.youtube.com', originMode: 'host' });
            try{ if (typeof ytArmWatchdog==='function') ytArmWatchdog(_id, false); }catch(e){}
          }
        }catch(e){ window._yt153Lock = 0; }
      }, 700);
      return;
    }
  }catch(e){ window._yt153Lock = 0; }
  /* code 1 is the browser refusing to autoplay, not a broken video. Marking the
     track bad and skipping it is why only some songs ever played — retry the same
     track muted once instead, and only then move on. */
  if (code === 1 && ytMeta.id && !ytMuteRetry[ytMeta.id]){
    ytMuteRetry[ytMeta.id] = 1;
    addSys('autoplay ถูกบล็อก · ลองเล่นแบบ mute ครั้งเดียว · ' + ytMeta.id);
    playYt(ytMeta.id, ytMeta.title, { mute: true });
    return;
  }
  if (ytErrBusy) return;
  ytErrBusy = true;
  try{
    const badId = ytMeta.id || '';
    if (badId) markUnavail(badId);
    ytErrCount += 1;
    const codeTxt = code != null ? ('code ' + code) : 'unavailable';
    addSys('⚠ video unavailable · ' + codeTxt + ' · ' + (badId || '?') + ' — กำลังข้าม/หาคลิปใหม่');
    showBubble('⚠ unavailable · ข้ามต่อ');
    /* clear bad id on rec list so next resolve picks a fresh one */
    const slot = musicRecs.find(x => x.video_id && x.video_id === badId);
    if (slot) slot.video_id = null;
    if (recMode && musicRecs.length){
      const cur = musicRecs[recRollIdx];
      if (cur && (!cur.video_id || cur.video_id === badId)){
        try{
          const r = await fetch(apiUrl('/api/whoisthis/music/resolve-one'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: cur.query || cur.title || '' })
          });
          const d = await r.json();
          if (r.ok && d.ok && d.video_id && !YT_BAD.has(d.video_id)){
            cur.video_id = d.video_id;
            saveRollStateLocal();
            saveRollStateServer();
            renderMusicRecsList();
            playYt(d.video_id, cur.title);
            logMusicPlay(d.video_id, cur.title, cur.query, 'unavail-recover');
            return;
          }
        }catch(e){ addSys('resolve-one: ' + e.message); }
      }
      /* skip forward if recover failed */
      if (ytErrCount < 40){
        await rollNextFromRecs(true);
      } else {
        ytErrCount = 0;
        addSys('unavailable flood — หยุด roll ชั่วคราวชั่วคราว');
      }
      return;
    }
    /* search mode (limit=12): advance to next validated hit before re-search */
    const nxt = nextYtSearchItem(badId);
    if (nxt){
      playYt(nxt.id, nxt.title);
      logMusicPlay(nxt.id, nxt.title || '', ytMeta.query || '', 'search-skip-unavail');
      return;
    }
    /* non-rec mode: re-search current query then next */
    const qq = String($('webQ').value.trim() || ytMeta.query || '').trim();
    if (qq && ytErrCount < 8){
      try{
        const r = await fetch(apiUrl('/api/whoisthis/music/resolve-one'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: qq })
        });
        const d = await r.json();
        if (r.ok && d.ok && d.video_id && !YT_BAD.has(d.video_id)){
          playYt(d.video_id, d.title || qq);
          return;
        }
      }catch(e){ /* soft */ }
    }
    if (mixMode && mixQueue.length){
      mixAdvance(1);
      return;
    }
    playNextFromSkills(true);
  }finally{
    ytErrBusy = false;
  }
}
function logMusicPlay(videoId, title, query, reason){
  fetch(apiUrl('/api/whoisthis/music/log'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ video_id: videoId, title, query, reason: reason || 'auto', mode: playMode })
  }).catch(() => {});
}
async function fetchNextSkill(query, videoId){
  const u = '/api/whoisthis/music/next?query=' + encodeURIComponent(query || '') +
    '&video_id=' + encodeURIComponent(videoId || '');
  const r = await fetch(apiUrl(u));
  const d = await r.json();
  if (!r.ok || !d.ok) throw new Error(d.error || 'next failed');
  return d;
}
async function fetchRandomSkill(videoId){
  const u = '/api/whoisthis/music/random?video_id=' + encodeURIComponent(videoId || '') +
    '&mode=random';
  const r = await fetch(apiUrl(u));
  const d = await r.json();
  if (!r.ok || !d.ok) throw new Error(d.error || 'random failed');
  return d;
}
async function prefetchNextHint(){
  try{
    if (mixMode && mixQueue.length){
      const after = mixQueue[mixIdx + 1] || mixQueue[0];
      if ($('nextHint') && after) $('nextHint').textContent = 'mix → ' + (after.title || after.query);
      return;
    }
    const d = playMode === 'random'
      ? await fetchRandomSkill(ytMeta.id || '')
      : await fetchNextSkill($('webQ').value.trim() || ytMeta.query || '', ytMeta.id || '');
    const n = d.next;
    if (n && $('nextHint')){
      $('nextHint').textContent = (playMode === 'random' ? '🎲 ' : 'next → ') + (n.title || n.query) + ' · ' + (n.reason || '');
    }
  }catch(e){
    if ($('nextHint')) $('nextHint').textContent = 'next: ' + e.message;
  }
}
function applyTrackFromSkills(n, label){
  if (!n) return false;
  if (n.video_id){
    lastNextId = n.video_id;
    if (n.query) ytMeta.query = n.query;
    playYt(n.video_id, n.title || n.query);
    logMusicPlay(n.video_id, n.title || '', n.query || '', n.reason || label);
    addBot(label.toUpperCase() + ' · ' + (n.title || n.query) +
      '\nquery: ' + (n.query || '') +
      '\nreason: ' + (n.reason || ''), 'music-skills · E:\\whoisthis_db');
    showBubble((label === 'random' ? '🎲 ' : '⏭ ') + (n.title || n.query));
    if (speakOn) sayText((label === 'random' ? 'สุ่มเพลง ' : 'เพลงถัดไป ') + (n.title || n.query), 'th');
    if (mixMode && n.video_id){
      /* keep mix queue in sync when external next fires */
      const seen = new Set(mixQueue.map(x => x.video_id).filter(Boolean));
      if (!seen.has(n.video_id)){
        mixQueue.splice(mixIdx + 1, 0, { video_id: n.video_id, title: n.title || n.query, query: n.query || '', score: n.score });
        renderMixQueue();
        saveMixLocal();
      }
    }
    return true;
  }
  if (n.query){
    ytMeta.query = n.query;
    $('webQ').value = n.query;
    /* stay on youtube tab — do not flip wiki/google panels (layout shift on --next) */
    if (webMode !== 'youtube') setTab('youtube');
    $('gResults').style.display = 'none';
    $('wResults').style.display = 'none';
    $('ytResults').style.display = 'flex';
    const keepViewer = $('pageViewer').style.display === 'block';
    if (keepViewer) closeViewer();
    addBot(label.toUpperCase() + ' search · ' + n.query + '\nreason: ' + (n.reason || ''), 'music-skills · E:\\whoisthis_db');
    /* quiet youtube search — no wiki scroll, no google panel */
    quietYtSearch(n.query);
    return true;
  }
  return false;
}
async function quietYtSearch(q){
  const qq = String(q || '').trim();
  if (!qq) return;
  try{
    /* keep full 33 rolling list when in rec mode — only pin/resolve, never wipe */
    const keepRecs = recMode && musicRecs.length;
    const r = await fetch(apiUrl('/api/whoisthis/web?q=' + encodeURIComponent(qq) + '&type=youtube&limit=' + (keepRecs ? 3 : 12)));
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    const items = d.items || [];
    ytMeta.query = qq;
    setYtSearchItems(items);
    if (items[0]){
      if (keepRecs){
        const cur = musicRecs[recRollIdx];
        if (cur && !cur.video_id) cur.video_id = items[0].id;
        renderMusicRecsList();
        markPlaying(items[0].id);
      } else {
        $('ytResults').classList.remove('recs');
        $('ytResults').innerHTML = items.length ? items.map(v =>
          '<div class="vid" data-id="' + esc(v.id) + '" onclick="playYt(\'' + esc(v.id) + '\',\'' + String(v.title||'').replace(/'/g,'&#39;') + '\')"><img src="' + esc(v.thumb) + '" alt="" loading="lazy"><div class="vt">' + esc(v.title) + '</div></div>'
        ).join('') : '<div class="empty">ไม่พบคลิป</div>';
      }
      playYt(items[0].id, items[0].title);
    } else if (!keepRecs){
      $('ytResults').innerHTML = '<div class="empty">ไม่พบคลิป</div>';
    }
    if (autoNext) prefetchNextHint();
  }catch(e){
    addSys('quiet search: ' + e.message);
  }
}

/* ---- music recommendation channel · rolling window (space-light) + memory ---- */
const ROLL_KEY = 'whoRoll33';
const ROLL_WIN = 8; /* only render 8 of 33 — cyclic data, low DOM */
let musicRecs = [];       /* compact catalog: all 33 (tiny: n/title/query/video_id) */
let recRollIdx = 0;       /* absolute 0..32 — persisted */
let recCycle = 0;         /* full laps — persisted */
let recMode = false;
let recResolving = false;
let recSource = 'recs'; /* 'recs' | 'playlist:<id>' */
let ytBlockOverlay = 0;

function rollNorm(i){
  const t = musicRecs.length || 33;
  return ((i % t) + t) % t;
}

function saveRollStateLocal(){
  try{
    const ids = {};
    musicRecs.forEach(v => { if (v.video_id && v.n) ids[v.n] = v.video_id; });
    localStorage.setItem(ROLL_KEY, JSON.stringify({
      idx: recRollIdx, cycle: recCycle, open: recMode, last_n: (musicRecs[recRollIdx] || {}).n || 0,
      ids, at: Date.now(), v: 1
    }));
  }catch(e){ /* quota */ }
}

async function saveRollStateServer(){
  try{
    const ids = {};
    musicRecs.forEach(v => { if (v.video_id && v.n) ids[v.n] = v.video_id; });
    await fetch(apiUrl('/api/whoisthis/music/roll'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idx: recRollIdx, cycle: recCycle, open: recMode,
        last_n: (musicRecs[recRollIdx] || {}).n || 0, ids
      })
    });
  }catch(e){ /* soft */ }
}

function loadRollStateLocal(){
  try{
    const raw = localStorage.getItem(ROLL_KEY);
    return raw ? JSON.parse(raw) : null;
  }catch(e){ return null; }
}
async function restoreRollState(){
  const local = loadRollStateLocal();
  try{
    const r = await fetch(apiUrl('/api/whoisthis/music/roll'));
    const d = await r.json();
    const s = d && d.state;
    if (s && (s.updated_at || s.idx || s.cycle || (s.ids && Object.keys(s.ids).length))){
      /* server wins if newer */
      const localAt = (local && local.at) || 0;
      const serverAt = s.updated_at ? Date.parse(s.updated_at) : 0;
      if (serverAt >= localAt){
        recRollIdx = rollNorm(parseInt(s.idx, 10) || 0);
        recCycle = Math.max(parseInt(s.cycle, 10) || 0, 0);
        if (s.ids) Object.keys(s.ids).forEach(k => {
          const slot = musicRecs.find(x => Number(x.n) === Number(k));
          if (slot && !slot.video_id) slot.video_id = s.ids[k];
          else if (slot) slot.video_id = s.ids[k];
        });
        recMode = !!s.open;
        return s;
      }
    }
  }catch(e){ /* offline → local only */ }
  if (local && local.ids){
    Object.keys(local.ids).forEach(k => {
      const slot = musicRecs.find(x => Number(x.n) === Number(k));
      if (slot) slot.video_id = local.ids[k];
    });
  }
  return local;
}

function rollWindowItems(){
  if (!musicRecs.length) return [];
  const out = [];
  for (let i = 0; i < Math.min(ROLL_WIN, musicRecs.length); i++){
    const abs = rollNorm(recRollIdx + i);
    out.push({ abs, v: musicRecs[abs], rel: i });
  }
  return out;
}

function updateRollHud(){
  const total = musicRecs.length;
  const bar = document.getElementById('rollDots');
  if (bar && total){
    bar.innerHTML = musicRecs.map((v, i) => {
      const cls = i === recRollIdx ? ' class="on"' :
        (((i - recRollIdx) + total) % total < ROLL_WIN ? ' class="nx"' : '');
      return '<i' + cls + ' title="' + esc(v.n + ' ' + v.title) + '" onclick="rollJump(' + i + ')"></i>';
    }).join('');
  }
}

function renderMusicRecsList(){
  const host = $('ytResults');
  if (!host) return;
  if (!musicRecs.length){
    host.innerHTML = '<div class="empty">ไม่พบคลิปในคิว</div>';
    return;
  }
  const win = rollWindowItems();
  const head =
    '<div class="roll-bar">' +
    '<span> rolling window <b>' + win.map(w => w.v.n).join('·') + '</b> /' + musicRecs.length + '</span>' +
    '<span class="roll-nav">' +
    '<button type="button" title="previous window" onclick="rollWindowBy(-1)">‹</button>' +
    '<button type="button" title="more videos · next window" onclick="rollWindowBy(1)">›</button>' +
    '</span>' +
    '<span id="rollDots" class="roll-dots"></span>' +
    '</div>';
    const rows = win.map((w) => {
    const v = w.v;
    const n = v.n;
    const title = String(v.title || '').replace(/'/g, '&#39;');
    const q = String(v.query || '').replace(/'/g, '&#39;');
    const rollCls = w.rel === 0 ? ' playing' : (w.rel <= 2 ? ' roll-next' : '');
    const thumb = v.video_id
      ? 'https://i.ytimg.com/vi/' + esc(v.video_id) + '/hqdefault.jpg'
      : 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg';
    const sc = (v.score != null && isFinite(v.score)) ? Number(v.score).toFixed(2) : '';
    const scBadge = sc
      ? '<span class="recScore" title="content-similar score #' + esc(v.content_rank != null ? v.content_rank : '') + '">' + esc(sc) + '</span>'
      : '';
    return '<div class="vid' + rollCls + (v.video_id && YT_BAD.has(v.video_id) ? ' unavail' : '') + '" data-id="' + esc(v.video_id || ('q' + n)) + '" data-q="' + esc(q) + '" data-i="' + w.abs + '" ' +
      'onclick="playRec(' + n + ')" title="' + esc(q) + '">' +
      '<img src="' + thumb + '" alt="" loading="lazy">' +
      '<div class="vt"><span style="opacity:.55;margin-right:6px">' + n + '/' + musicRecs.length + '</span>' + title + scBadge + '</div>' +
      '<button class="saveMini" type="button" onclick="event.stopPropagation();quickSavePl(' + n + ')" title="save to playlist">💾</button>' +
      '<button class="saveMini" type="button" onclick="event.stopPropagation();openSimilarForRec(' + n + ')" title="content similar score search">📎</button></div>';
  }).join('');
  host.innerHTML = head + rows;
  updateRollHud();
}

/* 📎 — open content-similar cards for one of the 33 (same rankSimilarItems scoring) */
async function openSimilarForRec(n){
  const v = musicRecs.find(x => Number(x.n) === Number(n));
  if (!v) return;
  const q = String(v.query || v.title || '').trim();
  if (!q) return;
  try{
    const r = await fetch(apiUrl('/api/whoisthis/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(TOKEN ? { 'x-web-token': TOKEN } : {}) },
      body: JSON.stringify({ message: 'similar ' + q })
    });
    const d = await r.json().catch(() => ({}));
    const reply = d.response || d.reply || '';
    if (reply) addBot(reply, 'content · similar · rec#' + n);
    if (d.search && d.search.ranked && d.search.items && d.search.items.length){
      renderContentSimilar(d.search);
    }
  }catch(e){
    addSys('similar rec: ' + e.message);
  }
}

function rollWindowBy(step){
  if (!musicRecs.length) return;
  const s = Number(step) >= 0 ? 1 : -1;
  const absStep = Math.abs(Number(step) || 1) === 1 ? s : s;
  const before = recRollIdx;
  recRollIdx = rollNorm(recRollIdx + absStep);
  if (absStep > 0 && recRollIdx <= before && before !== 0) recCycle++;
  if (absStep < 0 && recRollIdx >= before && before !== 0 && recCycle > 0) recCycle--;
  if (absStep > 0 && recRollIdx === 0 && before === musicRecs.length - 1) recCycle++;
  recMode = true;
  renderMusicRecsList();
  saveRollStateLocal();
  saveRollStateServer();
  const v = musicRecs[recRollIdx];
  if (v) $('nextHint').textContent = 'roll → ' + v.n + '/' + musicRecs.length + ' ' + v.title;
}

function rollJump(absIdx){
  if (!musicRecs.length) return;
  recRollIdx = rollNorm(parseInt(absIdx, 10) || 0);
  recMode = true;
  renderMusicRecsList();
  saveRollStateLocal();
  saveRollStateServer();
  const v = musicRecs[recRollIdx];
  if (v) $('nextHint').textContent = 'roll → ' + v.n + '/' + musicRecs.length + ' ' + v.title;
}

function exitRecMode(){
  recMode = false;
  recSource = 'recs';
  const el = $('ytResults');
  if (el) el.classList.remove('recs');
  saveRollStateLocal();
  saveRollStateServer();
}

function rollRec(delta){
  if (!musicRecs.length) return null;
  const step = Number(delta) || 1;
  const before = recRollIdx;
  recRollIdx = rollNorm(recRollIdx + step);
  if (step > 0 && recRollIdx <= before) recCycle++;
  if (step < 0 && recRollIdx >= before && recCycle > 0) recCycle--;
  saveRollStateLocal();
  saveRollStateServer();
  return musicRecs[recRollIdx];
}

function playRec(n){
  const idx = musicRecs.findIndex(x => Number(x.n) === Number(n));
  if (idx < 0) return;
  recRollIdx = idx;
  const v = musicRecs[idx];
  recMode = true;
  if ($('ytResults')) $('ytResults').classList.add('recs');
  if (v.video_id){
    playYt(v.video_id, v.title);
    logMusicPlay(v.video_id, v.title, v.query, 'recommend');
    renderMusicRecsList();
    markPlaying(v.video_id);
    saveRollStateLocal();
    saveRollStateServer();
    return;
  }
  resolveRecVideo(v);
}

async function resolveRecVideo(v){
  if (!v || recResolving) return;
  recResolving = true;
  try{
    const qq = String(v.query || v.title || '').trim();
    $('webQ').value = qq;
    ytMeta.query = qq;
    /* prefer server resolve-one (oEmbed-validated) — avoids dead embeds */
    let resolvedId = '';
    let resolvedTitle = '';
    try{
      const rr = await fetch(apiUrl('/api/whoisthis/music/resolve-one'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: qq })
      });
      const dd = await rr.json();
      if (rr.ok && dd.ok && dd.video_id && !YT_BAD.has(dd.video_id)){
        resolvedId = dd.video_id;
        resolvedTitle = dd.title || v.title;
      }
    }catch(e){ /* fall through to scrape */ }
    if (!resolvedId){
      const r = await fetch(apiUrl('/api/whoisthis/web?q=' + encodeURIComponent(qq) + '&type=youtube&limit=5'));
      const d = await r.json();
      const items = (d.items || []).filter(it => it.id && !YT_BAD.has(it.id));
      if (!items.length){
        addSys('resolve rec failed: ' + qq);
        return;
      }
      resolvedId = items[0].id;
      resolvedTitle = items[0].title || v.title;
    }
    v.video_id = resolvedId;
    if (v.n) {
      const slot = musicRecs.find(x => x.n === v.n);
      if (slot) slot.video_id = resolvedId;
    }
    playYt(resolvedId, resolvedTitle);
    logMusicPlay(resolvedId, resolvedTitle, qq, 'recommend-resolve');
    if (recMode){
      renderMusicRecsList();
      markPlaying(resolvedId);
      saveRollStateLocal();
      saveRollStateServer();
    } else {
      $('ytResults').style.display = 'flex';
      $('ytResults').innerHTML = itemsFallbackRows(qq, resolvedId, resolvedTitle);
    }
  }catch(e){
    addSys('resolve rec: ' + e.message);
  }finally{
    recResolving = false;
  }
}
function itemsFallbackRows(qq, id, title){
  return '<div class="vid" data-id="' + esc(id) + '" onclick="playYt(\'' + esc(id) + '\',\'' + String(title||qq).replace(/'/g,'&#39;') + '\')">' +
    '<img src="https://i.ytimg.com/vi/' + esc(id) + '/hqdefault.jpg" alt="" loading="lazy">' +
    '<div class="vt">' + esc(title || qq) + '</div></div>';
}

/* rolling auto-next: cycle all 33 forever — advance window with data */
async function rollNextFromRecs(force){
  if (!recMode || !musicRecs.length) return false;
  if (!force && !autoNext) return false;
  const nxt = rollRec(1);
  if (!nxt) return false;
  const total = musicRecs.length || 33;
    const isPl = recSource && recSource.indexOf('playlist:') === 0;
    addSys('rolling → ' + nxt.n + '/' + total + (isPl ? ' · pl' : '') + ' · lap ' + (recCycle + 1) + ' · ' + nxt.title);
  playRec(nxt.n);
  if ($('nextHint')){
    const afterIdx = rollNorm(recRollIdx + 1);
    const after = musicRecs[afterIdx];
    $('nextHint').textContent = 'roll → ' + (after ? after.n + '/' + musicRecs.length + ' ' + after.title : '');
  }
  return true;
}
async function playNextFromSkills(force){
  if (nextBusy) return;
  if (!force && !autoNext) return;
  /* mix queue has priority — YouTube-style continuous mix */
  if (mixMode && mixQueue.length){
    nextBusy = true;
    try{ await mixAdvance(1); }
    finally{ nextBusy = false; }
    return;
  }
  /* rolling queue (playlist) has priority when queue panel is active */
  if (recMode && musicRecs.length){
    nextBusy = true;
    try{ await rollNextFromRecs(true); }
    finally{ nextBusy = false; }
    return;
  }
  if (!force && playMode === 'random'){
    return playRandomFromSkills(false);
  }
  nextBusy = true;
  try{
    const fromQ = $('webQ').value.trim() || ytMeta.query || '';
    const d = await fetchNextSkill(fromQ, ytMeta.id || '');
    const n = d.next;
    if (!n){
      addSys('music skills: no next track');
      return;
    }
    if (!force && n.video_id && n.video_id === lastNextId && n.query === fromQ) return;
    applyTrackFromSkills(n, 'next');
  }catch(e){
    addSys('auto next error: ' + e.message);
    if ($('nextHint')) $('nextHint').textContent = 'err: ' + e.message;
  }finally{
    nextBusy = false;
  }
}
async function playRandomFromSkills(force){
  if (nextBusy) return;
  if (!force && !autoNext) return;
  nextBusy = true;
  try{
    const d = await fetchRandomSkill(ytMeta.id || '');
    const n = d.next;
    if (!n){
      addSys('music skills: empty for random');
      return;
    }
    if (!force && n.video_id && n.video_id === lastNextId && n.video_id){
      const d2 = await fetchRandomSkill(n.video_id);
      applyTrackFromSkills(d2.next || n, 'random');
      return;
    }
    applyTrackFromSkills(n, 'random');
  }catch(e){
    addSys('random error: ' + e.message);
    if ($('nextHint')) $('nextHint').textContent = 'err: ' + e.message;
  }finally{
    nextBusy = false;
  }
}
function onTrackEnded(){
  const now = Date.now();
  if (now - lastEndedAt < 1500) return;
  lastEndedAt = now;
  if (!autoNext && !mixMode) return;
  /* YouTube-style mix first — continuous related queue */
  if (mixMode && mixQueue.length){
    mixAdvance(1);
    return;
  }
  /* rolling queue first — beat YouTube end screen */
  if (recMode && musicRecs.length){
    rollNextFromRecs(true);
    return;
  }
  if (playMode === 'random') playRandomFromSkills(false);
  else playNextFromSkills(false);
}
function ytListen(){
  const frame = $('ytPlayer');
  try{
    frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'whoisthis' }), '*');
  }catch(e){}
}
function loadYtApi(){
  if (window.YT && window.YT.Player){ ytApiReady = true; return; }
  if (document.getElementById('ytIframeApi')) return;
  const s = document.createElement('script');
  s.id = 'ytIframeApi';
  s.src = 'https://www.youtube.com/iframe_api';
  s.async = true;
  s.onerror = () => { console.warn('YT iframe API failed to load'); ytApiReady = false; };
  document.head.appendChild(s);
  /* fallback timeout */
  setTimeout(() => { if (!window.YT) { console.warn('YT iframe API timeout'); ytApiReady = false; } }, 10000);
}
window.onYouTubeIframeAPIReady = function(){
  ytApiReady = true;
  try{
    if (!ytPlayerObj && ytMeta.id) wrapYtToApi();
  }catch(e){ console.warn('YT API ready error:', e); }
};
/* Expose for debugging */
window.__ytDebug = { getPlayer: () => ytPlayerObj, getMeta: () => ytMeta, ready: () => ytApiReady };
function wrapYtToApi(){
  if (!ytApiReady || ytPlayerObj || !ytMeta.id || ytMode !== 'api') return;
  try{
    ytPlayerObj = new YT.Player('ytPlayer', {
      height: '100%',
      width: '100%',
      videoId: ytMeta.id,
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, enablejsapi: 1, origin: location.origin },
      events: {
        onReady: (e) => {
          ytSwitchBusy = false;
          try{
            /* the widget can come up empty (it is handed an id it may refuse);
               make sure the track that was asked for is the one loaded */
            const want = ytMeta.id;
            let cur = null;
            try{ cur = e.target.getVideoData && e.target.getVideoData().video_id; }catch(x){}
            if (want && cur !== want) e.target.loadVideoById({ videoId: want, startSeconds: 0 });
            else e.target.playVideo();
          }catch(err){}
          slApplyAll();
          slRefreshYtBar();
          slYtPrefetched = false;
          slSyncFromYt(false);
          ytListen();
        },
        onStateChange: (ev) => {
          if (ev.data === 3 || ev.data === 1) ytSwitchBusy = false;
          if (ev.data === 0 || ev.data === YT.PlayerState.ENDED) onTrackEnded();
          if (ev.data === 1 || ev.data === YT.PlayerState.PLAYING) ytLastAdvance = Date.now();
          updateAutoBadge();
          slRefreshYtBar();
        },
        /* 1 = autoplay blocked · 2=bad param 5=HTML5 100=missing 101/150=embed disabled */
        onError: (ev) => { handleYtUnavailable(ev && ev.data); }
      }
    });
  }catch(e){ ytPlayerObj = null; ytMode = 'embed'; console.warn('YT Player init failed:', e); }
}
window.addEventListener('message', (e) => {
  let d = e.data;
  if (typeof d === 'string'){
    try{ d = JSON.parse(d); }catch(err){ return; }
  }
  if (!d || typeof d !== 'object') return;
  if (d.event === 'onError' || d.event === 'error') handleYtUnavailable(d.info != null ? d.info : d.data);
  if (d.event === 'onStateChange'){
    const st = (typeof d.info === 'number') ? d.info : (d.info && (d.info.playerState != null ? d.info.playerState : d.info.state));
    if (st === 1) slYtPlaying = true;
    else if (st === 2 || st === 0 || st === 5) slYtPlaying = false;
  }
  if (d.event === 'onStateChange' && (d.info === 0 || d.info === 'ended')) onTrackEnded();
  if (d.event === 'onEnded' || d.event === 'ended') onTrackEnded();
  if (d.event === 'infoDelivery' && d.info && typeof d.info === 'object'){
    const info = d.info;
    if (info.playerState === 0) onTrackEnded();
    if (typeof info.currentTime === 'number'){
      if (info.currentTime + 0.05 < ytLastTime && ytLastTime > 1) ytLastAdvance = Date.now();
      ytLastTime = info.currentTime;
      if (info.duration && info.currentTime >= info.duration - 0.35) onTrackEnded();
    }
    /* Same reason as the mute branch below: an idle embed reports a volume too, and
     adopting it silently unmuted the bot while YouTube was doing nothing. */
    if (typeof info.volume === 'number' && ytMeta.id){
      const yv = Math.max(0, Math.min(150, Math.round(info.volume)));
      if (Math.abs(yv - Number(slState.vol)) > 1){
        slState.vol = yv;
        slState.mute = false;
        slSyncHud();
      }
    }
    /* Only trust YouTube's mute while a clip is actually loaded.
     *
     * A fresh embed reports muted:false/true for a player that has nothing loaded, and
     * that was being written straight into slState.mute — so the panel muted the *bot*
     * on its own moments after any change. Bot volume then read 0 regardless of the
     * knob. With no clip there is nothing to synchronise from, so there is nothing to
     * apply either. */
    if (typeof info.muted === 'boolean' && ytMeta.id){
      if (info.muted !== !!slState.mute){
        slState.mute = info.muted;
        slSyncHud();
      }
    }
    if (typeof info.playbackRate === 'number'){
      const yr = Math.round(info.playbackRate * 100);
      if (yr && Math.abs(yr - Number(slState.rate)) > 1){
        slState.rate = yr;
        slSyncHud();
      }
    }
    if (slOpen) slRefreshYtBar();
  }
});
/* poll end even if YT events are blocked */
setInterval(() => {
  if (!ytMeta.id) return;
  try{
    if (ytPlayerObj && ytPlayerObj.getDuration && ytPlayerObj.getCurrentTime){
      const t = ytPlayerObj.getCurrentTime();
      const d = ytPlayerObj.getDuration();
      const st = ytPlayerObj.getPlayerState();
      if (st === 0) onTrackEnded();
      else if (d > 0 && t >= d - 0.35) onTrackEnded();
      ytLastTime = t;
      return;
    }
  }catch(e){}
  try{
    const f = $('ytPlayer');
    f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*');
    f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*');
  }catch(e){}
  try{
    if (ytPlayerObj && ytPlayerObj.getVideoData && Date.now() - bgSyncAt > 5000){
      bgSyncAt = Date.now();
      const vd = ytPlayerObj.getVideoData();
      if (vd && vd.video_id && ytMeta.id && vd.video_id !== ytMeta.id){
        ytMeta.id = vd.video_id;
        if (vd.title) ytMeta.title = vd.title;
        markPlaying(vd.video_id);
        refreshBgTools();
        addSys('player switched inside frame → ' + (vd.title || vd.video_id));
        showBubble('▶ ' + String(vd.title || vd.video_id).slice(0, 50));
        try{
          if ('mediaSession' in navigator){
            navigator.mediaSession.metadata = new MediaMetadata({ title: vd.title || vd.video_id, artist: 'WhoisThis', album: 'dark lock' });
          }
        }catch(e){}
      }
    }
  }catch(e){}
  ytListen();
}, 1000);
/* keep audio alive when tab hidden / screen locks */
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ytMeta.id && bgMode){
    $('ytBgBadge').style.display = 'block';
    try{
      if (ytPlayerObj && ytPlayerObj.playVideo) ytPlayerObj.playVideo();
      else $('ytPlayer').contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
    }catch(e){}
  } else if (!document.hidden){
    $('ytBgBadge').style.display = 'none';
    ytListen();
    if (autoNext) prefetchNextHint();
  }
});
window.addEventListener('pagehide', (e) => {
  if (ytMeta.id){ e.preventDefault(); e.returnValue = ''; }
});
/* ---- result thumbnails for wiki / google panels ----
   The API returns title/url/snippet only (YouTube alone has thumb), so derive
   a small image: Wikipedia PageImages with origin=* (CORS), favicon fallback. */
function resultFavicon(u){
  try { return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(new URL(u).hostname) + '&sz=128'; }
  catch(e){ return ''; }
}
function wikiPageApi(u){
  try {
    const x = new URL(u);
    if(!/wikipedia\.org$/i.test(x.hostname)) return '';
    const title = decodeURIComponent(x.pathname.split('/wiki/')[1] || '').replace(/_/g,' ');
    if(!title) return '';
    return 'https://' + x.hostname + '/w/api.php?action=query&format=json&origin=*' +
      '&prop=pageimages&pithumbsize=180&redirects=1&titles=' + encodeURIComponent(title);
  } catch(e){ return ''; }
}
function thumbHTML(item){
  const u = esc(item.url || '');
  return '<img class="resThumb" data-url="' + u + '" src="' + esc(resultFavicon(item.url || '')) +
         '" alt="" loading="lazy" onerror="this.style.display=\'none\'">';
}
async function paintResultThumbs(host, type){
  const imgs = Array.from(host.querySelectorAll('img.resThumb'));
  await Promise.all(imgs.map(async img => {
    if(type === 'wiki'){
      const api = wikiPageApi(img.dataset.url || '');
      if(api){
        try {
          const r = await fetch(api, {cache:'force-cache'});
          const j = await r.json();
          const pages = (j.query && j.query.pages) || {};
          const page = Object.keys(pages).length ? pages[Object.keys(pages)[0]] : null;
          if(page && page.thumbnail && page.thumbnail.source){
            img.src = page.thumbnail.source;
            return;
          }
        } catch(e){}
      }
    }
    const icon = resultFavicon(img.dataset.url || '');
    if(icon) img.src = icon;
  }));
}

function doWebSearch(){
  const q = $('webQ').value.trim();
  if (!q) return;
  /* manual search leaves rolling 33-queue */
  exitRecMode();
  $('webHint').textContent = 'กำลังค้น ' + q + ' …';
  saveSearchLog(q, webMode);
  fetch(apiUrl('/api/whoisthis/web?q=' + encodeURIComponent(q) + '&type=' + webMode + '&limit=12'))
    .then(r => r.json().then(d => ({ r, d })))
    .then(({ r, d }) => {
      if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
      const items = d.items || [];
      if (webMode === 'youtube'){
        setYtSearchItems(items);
        $('gResults').style.display = 'none';
        $('wResults').style.display = 'none';
        $('ytResults').classList.remove('recs');
        $('ytResults').style.display = 'flex';
        $('ytResults').innerHTML = items.length ? items.map(v =>
          '<div class="vid" data-id="' + esc(v.id) + '" onclick="playYt(\'' + esc(v.id) + '\',\'' + String(v.title||'').replace(/'/g,'&#39;') + '\')"><img src="' + esc(v.thumb) + '" alt="" loading="lazy"><div class="vt">' + esc(v.title) + '</div></div>'
        ).join('') : '<div class="empty">ไม่พบคลิป</div>';
        ytMeta.query = q;
        const first = items.find(v => v.id && !YT_BAD.has(String(v.id))) || items[0];
        if (first) playYt(first.id, first.title);
        if (autoNext) prefetchNextHint();
        sayText('พบ ' + items.length + ' คลิป หัวข้อ ' + q, 'th');
        addBot('📺 YouTube · "' + q + '" → ' + items.length + ' คลิป\n' +
          items.slice(0,5).map((v,i) => (i+1) + '. ' + v.title).join('\n'), 'web · youtube');
      } else if (webMode === 'wiki'){
        $('wResults').style.display = 'flex';
        $('ytPlayerWrap').classList.remove('on');
        $('gResults').style.display = 'none';
        $('ytResults').style.display = 'none';
        $('wResults').innerHTML = items.length ? items.map(h =>
          '<div class="hit resHit">' + thumbHTML(h) + '<div class="resBody">' +
          '<a href="#" onclick="event.preventDefault();openViewer(\'' + esc(h.url) + '\')">' + esc(h.title) + '</a>' +
          (h.snippet ? '<div class="sn">' + esc(h.snippet) + '</div>' : '') + '</div></div>'
        ).join('') : '<div class="empty">ไม่พบใน Wikipedia</div>';
        paintResultThumbs($('wResults'), 'wiki');
        $('wResults').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        sayText('พบ ' + items.length + ' บทความวิกิ', 'th');
        addBot('📚 Wiki · "' + q + '" → ' + items.length + ' บทความ\n' +
          items.slice(0,5).map((h,i) => (i+1) + '. ' + h.title).join('\n'), 'web · wiki');
      } else {
        $('gResults').style.display = 'flex';
        $('ytPlayerWrap').classList.remove('on');
        $('gResults').innerHTML = items.length ? items.map(h =>
          '<div class="hit resHit">' + thumbHTML(h) + '<div class="resBody">' +
          '<a href="#" onclick="event.preventDefault();openViewer(\'' + esc(h.url) + '\')">' + esc(h.title) + '</a>' +
          (h.snippet ? '<div class="sn">' + esc(h.snippet) + '</div>' : '') + '</div></div>'
        ).join('') : '<div class="empty">ไม่พบผลลัพธ์</div>';
        paintResultThumbs($('gResults'), 'google');
        sayText('พบ ' + items.length + ' ผลลัพธ์จากกูเกิล', 'th');
        addBot('🔎 Google · "' + q + '" → ' + items.length + ' ผล\n' +
          items.slice(0,5).map((h,i) => (i+1) + '. ' + h.title).join('\n'), 'web · google');
      }
      $('webHint').textContent = 'อ่านข้อมูลแล้ว · ' + items.length + ' รายการ · เปิดในหน้านี้';
    })
    .catch(e => {
      $('webHint').textContent = 'ค้นไม่สำเร็จ: ' + e.message;
      addSys('web error: ' + e.message);
    });
}
$('webQ').addEventListener('keydown', e => { if (e.key === 'Enter') doWebSearch(); });

/* content cards for similar-ranked search (server: rankSimilarItems) */
function renderContentSimilar(s){
  exitRecMode();
  const items = (s && s.items) || [];
  const q = String((s && s.q) || $('webQ').value || '').trim();
  const type = (s && s.type) || 'youtube';
  $('webQ').value = q;
  if (type === 'youtube'){
    setTab('youtube');
    setYtSearchItems(items.filter(v => v.id));
    $('ytResults').classList.remove('recs');
    $('ytResults').style.display = 'flex';
    $('gResults').style.display = 'none';
    $('wResults').style.display = 'none';
    $('ytResults').innerHTML = items.length ? items.map(v => {
      const id = esc(v.id || '');
      const title = String(v.title||'').replace(/'/g,'&#39;');
      const sc = v.score != null ? Number(v.score).toFixed(2) : '';
      return '<div class="ccard" data-id="' + esc(v.id||'') + '" onclick="playYt(\'' + id + '\',\'' + title + '\')">' +
        '<div class="cr">#' + esc(v.rank != null ? v.rank : '') + (sc ? '<div>' + esc(sc) + '</div>' : '') + '</div>' +
        '<div style="flex:1;min-width:0"><div class="ct">' + esc(v.title) + '</div>' +
        (v.snippet ? '<div class="cs">' + esc(v.snippet) + '</div>' : '') + '</div></div>';
    }).join('') : '<div class="empty">ไม่พบคลิปใกล้เคียง</div>';
    ytMeta.query = q;
    const first = items.find(v => v.id && !YT_BAD.has(String(v.id)));
    if (first) playYt(first.id, first.title);
  } else {
    setTab(type === 'wiki' ? 'wiki' : 'google');
    const host = type === 'wiki' ? $('wResults') : $('gResults');
    host.style.display = 'flex';
    $('ytResults').style.display = 'none';
    $('gResults').style.display = type === 'wiki' ? 'none' : 'flex';
    $('wResults').style.display = type === 'wiki' ? 'flex' : 'none';
    host.innerHTML = items.length ? items.map(v =>
      '<div class="ccard" onclick="openViewer(\'' + esc(v.url||'') + '\')">' +
      '<div class="cr">#' + esc(v.rank != null ? v.rank : '') + (v.score != null ? '<div>' + esc(Number(v.score).toFixed(2)) + '</div>' : '') + '</div>' +
      '<div style="flex:1;min-width:0"><div class="ct">' + esc(v.title) + '</div>' +
      (v.snippet ? '<div class="cs">' + esc(v.snippet) + '</div>' : '') + '</div></div>'
    ).join('') : '<div class="empty">ไม่พบผลใกล้เคียง</div>';
  }
  if (autoNext) prefetchNextHint();
  $('webHint').textContent = 'content similar · ' + items.length + ' รายการ · ใกล้เคียง + ตัดซ้ำ';
  sayText('พบ ' + items.length + ' ผลใกล้เคียง หัวข้อ ' + q, 'th');
  addBot('📦 content similar · "' + q + '" → ' + items.length + ' รายการ\n' +
    items.slice(0,6).map(v => (v.rank||'') + '. [' + (v.score != null ? Number(v.score).toFixed(2) : '—') + '] ' + v.title).join('\n'),
    'content · similar');
}

/* ---- global search (Ctrl+K) + localStorage key ---- */
const SEARCH_KEY = 'whoSearchLog';
function getSearchLog(){
  try{ return JSON.parse(localStorage.getItem(SEARCH_KEY) || '[]'); }catch(e){ return []; }
}
function saveSearchLog(q, mode){
  if (!q) return;
  const list = getSearchLog().filter(x => x.q !== q);
  list.unshift({ q: String(q).slice(0,120), mode: mode || webMode, at: new Date().toISOString() });
  localStorage.setItem(SEARCH_KEY, JSON.stringify(list.slice(0, 80)));
}
function clearSearchLog(){
  localStorage.removeItem(SEARCH_KEY);
  $('gsList').innerHTML = '<div class="empty">ล้าง history แล้ว</div>';
  $('gsCount').textContent = '';
}
function collectSearchDocs(){
  const docs = [];
  history.forEach((h, i) => docs.push({ tag: h.role === 'user' ? 'chat' : 'bot', text: h.text || '', i }));
  getSkills().forEach(s => docs.push({ tag: 'skill', text: s.name + '\n' + (s.code || '') }));
  getSearchLog().forEach(s => docs.push({ tag: 'hist', text: s.q + ' (' + s.mode + ')' }));
  document.querySelectorAll('#feed .bub').forEach(b => docs.push({ tag: 'feed', text: b.textContent || '' }));
  return docs;
}
function openGlobalSearch(){
  $('globalSearch').classList.add('open');
  $('gsInput').value = '';
  $('gsInput').focus();
  renderGsResults('');
}
function closeGlobalSearch(){ $('globalSearch').classList.remove('open'); }
function renderGsResults(q){
  const list = $('gsList');
  const query = String(q || '').trim().toLowerCase();
  if (!query){
    const hist = getSearchLog();
    list.innerHTML = hist.length
      ? hist.slice(0, 20).map(h =>
          '<div class="gsItem" onclick="applyGs(\'' + esc(h.q).replace(/'/g,'') + '\',\'' + h.mode + '\')"><span class="tag">' + esc(h.mode) + '</span><span class="txt">' + esc(h.q) + '</span></div>'
        ).join('')
      : '<div class="empty">ยังไม่มี history — พิมพ์เพื่อค้น</div>';
    $('gsCount').textContent = hist.length ? hist.length + ' history' : '';
    return;
  }
  const hits = collectSearchDocs().filter(d => (d.text || '').toLowerCase().includes(query)).slice(0, 40);
  list.innerHTML = hits.length
    ? hits.map((h, i) =>
        '<div class="gsItem' + (i === 0 ? ' sel' : '') + '" data-i="' + i + '"><span class="tag">' + esc(h.tag) + '</span><span class="txt">' + esc(String(h.text).slice(0, 240)) + '</span></div>'
      ).join('')
    : '<div class="empty">ไม่พบ "' + esc(q) + '"</div>';
  $('gsCount').textContent = hits.length + ' hits';
  list.querySelectorAll('.gsItem').forEach(el => {
    el.onclick = () => applyGs($('gsInput').value.trim() || q, webMode);
  });
}
function applyGs(q, mode){
  if (!q) return;
  saveSearchLog(q, mode);
  closeGlobalSearch();
  $('webQ').value = q;
  if (mode) setTab(mode);
  doWebSearch();
}
$('gsInput').addEventListener('input', e => renderGsResults(e.target.value));
$('gsInput').addEventListener('keydown', e => {
  if (e.key === 'Escape'){ closeGlobalSearch(); return; }
  if (e.key === 'Enter'){ applyGs(e.target.value.trim(), webMode); return; }
  const items = $('gsList').querySelectorAll('.gsItem');
  if (!items.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
    e.preventDefault();
    let idx = [...items].findIndex(x => x.classList.contains('sel'));
    items.forEach(x => x.classList.remove('sel'));
    idx = e.key === 'ArrowDown' ? Math.min(idx + 1, items.length - 1) : Math.max(idx - 1, 0);
    items[idx].classList.add('sel');
    items[idx].scrollIntoView({ block: 'nearest' });
  }
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')){
    e.preventDefault();
    if ($('globalSearch').classList.contains('open')) closeGlobalSearch();
    else openGlobalSearch();
  } else if (e.key === 'Escape' && $('globalSearch').classList.contains('open')){
    closeGlobalSearch();
  }
});
$('globalSearch').addEventListener('click', e => { if (e.target === $('globalSearch')) closeGlobalSearch(); });

/* ---- chat UI ---- */
function toggleChatFeed(){
  const box = $('chatBox');
  if(!box) return;
  box.classList.toggle('expanded');
  const on = box.classList.contains('expanded');
  const t = $('chatToggle');
  if(t) t.textContent = on ? '☰ ปิดแชท' : '☰ แชท';
  /* 2026-11-20: opening the popup clears the unread pulse. */
  if(on) box.classList.remove('unread');
  if(on) feed.scrollTop = feed.scrollHeight;
}
/* 2026-11-20: a bot reply used to force 'expanded', which dropped the feed
   over the MV player. The chat is a floating popup now: flag unread only and
   let the user choose when to lift it. */
function ensureChatOpen(){
  const box = $('chatBox');
  if(!box || box.classList.contains('expanded')) return;
  box.classList.add('unread');
}
function add(cls, text, who){
  if (cls !== 'sys') ensureChatOpen();
  if (feed.querySelector('.bub.sys') && history.length === 0 && cls !== 'sys') feed.innerHTML = '';
  const d = document.createElement('div');
  d.className = 'bub ' + cls;
  if (who){
    const w = document.createElement('span');
    w.className = 'who'; w.textContent = who;
    d.appendChild(w);
  }
  d.appendChild(document.createTextNode(text == null ? '' : String(text)));
  feed.appendChild(d);
  feed.scrollTop = feed.scrollHeight;
  return d;
}
function addBot(text, who){ return add('bot', text, who || 'whoisthis · soft'); }
function addSys(text){ return add('sys', text); }

function detectMood(text){
  const t = String(text||'').toLowerCase();
  if (/(เศร้า|เสียใจ|fail|sorry|โกรธ|angry)/.test(t)) return 'sad';
  if (/(ขอบคุณ|thanks|ดีมาก|love|happy|เก่ง|great)/.test(t)) return 'happy';
  if (/(ว้าว|wow|เย้|yay|สุดยอด|amazing)/.test(t)) return 'excited';
  if (/(สวัสดี|hello|^hi\b|hey|ฮัลโหล)/.test(t)) return 'wave';
  if (/(คิด|think|why|how|help|debug|code)/.test(t)) return 'think';
  return 'talk';
}
function setBusy(v){
  busy = v; sendBtn.disabled = v; input.disabled = v;
  if (v) walker.classList.add('talking');
  else walker.classList.remove('talking');
}

async function send(){
  const text = input.value.trim();
  if (!text || busy) return;
  setBusy(true);
  add('user', text, 'you');
  history.push({ role:'user', text });
  input.value = '';
  /* local slash-style commands — never touch page layout incorrectly */
  const localCmd = await handleLocalCommands(text);
  if (localCmd){
    history.push({ role:'assistant', text: localCmd.reply });
    logLocalToServer(text, localCmd.reply, 'local-cmd');
    setBusy(false);
    input.focus();
    return;
  }
  const skillOut = runSkills(text);
  if (skillOut){
    addBot(skillOut, 'skill · local');
    history.push({ role:'assistant', text: skillOut });
    logLocalToServer(text, skillOut, 'skill');
    setPoseMood(detectMood(skillOut));
    sayText(skillOut);
    setBusy(false);
    sparkBurst();
    input.focus();
    return;
  }
  const typing = document.createElement('div');
  typing.className = 'typing';
  typing.textContent = 'WhoisThis กำลังคิด~ …';
  feed.appendChild(typing);
  feed.scrollTop = feed.scrollHeight;
  try{
    const r = await fetch(apiUrl('/api/whoisthis/chat'), {
      method:'POST',
      headers:{ 'Content-Type':'application/json', ...(TOKEN ? { 'x-web-token': TOKEN } : {}) },
      body: JSON.stringify({ message: text })
    });
    const d = await r.json().catch(() => ({}));
    typing.remove();
    if (r.status === 401){ addSys('token required'); setBusy(false); return; }
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    const reply = d.response || d.reply || '(empty)';
    const src = d.source || 'local';
    addBot(reply, 'whoisthis · ' + src + ' · free');
    history.push({ role:'assistant', text: reply });
    setPoseMood(detectMood(reply) || detectMood(text) || 'talk');
    sayText(reply);
    sparkBurst();
    statusEl.textContent = '● ' + src;
    /* memory review → restore latest chat page (backup E:\) */
    if (d.restore_history || d.cmd === 'memory-review'){
      restoreHistoryRows(d.history);
      if (d.memory && d.memory.length) addSys('memory keys · ' + d.memory.length + ' · backup E:\\whoisthis_db\\memory_backup');
      if (d.open && String(d.open) === '/whoisthis' && location.pathname !== '/whoisthis') location.href = '/whoisthis';
      statusEl.textContent = '● memory-review';
    }
    /* auto follow web intent from server search payload */
    if (d.search && d.search.ranked && d.search.items && d.search.items.length){
      renderContentSimilar(d.search);
    } else if (d.search && d.search.items && d.search.items.length){
      $('webQ').value = d.search.q || text;
      if (d.search.type === 'youtube') setTab('youtube');
      else if (d.search.type === 'wiki') setTab('wiki');
      else setTab('google');
      doWebSearch();
    } else {
      const m = text.match(/(?:หา|ค้น|search|youtube|youtu\.be|คลิป|วิดีโอ)\s*(.+)$/i);
      if (m && m[1] && m[1].length > 1 && !/https?:\/\//.test(text)){
        $('webQ').value = m[1].trim();
        if (/youtube|youtu\.be|คลิป|วิดีโอ/i.test(text)) setTab('youtube');
        doWebSearch();
      }
    }
  }catch(e){
    typing.remove();
    addSys(e.message);
    sayText('อืมมม มีข้อผิดพลาดนิดหน่อย', 'th');
    statusEl.textContent = '● error';
  }finally{
    setBusy(false);
    input.focus();
  }
}
function setPoseMood(m){
  if (m === 'happy' || m === 'excited') walkerHop();
  else if (m === 'wave') showBubble('โบกมือ~ Hi!');
  else if (m === 'sad') showBubble('อื้อๆ…');
}

async function handleLocalCommands(raw){
  const t = String(raw || '').trim();
  if (!t || !/^(--|\/)(next|prev|random|auto|mode|fly|land|morph|transform|voice|bot|walk|hop|help|form|say|sound|vol|eq)\b/i.test(t)) return null;
  const parts = t.replace(/^(--|\/)/, '').split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const arg = (parts[1] || '').toLowerCase();
  let reply = '';

  if (cmd === 'form'){
    const ok = arg ? setFormByName(arg) : (transformBot(), true);
    reply = ok ? ('form → ' + FORM_LABELS[botForm] + ' (' + BOT_FORMS.length + ' forms)') : ('unknown form: ' + arg + ' · ลอง robot|cat|ghost|cyber|star|slime|ninja|banana|dino|wizard|pirate|angel|demon|melon|astro|witch|cow|panda');
  } else if (cmd === 'say'){
    const phrase = parts.slice(1).join(' ') || 'สวัสดีจ้า';
    sayText(phrase, 'th');
    reply = 'say → ' + phrase.slice(0, 60);
  } else if (cmd === 'next'){
    await playNextFromSkills(true);
    reply = '⏭ next · mode=' + playMode + ' · db=E:\\whoisthis_db';
  } else if (cmd === 'random'){
    playMode = 'random';
    localStorage.setItem('whoPlayMode', 'random');
    updateAutoBadge();
    await playRandomFromSkills(true);
    reply = '🎲 random play ON · from music skills';
  } else if (cmd === 'auto'){
    if (arg === 'off' || arg === '0' || arg === 'on' || arg === '1'){
      const want = arg === 'on' || arg === '1';
      if (autoNext !== want){ autoNext = want; localStorage.setItem('whoAutoNext', autoNext ? '1' : '0'); updateAutoBadge(); }
      reply = 'auto=' + (autoNext ? 'ON' : 'OFF');
    } else {
      toggleAuto();
      reply = 'auto → ' + (autoNext ? 'ON' : 'OFF');
    }
  } else if (cmd === 'mode'){
    playMode = arg === 'random' ? 'random' : arg === 'next' ? 'next' : (playMode === 'random' ? 'next' : 'random');
    localStorage.setItem('whoPlayMode', playMode);
    updateAutoBadge();
    reply = 'mode → ' + playMode.toUpperCase();
  } else if (cmd === 'fly' || cmd === 'land'){
    const wantFly = cmd === 'fly';
    if (walker.classList.contains('fly') !== wantFly) toggleFly();
    reply = wantFly ? '🪁 fly mode' : '🛬 land';
  } else if (cmd === 'morph' || cmd === 'transform'){
    transformBot();
    reply = '✨ transform → ' + FORM_LABELS[botForm] + ' (' + BOT_FORMS.length + ' forms)';
  } else if (cmd === 'voice'){
    if (arg){
      const target = TTS_VOICES.find(v => v.id === arg || v.short.toLowerCase().includes(arg) || v.name.toLowerCase().includes(arg));
      if (target){ setTtsVoice(target.id); reply = '🔊 voice → ' + target.short + ' — ' + target.name; }
      else reply = 'unknown voice: ' + arg + ' · ลอง Prem|Niwat|Sweet|Chip|Deep|Robot|Grumpy|Child|Guy|Jenny';
    } else {
      speakOn = !speakOn;
      localStorage.setItem('whoSpeak', speakOn ? '1' : '0');
      refreshSpeakUI();
      if (speakOn) sayText('เสียงพร้อมพูดแล้วค่ะ', 'th');
      reply = 'voice ' + (speakOn ? 'ON' : 'OFF');
    }
  } else if (cmd === 'walk' || cmd === 'hop'){
    walkerHop();
    reply = 'hop!';
  } else if (cmd === 'tornado' || cmd === 'storm' || cmd === 'พายุ'){
    walkerTornado();
    reply = '🌪️ tornado spin!';
  } else if (cmd === 'bot'){
    reply = 'bot · form=' + FORM_LABELS[botForm] + ' (' + BOT_FORMS.length + ') · fly=' + (walker.classList.contains('fly') ? 'ON' : 'OFF') +
      ' · speak=' + (speakOn ? 'ON' : 'OFF') + ' · voice=' + (TTS_VOICES.find(v => v.id === ttsVoice) || {}).short +
      ' · auto=' + (autoNext ? 'ON' : 'OFF') + ' · mode=' + playMode +
      ' · sound=' + slState.preset + ' ' + (slState.mute ? 'muted' : slState.vol + '%');
  } else if (cmd === 'sound' || cmd === 'vol' || cmd === 'eq'){
    reply = soundLabFromCmd(parts);
  } else if (cmd === 'help'){
    reply = 'local --commands:\n--next | --random | --auto on|off\n--mode next|random | --fly | --land\n--morph | --form <name> | --say <phrase>\n--voice [on|off|name] | --tornado | --bot | --help\n--sound [open|close|reset|save|styles] | --vol <0-150> | --eq <style>\n styles: ' + Object.keys(SL_PRESETS).slice(0, 24).join('|') + '|… (' + Object.keys(SL_PRESETS).length + ' from server)\n forms: ' + Object.keys(FORM_LABELS).map(k => k.replace(/^form-/, '')).join('|') +
      '\n🧠 ทบทวน = review memory + open latest chat (E: backup)\n(ไม่ย้าย layout · ไม่เรียก AI)';
  } else {
    reply = 'unknown --cmd: ' + cmd;
  }

  addBot(reply, 'local · --cmd · no-layout-shift');
  showBubble(reply.split('\n')[0].slice(0, 60));
  if (speakOn && cmd !== 'help') sayText(reply.split('\n')[0], 'th');
  sparkBurst();
  return { reply };
}

async function loadStatus(){
  try{
    const r = await fetch(apiUrl('/api/whoisthis/status'));
    const d = await r.json();
    statusEl.textContent = '● ' + (d.last_source || 'boot') + ' · free';
    showBubble('พร้อมแล้ว~ ✨');
  }catch(e){ statusEl.textContent = '● offline'; }
}
async function reloadFlow(){
  try{
    const r = await fetch(apiUrl('/api/whoisthis/chat/history?limit=50'));
    const d = await r.json();
    const rows = d.history || [];
    feed.innerHTML = '';
    history = [];
    rows.forEach(e => {
      const dir = e.role === 'user' ? 'user' : 'bot';
      add(dir, e.text, dir === 'user' ? 'you' : 'whoisthis · server');
      history.push({ role: dir === 'user' ? 'user' : 'assistant', text: e.text });
    });
    if (!rows.length) addSys('เริ่มแชทแรกได้เลย~ · history อยู่ใน server SQLite (sara_sql.db)');
    else addSys('loaded ' + rows.length + ' msgs from server SQLite');
  }catch(e){
    /* fallback botflow JSON */
    try{
      const r = await fetch(apiUrl('/botflow?limit=30'));
      const d = await r.json();
      const rows = d.history || [];
      feed.innerHTML = '';
      history = [];
      rows.forEach(e => {
        const dir = e.direction === 'user' ? 'user' : e.direction === 'sara' ? 'bot' : 'sys';
        add(dir, e.text, dir === 'user' ? 'you · flow' : dir === 'bot' ? 'whoisthis · flow' : '');
        history.push({ role: dir === 'user' ? 'user' : 'assistant', text: e.text });
      });
      if (!rows.length) addSys('เริ่มแชทแรกได้เลย~');
    }catch(e2){ addSys('flow offline: ' + e2.message); }
  }
}
async function clearServerHistory(){
  try{
    await fetch(apiUrl('/api/whoisthis/chat/history'), { method:'DELETE', headers:{...(TOKEN?{'x-web-token':TOKEN}:{})} });
    feed.innerHTML = '';
    history = [];
    addSys('history cleared · server sqlite');
  }catch(e){ addSys('clear failed: ' + e.message); }
}

/* restore chat bubbles from server/history payload (memory review) */
function restoreHistoryRows(rows){
  if (!Array.isArray(rows) || !rows.length){ addSys('ไม่มี history สำหรับทบทวน'); return; }
  feed.innerHTML = '';
  history = [];
  rows.forEach(e => {
    const dir = e.role === 'user' ? 'user' : 'bot';
    add(dir, e.text, dir === 'user' ? 'you · review' : 'whoisthis · review · E:');
    history.push({ role: dir === 'user' ? 'user' : 'assistant', text: e.text });
  });
  addSys('🧠 restored ' + rows.length + ' msgs · latest chat · backup E:\\whoisthis_db\\memory_backup');
  try{ localStorage.setItem('whoLastReviewAt', new Date().toISOString()); }catch(e){}
}

/* open + review memory from E:\ backup via server */
async function reviewMemory(hint){
  try{
    add('user', '🧠 ทบทวน ความจำ แชทล่าสุด', 'you');
    history.push({ role:'user', text: '🧠 ทบทวน ความจำ แชทล่าสุด' });
    const r = await fetch(apiUrl('/api/whoisthis/memory/recall'));
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    addBot('🧠 memory review · backup E:\\whoisthis_db\\memory_backup\nopen ' + (d.open || '/whoisthis') +
      (d.last_message ? ('\nlast [' + d.last_message.role + '] ' + String(d.last_message.text || '').slice(0, 140)) : ''),
      'whoisthis · memory-review · E:');
    history.push({ role:'assistant', text: 'memory-review' });
    restoreHistoryRows(d.history);
    statusEl.textContent = '● memory-review · E:';
    showBubble('ทบทวนความจำแล้ว~ 🧠');
    if (speakOn) sayText('ทบทวนความจำและเปิดแชทล่าสุดแล้วค่ะ', 'th');
  }catch(e){
    addSys('review failed: ' + e.message);
    /* fallback: live history */
    try{ await reloadFlow(); }catch(e2){}
  }
}

async function logLocalToServer(userText, replyText, source){
  try{
    await fetch(apiUrl('/api/whoisthis/chat/log'), {
      method:'POST',
      headers:{ 'Content-Type':'application/json', ...(TOKEN?{'x-web-token':TOKEN}:{}) },
      body: JSON.stringify({ user: userText, reply: replyText, source: source||'local', channel:'dark' })
    });
  }catch(e){ /* soft */ }
}
function exportChat(){
  const blob = new Blob([JSON.stringify({ engine:'WhoisThis', style:'soft-entertainment', free:true, history, skills: getSkills() }, null, 2)], { type:'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'whoisthis_chat.json'; a.click();
  URL.revokeObjectURL(a.href);
}

QUICK.forEach(t => {
  const b = document.createElement('div');
  b.className = 'chip';
  b.textContent = t;
  b.onclick = () => {
    if (/ทบทวน/.test(t)) { reviewMemory('chip'); return; }
    input.value = t; send();
  };
  $('chips').appendChild(b);
});
input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });

/* ---- save playlist · server SQLite (music_skills.db) ---- */
let plSelectedId = 0;
let plCache = [];

function setPlStatus(t){ const el = $('plStatus'); if (el) el.textContent = t || ''; }

function openPlaylists(){
  $('skillPanel').classList.remove('open');
  $('plPanel').classList.add('open');
  $('scrim').classList.add('open');
  refreshPlaylists();
}
function closePlaylists(){
  $('plPanel').classList.remove('open');
  if (!$('skillPanel').classList.contains('open')) $('scrim').classList.remove('open');
  $('plItems').style.display = 'none';
}

async function refreshPlaylists(){
  setPlStatus('โหลด…');
  try{
    const r = await fetch(apiUrl('/api/whoisthis/playlists'));
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || ('HTTP ' + r.status));
    plCache = d.playlists || [];
    renderPlList();
    setPlStatus(plCache.length + ' playlists');
    if (plSelectedId && plCache.some(p => p.id === plSelectedId)) showPlaylistItems(plSelectedId);
    else { $('plItems').style.display = 'none'; plSelectedId = 0; }
  }catch(e){
    setPlStatus('err: ' + e.message);
    $('plList').innerHTML = '<div class="empty">โหลดไม่ได้ · ' + esc(e.message) + '</div>';
  }
}

/* ---- YouTube import (@sarut0052 → คลัง playlist ของคุณ) -------------------
   discover = POST /api/whoisthis/youtube/discover (server scrapes the channel)
   import   = POST /api/whoisthis/youtube/import   (server scrapes + inserts,
   capped at 150 items per playlist, idempotent via the `youtube:<id>` tag)  */
const WHO_USER = 'whatisthis@sara.com';
let ytCache = [];
let ytBusy = false;

function ytSetProgress(on){
  const p = $('ytProg');
  if (p) p.classList.toggle('on', !!on);
}

async function ytDiscover(){
  if (ytBusy) return;
  ytBusy = true;
  const btn = $('ytDiscBtn');
  const rows = $('ytRows');
  if (btn){ btn.disabled = true; btn.textContent = '⏳ กำลังดึง…'; }
  ytSetProgress(true);
  if (rows) rows.innerHTML = '<div class="empty" style="padding:8px 2px;font-size:11px">กำลังอ่านรายการ playlist จาก YouTube…</div>';
  try{
    const r = await fetch(apiUrl('/api/whoisthis/youtube/discover'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: '@sarut0052' })
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || ('HTTP ' + r.status));
    ytCache = d.playlists || [];
    renderYtRows();
    const m = $('ytImpMeta');
    if (m) m.textContent = d.channel + ' · ' + ytCache.length + ' playlists';
    const all = $('ytAllBtn');
    if (all) all.style.display = '';
    setPlStatus('พบ ' + ytCache.length + ' playlists จาก YouTube');
    addSys('yt discover · ' + ytCache.length + ' playlists · ' + d.channel);
  }catch(e){
    if (rows) rows.innerHTML = '<div class="empty" style="padding:8px 2px;font-size:11px">ดึงไม่ได้ · ' + esc(e.message) + '</div>';
    setPlStatus('yt err: ' + e.message);
  }finally{
    ytBusy = false;
    ytSetProgress(false);
    if (btn){ btn.disabled = false; btn.textContent = '⬇ ดึงรายการ'; }
  }
}

function renderYtRows(){
  const rows = $('ytRows');
  if (!rows) return;
  if (!ytCache.length){
    rows.innerHTML = '<div class="empty" style="padding:8px 2px;font-size:11px">ไม่พบ playlist</div>';
    return;
  }
  rows.innerHTML = ytCache.map((p, i) =>
    '<div class="ytRow" id="ytRow' + i + '" style="animation-delay:' + Math.min(i, 20) * 30 + 'ms">' +
      '<span class="nm" title="' + esc(p.title) + '">' + esc(p.title) + '</span>' +
      '<span class="st" id="ytSt' + i + '"></span>' +
      '<button class="imp" type="button" id="ytBtn' + i + '" onclick="ytImportOne(' + i + ')" title="นำเข้า playlist นี้">นำเข้า</button>' +
    '</div>'
  ).join('');
}

async function ytImportOne(i, quiet){
  const p = ytCache[i];
  if (!p) return null;
  const st = $('ytSt' + i), btn = $('ytBtn' + i), row = $('ytRow' + i);
  if (st) st.textContent = '…';
  if (btn){ btn.disabled = true; btn.textContent = '⏳'; }
  try{
    const r = await fetch(apiUrl('/api/whoisthis/youtube/import'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yt_id: p.yt_id, name: p.title, user: WHO_USER })
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || ('HTTP ' + r.status));
    if (st) st.textContent = '✓ ' + d.count + ' เพลง' + (d.capped ? ' (จำกัด 150)' : '');
    if (row) row.classList.add('done');
    if (btn){ btn.textContent = '✓'; btn.disabled = false; }
    if (!quiet){
      setPlStatus('นำเข้า "' + p.title + '" → ' + d.count + ' เพลง');
      addSys('yt import ✓ ' + p.title + ' · +' + d.added + ' items');
      await refreshPlaylists();
    }
    return d;
  }catch(e){
    if (st) st.textContent = 'err';
    if (btn){ btn.textContent = 'ลองใหม่'; btn.disabled = false; }
    if (!quiet) setPlStatus('yt err: ' + e.message);
    return null;
  }
}

async function ytImportAll(){
  if (ytBusy || !ytCache.length) return;
  ytBusy = true;
  ytSetProgress(true);
  const btn = $('ytAllBtn');
  if (btn){ btn.disabled = true; }
  let okCount = 0, songCount = 0;
  try{
    for (let i = 0; i < ytCache.length; i++){
      const m = $('ytImpMeta');
      if (m) m.textContent = 'กำลังนำเข้า ' + (i + 1) + '/' + ytCache.length;
      const d = await ytImportOne(i, true);
      if (d){ okCount += 1; songCount += Number(d.count) || 0; }
    }
    const m = $('ytImpMeta');
    if (m) m.textContent = 'เสร็จ · ' + okCount + '/' + ytCache.length + ' playlists · ' + songCount + ' เพลง';
    setPlStatus('นำเข้า YouTube แล้ว ' + okCount + ' playlists · ' + songCount + ' เพลง');
    addSys('yt import-all ✓ ' + okCount + '/' + ytCache.length + ' · ' + songCount + ' items · ' + WHO_USER);
    showBubble('▶ นำเข้า playlist แล้ว ' + okCount + ' รายการ');
    await refreshPlaylists();
  }catch(e){
    setPlStatus('yt err: ' + e.message);
  }finally{
    ytBusy = false;
    ytSetProgress(false);
    if (btn){ btn.disabled = false; }
  }
}

function renderPlList(){
  const box = $('plList');
  if (!plCache.length){
    box.innerHTML = '<div class="empty">ยังไม่มี playlist — สร้างใหม่แล้วเพิ่มเพลง</div>';
    return;
  }
  box.innerHTML = plCache.map(p =>
    '<div class="plItem" data-id="' + p.id + '" onclick="showPlaylistItems(' + p.id + ')">' +
      '<b>' + esc(p.name) + '</b>' +
      '<span class="cnt">' + (p.count || 0) + ' เพลง</span>' +
      '<button class="del" type="button" title="ลบ playlist" onclick="event.stopPropagation();deletePlaylist(' + p.id + ')">✕</button>' +
    '</div>'
  ).join('');
}

async function createPlaylist(){
  const name = ($('plName').value || '').trim().slice(0, 80);
  if (!name){ setPlStatus('ใส่ชื่อก่อน'); return; }
  try{
    const r = await fetch(apiUrl('/api/whoisthis/playlists'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || 'create failed');
    $('plName').value = '';
    setPlStatus('สร้างแล้ว: ' + (d.playlist && d.playlist.name));
    await refreshPlaylists();
    if (d.playlist) showPlaylistItems(d.playlist.id);
    addSys('playlist created ✓ ' + name);
  }catch(e){ setPlStatus('err: ' + e.message); }
}

async function deletePlaylist(id){
  if (!confirm('ลบ playlist #' + id + ' ?')) return;
  try{
    const r = await fetch(apiUrl('/api/whoisthis/playlists/' + id), { method: 'DELETE' });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || 'delete failed');
    if (plSelectedId === id){ plSelectedId = 0; $('plItems').style.display = 'none'; }
    setPlStatus('ลบแล้ว #' + id);
    await refreshPlaylists();
  }catch(e){ setPlStatus('err: ' + e.message); }
}

async function ensureDefaultPlaylist(){
  const name = 'my music';
  const hit = plCache.find(p => p.name === name);
  if (hit) return hit;
  const r = await fetch(apiUrl('/api/whoisthis/playlists'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, note: 'default save target' })
  });
  const d = await r.json();
  if (!r.ok || !d.ok || !d.playlist) throw new Error(d.error || 'create default failed');
  return d.playlist;
}

async function addTrackToPl(plId, track){
  const r = await fetch(apiUrl('/api/whoisthis/playlists/' + plId + '/items'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(track)
  });
  const d = await r.json();
  if (!r.ok || !d.ok) throw new Error(d.error || 'add failed');
  return d;
}

async function quickSavePl(n){
  try{
    const v = musicRecs.find(x => Number(x.n) === Number(n));
    if (!v) return;
    if (!plCache.length) await refreshPlaylists();
    const pl = await ensureDefaultPlaylist();
    const d = await addTrackToPl(pl.id, {
      n: v.n, video_id: v.video_id || '', title: v.title, query: v.query, tags: v.tags || ''
    });
    setPlStatus(d.duplicate ? 'มีแล้วใน ' + pl.name : 'บันทึกแล้ว → ' + pl.name);
    showBubble(d.duplicate ? 'อยู่ใน playlist แล้ว' : '💾 บันทึกแล้ว');
    addSys((d.duplicate ? 'playlist dup' : 'playlist saved') + ' · ' + v.title + ' → ' + pl.name);
    await refreshPlaylists();
    plSelectedId = pl.id;
    showPlaylistItems(pl.id);
  }catch(e){
    setPlStatus('err: ' + e.message);
    addSys('save playlist: ' + e.message);
  }
}

async function saveCurrentToPl(){
  try{
    if (!plCache.length) await refreshPlaylists();
    const pl = await ensureDefaultPlaylist();
    const cur = musicRecs[recRollIdx] || null;
    const playing = ytMeta && ytMeta.id ? { video_id: ytMeta.id, title: ytMeta.title || ytMeta.query, query: ytMeta.query || '' } : null;
    const track = cur || playing;
    if (!track){ setPlStatus('ยังไม่มีเพลงที่เล่น'); return; }
    const d = await addTrackToPl(pl.id, {
      n: track.n || null, video_id: track.video_id || playing && playing.video_id || '',
      title: track.title || track.query, query: track.query || '', tags: track.tags || ''
    });
    setPlStatus(d.duplicate ? 'มีแล้วใน ' + pl.name : 'บันทึกแล้ว → ' + pl.name);
    showBubble(d.duplicate ? 'อยู่ใน playlist แล้ว' : '💾 บันทึกแล้ว');
    await refreshPlaylists();
    plSelectedId = pl.id;
    showPlaylistItems(pl.id);
  }catch(e){ setPlStatus('err: ' + e.message); }
}

async function showPlaylistItems(id){
  plSelectedId = id;
  try{
    const r = await fetch(apiUrl('/api/whoisthis/playlists/' + id));
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || 'load failed');
    const box = $('plItems');
    box.style.display = 'flex';
    const name = (d.playlist && d.playlist.name) || ('#' + id);
    if (!d.items.length){
      box.innerHTML = '<div class="empty">ว่าง — กด 💾 บนคลิปเพื่อเพิ่ม</div>';
      return;
    }
    box.innerHTML =
      '<div class="panelFoot" style="margin-bottom:6px">' +
        '<button class="btn primary" onclick="playPlaylist(' + id + ')">▶ เล่นทั้งหมด</button>' +
        '<span style="font-size:11px;color:var(--mint);align-self:center">' + esc(name) + ' · ' + d.items.length + '</span>' +
      '</div>' +
      d.items.map((it, i) =>
        '<div class="plRow" data-i="' + i + '">' +
          '<span style="opacity:.5">' + (i + 1) + '</span>' +
          '<span class="t" title="' + esc(it.query || '') + '">' + esc(it.title) + '</span>' +
          '<button class="btn" type="button" style="padding:2px 8px;font-size:10px" onclick="playPlItem(' + id + ',' + i + ')">▶</button>' +
          '<button class="x" type="button" title="ลบ" onclick="removePlItem(' + id + ',' + it.id + ')">✕</button>' +
        '</div>'
      ).join('');
    /* stash for play without refetch */
    box._items = d.items;
    box._name = name;
  }catch(e){ setPlStatus('err: ' + e.message); }
}

async function removePlItem(plId, itemId){
  try{
    const r = await fetch(apiUrl('/api/whoisthis/playlists/' + plId + '/items/' + itemId), { method: 'DELETE' });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || 'delete failed');
    await showPlaylistItems(plId);
    await refreshPlaylists();
  }catch(e){ setPlStatus('err: ' + e.message); }
}

/* load playlist into rolling window (reuses musicRecs / ROLL_WIN) */
async function playPlaylist(id){
  try{
    const r = await fetch(apiUrl('/api/whoisthis/playlists/' + id));
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || 'load failed');
    const items = d.items || [];
    if (!items.length){ setPlStatus('playlist ว่าง'); return; }
    musicRecs = items.map((it, i) => ({
      n: i + 1,
      video_id: it.video_id || null,
      title: it.title,
      query: it.query || '',
      tags: it.tags || '',
      pl_id: id
    }));
    recRollIdx = 0;
    recCycle = 0;
    recMode = true;
    recSource = 'playlist:' + id;
    setTab('youtube');
    $('gResults').style.display = 'none';
    $('wResults').style.display = 'none';
    $('ytResults').classList.add('recs');
    $('ytResults').style.display = 'flex';
    renderMusicRecsList();
    saveRollStateLocal();
    saveRollStateServer();
    const total = items.length;
    addBot('📚 playlist · ' + ((d.playlist && d.playlist.name) || '#' + id) + ' · ' + total + ' เพลง\n' +
      'rolling window ' + ROLL_WIN + '/' + total + ' · จบเพลง roll ต่อ',
      'playlist · #' + id);
    showBubble('📚 ' + total + ' เพลง');
    closePlaylists();
    const cur = musicRecs[0];
    if (cur) playRec(cur.n);
  }catch(e){ setPlStatus('err: ' + e.message); addSys('play playlist: ' + e.message); }
}

async function playPlItem(plId, idx){
  const box = $('plItems');
  const items = box._items || [];
  const it = items[idx];
  if (!it) return;
  /* if already in playlist mode for this pl, jump; else load playlist then jump */
  if (recSource === 'playlist:' + plId && musicRecs.length){
    const j = musicRecs.findIndex(x => x.query === it.query || (x.video_id && x.video_id === it.video_id));
    if (j >= 0){ playRec(musicRecs[j].n); closePlaylists(); return; }
  }
  await playPlaylist(plId);
  const j = musicRecs.findIndex(x => x.query === it.query || (x.video_id && x.video_id === it.video_id));
  if (j >= 0) playRec(musicRecs[j].n);
}

function tickTz(){
  /* one epoch for all three zones; canonical order UTC-4 · UTC-5 · UTC+7 */
  const now = Date.now();
  const m4 = new Date(now - 4*3600000).toISOString().slice(11,19);
  const m5 = new Date(now - 5*3600000).toISOString().slice(11,19);
  const p7 = new Date(now + 7*3600000).toISOString().slice(11,19);
  $('tzMini').textContent = m4 + ' UTC-4 · ' + m5 + ' UTC-5 · ' + p7 + ' UTC+7';
}
tickTz(); setInterval(tickTz, 1000);

/* auto-fill side recommendation space on load */
try { setTimeout(() => { if (typeof musicRecoLoad === 'function') musicRecoLoad('auto'); }, 400); } catch(e) {}

(async function boot(){
  await loadStatus();
  await reloadFlow();
  renderSkills();
  setTab('youtube');
  /* the IFrame API is opt-in (?ytapi=1): building a YT.Player on our iframe is
     what used to delete the player element and break every later track */
  if (ytMode === 'api') loadYtApi();
  updateAutoBadge();
  slLoadLocal();
  slSyncHud();
  slEnsureCtx();
  slApplyLocal();
  slRenderStyles();
  slLoadServer(false);
  try{
    /* seed E:\ memory backup on boot (best-effort) */
    const rb = await fetch(apiUrl('/api/whoisthis/memory/backup'), { method:'POST', headers:{'Content-Type':'application/json'}, body:'{}' });
    if (rb.ok){
      const bd = await rb.json().catch(() => ({}));
      if (bd.ok) addSys('🧠 E: memory backup · keys=' + (bd.keys != null ? bd.keys : '?') + ' history=' + (bd.history != null ? bd.history : '?'));
    }
  }catch(e){ /* soft */ }
  try{
    const r = await fetch(apiUrl('/api/whoisthis/music/skill'));
    if (r.status === 404){
      await fetch(apiUrl('/api/whoisthis/music/seed'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      addSys('seeded music DB → E:\\whoisthis_db');
    } else if (r.ok){
      const d = await r.json();
      addSys('music DB · ' + (d.db_path || 'ok') + ' · tracks=' + d.track_count);
    }
    if (autoNext) prefetchNextHint();
  }catch(e){ addSys('music skills offline: ' + e.message); }
  setTimeout(() => showBubble('ยินดีต้อนรับ~ ถามอะไรก็ได้!'), 600);
  input.focus();
/* Resume AudioContext on first user interaction (autoplay policy) */
function slResumeOnInteraction(){
  if (slResumeOnInteraction._done) return;
  slResumeOnInteraction._done = true;
  slEnsureCtx();
  slApplyLocal();
  if (slOpen) { slStartSpec(); slStartYtPoll(); }
  document.removeEventListener('click', slResumeOnInteraction);
  document.removeEventListener('keydown', slResumeOnInteraction);
  document.removeEventListener('touchstart', slResumeOnInteraction);
}
document.addEventListener('click', slResumeOnInteraction, { once: true });
document.addEventListener('keydown', slResumeOnInteraction, { once: true });
document.addEventListener('touchstart', slResumeOnInteraction, { once: true });

})();

// time: real 2026-12-16T04:04:06.268Z  |  warped 2026-12-16T04:04:31.141Z (+00:00:16.657)  |  5.0x  |  saved 16.657s  |  real 00:00:08.328  |  modelled 00:00:24.985  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
