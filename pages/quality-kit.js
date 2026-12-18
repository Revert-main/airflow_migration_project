/* ---------------------------------------------------------------------------
   quality-kit.js — shared page-quality tool (injected into every HTML page)
   Checks: charset, viewport, title, lang, alt, duplicate ids, empty links,
   H1, broken internal links, runtime JS errors. Renders a score badge.
   Disable per page: <script>window.QUALITY_KIT=false</script> before this file
   --------------------------------------------------------------------------- */
(function () {
    'use strict';
    if (window.__QUALITY_KIT__) return;
    window.__QUALITY_KIT__ = true;
    if (window.QUALITY_KIT === false) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    var issues = [];      // {sev, msg}
    var jsErrors = 0;
    var badge = null, panel = null, style = null, open = false;

    function add(sev, msg) { issues.push({ sev: sev, msg: msg }); }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

    function collect() {
        issues = [];
        var d = document, i;
        if (!d.querySelector('meta[charset]')) add('meta', 'missing <meta charset="utf-8">');
        if (!d.querySelector('meta[name="viewport"]')) add('meta', 'missing viewport meta');
        if (!(d.title || '').trim()) add('meta', 'empty <title>');
        if (!d.documentElement.getAttribute('lang')) add('meta', '<html> has no lang attribute');

        var imgs = d.querySelectorAll('img'), noAlt = 0;
        for (i = 0; i < imgs.length; i++) if (!imgs[i].hasAttribute('alt')) noAlt++;
        if (noAlt) add('a11y', noAlt + ' <img> without alt');

        var seen = {}, dup = 0;
        var withId = d.querySelectorAll('[id]');
        for (i = 0; i < withId.length; i++) {
            var id = withId[i].id;
            if (seen[id]) dup++;
            seen[id] = 1;
        }
        if (dup) add('dom', dup + ' duplicate id attribute(s)');

        var empties = 0, anchors = d.querySelectorAll('a[href]');
        for (i = 0; i < anchors.length; i++) {
            var h = (anchors[i].getAttribute('href') || '').trim();
            if (h === '' || h === '#') empties++;
        }
        if (empties) add('link', empties + ' link(s) with empty href');

        if (!d.querySelector('h1')) add('semantics', 'no <h1> on the page');
        if (jsErrors) add('js', jsErrors + ' runtime JS error(s) — see console');
        return issues;
    }

    function score() {
        var n = 100;
        for (var i = 0; i < issues.length; i++) {
            var s = issues[i].sev;
            n -= (s === 'js' || s === 'link') ? 8 : (s === 'a11y' ? 3 : 5);
            if (n < 0) n = 0;
        }
        return n;
    }

    function ensureStyle() {
        if (style) return;
        style = document.createElement('style');
        style.id = 'quality-kit-style';
        style.textContent =
            /* Stacked above Bot-Photal's corner tab (bottom:16). Three widgets used to sit on
               the same pixels — the quality badge, the sara dock and Bot-Photal — so on chat
               pages they read as one broken control. */
            '#qk-badge{position:fixed;right:14px;bottom:64px;z-index:2147483000;display:flex;align-items:center;gap:7px;' +
            'padding:6px 11px;border-radius:999px;font:600 11px/1 Consolas,"Segoe UI",Kanit,monospace;cursor:pointer;' +
            'background:#181818;color:#ccc;border:1px solid #3c3c3c;box-shadow:0 4px 14px rgba(0,0,0,.45);user-select:none}' +
            '#qk-badge .dot{width:7px;height:7px;border-radius:50%;background:#4ec9b0}' +
            '#qk-panel{position:fixed;right:14px;bottom:104px;z-index:2147483000;width:320px;max-height:52vh;overflow:auto;display:none;' +
            'background:#252526;border:1px solid #3c3c3c;border-radius:6px;box-shadow:0 8px 26px rgba(0,0,0,.5);' +
            'font:12px/1.5 "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;color:#ccc}' +
            '#qk-panel h4{margin:0;padding:9px 12px;font-size:11px;letter-spacing:1px;text-transform:uppercase;' +
            'color:#858585;background:#181818;border-bottom:1px solid #3c3c3c;position:sticky;top:0}' +
            '#qk-panel li{padding:7px 12px;border-bottom:1px solid #2d2d30;list-style:none;display:flex;gap:8px;align-items:flex-start}' +
            '#qk-panel li:last-child{border-bottom:0}' +
            '#qk-panel .sev{font-size:9px;padding:2px 6px;border-radius:3px;background:#0e639c;color:#fff;flex:none;text-transform:uppercase}' +
            '#qk-panel .ok{padding:14px 12px;color:#4ec9b0}';
        (document.head || document.documentElement).appendChild(style);
    }

    function render() {
        ensureStyle();
        if (!badge) {
            badge = document.createElement('div');
            badge.id = 'qk-badge';
            badge.title = 'page quality — click for details';
            badge.addEventListener('click', function () {
                open = !open;
                if (open) renderPanel();
                if (panel) panel.style.display = open ? 'block' : 'none';
            });
            document.body.appendChild(badge);
        }
        var sc = score(), col = sc >= 90 ? '#4ec9b0' : (sc >= 75 ? '#dcdcaa' : '#f48771');
        /* Readable from outside this closure, so the report-to-bot block at the
           end of this file can see what the badge sees (issues arrive late —
           the link check finishes ~5s after load — so this is refreshed on
           every render, not snapshotted once). */
        window.__QK_STATE__ = { score: sc, issues: issues.slice(), jsErrors: jsErrors, path: location.pathname };
        badge.innerHTML = '<span class="dot" style="background:' + col + '"></span>' +
            '<span style="color:' + col + '">Q ' + sc + '</span>' +
            '<span style="color:#858585;font-weight:400">' + (issues.length ? issues.length + ' issue' + (issues.length > 1 ? 's' : '') : 'clean') + '</span>';
        badge.querySelector('.dot').style.background = col;
        if (open) renderPanel();
    }

    function renderPanel() {
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'qk-panel';
            document.body.appendChild(panel);
        }
        var html = '<h4>page quality · ' + esc(location.pathname) + '</h4>';
        if (!issues.length) html += '<div class="ok">✓ no issues found</div>';
        else {
            html += '<ul>';
            for (var i = 0; i < issues.length; i++) {
                html += '<li><span class="sev">' + esc(issues[i].sev) + '</span><span>' + esc(issues[i].msg) + '</span></li>';
            }
            html += '</ul>';
        }
        panel.innerHTML = html;
    }

    function checkLinks() {
        // same-origin only, capped — reports 404s without leaving the page
        var seen = {}, list = [], anchors = document.querySelectorAll('a[href]');
        for (var i = 0; i < anchors.length && list.length < 12; i++) {
            try {
                var u = new URL(anchors[i].href, location.href);
                if (u.origin !== location.origin || u.hash) continue;
                if (seen[u.pathname]) continue;
                seen[u.pathname] = 1;
                list.push(u.pathname);
            } catch (e) { /* bad url */ }
        }
        var pending = list.length;
        if (!pending) return;
        list.forEach(function (p) {
            var x = new XMLHttpRequest();
            x.open('HEAD', p, true);
            x.timeout = 4000;
            x.onreadystatechange = function () {
                if (x.readyState !== 4) return;
                if (x.status >= 400) add('link', 'broken link → ' + p + ' (' + x.status + ')');
                if (--pending === 0) render();
            };
            x.ontimeout = function () {
                if (x.readyState !== 4) { add('link', 'link timeout → ' + p); if (--pending === 0) render(); }
            };
            try { x.send(); } catch (e) { if (--pending === 0) render(); }
        });
    }

    function start() {
        try {
            window.addEventListener('error', function () { jsErrors++; if (badge) render(); }, true);
            window.addEventListener('unhandledrejection', function () { jsErrors++; if (badge) render(); }, true);
            collect();
            render();
            if (document.readyState === 'complete') setTimeout(checkLinks, 1200);
            else window.addEventListener('load', function () { setTimeout(checkLinks, 1200); });
        } catch (e) { /* never break the host page */ }
    }
})();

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

