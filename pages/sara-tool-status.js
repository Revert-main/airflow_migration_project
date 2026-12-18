/* Sara tool-status strip: live values and tool usage from the fixed registry.
 *
 * The only network call is GET /api/sara/toolregistry. This widget never sends
 * a URL, a path, a command or a file name chosen by a caller, never writes a
 * file and never changes settings. All strings are English and the mount point
 * is fixed in source. */
(function () {
  'use strict';
  if (window.__saraToolStatus) return;
  window.__saraToolStatus = true;

  var ROUTE = '/api/sara/toolregistry';
  var REFRESH_MS = 15000;

  function cell(label, value) {
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;gap:10px';
    var k = document.createElement('span');
    k.textContent = label;
    k.style.opacity = '0.75';
    var v = document.createElement('span');
    v.textContent = String(value == null ? '-' : value);
    row.appendChild(k);
    row.appendChild(v);
    return row;
  }

  function render(root, j) {
    var head = root.querySelector('[data-ts-head]');
    var body = root.querySelector('[data-ts-body]');
    if (!head || !body) return;
    var c = j.counts || {};
    head.textContent = 'Sara tools: ' + (c.enabled || 0) + '/' + (c.total || 0) +
      ' enabled | ' + (c.calls || 0) + ' calls | ' + (c.ok || 0) + ' ok';
    body.textContent = '';

    var title = document.createElement('div');
    title.textContent = 'Live values';
    title.style.cssText = 'margin-top:6px;font-weight:600';
    body.appendChild(title);
    var v = j.values || {};
    body.appendChild(cell('language', v.language));
    body.appendChild(cell('answer mode', v.answer_mode));
    body.appendChild(cell('model', v.model));
    body.appendChild(cell('probe timeout', v.probe_timeout_ms));
    body.appendChild(cell('deep doctor', v.deep_doctor));
    body.appendChild(cell('owner first', v.owner_first));
    body.appendChild(cell('upgrade open/done', (v.upgrade_open || 0) + '/' + (v.upgrade_done || 0)));

    var tt = document.createElement('div');
    tt.textContent = 'Tools (id | access | calls)';
    tt.style.cssText = 'margin-top:6px;font-weight:600';
    body.appendChild(tt);
    (j.tools || []).forEach(function (t) {
      var line = document.createElement('div');
      line.textContent = t.id + ' | ' + t.access + ' | ' + (t.calls || 0) +
        (t.enabled ? '' : ' | disabled');
      line.style.cssText = t.enabled ? '' : 'opacity:0.55';
      body.appendChild(line);
    });
  }

  function mount() {
    if (document.querySelector('[data-sara-tool-status]')) return;
    /* In the embedded Sara modal the floating strip would sit on top of the
       modal shell; sara-tool-cards.js paints the same counts into the header
       chip (#regChip) instead, so do not mount a second copy there. */
    if (document.body && document.body.classList.contains('embed')) return;
    var root = document.createElement('aside');
    root.setAttribute('data-sara-tool-status', '1');
    root.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:9999;max-width:330px;' +
      'max-height:52vh;overflow:auto;padding:6px 8px;border:1px solid #30363d;border-radius:8px;' +
      'background:#0d1117e8;color:#c9d1d9;font:11px system-ui,sans-serif;box-shadow:0 2px 12px #0008';
    var head = document.createElement('button');
    head.type = 'button';
    head.setAttribute('data-ts-head', '1');
    head.style.cssText = 'width:100%;border:0;background:none;color:#58a6ff;text-align:left;' +
      'padding:0;cursor:pointer;font:11px system-ui,sans-serif';
    head.textContent = 'Sara tools: loading';
    head.dataset.action = 'toggleToolStatus()';
    var body = document.createElement('div');
    body.setAttribute('data-ts-body', '1');
    body.style.display = 'none';
    head.addEventListener('click', function () {
      body.style.display = body.style.display === 'none' ? 'block' : 'none';
    });
    root.appendChild(head);
    root.appendChild(body);
    document.body.appendChild(root);
  }

  function load() {
    fetch(ROUTE, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j || j.ok === false) return;
        mount();
        render(document.querySelector('[data-sara-tool-status]'), j);
      })
      .catch(function () {
        mount();
        var h = document.querySelector('[data-ts-head]');
        if (h) h.textContent = 'Sara tools: status unavailable';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
  window.setInterval(load, REFRESH_MS);
}());
