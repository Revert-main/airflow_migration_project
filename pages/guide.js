const $ = id => document.getElementById(id);
/* Three modes with Thai primary, on the same key the portal language bar uses
   (saraLang). saraLangVer = '2' marks the one-time move to Thai — the contract
   with i18n.js, which boots after this file and must reach the same answer. */
const LANG_KEY = 'saraLang';
const LANG_VER = '2';
const LABELS = { th: 'ไทย', en: 'English', both: 'ไทย · EN' };

const GUIDE_CHAPTERS = [
  { slug: 'choose',     num: 1,  th: 'เลือกเครื่องมือให้ตรงงาน', en: 'Pick the right tool',       sub: 'งาน → เครื่องมือ → คู่มือ' },
  { slug: 'hub',        num: 2,  th: 'วิธีใช้หน้า hub',          en: 'Using the hub',            sub: '7 groups · filter · slideshow · token bar' },
  { slug: 'access',     num: 3,  th: 'เข้าใช้ portal',           en: 'Access the portal',        sub: 'LAN · Internet · token' },
  { slug: 'dashboards', num: 4,  th: 'Ops dashboards',           en: 'Ops dashboards',           sub: '/ops · /console · /system · /tools' },
  { slug: 'airflow',    num: 5,  th: 'Airflow Toolkit',          en: 'Airflow Toolkit',          sub: 'version · scan · DagBag' },
  { slug: 'runjs',      num: 6,  th: 'JS Runner',                en: 'JS Runner',                sub: 'run node · 5s timeout' },
  { slug: 'csv',        num: 7,  th: 'CSV demo ที่ /apidb',      en: 'CSV demo in /apidb',       sub: 'usa_names.csv · group · chart' },
  { slug: 'ai',         num: 8,  th: 'AI และแชต',                en: 'AI and chat',              sub: 'opencode · bot · chat · gallery' },
  { slug: 'gateway',    num: 9,  th: 'opencode gateway + stack', en: 'opencode gateway + stack', sub: '/opencode · /opencode/chat · /stack' },
  { slug: 'files',      num: 10, th: 'ไฟล์และโค้ด',              en: 'Files and code',           sub: 'files · ftp · ide · estore · apidb' },
  { slug: 'deploy',     num: 11, th: 'Deploy และข้อมูล',         en: 'Deploy and data',          sub: 'gs · ps1 · ms · airflow · memory' },
  { slug: 'mail',       num: 12, th: 'ระบบเมล',                  en: 'Mail system',              sub: 'inbox · outbox · gateway · ISP' },
  { slug: 'maintainer', num: 13, th: 'สำหรับผู้ดูแล',            en: 'For maintainers',          sub: 'check · restart · verify' },
  { slug: 'security',   num: 14, th: 'ความปลอดภัยและ token',    en: 'Security and tokens',      sub: 'auth · scan · html check' },
  { slug: 'endpoints',  num: 15, th: 'ตาราง endpoint',           en: 'Endpoint summary',         sub: 'method · path · auth · purpose' },
  { slug: 'faq',        num: 16, th: 'ถาม-ตอบ / แก้ปัญหา',      en: 'FAQ / troubleshooting',    sub: 'status · 401 · token · tips' },
  /* added 2026-11-17: pages that had no chapter of their own */
  { slug: 'time',       num: 17, th: 'เวลาและความคืบหน้า',       en: 'Time and progress',        sub: '/time · /timestamp · /tododata' },
  { slug: 'vpn',        num: 18, th: 'VPN (Tailscale)',          en: 'VPN (Tailscale)',          sub: 'tailnet · connect · peers' },
  { slug: 'media',      num: 19, th: 'มีเดีย บอท และ dashboard', en: 'Media, bots and dashboard', sub: '/photo · /botflow · /bot-vscode · /dashboard' },
  { slug: 'account',    num: 20, th: 'บัญชีและการตั้งค่า',       en: 'Account and settings',     sub: '/settings · /profile · token ของฉัน' },
  { slug: 'showcase',   num: 21, th: 'ตัวอย่าง DAG และคู่มือ',   en: 'DAG showcase and manuals', sub: '/airflow-showcase · /docs-manual' }
];

