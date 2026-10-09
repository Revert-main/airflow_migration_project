/* ---------------------------------------------------------------------------
   airflow-client.js — shared Airflow helper for every page
   Talks to the same-origin proxy /airflow-api/* -> 127.0.0.1:8091/api/v2/*
   (no CORS).
   TOKEN RETIRED: the server's fileAuth gate is gone, so nothing is attached to
   requests and no link carries ?token=. token()/authHeaders()/authQuery()/
   withToken() are kept as no-op shims because pages and boards still call them.
   Include:
        <script src="/airflow-client.js"></script>
   Then: AIRFLOW.dags(100).then(...), AIRFLOW.status().then(...), location = AIRFLOW.board
   --------------------------------------------------------------------------- */
(function () {
    'use strict';
    if (window.AIRFLOW) return;

    var BASE = '/airflow-api';

    /* no token any more — kept for callers that still ask */
    function token() {
        return '';
    }

    /* nothing to attach; merges caller-supplied headers only */
    function authHeaders(extra) {
        var h = {};
        if (extra) { for (var k in extra) h[k] = extra[k]; }
        return h;
    }

    /* query strings are passed through untouched */
    function authQuery(p) {
        return p;
    }

    /* links are left exactly as authored */
    function withToken(href) {
        return href;
    }

    function get(path) {
        var p = BASE + '/' + String(path || '').replace(/^\//, '');
        return fetch(authQuery(p), { credentials: 'same-origin', headers: authHeaders() }).then(function (r) {
            return r.json().then(function (j) {
                if (!r.ok) {
                    var msg = (j && (j.error || j.detail)) || (r.status + ' ' + r.statusText);
                    throw new Error(msg);
                }
                return j;
            }, function () {
                if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
                return {};
            });
        });
    }

    function post(path, body) {
        var p = BASE + '/' + String(path || '').replace(/^\//, '');
        return fetch(authQuery(p), {
            method: 'POST',
            credentials: 'same-origin',
            headers: authHeaders({ 'content-type': 'application/json' }),
            body: JSON.stringify(body || {})
        }).then(function (r) {
            return r.json().then(function (j) {
                if (!r.ok) throw new Error((j && (j.detail || j.error)) || (r.status + ' ' + r.statusText));
                return j;
            });
        });
    }

    /* page through a list endpoint until every row is collected.
       Airflow caps `limit` at 100, so anything larger must walk `offset`. */
    function listAll(path, limit, key) {
        var size = limit || 100;
        var first = String(path) + (path.indexOf('?') === -1 ? '?' : '&') + 'limit=' + size + '&offset=0';
        return get(first).then(function (j) {
            var rows = (j && j[key]) || [];
            var total = j && j.total_entries;
            if (total == null || rows.length >= total || rows.length < size) {
                if (total != null) j.total_entries = total;
                return j;
            }
            var jobs = [];
            for (var off = size; off < total; off += size) {
                jobs.push(get(String(path) + (path.indexOf('?') === -1 ? '?' : '&') + 'limit=' + size + '&offset=' + off));
            }
            return Promise.all(jobs).then(function (parts) {
                parts.forEach(function (p) { rows = rows.concat((p && p[key]) || []); });
                j[key] = rows;
                return j;
            });
        });
    }

    window.AIRFLOW = {
        base: BASE,
        raw: 'http://localhost:8091/',
        /* The LAN address of this machine. Was 192.168.1.52 — the Wi-Fi lease changed
           and every copy of the old address was a link to nothing.
           `origin` is derived from the page instead of hardcoded, because the portal is
           already being served from wherever the browser reached it: there is no second
           place for an address to go stale. */
        lan: 'http://' + (location.hostname || 'localhost') + '/',
        origin: location.origin,
        ui: '/airflow',
        board: '/airflow-board',
        toolkit: '/airflow-toolkit',
        get: get,
        post: post,
        token: token,
        withToken: withToken,
        dags: function (limit) { return listAll('dags', limit || 100, 'dags'); },
        pools: function () { return get('pools'); },
        importErrors: function () { return get('importErrors'); },
        assets: function (limit) { return listAll('assets', limit || 100, 'assets'); },
        assetEvents: function (limit) { return get('assets/events?limit=' + (limit || 100)); },
        /* returns {online, dags, pools} — never rejects */
        status: function () {
            return get('dags?limit=1').then(function (d) {
                return get('pools').then(function (p) {
                    return {
                        online: true,
                        dags: d.total_entries != null ? d.total_entries : 0,
                        pools: p.total_entries != null ? p.total_entries : 0
                    };
                }, function () { return { online: true, dags: d.total_entries || 0, pools: 0 }; });
            }).catch(function () { return { online: false, dags: 0, pools: 0 }; });
        },
        /* insert a cross-link row (Board / UI / raw) into an element */
        nav: function (el) {
            if (!el || el.__airflowNav) return;
            el.__airflowNav = 1;
            el.innerHTML = [
                ['Board', AIRFLOW.board, false],
                ['UI', AIRFLOW.ui, false],
                ['raw', AIRFLOW.raw, true]
            ].map(function (l) {
                var href = withToken(l[1]);
                return '<a href="' + href + '"' + (l[2] ? ' target="_blank" rel="noopener"' : '') + '>' + l[0] + '</a>';
            }).join(' ');
        }
    };
})();
