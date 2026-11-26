/* Sara smart input: live speech and code detection on every Sara ask box.
 *
 * The only network call is POST /api/sara/language, a fixed read-only route.
 * This widget never edits a question, never changes the selected answer mode by
 * itself, never writes a file and never adds a microphone. Its chip is a user
 * choice to narrow the answer to Sara's code candidate; leaving it alone keeps
 * the page's own unlimited / auto behaviour intact.
 *
 * All strings are English and all targets are fixed selectors. A caller cannot
 * supply a URL, a path or a command. */
(function () {
  'use strict';
  if (window.__saraSmartInput) return;
  window.__saraSmartInput = true;

  var ROUTE = '/api/sara/language';
  var DEBOUNCE_MS = 180;
  var MAX_TEXT = 20000;
  var FIELDS = [
    { input: '#q', mode: '#mode' },
    { input: '#qtext', mode: '#qmode' },
    { input: '#chatQ', mode: '#chatMode' },
    { input: '[data-wt-q]', mode: '[data-wt-mode]' }
  ];
  var LANG_NAME = {
    th: 'Thai', en: 'English', zh: 'Chinese', ja: 'Japanese', ko: 'Korean',
    ru: 'Russian', ar: 'Arabic', he: 'Hebrew', el: 'Greek', hi: 'Hindi'
  };
  var bound = [];

  function one(sel, root) { return (root || document).querySelector(sel); }

  function detect(text) {
    return fetch(ROUTE, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.slice(0, MAX_TEXT) })
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function summary(lang, scripts, code) {
    var speech = LANG_NAME[lang] || lang || 'unknown';
    var written = scripts && scripts.length ? scripts.join('+') : 'none';
    return 'speech:' + speech + ' [' + written + '] | ' +
      (code && code.length ? code.join('+') : 'conversation');
  }

  function chip(state, text, action) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText = 'margin-left:6px;padding:0 6px;font-size:10px;border-radius:99px';
    b.addEventListener('click', action);
    state.zone.appendChild(b);
    return b;
  }

  function paint(state, data) {
    var l = data || {};
    var scripts = Array.isArray(l.scripts) ? l.scripts : [];
    var code = Array.isArray(l.code) ? l.code : [];
    var lang = l.lang || (scripts.length ? scripts[0] : '');
    var text = summary(lang, scripts, code);
    state.zone.textContent = text;
    state.input.setAttribute('data-sara-speech', lang || 'unknown');
    state.input.setAttribute('data-sara-code', code.join('+') || 'none');
    state.input.setAttribute('data-sara-kind', code.length ? 'code' : 'conversation');

    if (code.length && state.mode) {
      var target = Array.prototype.find.call(state.mode.options, function (o) {
        return o.value === 'code';
      });
      if (target) {
        chip(state, 'code mode', function () { state.mode.value = 'code'; });
        chip(state, 'full answer', function () {
          var wide = Array.prototype.find.call(state.mode.options, function (o) {
            return o.value === 'unlimited' || o.value === 'auto';
          });
          if (wide) state.mode.value = wide.value;
        });
      }
    }
  }

  function attach(input, modeSel) {
    if (!input || bound.indexOf(input) !== -1) return;
    var zone = document.createElement('div');
    zone.className = 'sara-smart';
    zone.setAttribute('data-sara-smart', '1');
    zone.style.cssText = 'flex:0 0 100%;width:100%;display:block;margin:2px 0 4px;' +
      'font:11px system-ui,sans-serif;color:#8b949e';
    zone.textContent = 'speech:waiting | conversation';
    input.insertAdjacentElement('afterend', zone);

    var state = { input: input, mode: modeSel, zone: zone, timer: null, seq: 0 };
    bound.push(input);

    input.addEventListener('input', function () {
      if (state.timer) clearTimeout(state.timer);
      var text = String(input.value || '').trim();
      if (!text) {
        state.seq++;
        zone.textContent = 'speech:waiting | conversation';
        input.removeAttribute('data-sara-speech');
        input.removeAttribute('data-sara-code');
        input.removeAttribute('data-sara-kind');
        return;
      }
      state.timer = setTimeout(function () {
        var seq = ++state.seq;
        detect(text).then(function (j) {
          if (seq !== state.seq || !j || j.ok === false) return;
          paint(state, j.languages);
        }).catch(function () {
          if (seq !== state.seq) return;
          zone.textContent = 'speech:detection unavailable | conversation';
        });
      }, DEBOUNCE_MS);
    });
  }

  function bindAll(root) {
    FIELDS.forEach(function (f) {
      var scope = root || document;
      var nodes = scope.querySelectorAll ? scope.querySelectorAll(f.input) : [];
      for (var i = 0; i < nodes.length; i++) {
        var input = nodes[i];
        var parent = input.closest('[data-wt-pane]') || document;
        attach(input, one(f.mode, parent) || one(f.mode, document));
      }
    });
  }

  bindAll(document);
  if (window.MutationObserver) {
    var observer = new MutationObserver(function () { bindAll(document); });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
}());
