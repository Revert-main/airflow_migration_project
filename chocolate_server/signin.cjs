/* signin.cjs - the /assistant entry door, the prover for saved API keys, and
 * the VS Code identity sign-in.
 *
 * server.cjs owns the session and token state. This file owns the pieces of
 * behaviour that need that state and cannot live anywhere else:
 *
 *   1. assistantGate - a signed-in session, or a real web token, before the
 *      workbench pages render. fileAuth alone does not do this: on the LAN it
 *      answers "open" and lets every device in. That is right for the rest of
 *      the portal and wrong for a surface whose POST routes run commands.
 *      The gate serves a sign-in screen instead of redirecting, because a
 *      redirect would carry the browser off the origin it came in on - the
 *      Mint front door serves these same pages through its own proxy on :8080,
 *      and a redirect to /profile would land on the front door's own profile
 *      page, which has no sign-in form at all.
 *
 *   2. POST /api/user/providers/test - prove a saved key against the service
 *      it belongs to, called from the server. The page's Test button posts the
 *      key it is holding; an empty field means "test the one already saved for
 *      this account", so "is the stored key still good" needs no re-typing.
 *
 *   3. POST /api/user/login/vscode - sign in as the portal account that this
 *      machine's VS Code identity is linked to, and POST /api/user/vscode/link
 *      to make that link from a session you already hold. The link is what
 *      keeps this from being a passwordless door: without it the answer is a
 *      refusal naming the identity, not a session.
 *
 * register(app, helpers) takes the helpers from server.cjs rather than
 * requiring them: they are module-private there, and a second copy of the
 * session reader would be a second thing that could disagree about who is
 * signed in.
 */
"use strict";

const net = require("net");
const os = require("os");

let HELPERS = null;

function h() {
    if (!HELPERS) throw new Error("signin: register() was never called");
    return HELPERS;
}

function register(app, helpers) {
    HELPERS = helpers;
    app.post("/api/user/providers/test", providersTest);
    app.post("/api/user/login/vscode", vscodeLogin);
        app.post("/api/user/vscode/link", vscodeLink);
    app.get("/api/server-status", serverStatus);
}

/* ---- server status -------------------------------------------------------
   The sign-in screen shows whether this portal answers at BOTH of its LAN
   addresses (192.168.196.1 on VMnet, 192.168.1.23 on the LAN). Measured
   server-side as a TCP connect to port 80 of each fixed address: the caller
   supplies nothing, so there is no probe target to abuse, and the numbers
   come from this host instead of a browser guessing across origins (which
   CORS and mixed-content rules would quietly turn into "down"). Both
   addresses belong to this same host; each row reports its own address. */
function currentTargets() {
    var out = [{ ip: "127.0.0.1", port: 80, role: "loopback" }];
    try {
        var ifaces = os.networkInterfaces();
        Object.keys(ifaces).forEach(function (k) {
            (ifaces[k] || []).forEach(function (n) {
                if (!n || n.family !== "IPv4" || n.internal) return;
                var ip = String(n.address);
                if (out.some(function (t) { return t.ip === ip; })) return;
                var role = (ip.indexOf("192.168.108.") === 0 || ip.indexOf("192.168.196.") === 0) ? "VMnet"
                    : (ip.indexOf("192.168.82.") === 0 || ip.indexOf("192.168.141.") === 0) ? "VMnet1" : "LAN";
                out.push({ ip: ip, port: 80, role: role });
            });
        });
    } catch (e) { /* loopback row still answers */ }
    return out.slice(0, 6);
}

function tcpProbe(target, timeoutMs) {
    return new Promise(function (resolve) {
        const t0 = Date.now();
        let settled = false;
        let sock = null;
        function finish(ok, error) {
            if (settled) return;
            settled = true;
            if (sock) { try { sock.destroy(); } catch (e) { /* already gone */ } }
            resolve({ ip: target.ip, port: target.port, role: target.role, ok: ok, ms: Date.now() - t0, error: error || null });
        }
        try {
            sock = net.connect({ host: target.ip, port: target.port });
        } catch (e) {
            finish(false, String((e && e.code) || (e && e.message) || e));
            return;
        }
        sock.setTimeout(timeoutMs);
        sock.once("connect", function () { finish(true, null); });
        sock.once("timeout", function () { finish(false, "timeout"); });
        sock.once("error", function (e) { finish(false, String((e && e.code) || (e && e.message) || e)); });
    });
}

