/* Sara settings: one guarded control surface for every Sara ask page.
   Read path:  GET  /api/sara/settings            (fixed keys, no secrets)
   Write path: POST /api/sara/workbench/settings  (fileAuth + owner only)
   owner_first is a locked invariant: it is never offered and never posted.
   Live values come from a 15s poll and from a BroadcastChannel, so every open
   Sara surface follows a change without a reload.

   2026-12-16: the controls are no longer a private fixed box. Where the
   standard popup layers are loaded (pages/wt-ui.js, e.g. /sara) a Settings
   button opens them in the shared drawer: one backdrop, Escape closes the
   top layer, focus returns to the button. On pages without wtUI the old
   floating details panel is kept, so every existing surface still works. */
(function () {
  'use strict';
  if (window.__saraSettingsWidget) return;
  window.__saraSettingsWidget = true;

  var POLL_MS = 15000;
  var CHANNEL = 'sara-settings';
  var READ_ROUTE = '/api/sara/settings';
  var WRITE_ROUTE = '/api/sara/workbench/settings';
  var original = {};
  var panelKeys = [];
  var lastJson = '';
  var channel = null;

  function byId(id) { return document.getElementById(id); }
  function hasWtUI() { return !!(window.wtUI && window.wtUI.openDrawer); }

  function labelled(text, control) {
    var wrap = document.createElement('label');
    wrap.style.cssText = 'display:flex;gap:6px;align-items:center;font-size:12px;margin:4px 0';
    wrap.appendChild(document.createTextNode(text));
    wrap.appendChild(control);
    return wrap;
  }

  function select(id, values) {
    var s = document.createElement('select');
    s.id = id;
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      s.appendChild(o);
    });
    return s;
  }

  /* The controls live in #sswRoot. With wtUI they are moved into the shared
     drawer body on open; the drawer body is wiped by the next open, so the
     host is parked in a hidden div first and moved back in after. */
  function build() {
    if (byId('sswRoot')) return true;

    var root = document.createElement('div');
    root.id = 'sswRoot';
    root.setAttribute('data-ssw', '1');
    if (!hasWtUI()) {
      var details = document.createElement('details');
      details.id = 'sswLegacy';
      details.open = false;
      details.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:9999;background:#161b22;' +
        'border:1px solid #30363d;border-radius:8px;padding:6px 10px;max-width:330px;' +
        'font:12px system-ui,sans-serif;color:#c9d1d9';
      var summary = document.createElement('summary');
      summary.textContent = 'Sara settings (live)';
      details.appendChild(summary);
      details.appendChild(root);
      document.body.appendChild(details);
    }

    var lang = select('sswLang', ['th', 'en']);
    var mode = select('sswMode', ['unlimited', 'auto']);
    var timeout = document.createElement('input');
    timeout.id = 'sswTimeout';
    timeout.type = 'number';
    timeout.min = '1000';
    timeout.max = '60000';
    timeout.step = '1000';
    timeout.style.width = '90px';
    var deep = document.createElement('input');
    deep.id = 'sswDeep';
    deep.type = 'checkbox';
    var panels = document.createElement('div');
    panels.id = 'sswPanels';
    panels.style.cssText = 'max-height:220px;overflow:auto;margin:4px 0';
    var save = document.createElement('button');
    save.id = 'sswSave';
    save.dataset.action = 'saveChangedKeys()';
    save.textContent = 'save changed keys';
    save.addEventListener('click', saveChanged);
    var reset = document.createElement('button');
    reset.id = 'sswReset';
    reset.textContent = 'reset';
    reset.style.cssText = 'font-size:11px;padding:1px 6px;margin:2px 0 0 6px';
    reset.addEventListener('click', function () { apply(original, 'reset'); updateDirty(); });
    var reload = document.createElement('button');
    reload.id = 'sswReload';
    reload.textContent = 'reload';
    reload.style.cssText = 'font-size:11px;padding:1px 6px;margin:2px 0 0 6px';
    reload.addEventListener('click', function () { lastJson = ''; load('reload'); });
    var msg = document.createElement('span');
    msg.id = 'sswMsg';
    msg.style.marginLeft = '8px';
    var dirty = document.createElement('div');
    dirty.id = 'sswDirty';
    dirty.style.cssText = 'font-size:11px;color:#8b949e;margin-top:4px';
    var seen = document.createElement('div');
    seen.id = 'sswSeen';
    seen.style.cssText = 'font-size:11px;color:#8b949e';
    var lock = document.createElement('div');
    lock.style.cssText = 'font-size:11px;color:#8b949e';
    lock.textContent = 'owner_first: locked true (not editable)';

    root.appendChild(labelled('language', lang));
    root.appendChild(labelled('answer mode', mode));
    root.appendChild(labelled('probe ms', timeout));
    root.appendChild(labelled('deep doctor', deep));
    root.appendChild(panels);
    root.appendChild(save);
    root.appendChild(reset);
    root.appendChild(reload);
    root.appendChild(msg);
    root.appendChild(dirty);
    root.appendChild(seen);
    root.appendChild(lock);
    root.addEventListener('input', updateDirty);
    root.addEventListener('change', updateDirty);

    if (hasWtUI()) {
      var park = document.createElement('div');
      park.id = 'sswPark';
      park.style.display = 'none';
      park.appendChild(root);
      document.body.appendChild(park);
      var btn = document.createElement('button');
      btn.id = 'sswBtn';
      btn.type = 'button';
      btn.textContent = 'Settings';
      btn.title = 'Sara settings - live values, guarded save';
      btn.style.cssText = 'font-size:11px;padding:2px 8px';
      btn.addEventListener('click', openDrawer);
      var bar = document.querySelector('.chiprow') || document.querySelector('header');
      (bar || document.body).appendChild(btn);
    }

    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = function (e) {
        var d = e && e.data;
        if (!d) return;
        if (d.type === 'settings' && d.settings) {
          original = Object.assign({}, d.settings);
          renderPanels(d.keys || Object.keys(d.settings));
          apply(d.settings, 'another tab');
        }
      };
    } catch (_) { channel = null; }
    return true;
  }

  function openDrawer() {
    if (!hasWtUI()) return;
    var root = byId('sswRoot');
    var park = byId('sswPark');
    if (root && park && root.parentNode !== park) park.appendChild(root);
    window.wtUI.openDrawer('Sara settings (live)', '');
    var body = byId('wtDrawerBody');
    if (body && root) body.appendChild(root);
    lastJson = '';
    load('drawer');
    updateDirty();
  }

  function updateDirty() {
    var el = byId('sswDirty');
    if (!el) return;
    var n = pairsToSave().length;
    el.textContent = n ? n + ' unsaved change(s)' : 'no unsaved changes';
    el.style.color = n ? '#d29922' : '#8b949e';
  }

  function setControl(el, value) {
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = !!value;
    else el.value = String(value);
  }

  function apply(settings, source) {
    setControl(byId('sswLang'), settings.language);
    setControl(byId('sswMode'), settings.answer_mode);
    setControl(byId('sswTimeout'), settings.probe_timeout_ms);
    setControl(byId('sswDeep'), settings.deep_doctor);
    var host = byId('sswPanels');
    if (host) {
      Array.prototype.forEach.call(host.children, function (box) {
        setControl(box.firstChild, settings[box.getAttribute('data-key')]);
      });
    }
    window.saraLiveSettings = settings;
    window.dispatchEvent(new CustomEvent('sara-settings', { detail: settings }));
    var seen = byId('sswSeen');
    if (seen) seen.textContent = 'live values: ' + (source || 'portal') + ' @ ' + new Date().toLocaleTimeString();
    updateDirty();
  }

  function renderPanels(allKeys) {
    var host = byId('sswPanels');
    if (!host) return;
    host.textContent = '';
    panelKeys = allKeys.filter(function (k) { return /^panel_/.test(k); });
    panelKeys.forEach(function (k) {
      var box = document.createElement('label');
      box.setAttribute('data-key', k);
      box.style.cssText = 'display:inline-flex;gap:4px;align-items:center;margin:2px 6px 2px 0;font-size:11px';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = 'ssw_' + k;
      box.appendChild(cb);
      box.appendChild(document.createTextNode(k.replace(/^panel_/, '')));
      host.appendChild(box);
    });
  }

  function load(source) {
    return fetch(READ_ROUTE, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.settings) return;
        var json = JSON.stringify(j.settings);
        if (json === lastJson) return;
        lastJson = json;
        original = Object.assign({}, j.settings);
        renderPanels(j.keys || Object.keys(j.settings));
        apply(j.settings, source);
      }).catch(function () {});
  }

  function pairsToSave() {
    var out = [];
    function push(key, value) { if (value !== original[key]) out.push([key, value]); }
    var tEl = byId('sswTimeout');
    var t = tEl ? parseInt(tEl.value, 10) : NaN;
    if (byId('sswLang')) push('language', byId('sswLang').value);
    if (byId('sswMode')) push('answer_mode', byId('sswMode').value);
    if (isFinite(t)) push('probe_timeout_ms', t);
    if (byId('sswDeep')) push('deep_doctor', byId('sswDeep').checked);
    panelKeys.forEach(function (k) {
      var host = byId('sswPanels');
      var box = host && host.querySelector('[data-key="' + k + '"]');
      if (box) push(k, box.firstChild.checked);
    });
    return out;
  }

  function saveChanged() {
    var pairs = pairsToSave();
    var msg = byId('sswMsg');
    if (!pairs.length) { if (msg) msg.textContent = 'nothing changed'; return; }
    if (msg) msg.textContent = 'saving...';
    /* One guarded write for the whole batch. Posting each key separately used
       to create one backup and one C:\sara mirror per key, which made saving a
       panel toggle list slow and fragile. */
    fetch(WRITE_ROUTE + '/bulk', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pairs: pairs })
    }).then(function (r) { return r.json(); }).catch(function () { return { ok: false }; })
    .then(function (result) {
      var written = result && (result.keys_written || 0);
      if (msg) msg.textContent = result && result.ok ? 'saved ' + written + ' key(s)' : 'save failed';
      return load('saved key');
    }).then(function () {
      if (channel) channel.postMessage({ type: 'settings', settings: window.saraLiveSettings, keys: panelKeys });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { build(); load('portal'); });
  } else {
    build();
    load('portal');
  }
  setInterval(function () { load('poll'); }, POLL_MS);
})();
