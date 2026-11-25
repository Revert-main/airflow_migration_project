/* Theme for the whatisthis report pages -- one file, every page.
 *
 * Why it exists: the report set had a dark-only stylesheet, and the portal's own
 * convention (pages/settings.html, pages/opencode.html) is a dark palette with a
 * light one behind html[data-theme=light]. Without this the report pages could
 * not follow the machine's setting and could not be switched at all.
 *
 * The rules it follows:
 *   1. An explicit choice wins. It is stored in localStorage under wt-theme.
 *   2. With no stored choice the page is dark. The owner's rule for the portal is
 *      one theme everywhere (2026-10-27): sara-theme.css paints every other page
 *      a fixed dark aurora and never follows the OS, so a report page that chose
 *      light from prefers-color-scheme was the one place the single theme broke
 *      -- measured on a light-preference browser, the report set came up white
 *      against a dark portal. The toggle still flips to light and still stores;
 *      only the no-choice default changed.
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
    /* Dark by default — see rule 2 in the header. Kept as a function (instead of
       deleting the fallback chain) so current() and the prefers-color-scheme
       listener below keep working unchanged; it just no longer reports the OS. */
    return 'dark';
  }
  function current() {
    return root.getAttribute('data-theme') || system();
  }
  function apply(v) {
    if (v === 'light' || v === 'dark') root.setAttribute('data-theme', v);
    else root.removeAttribute('data-theme');
  }

  /* 1. the attribute, before the page paints. No stored choice means 'dark',
     applied as an explicit attribute rather than as "no attribute": the light
     palette also lives behind `:root:not([data-theme])` inside a
     prefers-color-scheme:light media query (style.css:64-79), so a missing
     attribute would still paint light on a light-OS browser. Setting
     data-theme="dark" blocks that path and the base dark palette wins. */
  var v = stored();
  apply(v === 'light' || v === 'dark' ? v : 'dark');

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

  /* The machine can change its mind while the page is open — but with no stored
     choice the answer is the one-theme default, not the OS (see rule 2). */
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: light)');
    var onChange = function () { if (!stored()) { apply('dark'); button(); } };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
})();
