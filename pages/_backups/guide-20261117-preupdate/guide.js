const $ = id => document.getElementById(id);
/* two modes only, and the same key the portal language bar uses (saraLang) */
const LANG_KEY = 'saraLang';
const LABELS = { en: 'English', both: 'English · ไทย' };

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
  { slug: 'faq',        num: 16, th: 'ถาม-ตอบ / แก้ปัญหา',      en: 'FAQ / troubleshooting',    sub: 'status · 401 · token · tips' }
];

(function initToken() {
  const q = new URLSearchParams(location.search).get('token');
  if (q) {
    localStorage.setItem('saraWebToken', q);
    localStorage.setItem('hubToken', q);
    localStorage.setItem('guideToken', q);
  }
})();

function setLang(l) {
  if (l === 'th') l = 'both';                 /* retired mode, folded into EN·TH */
  if (!LABELS[l]) l = 'both';
  document.body.setAttribute('data-lang', l);
  localStorage.setItem(LANG_KEY, l);
  document.documentElement.lang = 'en';
  const lab = $('langLabel');
  if (lab) lab.textContent = LABELS[l];
  ['btnEN', 'btnBOTH'].forEach((id, i) => {
    const el = $(id);
    if (el) el.classList.toggle('active', l === ['en', 'both'][i]);
  });
  const th = $('btnTH');
  if (th) th.style.display = 'none';          /* the third button is gone */
  try { localStorage.setItem('guideLang', l); } catch (e) {}
  if (window.SARA_I18N && window.SARA_I18N.setMode) {
    try { window.SARA_I18N.setMode(l); } catch (e) {}
  }
  buildMiniToc();
  filterToc();
}
setLang(localStorage.getItem(LANG_KEY) || localStorage.getItem('guideLang') || 'both');

document.addEventListener('keydown', (e) => {
  if (e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'e') { e.preventDefault(); setLang('en'); }
    if (k === 't' || k === 'b') { e.preventDefault(); setLang('both'); }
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

function filterToc() {
  const box = $('tocSearch');
  const grid = document.querySelector('.toc');
  const cnt = $('tocCount');
  if (!box || !grid) return;
  const q = box.value.trim().toLowerCase();
  const cards = Array.from(grid.children);
  let shown = 0;
  cards.forEach(a => {
    const hay = (a.getAttribute('data-hay') || '') + ' ' + a.textContent.toLowerCase();
    const hit = !q || hay.indexOf(q) >= 0;
    a.classList.toggle('hide', !hit);
    if (hit) shown++;
  });
  if (cnt) cnt.textContent = q ? (shown + ' / ' + cards.length + ' chapters') : (cards.length + ' chapters');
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