(function initToken() {
  const q = new URLSearchParams(location.search).get('token');
  if (q) {
    localStorage.setItem('saraWebToken', q);
    localStorage.setItem('hubToken', q);
    localStorage.setItem('guideToken', q);
  }
})();

/* What language to start in. Before saraLangVer existed the system wrote its own
   default on every boot, so a stored value never meant "chosen" — migrate once to
   Thai, then read normally from then on. */
function storedLang() {
  let ver = null;
  try { ver = localStorage.getItem('saraLangVer'); } catch (e) {}
  if (ver !== LANG_VER) {
    try { localStorage.setItem('saraLang', 'th'); } catch (e) {}
    try { localStorage.setItem('saraLangVer', LANG_VER); } catch (e) {}
    try { localStorage.setItem('guideLang', 'th'); } catch (e) {}
    return 'th';
  }
  return localStorage.getItem(LANG_KEY) || localStorage.getItem('guideLang') || 'th';
}

function setLang(l) {
  if (!LABELS[l]) l = 'th';
  document.body.setAttribute('data-lang', l);
  try {
    localStorage.setItem(LANG_KEY, l);
    localStorage.setItem(LANG_VER, LANG_VER);
    localStorage.setItem('guideLang', l);
  } catch (e) {}
  /* Thai is the primary code: only a pure-English page declares lang="en" */
  document.documentElement.lang = (l === 'en') ? 'en' : 'th';
  const lab = $('langLabel');
  if (lab) lab.textContent = LABELS[l];
  ['btnTH', 'btnEN', 'btnBOTH'].forEach((id, i) => {
    const el = $(id);
    if (el) el.classList.toggle('active', l === ['th', 'en', 'both'][i]);
  });
  if (window.SARA_I18N && window.SARA_I18N.setMode) {
    try { window.SARA_I18N.setMode(l); } catch (e) {}
  }
  buildMiniToc();
  filterToc();
}
setLang(storedLang());

document.addEventListener('keydown', (e) => {
  if (e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'e') { e.preventDefault(); setLang('en'); }
    if (k === 't') { e.preventDefault(); setLang('th'); }
    if (k === 'b') { e.preventDefault(); setLang('both'); }
    return;
  }
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === ']' || e.key === '}') stepChapter(1);
  if (e.key === '[' || e.key === '{') stepChapter(-1);
});

function chapterSlug() {
  const c = document.querySelector('[data-chapter]');
  return c ? c.getAttribute('data-chapter') : '';
}

function stepChapter(dir) {
  const i = GUIDE_CHAPTERS.findIndex(c => c.slug === chapterSlug());
  if (i < 0) return;
  const n = GUIDE_CHAPTERS[i + dir];
  if (n) location.href = '/guide/' + n.slug;
}

(function buildSel() {
  const sel = $('chapSel');
  if (!sel) return;
  const cur = chapterSlug();
  sel.innerHTML = GUIDE_CHAPTERS.map(c =>
    '<option value="' + c.slug + '"' + (c.slug === cur ? ' selected' : '') + '>' + c.num + '. ' + c.th + '</option>'
  ).join('');
  sel.addEventListener('change', () => { location.href = '/guide/' + sel.value; });
})();

(function crumbs() {
  const el = $('crumbs');
  if (!el) return;
  const c = GUIDE_CHAPTERS.find(x => x.slug === chapterSlug());
  el.innerHTML = '<a href="/guide">GUIDE สารบัญ</a>' +
    (c ? ' <span class="sep">›</span> <b>บทที่ ' + c.num + '/' + GUIDE_CHAPTERS.length + '</b> · ' + c.th : '');
})();

