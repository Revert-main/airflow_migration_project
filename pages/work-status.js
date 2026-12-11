/* Work-queue status strip: the automatic queues this box works through, in the
 * same one-line format as the Sara tools strip ("19/19 enabled | 68 calls | 68 ok").
 *
 * Four fixed GET routes, all read-only:
 *   /api/sara/workbench/tasks  open/closed tasks Sara and the bots are working
 *   /api/sara/toolregistry     upgrade queue open/done (its values block)
 *   /api/deferred              work deliberately left undone, and who it waits on
 *   /api/signed                work finished and signed for
 * This widget never sends a URL, a path, a command or a file name chosen by a
 * caller, never writes a file and never changes settings. All strings are
 * English. It mounts into [data-work-status] when the page provides one (the
 * bot chat panel), otherwise as a fixed strip at the bottom-left so it never
 * covers the Sara tools strip at the bottom-right. */
(function () {
  'use strict';
  if (window.__workStatus) return;
  window.__workStatus = true;

  var ROUTES = ['/api/sara/workbench/tasks', '/api/sara/toolregistry',
                '/api/deferred', '/api/signed'];
  var REFRESH_MS = 15000;

  function get(path) {
    return fetch(path, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) { return { ok: false, _err: String(e.message || e) }; });
  }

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

  function list(title, items) {
    var box = document.createElement('div');
    box.style.cssText = 'margin-top:6px';
    var h = document.createElement('div');
    h.textContent = title;
    h.style.cssText = 'font-weight:600';
    box.appendChild(h);
    if (!items.length) {
      var none = document.createElement('div');
      none.textContent = 'none';
      none.style.opacity = '0.6';
      box.appendChild(none);
      return box;
    }
    items.forEach(function (t) {
      var line = document.createElement('div');
      line.textContent = '- ' + t;
      line.style.cssText = 'overflow-wrap:anywhere';
      box.appendChild(line);
    });
    return box;
  }

  function render(root, r) {
    var head = root.querySelector('[data-ws-head]');
    var body = root.querySelector('[data-ws-body]');
    if (!head || !body) return;

    var failed = r.filter(function (x) { return !x || x.ok === false; });
    var T = r[0] && r[0].ok ? r[0] : null;
    var G = r[1] && r[1].ok ? r[1] : null;
    var D = r[2] && r[2].ok ? r[2] : null;
    var S = r[3] && r[3].ok ? r[3] : null;

    if (!T && !G && !D && !S) {
      head.textContent = 'Work: status unavailable (' + failed.length + '/' + ROUTES.length + ' down)';
      return;
    }

    var tList = (T && T.tasks) || [];
    var tOpen = tList.filter(function (t) { return !t.done; }).length;
    var tTotal = (T && T.total) || tList.length;
    var uOpen = (G && G.values && G.values.upgrade_open) || 0;
    var uDone = (G && G.values && G.values.upgrade_done) || 0;
    var dItems = (D && D.items) || [];
    var dNeed = dItems.filter(function (i) { return !i.ready; }).length;
    var sItems = (S && S.items) || [];

    /* Same shape as the Sara tools line: label + pipe-separated live counts. */
    head.textContent = 'Work: ' + tOpen + '/' + tTotal + ' tasks open | ' +
      uOpen + ' upgrades open | ' + dNeed + ' need you | ' + sItems.length + ' signed' +
      (failed.length ? ' | ' + failed.length + ' source(s) down' : '');

    body.textContent = '';

    if (T) {
      body.appendChild(list('Open tasks (' + tOpen + ')',
        tOpen ? tList.filter(function (t) { return !t.done; })
                 .slice(0, 6)
                 .map(function (t) { return (t.title || '(no title)') + '  [' + t.id + ']'; })
               : []));
    }
    if (G) {
      var up = document.createElement('div');
      up.style.cssText = 'margin-top:6px;font-weight:600';
      up.textContent = 'Upgrade queue';
      body.appendChild(up);
      body.appendChild(cell('open / done', uOpen + ' / ' + uDone));
    }
    if (D) {
      body.appendChild(list('Left undone (' + dItems.length + ', ' + dNeed + ' need the owner)',
        dItems.slice(0, 5).map(function (i) {
          return (i.what || '(untitled)') + (i.ready ? '' : '  [needs you]');
        })));
    }
    if (S) {
      body.appendChild(list('Signed (' + sItems.length + ')',
        sItems.slice(-3).reverse().map(function (i) { return i.what || '(untitled)'; })));
    }
    if (failed.length) {
      var why = document.createElement('div');
      why.style.cssText = 'margin-top:6px;opacity:0.7';
      why.textContent = 'down: ' + failed.map(function (x) { return x._err || 'unknown'; }).join(' | ');
      body.appendChild(why);
    }
  }

  function mount() {
    var host = document.querySelector('[data-work-status]');
    var fixed = !host;
    if (!host) {
      if (document.querySelector('[data-work-status-strip]')) return;
      host = document.createElement('aside');
      host.setAttribute('data-work-status-strip', '1');
      host.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;max-width:330px;' +
        'max-height:52vh;overflow:auto;padding:6px 8px;border:1px solid #30363d;border-radius:8px;' +
        'background:#0d1117e8;color:#c9d1d9;font:11px system-ui,sans-serif;box-shadow:0 2px 12px #0008';
      document.body.appendChild(host);
    }
    if (host.querySelector('[data-ws-head]')) return;

    var head = document.createElement(fixed ? 'button' : 'div');
    if (fixed) {
      head.type = 'button';
      head.style.cssText = 'width:100%;border:0;background:none;color:#58a6ff;text-align:left;' +
        'padding:0;cursor:pointer;font:11px system-ui,sans-serif';
    } else {
      head.style.cssText = 'font-size:11px;color:var(--dim);margin-bottom:4px';
    }
    head.setAttribute('data-ws-head', '1');
    head.textContent = 'Work: loading';

    var inner = document.createElement('div');
    inner.setAttribute('data-ws-body', '1');
    if (fixed) {
      inner.style.display = 'none';
      head.addEventListener('click', function () {
        inner.style.display = inner.style.display === 'none' ? 'block' : 'none';
      });
    }

    host.appendChild(head);
    host.appendChild(inner);
  }

  function load() {
    Promise.all(ROUTES.map(get))
      .then(function (r) { mount(); render(document.querySelector('[data-work-status], [data-work-status-strip]'), r); })
      .catch(function () {
        mount();
        var h = document.querySelector('[data-ws-head]');
        if (h) h.textContent = 'Work: status unavailable';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
  window.setInterval(load, REFRESH_MS);
}());