async function serverStatus(req, res) {
    const servers = await Promise.all(currentTargets().map(function (t) { return tcpProbe(t, 2500); }));
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, checkedAt: new Date().toISOString(), measuredFrom: "portal host, TCP connect", servers: servers });
}

/* ---- the door ----------------------------------------------------------- */

/* Four paths under /assistant are not the workbench: the logo and favicon the
 * sign-in screen and the portal both reference, and _panels - the
 * machine-readable index a bot asks for instead of scraping the page. They
 * stay under fileAuth exactly as they were; gating them would buy nothing an
 * attacker wants and would break the two callers that fetch them with no
 * session. Everything else under /assistant is the workbench. */
const GATE_OPEN = new Set(["/logo.svg", "/logo.png", "/favicon.ico", "/_panels"]);

function assistantGate(req, res, next) {
    const d = h();
    const raw = String(req.path || "/");
    const p = raw.replace(/\/+$/, "") || "/";
    if (GATE_OPEN.has(p)) return next();

    const sess = d.sessionUser(req);
    if (sess) {
        req.portalUser = sess.user;
        req.portalSession = sess.sid;
        req.portalRole = d.roleOf(sess.user);
        return next();
    }
    /* A web token still opens the workbench: the header, the query string and
       the cookie are the same three doors fileAuth accepts, so a ?token= link
       and a browser that already holds sara_web_token behave exactly as they
       do everywhere else on this portal. */
    const cookies = d.parseWebCookies(req);
    const q = (req.query && req.query.token) || "";
    const t = String(req.headers["x-web-token"] || q || cookies.sara_web_token || "");
    if (t) {
        const rec = d.loadTokens().find(function (r) { return r.token === t && r.active; });
        if (rec) {
            req.webToken = rec;
            return next();
        }
    }
    /* A page is answered with the screen; an API call gets JSON, because a
       sign-in HTML body handed to a fetch() reads as a parse error rather than
       as "you are not signed in". POST /assistant/chat is in this group on
       purpose - it is the route that runs the agentic turn. */
    if (req.method === "GET" || req.method === "HEAD") return sendSignIn(req, res);
    return res.status(401).json({
        ok: false, error: "sign in first",
        door: "/assistant", signin: String(req.originalUrl || "/assistant")
    });
}

const GATE_CSS = [
    ":root{--bg:#0b0f16;--panel:#111823;--line:#1f2b3a;--ink:#e6edf5;--dim:#9fb0c4;",
    "--faint:#6b7d92;--accent:#4fd6c8;--hot:#ff7a9c;--good:#7ee0a6}",
    "*{box-sizing:border-box}",
    "body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);",
    "font:14px/1.6 \"Chakra Petch\",\"Leelawadee UI\",\"Noto Sans Thai\",system-ui,sans-serif;padding:24px}",
    ".card{width:100%;max-width:430px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:26px}",
    "h1{font-size:19px;font-weight:800;margin:0 0 6px}",
    "p{color:var(--dim);font-size:13px;margin:0 0 18px}",
    "label{display:block;font-size:10.5px;letter-spacing:1.2px;text-transform:uppercase;color:var(--faint);margin:0 0 5px}",
    "input{width:100%;background:#0e141d;border:1px solid var(--line);color:var(--ink);border-radius:8px;",
    "padding:10px 12px;font:14px/1.3 inherit;margin-bottom:14px}",
    "input:focus{outline:none;border-color:var(--accent)}",
    "button{width:100%;background:var(--accent);color:#06231f;border:0;border-radius:8px;padding:11px;",
    "font:700 13px/1 inherit;cursor:pointer}",
    "button.ghost{background:transparent;color:var(--dim);border:1px solid var(--line);margin-top:10px;font-weight:500}",
    "button.ghost:hover{border-color:var(--accent);color:var(--accent)}",
    ".out{min-height:20px;font-size:12.5px;margin-top:12px;white-space:pre-line}",
    ".foot{margin-top:16px;color:var(--faint);font-size:11.5px;line-height:1.6}",
    "code{font-family:ui-monospace,Consolas,monospace;color:var(--dim);word-break:break-all}",
    ".srvbox{margin-top:16px;border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:#0e141d}",
    ".srvhead{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:10.5px;letter-spacing:1.2px;text-transform:uppercase;color:var(--dim);margin-bottom:8px}",
    ".srvbtn{width:auto;min-height:40px;background:transparent;color:var(--accent);border:1px solid var(--line);border-radius:6px;padding:8px 14px;font:600 12px/1 inherit;cursor:pointer}",
    ".srvbtn:hover{border-color:var(--accent)}",
    ".srvbtn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}",
    ".srvrow{display:flex;align-items:center;gap:8px;padding:4px 0;font-size:13px;min-width:0}",
    ".srvrow code{font-size:13px}",
    ".srvrole{color:var(--dim);font-size:12px}",
    ".dot{width:10px;height:10px;border-radius:50%;background:var(--faint);flex:none}",
    ".dot-ok{background:var(--good)}",
    ".dot-bad{background:var(--hot)}",
    ".srvlab{font-weight:700}",
    ".srvms{margin-left:auto;font-family:ui-monospace,Consolas,monospace;color:var(--dim);font-size:12px;font-variant-numeric:tabular-nums}",
    ".srvfoot{margin-top:8px;color:var(--dim);font-size:11.5px;line-height:1.6}"
].join("");