(function pager() {
  const box = $('pager');
  if (!box) return;
  const i = GUIDE_CHAPTERS.findIndex(c => c.slug === chapterSlug());
  const prev = i > 0 ? GUIDE_CHAPTERS[i - 1] : null;
  const next = i >= 0 && i < GUIDE_CHAPTERS.length - 1 ? GUIDE_CHAPTERS[i + 1] : null;
  function cell(c, dir, cls) {
    if (!c) return '<a class="' + cls + ' void"><span class="dir">' + dir + '</span><span class="t">—</span></a>';
    return '<a class="' + cls + '" href="/guide/' + c.slug + '"><span class="dir">' + dir + '</span>' +
      '<span class="t">' + c.num + '. ' + c.th + '</span><span class="s">' + c.sub + '</span></a>';
  }
  box.innerHTML = cell(prev, '← previous', 'prev') + cell(next, 'next →', 'next');
})();

function buildMiniToc() {
  const box = $('miniToc');
  if (!box) return;
  const body = document.querySelector('[data-chapter] .body');
  if (!body) { box.style.display = 'none'; return; }
  const mode = document.body.getAttribute('data-lang');
  const heads = Array.from(body.querySelectorAll('h3')).filter(h => {
    if (mode === 'both') return true;
    const lang = h.closest('.lang');
    return !lang || lang.classList.contains(mode);
  });
  if (heads.length < 2) { box.style.display = 'none'; return; }
  heads.forEach((h, i) => { if (!h.id) h.id = 's' + i; });
  box.style.display = 'block';
  box.innerHTML = '<div class="cap">ในหน้านี้ · on this page</div>' +
    heads.map(h => '<a href="#' + h.id + '">' + (h.textContent || '').trim() + '</a>').join('');
  if ('IntersectionObserver' in window) {
    const links = Array.from(box.querySelectorAll('a'));
    const obs = new IntersectionObserver(es => {
      es.forEach(e => {
        if (!e.isIntersecting) return;
        links.forEach(l => l.classList.toggle('on', l.getAttribute('href') === '#' + e.target.id));
      });
    }, { rootMargin: '-10% 0px -80% 0px' });
    heads.forEach(h => obs.observe(h));
  }
}

/* The index carries one .toc grid per group; a chapter card is hidden on its own,
   and a group whose cards are all gone hides with them so the heading never sits
   above an empty grid. */
function filterToc() {
  const box = $('tocSearch');
  const grids = Array.from(document.querySelectorAll('.toc'));
  const cnt = $('tocCount');
  if (!box || !grids.length) return;
  const q = box.value.trim().toLowerCase();
  let shown = 0, total = 0;
  grids.forEach(grid => {
    const cards = Array.from(grid.children);
    cards.forEach(a => {
      total++;
      const hay = (a.getAttribute('data-hay') || '') + ' ' + a.textContent.toLowerCase();
      const hit = !q || hay.indexOf(q) >= 0;
      a.classList.toggle('hide', !hit);
      if (hit) shown++;
    });
    const group = grid.closest('.idxGroup');
    if (group) group.classList.toggle('hide', !cards.some(a => !a.classList.contains('hide')));
  });
  if (cnt) {
    const noun = document.body.getAttribute('data-lang') === 'en' ? 'chapters' : 'บท';
    cnt.textContent = q ? (shown + ' / ' + total + ' ' + noun) : (total + ' ' + noun);
  }
}

(function initTocFilter() {
  const box = $('tocSearch');
  if (!box) return;
  box.addEventListener('input', filterToc);
  document.addEventListener('keydown', e => {
    if (e.key === '/' && document.activeElement !== box) { e.preventDefault(); box.focus(); }
    if (e.key === 'Escape' && document.activeElement === box) { box.value = ''; filterToc(); box.blur(); }
  });
  filterToc();
})();