/* ---------------------------------------------------------------------------
   report-to-bot (appended 2026-12-16)

   The detector used to end at the badge: a page that could not run
   thai-text.js, threw at runtime or carried broken links showed a number to
   whoever happened to look, and nothing else happened. The repair channels
   already existed -- localhost_sentry writes POST /api/truth/note (the shift
   ledger every bot reads) and POST /api/our-chat, and a truth note also fans
   out to the Windows/Mint/Web notifications -- so this closes the gap between
   detector and dispatcher: one report per path per session, ~6s after load,
   once the link check (load + 1.2s, 4s timeouts) has had time to finish.

   What gets reported: thai-text.js not having run, runtime JS errors, broken
   internal links -- actionable faults. Meta/a11y nits stay in the badge; a
   ledger full of "missing alt" would drown the work a bot can actually act on.

   fileAuth lets LAN callers straight through. From the internet the POST needs
   the page's token, so the tokens these pages already keep in localStorage
   ride along. A report that cannot be sent is swallowed: reporting must never
   break the host page.
   --------------------------------------------------------------------------- */
(function () {
    'use strict';
    if (window.__QK_REPORT__) return;
    window.__QK_REPORT__ = true;

    var REPORTED = {};

    function token() {
        try {
            return localStorage.getItem('opsToken') || localStorage.getItem('saraWebToken') ||
                   localStorage.getItem('hubToken') || localStorage.getItem('consoleToken') ||
                   localStorage.getItem('gsToken') || '';
        } catch (e) { return ''; }
    }

    function post(url, body) {
        var u = url, t = token();
        if (t) u += (url.indexOf('?') >= 0 ? '&' : '?') + 'token=' + encodeURIComponent(t);
        try {
            fetch(u, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            }).catch(function () { /* offline, 401 or route gone: the badge already shows it */ });
        } catch (e) { /* same */ }
    }

    function problems() {
        var out = [], st = window.__QK_STATE__ || {}, i;
        if (!document.documentElement.hasAttribute('data-thai-fixed')) {
            out.push('thai-text.js did not run — Thai text keeps its Latin tracking/uppercase (banner is showing)');
        }
        var list = st.issues || [];
        for (i = 0; i < list.length; i++) {
            if (list[i].sev === 'js') out.push(list[i].msg + ' — see console');
            if (list[i].sev === 'link') out.push(list[i].msg);
        }
        return out;
    }

    function report() {
        try {
            var path = location.pathname;
            if (REPORTED[path]) return;
            var p = problems();
            if (!p.length) return;
            REPORTED[path] = 1;
            var st = window.__QK_STATE__ || {};
            var id = 'quality:' + path;
            var body = '[quality-kit] page problem on ' + path + ': ' + p.join(' · ') +
                '\nBots: @what + @whatisthis · repair agent: what + whatisthis · id=' + id +
                '\nVerify the fault is still real first, then make the minimal fix; answer FIXED <path> or SKIP <path> <reason>.';
            post('/api/truth/note', {
                text: body.slice(0, 4000),
                kind: 'work',
                source: 'quality-kit',
                actor: 'quality-kit',
                agent: 'what + whatisthis',
                meta: { path: path, score: st.score == null ? null : st.score, problems: p.slice(0, 10) }
            });
            post('/api/our-chat', { role: 'user', content: body });
        } catch (e) { /* a reporter that throws must not take the page with it */ }
    }

    function schedule() {
        setTimeout(report, 6000);
    }
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule);
})();

// time: real 2026-10-26T15:11:22.452Z  |  warped 2026-10-26T15:13:12.604Z (+00:01:50.152)  |  5.0x  |  saved 110.152s  |  real 00:00:55.076  |  modelled 00:02:45.228  |  timesession: saved by the session that wrote it