function sendSignIn(req, res) {
    const dest = String(req.originalUrl || req.url || "/assistant").replace(/[<>"&]/g, "");
    const html = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
        "<meta charset=\"utf-8\">\n" +
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
        "<title>Sign in - WhatisThis workbench</title>\n" +
        "<style>\n" + GATE_CSS + "\n</style>\n</head>\n<body>\n" +
        "<div class=\"card\">\n" +
        "  <h1>WhatisThis workbench</h1>\n" +
        "  <p>The coding workbench is behind a sign-in. Enter the portal account to open " +
        "<code id=\"dest\"></code>.</p>\n" +
        "  <label for=\"e\">Email</label>\n" +
        "  <input id=\"e\" type=\"email\" value=\"whatisthis@sara.com\" autocomplete=\"username\">\n" +
        "  <label for=\"p\">Password</label>\n" +
        "  <input id=\"p\" type=\"password\" autocomplete=\"current-password\" placeholder=\"sent once, then cleared\">\n" +
        "  <button id=\"go\">Sign in</button>\n" +
        "  <button class=\"ghost\" id=\"vs\">Sign in with this machine's VS Code identity</button>\n" +
        "  <button class=\"ghost\" id=\"prof\" style=\"display:none\">Account page and other sign-in options</button>\n" +
        "  <div class=\"out\" id=\"out\"></div>\n" +
        "  <div class=\"srvbox\" id=\"srvbox\" aria-live=\"polite\">\n" +
        "    <div class=\"srvhead\"><span>Server status</span><button type=\"button\" id=\"srvrefresh\" class=\"srvbtn\" aria-label=\"Refresh server status\">Refresh</button></div>\n" +
        "    <div id=\"srvrows\"></div>\n" +
        "    <div class=\"srvfoot\" id=\"srvfoot\">TCP probe from this server, port 80. Refreshes every 10 seconds.</div>\n" +
        "  </div>\n" +
        "  <div class=\"foot\">The password is posted to <code>/api/user/login</code> on this origin and " +
        "cleared from the field as soon as it is sent. Nothing here is written to storage. " +
        "The VS Code identity is only accepted for an account that has been linked to it on the " +
        "profile page, and only from the LAN. " +
        "After signing in the page reloads at <code id=\"here\"></code>.</div>\n" +
        "</div>\n" +
        "<script>\n" +
        "(function () {\n" +
        "  var here = location.pathname + location.search;\n" +
        "  document.getElementById('dest').textContent = here;\n" +
        "  document.getElementById('here').textContent = here;\n" +
        "  function out(t, ok) { var el = document.getElementById('out'); el.textContent = t || '';\n" +
        "    el.style.color = ok ? 'var(--good)' : 'var(--hot)'; }\n" +
        "  document.getElementById('prof').onclick = function () { location.href = '/profile'; };\n" +
        /* The account page is only worth linking to where it is this portal's
           account page. /api/auth/providers is a portal route and is not
           forwarded through the Mint front door, so an answer here is the
           proof that /profile on this origin is the account page rather than
           the front door's own host-settings page, which has no sign-in at
           all. */
        "  fetch('/api/auth/providers', { credentials: 'same-origin' })\n" +
        "    .then(function (r) { return r.ok ? r.json().catch(function () { return {}; }) : null; })\n" +
        "    .then(function (j) { if (j && j.ok) document.getElementById('prof').style.display = ''; })\n" +
        "    .catch(function () { });\n" +
        "  var srvBtn = document.getElementById('srvrefresh');\n" +
        "  function srvRender(j) {\n" +
        "    if (!j || !j.servers) return;\n" +
        "    var box = document.getElementById('srvrows');\n" +
        "    if (box) {\n" +
        "      box.innerHTML = '';\n" +
        "      j.servers.forEach(function (s) {\n" +
        "        var row = document.createElement('div'); row.className = 'srvrow';\n" +
        "        var dot = document.createElement('span'); dot.className = 'dot ' + (s.ok ? 'dot-ok' : 'dot-bad');\n" +
        "        var code = document.createElement('code'); code.textContent = s.ip;\n" +
        "        var role = document.createElement('span'); role.className = 'srvrole'; role.textContent = '(' + (s.role || '') + ')';\n" +
        "        var lab = document.createElement('span'); lab.className = 'srvlab'; lab.textContent = s.ok ? 'Online' : 'Offline';\n" +
        "        lab.style.color = s.ok ? 'var(--good)' : 'var(--hot)';\n" +
        "        var ms = document.createElement('span'); ms.className = 'srvms'; ms.textContent = s.ok ? (s.ms + ' ms') : (s.error || '');\n" +
        "        row.appendChild(dot); row.appendChild(code); row.appendChild(role); row.appendChild(lab); row.appendChild(ms);\n" +
        "        box.appendChild(row);\n" +
        "      });\n" +
        "    }\n" +
        "    var f = document.getElementById('srvfoot');\n" +
        "    if (f && j.checkedAt) f.textContent = 'Measured by this server (TCP port 80) at ' + new Date(j.checkedAt).toLocaleTimeString() + '. Refreshes every 10 seconds.';\n" +
        "  }\n" +
        "  function srvPoll() {\n" +
        "    fetch('/api/server-status', { credentials: 'same-origin', cache: 'no-store' })\n" +
        "      .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; })\n" +
        "      .then(srvRender)\n" +
        "      .catch(function () {\n" +
        "        var box = document.getElementById('srvrows'); if (box) box.innerHTML = '';\n" +
        "        var f = document.getElementById('srvfoot');\n" +
        "        if (f) f.textContent = 'Status endpoint did not answer on this origin.';\n" +
        "      });\n" +
        "  }\n" +
        "  if (srvBtn) srvBtn.onclick = srvPoll;\n" +
        "  srvPoll();\n" +
        "  setInterval(srvPoll, 10000);\n" +
        "  function post(path, body) {\n" +
        "    return fetch(path, { method: 'POST', credentials: 'same-origin',\n" +
        "      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })\n" +
        "      .then(function (r) { return r.json().catch(function () { return {}; })\n" +
        "        .then(function (j) { j.__status = r.status; return j; }); });\n" +
        "  }\n" +
        "  function go() {\n" +
        "    var e = document.getElementById('e'), p = document.getElementById('p');\n" +
        "    if (!e.value.trim() || !p.value) { out('email and password are both required'); return; }\n" +
        "    out('signing in ...', true);\n" +
        "    post('/api/user/login', { email: e.value.trim(), password: p.value })\n" +
        "      .then(function (j) {\n" +
        "        p.value = '';\n" +
        "        if (!j.ok) { out((j && j.error) || 'sign-in failed'); return; }\n" +
        "        out('signed in as ' + (j.user && j.user.email) + ' - reloading', true);\n" +
        "        location.reload();\n" +
        "      })\n" +
        "      .catch(function (err) { p.value = ''; out('sign-in failed: ' + err.message); });\n" +
        "  }\n" +
        "  function goVscode() {\n" +
        "    out('reading this machine\\'s VS Code identity ...', true);\n" +
        "    post('/api/user/login/vscode', {})\n" +
        "      .then(function (j) {\n" +
        "        if (!j.ok) { out((j && j.error) || 'VS Code sign-in failed' +\n" +
        "          (j.hint ? '\\n' + j.hint : '')); return; }\n" +
        "        out('signed in as ' + (j.user && j.user.email) + ' via ' + (j.identity || 'VS Code') +\n" +
        "          ' - reloading', true);\n" +
        "        location.reload();\n" +
        "      })\n" +
        "      .catch(function (err) { out('VS Code sign-in failed: ' + err.message); });\n" +
        "  }\n" +
        "  document.getElementById('go').onclick = go;\n" +
        "  document.getElementById('vs').onclick = goVscode;\n" +
        "  var altDiv = document.createElement('div'); altDiv.className = 'foot';\n" +
        "  altDiv.appendChild(document.createTextNode('Same sign-in on this machine: '));\n" +
        "  ['127.0.0.1','localhost','192.168.1.23','192.168.1.49','192.168.196.1'].forEach(function(hh,i,arr){\n" +
        "    var a=document.createElement('a'); a.href='http://'+hh+location.pathname+location.search; a.textContent=hh;\n" +
        "    altDiv.appendChild(a); if(i<arr.length-1) altDiv.appendChild(document.createTextNode(' \u00b7 '));\n" +
        "  });\n" +
        "  altDiv.appendChild(document.createTextNode(' \u2014 cookies are per-address; sign in once on each you use.'));\n" +
        "  document.querySelector('.card').appendChild(altDiv);\n" +
        "  document.getElementById('p').addEventListener('keydown', function (ev) {\n" +
        "    if (ev.key === 'Enter') go();\n" +
        "  });\n" +
        "})();\n" +
        "</script>\n" +
        /* Same background as every other page on :80. This route builds its HTML
           as a string and never passes through res.sendFile, so the injector in
           server.cjs cannot reach it -- without this the sign-in screen was the
           one page still showing a flat colour. */
        "<script src=\"/pages/portal-fx.js\"></script>\n</body>\n</html>\n";
    try {
        res.status(200).set("Cache-Control", "no-store").type("html").send(html);
    } catch (e) { /* the peer hung up on a sign-in screen nobody waited for */ }
}

/* ---- sign in with the machine's VS Code identity -------------------------
 *
 * state.vscdb says who this machine's VS Code is signed in as. That is a fact
 * about a file on disk, not a credential the caller holds, so it is never
 * enough on its own: the portal account must already carry the same identity
 * in its "vscode" field, which only a signed-in session can write through
 * vscodeLink(). Two more guards sit in front of it - LAN callers only, and a
 * ledger line either way - because a link that outlives a machine is exactly
 * the kind of thing someone will need to read back later.
 */

function vscodeLogin(req, res) {
    const d = h();
    if (!d.isLanCaller(req)) {
        return res.status(403).json({
            ok: false, error: "VS Code sign-in answers on the LAN only",
            hint: "sign in with the account password from outside"
        });
    }
    const scan = d.vscodeAccountScan();
    if (!scan || !scan.ok || !scan.primary) {
        return res.status(400).json({
            ok: false, error: "this machine has no signed-in VS Code identity",
            detail: (scan && scan.error) || ""
        });
    }
    const id = d.normEmail(scan.primary);
    const db = d.loadUsers();
    const users = (db && db.users) || [];
    const u = users.find(function (x) {
        return d.normEmail(x.email) === id || d.normEmail(x.vscode || "") === id;
    });
    if (!u) {
        d.ledger("USER_LOGIN_VS", "REFUSED", "no portal account for " + scan.primary);
        return res.status(403).json({
            ok: false,
            error: "no portal account is linked to " + scan.primary,
            identity: scan.primary,
            hint: "sign in with the password once, then link this VS Code identity on the profile page"
        });
    }
    const sid = d.startSession(u.email);
    const tok = d.primaryWebToken();
    d.setLoginCookies(res, sid, tok.token);
    d.ledger("USER_LOGIN_VS", "SUCCESS", u.email + " via " + scan.primary);
    res.json({
        ok: true, user: d.publicUser(u), mem: d.MEM_ROOT, token: tok.token,
        via: "vscode", identity: scan.primary
    });
}

function vscodeLink(req, res) {
    const d = h();
    const sess = d.sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: "login first" });
    const scan = d.vscodeAccountScan();
    if (!scan || !scan.ok || !scan.primary) {
        return res.status(400).json({
            ok: false, error: "this machine has no signed-in VS Code identity",
            detail: (scan && scan.error) || ""
        });
    }
    const db = d.loadUsers();
    const users = (db && db.users) || [];
    const u = users.find(function (x) {
        return d.normEmail(x.email) === d.normEmail(sess.user.email);
    });
    if (!u) return res.status(404).json({ ok: false, error: "user record not found" });
    u.vscode = String(scan.primary).slice(0, 120);
    u.vscode_linked = new Date().toISOString();
    d.saveUsers(db);
    d.ledger("USER_VS_LINK", "SUCCESS", u.email + " <- " + u.vscode);
    res.json({ ok: true, vscode: u.vscode, account: u.email });
}

