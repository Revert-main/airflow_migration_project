/* ---------------------------------------------------------------------------
   dag-advisor.js — properties-driven advisor for every DAG, on every page.

   Reads the same live data as dag-properties.js (/airflow-api/* -> 8091) and
   adds four things on top of the raw property sheet:

     1. Recommended config  — a JSON block inferred from the DAG's OWN
        timetable, logical data interval and run statistics: catchup,
        max_active_runs, retries, retry_delay, dagrun_timeout,
        execution_timeout, sla. Every key carries the number it was derived
        from ("interval 5m, avg run 3m12s -> dagrun_timeout 10m"), and the
        whole block is copy-paste ready. While the 20-run window is still
        filling up, recommendations are marked provisional.
     2. Version             — a registry kept in infinity_memory/
        dag_versions.json. A DAG file whose content hash changed since its
        last version is flagged "changed -> bump patch"; bumping is one
        click, for one DAG or for all 40+ at once.
     3. Used by             — GET /api/dag-usage: every file in dags/,
        pages/ and chocolate_server/ that references this dag_id, so the
        sheet answers "where is this DAG consumed?" immediately.
     4. Remediation         — when a DAG's window shows failures or a low
        pass rate, the advisor proposes tooling and can create a companion
        watchdog DAG automatically (POST /api/dag-advisor/watchdog), which
        pulls that DAG's runs hourly and writes a pass-rate report —
        observational only, matching this project's convention that
        watchdogs report and other DAGs repair.

   The server side of this module lives in chocolate_server/server.cjs:
     GET  /api/dag-versions           registry + per-file change detection
     POST /api/dag-versions/bump      bump one DAG or all
     GET  /api/dag-usage              where each dag_id is referenced
     GET  /api/dag-advisor/scan       failing / low-pass DAGs, live
     POST /api/dag-advisor/watchdog   create remediation DAG(s) automatically
     POST /api/workbench/dag          create a new DAG file, no approval queue
     POST /api/workbench/page         save a portal page file (the bot's hands)
     GET  /api/workbench/audit        recent workbench actions

   Every one of those routes sits behind fileAuth: member accounts are
   refused (not sandboxable), the internet needs a web token, LAN is free —
   the same wall that already guards POST /api/run. Any assistant session on
   any machine can call them over HTTP; that is how the helper bots on every
   localhost page participate: the endpoints ARE their hands.

   dag-advisor.js depends on nothing but the browser and (optionally)
   window.DAGProps — without it, only the Workbench and the standalone
   helpers are unavailable; sections simply do not render.

   Include:
       <script src="/pages/dag-properties.js" defer></script>
       <script src="/pages/dag-advisor.js" defer></script>
   Every portal page gets both automatically (server.cjs injects them);
   opt a page out with <meta name="dagprops" content="off">.

   English only: this is a new file, and the portal's i18n layer rewrites
   Thai text on the way in anyway.
--------------------------------------------------------------------------- */
(function () {
    'use strict';
    if (window.DAGAdvisor) return;

    var AF = '/airflow-api';      /* same-origin proxy -> 127.0.0.1:8091 */
    var API = '/api';             /* portal's own advisor/workbench routes */
    var WINDOW = 20;              /* runs window, same as dag-properties */
    var PASS_BAR = 0.9;           /* below this a DAG is "needs attention" */
    var C = {
        good: '#4ec9b0', warn: '#dcdcaa', bad: '#f48771',
        cyan: '#3ec9e2', dim: '#828a99', text: '#d6dae2',
        line: '#28303d', panel: '#171b24', side: '#12151c', bg: '#0b0e14'
    };

    /* ---------------------------------------------------------------- utils */
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>\"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;' }[c];
        });
    }
    function num(v) {
        if (v == null || v === '' || (typeof v === 'number' && isNaN(v))) return null;
        var n = +v;
        return isNaN(n) ? null : n;
    }
    function fmtDur(s) {
        s = num(s);
        if (s == null) return '—';
        if (s < 60) return Math.round(s) + 's';
        var m = Math.floor(s / 60), r = Math.round(s % 60);
        if (m < 60) return m + 'm ' + r + 's';
        return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
    }
    function roundUp(v, step) { return Math.ceil(v / step) * step; }
    function section(title, note, body) {
        return '<section class="dp-sec"><div class="dp-hd"><h3>' + esc(title) + '</h3>' +
            (note ? '<span class="dp-note">' + esc(note) + '</span>' : '') + '</div>' +
            (body ? '<div class="dp-grid">' + body + '</div>' : '') + '</section>';
    }
    function kv(label, value) {
        return '<div class="dp-kv"><span>' + esc(label) + '</span><b>' + value + '</b></div>';
    }
    function get(path) {
        return fetch(path, { credentials: 'same-origin' }).then(function (r) {
            return r.json().then(function (j) {
                if (!r.ok) throw new Error((j && (j.error || j.detail)) || (r.status + ' ' + r.statusText));
                return j;
            }, function () {
                if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
                return {};
            });
        });
    }
    function post(path, body) {
        return fetch(path, {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        }).then(function (r) {
            return r.json().then(function (j) {
                if (!r.ok) throw new Error((j && (j.error || j.detail)) || (r.status + ' ' + r.statusText));
                return j;
            }, function () {
                if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
                return {};
            });
        });
    }
    function copy(text, btn) {
        var old = btn.textContent;
        function done(ok) {
            btn.textContent = ok ? 'Copied' : 'Copy failed';
            setTimeout(function () { btn.textContent = old; }, 1200);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { done(true); },
                function () { done(fallbackCopy(text)); });
        } else done(fallbackCopy(text));
    }
    function fallbackCopy(text) {
        try {
            var ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            var ok = document.execCommand('copy');
            document.body.removeChild(ta);
            return ok;
        } catch (e) { return false; }
    }

    /* -------------------------------------------------- interval inference */
    /* Cron -> seconds, best effort for the shapes this project uses. The
       authoritative number is the logical data interval from the API; cron
       parsing is only the fallback when that is absent (manual DAGs). */
    function cronInterval(summary) {
        var s = String(summary || '').trim();
        if (!s) return null;
        if (s === '@hourly' || s === '0 * * * *') return 3600;
        if (s === '@daily' || s === '@midnight' || s === '0 0 * * *') return 86400;
        if (s === '@weekly') return 604800;
        if (s === '@monthly') return 2592000;
        var parts = s.split(/\s+/);
        if (parts.length !== 5) return null;
        var m = parts[0];
        var step = /^\*\/(\d+)$/.exec(m);
        if (step) return +step[1] * 60;                  /* step-minute cron: every N minutes */
        if (/^\d+$/.test(parts[1]) && /^\d+$/.test(parts[0])) {
            if (parts[2] === '*' && parts[3] === '*' && parts[4] === '*') return 3600;  /* M H * * * */
            if (parts[2] !== '*' && parts[3] === '*' && parts[4] === '*') return 86400; /* M H * * * daily */
        }
        return null;
    }
    /* Prefer the measured logical data interval (next_dagrun_data_interval_end
       - start); fall back to the cron. Both are the DAG's own facts. */
    function intervalOf(dag) {
        var a = num(dag.next_dagrun_data_interval_start);
        var b = num(dag.next_dagrun_data_interval_end);
        if (a != null && b != null && b > a) return b - a;
        var t = new Date(dag.next_dagrun_data_interval_start).getTime();
        var u = new Date(dag.next_dagrun_data_interval_end).getTime();
        if (!isNaN(t) && !isNaN(u) && u > t) return (u - t) / 1000;
        return cronInterval(dag.timetable_summary);
    }

    /* --------------------------------------------------- (1) recommendations */
    /* Everything here is derived from the DAG's own numbers — the timetable,
       the logical data interval, the average run duration and the pass rate
       over the measured window. Each key records WHY in the notes list. */
    function recommend(dag, stats, tasks) {
        var notes = [], cfg = {};
        var interval = intervalOf(dag);
        var avg = stats ? num(stats.avg) : null;
        var pass = stats ? num(stats.pass) : null;
        var completed = stats ? (stats.completed || 0) : 0;
        var full = stats && stats.total >= WINDOW;

        cfg.catchup = false;
        if (interval != null) {
            if (interval < 86400) {
                notes.push('catchup=false — ' + fmtDur(interval) +
                    ' interval would fan out ' + Math.round(86400 / interval) + ' backfills per day');
            } else if (dag.is_backfillable) {
                notes.push('catchup=false by default; is_backfillable=true so set catchup=true only when a backfill is wanted');
            }
        }

        if (interval != null && avg != null) {
            if (avg * 2 > interval) {
                cfg.max_active_runs = 1;
                notes.push('max_active_runs=1 — avg run ' + fmtDur(avg) + ' is ' +
                    Math.round(avg / interval * 100) + '% of the ' + fmtDur(interval) + ' interval; overlapping runs would queue');
            } else {
                cfg.max_active_runs = Math.min(4, Math.max(1, Math.floor(interval / Math.max(avg, 60))));
                notes.push('max_active_runs=' + cfg.max_active_runs + ' — ' + fmtDur(interval) + ' interval / ' +
                    fmtDur(avg) + ' avg run leaves room for ' + cfg.max_active_runs + ' in flight');
            }
        } else {
            cfg.max_active_runs = dag.max_active_runs != null ? dag.max_active_runs : 1;
            notes.push('max_active_runs kept at current value — no measured interval or avg run yet');
        }

        if (pass == null) {
            cfg.retries = 2;
            notes.push('retries=2 default — no completed runs yet to learn from');
        } else if (pass >= 0.95) {
            cfg.retries = 1;
            notes.push('retries=1 — pass rate ' + Math.round(pass * 100) + '% over ' + completed + ' completed runs');
        } else if (pass >= PASS_BAR) {
            cfg.retries = 2;
            notes.push('retries=2 — pass rate ' + Math.round(pass * 100) + '% over ' + completed + ' completed runs');
        } else {
            cfg.retries = 3;
            notes.push('retries=3 — pass rate ' + Math.round(pass * 100) + '% over ' + completed + ' completed runs is below the ' +
                Math.round(PASS_BAR * 100) + '% bar; check Remediation below');
        }
        cfg.retry_delay = (interval != null && interval < 600) ? '2m' : '5m';
        notes.push('retry_delay=' + cfg.retry_delay + (interval != null && interval < 600
            ? ' — shorter than the ' + fmtDur(interval) + ' interval so a retry still lands inside the window'
            : ' — project default'));

        if (avg != null && avg > 0) {
            cfg.dagrun_timeout = fmtDur(roundUp(avg * 2, 300));
            notes.push('dagrun_timeout=' + cfg.dagrun_timeout + ' — 2x the measured avg run ' + fmtDur(avg) + ', rounded to 5m');
            if (tasks && tasks.length) {
                cfg.execution_timeout = fmtDur(roundUp(avg / tasks.length * 1.5, 60));
                notes.push('execution_timeout=' + cfg.execution_timeout + ' per task — 1.5x of avg run / ' + tasks.length + ' tasks; tune per task where one step dominates');
            }
        } else {
            cfg.dagrun_timeout = interval != null ? fmtDur(roundUp(interval * 0.8, 300)) : '30m';
            notes.push('dagrun_timeout=' + cfg.dagrun_timeout + ' — no measured runs yet, sized from the ' +
                (interval != null ? fmtDur(interval) + ' interval' : 'default'));
        }
        cfg.sla = interval != null ? fmtDur(interval) : '1h';
        notes.push('sla=' + cfg.sla + ' — must finish before the next interval starts');

        if (dag.is_paused) notes.push('DAG is paused — apply config, then unpause to start learning real numbers');
        if (!full) notes.push('window ' + (stats ? stats.total : 0) + '/' + WINDOW +
            ' runs — recommendations are provisional until the window fills');
        if (dag.has_import_errors) notes.push('has_import_errors=true — fix the import error before trusting any of the above');

        var payload = {
            dag_id: dag.dag_id,
            recommended: cfg,
            inferred_from: {
                timetable: dag.timetable_summary || dag.timetable_description || null,
                interval_s: interval,
                avg_run_s: avg,
                pass_rate: pass,
                window_runs: stats ? stats.total : 0,
                task_count: tasks ? tasks.length : null,
                provisional: !full
            }
        };
        return { config: cfg, notes: notes, json: JSON.stringify(payload, null, 2) };
    }

    /* ----------------------------------------------------- (2) version UI */
    function versionHtml(dag, ver) {
        if (!ver || !ver.file) return '';
        var rec = ver.recommended, cur = ver.current;
        var changed = !!ver.changed;
        var body = kv('file', '<code class="dp-path">' + esc(ver.file) + '</code>') +
            kv('current version', cur ? '<b style="color:' + C.cyan + '">' + esc(cur) + '</b>'
                : '<span style="color:' + C.dim + '">not versioned yet</span>') +
            kv('content changed since last version', changed
                ? '<b style="color:' + C.warn + '">yes</b>' : '<span style="color:' + C.dim + '">no</span>') +
            kv('recommended', '<b style="color:' + C.good + '">' + esc(rec) + '</b>') +
            '<div style="grid-column:1/-1;display:flex;gap:8px;padding:8px 0 2px">' +
            '<button class="dp-btn" data-adv="bump" data-dag="' + esc(dag.dag_id) + '">Bump to ' + esc(rec) + '</button>' +
            '<span class="dp-note" data-adv="bumpstat" style="align-self:center"></span></div>';
        return section('Version', 'registry · infinity_memory/dag_versions.json', body);
    }

    /* -------------------------------------------------------- (3) used-by */
    function usageHtml(dag, usage) {
        if (!usage) return '';
        var refs = usage.refs || [];
        var body;
        if (!refs.length) {
            body = '<div class="dp-empty">No references outside its own file — this DAG is scheduled only.</div>';
        } else {
            body = refs.map(function (r) {
                return kv(r.file + (r.count > 1 ? ' ×' + r.count : ''),
                    '<span style="color:' + C.dim + '">' + esc(r.where || '') + '</span>');
            }).join('');
        }
        return section('Used by', refs.length + ' file(s) reference ' + esc(dag.dag_id), body);
    }

    /* ----------------------------------------------------- (4) remediation */
    function needsRemedy(stats) {
        if (!stats) return false;
        var pass = num(stats.pass);
        return (stats.failed > 0) || (pass != null && pass < PASS_BAR);
    }
    function remedyHtml(dag, stats) {
        if (!needsRemedy(stats)) return '';
        var pass = stats.pass == null ? '—' : Math.round(stats.pass * 100) + '%';
        var body = kv('window verdict', '<b style="color:' + C.bad + '">' + stats.failed + ' failed · pass ' + pass + '</b>') +
            kv('suggested tooling', 'hourly watchdog DAG — pulls this DAG\'s runs, writes a pass-rate report to ' +
               '<code>infinity_memory/dag_scanner/watchdog/</code>. Observational only: it reports, other DAGs repair.') +
            '<div style="grid-column:1/-1;display:flex;gap:8px;padding:8px 0 2px;flex-wrap:wrap">' +
            '<button class="dp-btn" data-adv="watchdog" data-dag="' + esc(dag.dag_id) + '">Create watchdog DAG</button>' +
            '<span class="dp-note" data-adv="wstat" style="align-self:center"></span></div>';
        return section('Remediation', 'this window shows failures — tooling to add automatically', body);
    }

    /* ------------------------------------------------------- sections glue */
    /* Called by dag-properties.js inside renderSheet(); returns '' when the
       data or the module is not there, so the plain sheet still renders. */
    function sectionsHtml(dag, ctx) {
        if (!dag || !ctx) return '';
        var out = [];
        try {
            var rec = recommend(dag, ctx.stats, ctx.tasks);
            out.push(section('Recommended config', 'inferred from this DAG\'s timetable + logical data interval + ' +
                (ctx.stats ? ctx.stats.total : 0) + '-run window',
                '<div style="grid-column:1/-1;padding:8px 0 2px">' +
                '<pre style="margin:0;padding:10px;background:' + C.bg + ';border:1px solid ' + C.line +
                ';border-radius:6px;font-size:10.5px;line-height:1.5;color:' + C.warn +
                ';white-space:pre-wrap;max-height:220px;overflow:auto">' + esc(rec.json) + '</pre>' +
                '<div style="display:flex;gap:8px;padding-top:8px">' +
                '<button class="dp-btn" data-adv="copycfg">Copy JSON</button></div>' +
                '<div style="padding-top:8px;font-size:10.5px;color:' + C.dim + ';line-height:1.7">' +
                rec.notes.map(function (n) { return '· ' + esc(n); }).join('<br>') + '</div></div>'));
            out.push(remedyHtml(dag, ctx.stats));
        } catch (e) {
            out.push('<div class="dp-empty" style="color:' + C.bad + '">advisor: ' + esc(String(e && e.message || e)) + '</div>');
        }
        /* version + usage come from portal routes; render placeholders now,
           fill when the fetch lands (wireSections does the swap). */
        out.push('<div data-adv="version"></div>');
        out.push('<div data-adv="usage"></div>');
        return out.join('');
    }

    /* Delegated wiring, one listener per sheet root. Called by dag-properties
       renderSheet() after the sheet HTML is in the DOM. */
    function wireSections(root, dag, ctx) {
        if (!root || root.__advWired) return;
        root.__advWired = true;
        var enc = encodeURIComponent(dag.dag_id);

        root.addEventListener('click', function (e) {
            var t = e.target;
            if (!t || !t.closest) return;
            var b = t.closest('.dp-btn[data-adv]');
            if (!b) return;
            var act = b.getAttribute('data-adv');
            if (act === 'copycfg') {
                var pre = b.parentNode.parentNode.querySelector('pre');
                copy(pre ? pre.textContent : '', b);
            } else if (act === 'bump') {
                var stat = root.querySelector('[data-adv="bumpstat"]');
                b.disabled = true;
                if (stat) stat.textContent = 'bumping…';
                post(API + '/dag-versions/bump', { dag_id: b.getAttribute('data-dag'), level: 'patch' })
                    .then(function (j) {
                        b.disabled = false;
                        if (stat) stat.textContent = 'now ' + (j.versions && j.versions[b.getAttribute('data-dag')]);
                        b.textContent = 'Bump to ' + (j.versions && j.versions[b.getAttribute('data-dag')]);
                    }, function (err) {
                        b.disabled = false;
                        if (stat) stat.textContent = 'failed: ' + err.message;
                    });
            } else if (act === 'watchdog') {
                var wstat = root.querySelector('[data-adv="wstat"]');
                b.disabled = true;
                if (wstat) wstat.textContent = 'creating…';
                post(API + '/dag-advisor/watchdog', { dag_id: b.getAttribute('data-dag') })
                    .then(function (j) {
                        b.disabled = false;
                        if (wstat) wstat.textContent = (j.created && j.created.length)
                            ? 'created ' + j.created.join(', ') + ' — Airflow picks it up within a minute'
                            : (j.skipped && j.skipped.length ? 'already exists: ' + j.skipped.join(', ') : 'nothing to do');
                    }, function (err) {
                        b.disabled = false;
                        if (wstat) wstat.textContent = 'failed: ' + err.message;
                    });
            }
        });

        /* version + usage: fill async so the sheet paints instantly */
        var vHost = root.querySelector('[data-adv="version"]');
        var uHost = root.querySelector('[data-adv="usage"]');
        if (vHost) {
            get(API + '/dag-versions?dag_id=' + enc).then(function (j) {
                var html = versionHtml(dag, j.files && j.files[0]);
                if (html) vHost.innerHTML = html;
                else vHost.parentNode && vHost.parentNode.removeChild(vHost);
            }, function () { vHost.parentNode && vHost.parentNode.removeChild(vHost); });
        }
        if (uHost) {
            get(API + '/dag-usage?dag_id=' + enc).then(function (j) {
                var html = usageHtml(dag, j.usage && j.usage[0]);
                if (html) uHost.innerHTML = html;
                else uHost.parentNode && uHost.parentNode.removeChild(uHost);
            }, function () { uHost.parentNode && uHost.parentNode.removeChild(uHost); });
        }
    }

    /* Table flagging: called by dag-properties renderTable() after paint().
       Marks rows whose measured window needs attention (failed runs or a
       pass rate under the bar) so the all-DAGs table reads at a glance. */
    function flagRows(tbody, entries) {
        if (!tbody || !entries) return;
        for (var i = 0; i < entries.length; i++) {
            var e = entries[i];
            if (!needsRemedy(e.stats)) continue;
            var tr = tbody.querySelector('tr[data-id="' + (window.CSS && CSS.escape ? CSS.escape(e.dag.dag_id) : e.dag.dag_id) + '"]');
            if (tr) {
                tr.style.boxShadow = 'inset 3px 0 0 ' + C.bad;
                tr.title = (tr.title ? tr.title + ' · ' : '') + 'needs attention: ' +
                    (e.stats.failed || 0) + ' failed in window — open for remediation';
            }
        }
    }

    /* ------------------------------------------------------- workbench UI */
    /* The self-serve surface: scan failing DAGs and create their watchdogs in
       one click, create a brand-new DAG from a template, and read the audit
       trail. This is what the helper bots on every page call indirectly. */
    function mountWorkbench(root, status) {
        if (!root) return;
        var setStatus = status || function () {};
        root.innerHTML =
            '<div class="dp-sec"><div class="dp-hd"><h3>Guardian scan</h3>' +
            '<span class="dp-note">live runs · window ' + WINDOW + '</span></div>' +
            '<div class="dp-grid"><div style="grid-column:1/-1;padding:8px 0 2px">' +
            '<button class="dp-btn" data-wb="scan">Scan all DAGs</button> ' +
            '<button class="dp-btn" data-wb="fixall" disabled>Watchdog all failing</button> ' +
            '<span class="dp-note" data-wb="scanstat" style="vertical-align:middle"></span>' +
            '<div data-wb="scanout" style="padding-top:8px"></div></div></div></div>' +

            '<div class="dp-sec" style="margin-top:14px"><div class="dp-hd"><h3>New DAG</h3>' +
            '<span class="dp-note">POST /api/workbench/dag · no approval queue · LAN free</span></div>' +
            '<div class="dp-grid"><div style="grid-column:1/-1;padding:8px 0 2px">' +
            '<input class="dp-search" data-wb="name" placeholder="dag_id (e.g. portal_nightly_report)" style="min-width:280px"> ' +
            '<input class="dp-search" data-wb="sched" placeholder="schedule" value="0 * * * *" style="min-width:120px"> ' +
            '<input class="dp-search" data-wb="desc" placeholder="one-line description" style="min-width:300px"> ' +
            '<button class="dp-btn" data-wb="create">Create DAG file</button>' +
            '<div class="dp-note" data-wb="createstat" style="padding-top:8px"></div>' +
            '</div></div></div>' +

            '<div class="dp-sec" style="margin-top:14px"><div class="dp-hd"><h3>Audit trail</h3>' +
            '<span class="dp-note">infinity_memory/workbench_audit.jsonl</span></div>' +
            '<div class="dp-grid"><div style="grid-column:1/-1;padding:8px 0 2px">' +
            '<button class="dp-btn" data-wb="audit">Load last 10 actions</button>' +
            '<pre data-wb="auditout" style="margin:8px 0 0;padding:10px;background:' + C.bg +
            ';border:1px solid ' + C.line + ';border-radius:6px;font-size:10.5px;color:' + C.text +
            ';white-space:pre-wrap;max-height:240px;overflow:auto"></pre></div></div></div>' +

            /* Outdated detector: the three staleness signals (missed schedule ·
               stuck state · silent component), all read-only. */
            '<div class="dp-sec" style="margin-top:14px"><div class="dp-hd"><h3>Outdated detector</h3>' +
            '<span class="dp-note">missed schedule · stuck state · silent component</span></div>' +
            '<div class="dp-grid"><div style="grid-column:1/-1;padding:8px 0 2px">' +
            '<button class="dp-btn" data-wb="outdated">Check outdated</button> ' +
            '<span class="dp-note" data-wb="outstat" style="vertical-align:middle"></span>' +
            '<div data-wb="outlist" style="padding-top:8px"></div></div></div></div>';

        root.addEventListener('click', function (e) {
            var t = e.target;
            if (!t || !t.closest) return;
            var b = t.closest('.dp-btn[data-wb]');
            if (!b) return;
            var act = b.getAttribute('data-wb');
            if (act === 'scan') {
                b.disabled = true;
                setStatus('scanning every DAG against live runs…');
                root.querySelector('[data-wb="scanstat"]').textContent = 'scanning…';
                get(API + '/dag-advisor/scan').then(function (j) {
                    b.disabled = false;
                    var rows = j.dags || [];
                    root.querySelector('[data-wb="fixall"]').disabled = !rows.length;
                    root.querySelector('[data-wb="scanstat"]').textContent = rows.length
                        ? rows.length + ' DAG(s) need attention'
                        : 'all windows clean';
                    root.querySelector('[data-wb="scanout"]').innerHTML = rows.length
                        ? '<table class="dp-tbl"><thead><tr><th>dag_id</th><th>pass</th><th>failed</th><th>window</th><th></th></tr></thead><tbody>' +
                          rows.map(function (d) {
                              return '<tr><td><code class="dp-id">' + esc(d.dag_id) + '</code></td>' +
                                  '<td><b style="color:' + (d.pass >= PASS_BAR ? C.good : C.bad) + '">' +
                                  (d.pass == null ? '—' : Math.round(d.pass * 100) + '%') + '</b></td>' +
                                  '<td>' + d.failed + '</td><td>' + d.window + '/' + WINDOW + '</td>' +
                                  '<td><button class="dp-btn" data-wb="one" data-dag="' + esc(d.dag_id) + '">watchdog</button></td></tr>';
                          }).join('') + '</tbody></table>'
                        : '';
                    setStatus('scan: ' + rows.length + ' need attention');
                }, function (err) {
                    b.disabled = false;
                    root.querySelector('[data-wb="scanstat"]').textContent = 'failed: ' + err.message;
                    setStatus('scan failed');
                });
            } else if (act === 'one' || act === 'fixall') {
                b.disabled = true;
                var body = act === 'fixall' ? { all: true } : { dag_id: b.getAttribute('data-dag') };
                setStatus(act === 'fixall' ? 'creating watchdogs for every failing DAG…' : 'creating watchdog…');
                post(API + '/dag-advisor/watchdog', body).then(function (j) {
                    b.disabled = false;
                    if (act === 'fixall' && b.parentNode && b.parentNode.querySelector('[data-wb="scanstat"]')) {
                        b.parentNode.querySelector('[data-wb="scanstat"]').textContent =
                            'created ' + (j.created || []).length + ' · skipped ' + (j.skipped || []).length;
                    } else if (b.parentNode) {
                        var cell = b.parentNode.querySelector('[data-wb="onestat"]');
                        b.textContent = (j.created || []).length ? 'created ✓' : 'exists';
                    }
                    setStatus('watchdog: created ' + (j.created || []).length + ', skipped ' + (j.skipped || []).length);
                }, function (err) {
                    b.disabled = false;
                    setStatus('watchdog failed: ' + err.message);
                });
            } else if (act === 'create') {
                var name = root.querySelector('[data-wb="name"]').value.trim();
                var sched = root.querySelector('[data-wb="sched"]').value.trim() || 'None';
                var desc = root.querySelector('[data-wb="desc"]').value.trim() || 'Created from the portal workbench.';
                if (!/^[A-Za-z][A-Za-z0-9_]{1,79}$/.test(name)) {
                    root.querySelector('[data-wb="createstat"]').textContent =
                        'invalid dag_id — letters, digits, underscore; must start with a letter';
                    return;
                }
                b.disabled = true;
                root.querySelector('[data-wb="createstat"]').textContent = 'creating + compiling…';
                post(API + '/workbench/dag', { name: name, schedule: sched, description: desc })
                    .then(function (j) {
                        b.disabled = false;
                        root.querySelector('[data-wb="createstat"]').innerHTML =
                            'created <code style="color:' + C.good + '">' + esc(j.file) + '</code> — ' +
                            'Airflow parses it within a minute; unpause it in Control when ready';
                        setStatus('created ' + j.file);
                    }, function (err) {
                        b.disabled = false;
                        root.querySelector('[data-wb="createstat"]').textContent = 'failed: ' + err.message;
                        setStatus('create failed');
                    });
            } else if (act === 'audit') {
                get(API + '/workbench/audit?n=10').then(function (j) {
                    root.querySelector('[data-wb="auditout"]').textContent =
                        (j.entries || []).map(function (x) {
                            return x.ts + '  ' + x.action + '  ' + (x.detail || '');
                        }).join('\n') || '(empty)';
                }, function (err) {
                    root.querySelector('[data-wb="auditout"]').textContent = 'failed: ' + err.message;
                });
            } else if (act === 'outdated') {
                b.disabled = true;
                root.querySelector('[data-wb="outstat"]').textContent = 'checking…';
                setStatus('checking outdated signals…');
                get(API + '/dag-advisor/outdated?refresh=1').then(function (j) {
                    b.disabled = false;
                    var s = j.summary || {};
                    root.querySelector('[data-wb="outstat"]').textContent =
                        (s.outdated || 0) + ' outdated · missed ' + (s.missed_schedule || 0) +
                        ' · stuck ' + (s.stuck_runs || 0) +
                        ' · silent ' + (s.silent_components || 0) + ' · ' + (j.ms || 0) + ' ms';
                    var rows = [];
                    (j.missed_schedule || []).forEach(function (m) {
                        rows.push('<tr><td><code class="dp-id">' + esc(m.dag_id) + '</code></td>' +
                            '<td><b style="color:' + C.bad + '">missed schedule</b></td>' +
                            '<td>late ' + m.minutes_late + ' min · next run was ' + esc(m.next_dagrun_run_after) +
                            ' · schedule ' + esc(m.schedule) + '</td></tr>');
                    });
                    (j.stuck_runs || []).forEach(function (r) {
                        var tis = (r.task_instances || []).map(function (t) {
                            return esc(t.task_id) + ' (' + esc(t.state) +
                                (t.minutes_open != null ? ', ' + t.minutes_open + ' min' : '') + ')';
                        }).join(', ');
                        rows.push('<tr><td><code class="dp-id">' + esc(r.dag_id) + '</code></td>' +
                            '<td><b style="color:' + C.warn + '">stuck ' + esc(r.state) + '</b></td>' +
                            '<td>' + (r.minutes_open != null ? r.minutes_open + ' min open' : '') +
                            ' · run ' + esc(r.run_id) + (tis ? ' · TI: ' + tis : '') + '</td></tr>');
                    });
                    (j.components || []).forEach(function (c) {
                        if (!c.silent) return;
                        rows.push('<tr><td><code class="dp-id">' + esc(c.component) + '</code></td>' +
                            '<td><b style="color:' + C.bad + '">silent</b></td>' +
                            '<td>status ' + esc(c.status) +
                            (c.minutes_silent != null ? ' · last heartbeat ' + c.minutes_silent + ' min ago' : '') +
                            '</td></tr>');
                    });
                    root.querySelector('[data-wb="outlist"]').innerHTML = rows.length
                        ? (j.stale_portal_view
                            ? '<div class="dp-note" style="color:' + C.bad + ';padding-bottom:6px">' +
                              esc(j.stale_portal_view_note || '') + '</div>' : '') +
                          '<table class="dp-tbl"><thead><tr><th>scope</th><th>signal</th><th>detail</th></tr></thead><tbody>' +
                          rows.join('') + '</tbody></table>'
                        : '<span class="dp-note" style="color:' + C.good + '">no outdated signals — ' +
                          (s.dags_checked || 0) + ' dags, all components reporting</span>';
                    setStatus('outdated: ' + (s.outdated || 0) + ' signal(s)');
                }, function (err) {
                    b.disabled = false;
                    root.querySelector('[data-wb="outstat"]').textContent = 'failed: ' + err.message;
                    setStatus('outdated check failed');
                });
            }
        });
    }

    /* -------------------------------------------------- page launcher */
    /* Every portal page gets a small launcher (server.cjs injects this file
       everywhere). Pages that already carry the Airflow UI FAB, or that opt
       out with <meta name="dagprops" content="off">, are left alone. */
    function installLauncher() {
        if (document.getElementById('dp-fab') || document.getElementById('advLaunch')) return;
        if (document.querySelector('meta[name="dagprops"][content="off"]')) return;
        if (!window.DAGProps || !DAGProps.install) return;
        var b = document.createElement('button');
        b.id = 'advLaunch';
        b.type = 'button';
        b.title = 'DAG properties · recommended config · versions · usage · workbench';
        b.textContent = '\u25C8 DAGs';
        b.style.cssText = 'position:fixed;right:12px;bottom:14px;z-index:99990;font:11px/1 ' +
            "'JetBrains Mono','Kanit','Segoe UI',monospace;padding:8px 12px;cursor:pointer;border-radius:9px;" +
            'background:rgba(18,21,28,.95);border:1px solid ' + C.line + ';color:' + C.cyan +
            ';box-shadow:0 6px 20px rgba(0,0,0,.45);backdrop-filter:blur(8px)';
        b.addEventListener('click', function () {
            if (!window.DAGProps || !DAGProps.install) return;
            DAGProps.install({ base: AF });
            if (DAGProps._panel) DAGProps._panel.open();
        });
        document.body.appendChild(b);
    }

    /* ------------------------------------------------------------ export */
    window.DAGAdvisor = {
        version: '1',
        passBar: PASS_BAR,
        windowSize: WINDOW,
        cronInterval: cronInterval,
        intervalOf: intervalOf,
        recommend: recommend,
        needsRemedy: needsRemedy,
        sectionsHtml: sectionsHtml,
        wireSections: wireSections,
        flagRows: flagRows,
        mountWorkbench: mountWorkbench,
        installLauncher: installLauncher,
        api: { get: get, post: post }
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installLauncher);
    } else installLauncher();
})();
