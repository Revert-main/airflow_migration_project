/* Sara settings widget: one guarded control surface for every Sara ask page.
   Read path:  GET  /api/sara/settings            (fixed keys, no secrets)
   Write path: POST /api/sara/workbench/settings  (fileAuth + owner only)
   owner_first is a locked invariant: it is never offered and never posted.
   Live values come from a 15s poll and from a BroadcastChannel, so every open
   Sara surface follows a change without a reload. */
(function () {
  'use strict';
  if (window.__saraSettingsWidget) return;
  window.__saraSettingsWidget = true;

  var POLL_MS = 15000;
  var CHANNEL = 'sara-settings';
  var original = {};
  var panelKeys = [];
  var lastJson = '';
  var channel = null;

  function byId(id) { return document.getElementById(id); }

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

  function build() {
    var root = byId('sswRoot');
    if (root) return true;
    root = document.createElement('details');
    root.id = 'sswRoot';
    root.setAttribute('data-ssw', '1');
    root.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:9999;background:#161b22;' +
      'border:1px solid #30363d;border-radius:8px;padding:6px 10px;max-width:330px;' +
      'font:12px system-ui,sans-serif;color:#c9d1d9';
    var summary = document.createElement('summary');
    summary.textContent = 'Sara settings (live)';
    root.appendChild(summary);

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
    panels.style.cssText = 'max-height:160px;overflow:auto;margin:4px 0';
    var save = document.createElement('button');
    save.id = 'sswSave';
    save.dataset.action = 'saveChangedKeys()';
    save.textContent = 'save changed keys';
    save.addEventListener('click', saveChanged);
    var msg = document.createElement('span');
    msg.id = 'sswMsg';
    msg.style.marginLeft = '8px';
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
    root.appendChild(msg);
    root.appendChild(seen);
    root.appendChild(lock);
    document.body.appendChild(root);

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
    return fetch('/api/sara/settings', { cache: 'no-store' })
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
    var t = parseInt(byId('sswTimeout').value, 10);
    push('language', byId('sswLang').value);
    push('answer_mode', byId('sswMode').value);
    if (isFinite(t)) push('probe_timeout_ms', t);
    push('deep_doctor', byId('sswDeep').checked);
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
    if (!pairs.length) { msg.textContent = 'nothing changed'; return; }
    msg.textContent = 'saving...';
    /* One guarded write for the whole batch. Posting each key separately used
       to create one backup and one C:\sara mirror per key, which made saving a
       panel toggle list slow and fragile. */
    fetch('/api/sara/workbench/settings/bulk', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pairs: pairs })
    }).then(function (r) { return r.json(); }).catch(function () { return { ok: false }; })
    .then(function (result) {
      var written = result && (result.keys_written || 0);
      msg.textContent = result && result.ok ? 'saved ' + written + ' key(s)' : 'save failed';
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