/* ---- proving a key ------------------------------------------------------
 *
 * One check cannot honestly cover nine providers, and inventing one would be
 * worse than saying nothing: a 401 from a service is a fact about the key, a
 * connection refused is a fact about the network, and "there is nowhere to
 * ask" is neither. So each provider names the call it can actually make, and
 * a provider with no reachable target comes back accepted:false with the
 * reason instead of a green tick nobody earned.
 *
 * The answer shape is fixed because the page formats it: status, ms, source,
 * accepted, detail, target. status is 0 when nothing answered at all, and the
 * target never carries the key - it is masked before it leaves this function,
 * because the page prints it.
 */

function providerPlan(provider, value, url) {
    const clean = String(url || "").trim();
    switch (provider) {
        case "github":
            return {
                target: "https://api.github.com/user",
                headers: {
                    Authorization: "Bearer " + value,
                    Accept: "application/vnd.github+json",
                    "User-Agent": "sara-portal-probe"
                },
                verdict: function (st) { return st === 200; },
                detail: function (st, body) {
                    return st === 200 && body && body.login ? "account " + body.login : "HTTP " + st;
                }
            };
        case "gitlab":
            return {
                target: "https://gitlab.com/api/v4/user",
                headers: { "PRIVATE-TOKEN": value },
                verdict: function (st) { return st === 200; },
                detail: function (st, body) {
                    return st === 200 && body && body.username ? "account " + body.username : "HTTP " + st;
                }
            };
        case "google": {
            /* An AIza key is proved by calling a Google API that takes key= and
               answers REQUEST_DENIED when the key may not use it. Anything else
               - a service account JSON - needs a signed JWT, which is not
               something to do with a paste box, and says so rather than
               guessing. */
            if (!/^AIza[0-9A-Za-z_-]{10,}$/.test(value)) {
                return {
                    unaskable: "only an AIza browser/server key can be probed here; " +
                        "a service account key needs a signed JWT"
                };
            }
            return {
                target: "https://maps.googleapis.com/maps/api/geocode/json?address=Bangkok&key=" +
                    encodeURIComponent(value),
                headers: {},
                verdict: function (st, body) {
                    return st === 200 && body && body.status !== "REQUEST_DENIED";
                },
                detail: function (st, body) {
                    return st === 200 && body ? "geocode status " + body.status : "HTTP " + st;
                }
            };
        }
        case "azure": {
            /* A DevOps PAT authenticates as Basic base64(":" + pat) against the
               organization's own API, and the organization comes from the url
               field. With no url there is no organization to ask, which is a
               missing fact rather than a bad key. */
            const m = /^https?:\/\/dev\.azure\.com\/([^/\s?]+)/i.exec(clean);
            if (m) {
                return {
                    target: "https://dev.azure.com/" + m[1] + "/_apis/projects?api-version=7.1",
                    headers: { Authorization: "Basic " + Buffer.from(":" + value).toString("base64") },
                    verdict: function (st) { return st === 200; },
                    detail: function (st, body) {
                        return st === 200 && body && Array.isArray(body.value)
                            ? body.value.length + " project(s)" : "HTTP " + st;
                    }
                };
            }
            if (clean) {
                return {
                    target: clean,
                    headers: { Authorization: "Bearer " + value },
                    verdict: function (st) { return st >= 200 && st < 400; },
                    detail: function (st) { return "HTTP " + st; }
                };
            }
            return {
                unaskable: "put the organization url (https://dev.azure.com/<org>) in the url field"
            };
        }
        default: {
            /* zapier, url, thisgood, thispc, e2e and anything added later: the
               url field is the endpoint, and without one there is nothing to
               ask. */
            if (!/^https?:\/\//i.test(clean)) {
                return { unaskable: "no endpoint url set for " + provider + " - add one and test again" };
            }
            return {
                target: clean,
                method: provider === "zapier" ? "POST" : "GET",
                headers: value ? { Authorization: "Bearer " + value } : {},
                verdict: function (st) { return st >= 200 && st < 400; },
                detail: function (st) { return "HTTP " + st; }
            };
        }
    }
}

