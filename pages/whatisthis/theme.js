/* Theme for the whatisthis report pages -- one file, every page.
 *
 * Why it exists: the report set had a dark-only stylesheet, and the portal's own
 * convention (pages/settings.html, pages/opencode.html) is a dark palette with a
 * light one behind html[data-theme=light]. Without this the report pages could
 * not follow the machine's setting and could not be switched at all.
 *
 * The rules it follows:
 *   1. An explicit choice wins. It is stored in localStorage under wt-theme.
 *   2. With no stored choice the machine decides (prefers-color-scheme).
 *   3. The attribute is set on <html> as early as possible, because the palette
 *      is applied to the page as it paints and a late switch is a visible flash.
 *      The script is therefore loaded synchronously in <head>, not deferred.
 *   4. The toggle is a button and goes nowhere; it is injected into the shared
 *      crumb bar so every page gets one without repeating the markup.
 */
(function () {
  var KEY = 'wt-theme';
  var root = document.documentElement;

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function save(v) {
    try { localStorage.setItem(KEY, v); } catch (e) { /* private mode: the page still works */ }
  }
  function system() {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
  }
  function current() {
    return root.getAttribute('data-theme') || system();
  }
  function apply(v) {
    if (v === 'light' || v === 'dark') root.setAttribute('data-theme', v);
    else root.removeAttribute('data-theme');
  }

  /* 1. the attribute, before the page paints */
  var v = stored();
  apply(v === 'light' || v === 'dark' ? v : null);

  function label() {
    var t = current();
    return t === 'light' ? '☾ dark' : '☀ light';
  }

  function button() {
    var b = document.getElementById('themeToggle');
    if (!b) return;
    b.textContent = label();
    b.title = 'Theme: ' + current() + ' — click for the other one';
    b.setAttribute('aria-label', b.title);
  }

  function mount() {
    var crumb = document.querySelector('nav.crumb');
    if (!crumb || document.getElementById('themeToggle')) { button(); return; }
    var sp = document.createElement('span');
    sp.className = 'spacer';
    crumb.appendChild(sp);
    var b = document.createElement('button');
    b.id = 'themeToggle';
    b.type = 'button';
    crumb.appendChild(b);
    b.addEventListener('click', function () {
      var next = current() === 'light' ? 'dark' : 'light';
      apply(next); save(next); button();
    });
    button();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  /* The machine can change its mind while the page is open. */
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: light)');
    var onChange = function () { if (!stored()) { apply(null); button(); } };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
})();
