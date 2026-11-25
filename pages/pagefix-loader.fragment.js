
/* ---------------------------------------------------------------------------
   pagefix loader (appended 2026-10-07)

   Why this lives at the end of quality-kit.js: that is the one file the portal
   injects into every HTML page on its own -- chocolate_server/server.cjs:483
   adds <script src="/quality-kit.js" defer> before </body> -- so this reaches
   port 80, the portal's own port, without touching server.cjs and without a
   portal restart. It is served with res.sendFile, so the file on disk is what
   runs on the next request.

   The payloads are not written by hand. `~/extract-pagefix-assets.py` takes
   what the Python modules ytfix/faders/photalfix/carfix/wtpanel inject into
   /whoisthis, /bot and /dashboard and writes them out as pages/pagefix-*.
   Measured 2026-10-07: those blocks are byte-identical across every page a
   module applies to, which is what makes serving them as assets honest rather
   than a snapshot.

   Which pages get which, matches localsync.py EXPECTED_MARKERS exactly:
     /whoisthis   ytfix faders photalfix carfix wtpanel
     /bot         photalfix carfix wtpanel
     /dashboard   photalfix carfix wtpanel

   Disable: <script>window.PAGEFIX=false</script> before this file.

   NOT included: ytfix also rewrites the page's own inline script, inserting
   "-nocookie" into a YouTube embed URL. That is a change to HTML source, and
   a browser cannot be handed a corrected copy of inline script text that has
   already executed. It still needs the proxy on :8081. See the note in
   knowledge/ubuntu-vm/localsync-restore-2026-10-07.md.
   --------------------------------------------------------------------------- */
(function () {
    'use strict';
    if (window.__PAGEFIX__) return;
    window.__PAGEFIX__ = true;
    if (window.PAGEFIX === false) return;

    // [cssUrl, styleId] and [jsUrl, scriptId]; the id keeps localsync's marker
    // grep working against port 80 exactly as it does against :8081.
    var PLAN = {
        '/whoisthis': {
            css: [['/pagefix-faders.css', 'pagefix-faders'],
                  ['/pagefix-carfix.css', 'pagefix-carfix'],
                  ['/pagefix-wtpanel.css', 'pagefix-wtpanel']],
            js: [['/pagefix-ytfix.js', ''],
                 ['/pagefix-faders.js', ''],
                 ['/pagefix-photalfix.js', ''],
                 ['/pagefix-carfix.js', 'pagefix-carfix-js'],
                 ['/pagefix-wtpanel.js', '']]
        },
        '/bot': {
            css: [['/pagefix-carfix.css', 'pagefix-carfix'],
                  ['/pagefix-wtpanel.css', 'pagefix-wtpanel']],
            js: [['/pagefix-photalfix.js', ''],
                 ['/pagefix-carfix.js', 'pagefix-carfix-js'],
                 ['/pagefix-wtpanel.js', '']]
        },
        '/dashboard': {
            css: [['/pagefix-carfix.css', 'pagefix-carfix'],
                  ['/pagefix-wtpanel.css', 'pagefix-wtpanel']],
            js: [['/pagefix-photalfix.js', ''],
                 ['/pagefix-carfix.js', 'pagefix-carfix-js'],
                 ['/pagefix-wtpanel.js', '']]
        }
    };

    /* Port 80 used to stop here unless the path was one of the three named
       above, so every other page kept the original carousel while :8081 got the
       fix -- localsync saw "markers: []" on the portal for exactly this reason.
       A page that carries none of these elements gets a no-op, so applying the
       full set everywhere is safe and puts both entry points in step. */
    if (!PLAN['*']) {
        PLAN['*'] = {
            css: [['/pagefix-faders.css', 'pagefix-faders'],
                  ['/pagefix-carfix.css', 'pagefix-carfix'],
                  ['/pagefix-wtpanel.css', 'pagefix-wtpanel']],
            js: [['/pagefix-ytfix.js', ''],
                 ['/pagefix-faders.js', ''],
                 ['/pagefix-photalfix.js', ''],
                 ['/pagefix-carfix.js', 'pagefix-carfix-js'],
                 ['/pagefix-wtpanel.js', '']]
        };
    }
    var plan = PLAN[location.pathname] || PLAN['*'];

    // The proxy on :8081 injects the same fixes. If a page came through it,
    // the style/script elements are already there and a second copy would mean
    // two watchdogs and two observers racing over the same DOM. Skip what is
    // already present rather than duplicating it.
    function already(id) { return id && document.getElementById(id) !== null; }

    function addStyle(url, id) {
        if (already(id)) return Promise.resolve();
        return fetch(url, { cache: 'force-cache' })
            .then(function (r) { return r.ok ? r.text() : null; })
            .then(function (css) {
                if (!css) return;
                var el = document.createElement('style');
                if (id) el.id = id;
                el.textContent = css;
                document.head.appendChild(el);
            })
            .catch(function () { /* a missing fix must not break the page */ });
    }

    function addScript(url, id) {
        if (already(id)) return Promise.resolve();
        return fetch(url, { cache: 'force-cache' })
            .then(function (r) { return r.ok ? r.text() : null; })
            .then(function (src) {
                if (!src) return;
                var el = document.createElement('script');
                if (id) el.id = id;
                el.textContent = src;
                document.body.appendChild(el);
            })
            .catch(function () { /* same */ });
    }

    // Sequential, and in the order portal_proxy.patch() applies the modules,
    // because two of them observe the DOM the first one changes.
    var chain = Promise.resolve();
    plan.css.forEach(function (p) { chain = chain.then(function () { return addStyle(p[0], p[1]); }); });
    plan.js.forEach(function (p) { chain = chain.then(function () { return addScript(p[0], p[1]); }); });
    chain.then(function () { window.__PAGEFIX_DONE__ = true; });
})();

// time: real 2026-10-26T15:11:22.417Z  |  warped 2026-10-26T15:13:12.499Z (+00:01:50.083)  |  5.0x  |  saved 110.083s  |  real 00:00:55.041  |  modelled 00:02:45.124  |  timesession: saved by the session that wrote it
