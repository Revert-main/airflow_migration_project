/* photalfix: retry the turn the gateway will never answer */
(function () {
  'use strict';
  var MAX = 3;
  /* Shown in the tab title while a retry is in flight. See note() below. */
  var LABEL = 'retrying';
  var real = window.fetch;
  if (!real || real.__photalfix) return;

  function deadShape(j) {
    /* No text, not the fast path, and a session id to abandon: the gateway
       fallback, which never produces a token. Polling it is what the page does
       next, and that poll is the part that never ends. */
    return j && !j.text && !j.fast && !!j.id;
  }

  function note(n) {
    /* A silent retry looks exactly like one slow answer, which is the thing
       being fixed. The tab title is the only place that does not fight the
       page's own layout.
       LABEL is a user-visible string, not source documentation. It is English
       to keep this file free of Thai script; the portal's own UI is still Thai,
       so change it back if the mixed language reads badly in the tab. */
    try {
      document.title = (n > 1 ? '(' + LABEL + ' ' + n + '/' + MAX + ') ' : '') +
                       document.title.replace(/^\(\S+ \/\d+\) /, '');
    } catch (e) {}
  }

  window.fetch = function (input, init) {
    var url = (typeof input === 'string') ? input : (input && input.url) || '';
    if (url.indexOf('/api/botphotal/chat') === -1) {
      return real.apply(window, arguments);
    }
    function attempt(n) {
      return real.call(window, input, init).then(function (res) {
        return res.clone().json().then(function (j) {
          if (!deadShape(j) || n >= MAX) return res;
          note(n + 1);
          return real.call(window, '/api/botphotal/abort', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: j.id }),
            credentials: 'same-origin'
          }).catch(function () {}).then(function () {
            return attempt(n + 1);
          });
        }, function () { return res; });
      });
    }
    return attempt(1);
  };
  window.fetch.__photalfix = true;
})();