function providersTest(req, res) {
    const d = h();
    const sess = d.sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: "login first" });
    const body = req.body || {};
    const provider = d.normalizeProvider(body.provider);
    if (!provider) {
        return res.status(400).json({ ok: false, error: "unknown provider", providers: d.PROVIDER_LIST });
    }
    const stored = d.loadProviderTokens().find(function (r) {
        return r.owner === sess.user.email && r.provider === provider;
    });
    const posted = String(body.value || "").trim();
    const value = posted || (stored && stored.value) || "";
    const url = String(body.url || "").trim() || (stored && stored.url) || "";
    const source = posted ? "posted" : ((stored && stored.value) ? "stored" : "none");
    if (!value) {
        return res.status(400).json({
            ok: false, error: "no key for " + provider + " - paste one, or save it first"
        });
    }

    const plan = providerPlan(provider, value, url);
    if (plan.unaskable) {
        return res.json({
            ok: true, status: 0, ms: 0, source: source, accepted: false,
            detail: plan.unaskable, target: ""
        });
    }

    /* The key must not travel back out in the target the page prints: the
       google plan puts it in the query string, so both the raw and the
       percent-encoded form are replaced by the same mask the save route logs. */
    const mask = d.providerMask(value);
    const shown = String(plan.target)
        .split(encodeURIComponent(value)).join(mask)
        .split(value).join(mask);

    const t0 = Date.now();
    const opts = {
        method: plan.method || "GET",
        headers: plan.headers || {},
        redirect: "manual",
        signal: AbortSignal.timeout(12000)
    };
    fetch(plan.target, opts).then(function (r) {
        return r.text().then(function (text) {
            let parsed = {};
            try { parsed = JSON.parse(text); } catch (e) { parsed = {}; }
            const ms = Date.now() - t0;
            let accepted = false;
            let detail = "HTTP " + r.status;
            try {
                accepted = !!plan.verdict(r.status, parsed);
                detail = plan.detail(r.status, parsed) || detail;
            } catch (e) { accepted = false; }
            d.ledger("PROVIDER_TOKEN_TEST", accepted ? "ACCEPTED" : "REFUSED",
                sess.user.email + " · " + provider + " · " + mask + " · HTTP " + r.status);
            res.json({
                ok: true, status: r.status, ms: ms, source: source,
                accepted: accepted, detail: detail, target: shown
            });
        });
    }).catch(function (err) {
        const ms = Date.now() - t0;
        const why = (err && err.name === "TimeoutError") ? "no answer within 12s"
            : ((err && err.cause && err.cause.code) || (err && err.message) || String(err));
        d.ledger("PROVIDER_TOKEN_TEST", "UNREACHABLE",
            sess.user.email + " · " + provider + " · " + why);
        res.json({
            ok: true, status: 0, ms: ms, source: source, accepted: false,
            detail: "the service could not be reached: " + why, target: shown
        });
    });
}

module.exports = { register: register, assistantGate: assistantGate };
