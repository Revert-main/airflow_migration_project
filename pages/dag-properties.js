/* ---------------------------------------------------------------------------
   dag-properties.js — detailed DAG + task properties for every Airflow page.

   One shared module so the property sheets on the portal, in the showcase and
   inside the relayed Airflow UI are built from the same code and show the same
   fields. It depends on nothing: no airflow-client.js, no framework, no build.
   Everything it shows comes from the same-origin proxy /airflow-api/* ->
   127.0.0.1:8091/api/v2/* (Airflow 3.3.2), so the numbers are live.

   Field lists are copied from measured responses, not from memory:
     GET /airflow-api/dags            -> paged list (limit caps at 100)
     GET /airflow-api/dags/{id}       -> the flat DAG object (no "dag" wrapper)
     GET /airflow-api/dags/{id}/tasks -> task rows (owner, retries, trigger_rule,
                                         pool, queue, class_ref, downstream ids, ...)
     GET /airflow-api/importErrors    -> {import_errors: [...], total_entries}
     GET /airflow-api/dags/{id}/dagRuns?limit=N -> runs, used for pass rate

   Include:
       <script src="/pages/dag-properties.js"></script>

   Then either render into a container:
       DAGProps.mountSheet(el, 'health_check');
       DAGProps.mountTable(el, { onSelect: function (id) { ... } });
   or install the floating panel (what the relayed Airflow UI does):
       DAGProps.install({ base: '/airflow-api' });

   Every string in this file is English on purpose: it is a new file, and the
   portal's own i18n layer rewrites Thai text on the way in anyway.
--------------------------------------------------------------------------- */
(function () {
    'use strict';
    if (window.DAGProps) return;

    var BASE = '/airflow-api';
    var WINDOW = 20;      /* runs pulled per DAG for the statistics window */
    var CONCURRENCY = 6;  /* parallel pulls — the WSL relay drops ~1 socket in 8 */

    var C = {
        good: '#4ec9b0', warn: '#dcdcaa', bad: '#f48771',
        cyan: '#3ec9e2', dim: '#828a99', text: '#d6dae2',
        line: '#28303d', panel: '#171b24', side: '#12151c', bg: '#0b0e14'
    };

    /* ---------------------------------------------------------------- utils */
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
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
        if (s < 60) return s.toFixed(1) + 's';
        var m = Math.floor(s / 60), r = Math.round(s % 60);
        if (m < 60) return m + 'm ' + r + 's';
        return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
    }
    function fmtAgo(iso) {
        if (!iso) return '—';
        var t = new Date(iso).getTime();
        if (isNaN(t)) return '—';
        var d = (Date.now() - t) / 1000, future = d < 0;
        d = Math.abs(d);
        var txt;
        if (d < 60) txt = Math.max(0, Math.round(d)) + 's';
        else if (d < 3600) txt = Math.round(d / 60) + 'm';
        else if (d < 86400) txt = Math.round(d / 3600) + 'h';
        else txt = Math.round(d / 86400) + 'd';
        return future ? 'in ' + txt : txt + ' ago';
    }
    /* TimeDelta arrives as {days, seconds, microseconds} on task rows and as a
       plain number of seconds elsewhere — normalise both before formatting. */
    function fmtTd(v) {
        if (v == null) return '—';
        if (typeof v === 'number') return fmtDur(v);
        if (typeof v === 'object') {
            if (v.__type === 'TimeDelta' || 'seconds' in v) {
                var total = (v.days || 0) * 86400 + (v.seconds || 0) + (v.microseconds || 0) / 1e6;
                return fmtDur(total);
            }
            return JSON.stringify(v);
        }
        return String(v);
    }
    function yesNo(v) {
        if (v === true) return '<b style="color:' + C.good + '">yes</b>';
        if (v === false) return '<span style="color:' + C.dim + '">no</span>';
        return dash(v);
    }
    function dash(v) {
        if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '<span style="color:' + C.dim + '">—</span>';
        return esc(Array.isArray(v) ? v.join(', ') : v);
    }
    function when(iso) {
        if (!iso) return '<span style="color:' + C.dim + '">—</span>';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return esc(iso);
        return '<span title="' + esc(iso) + '">' + esc(iso.replace('T', ' ').replace(/\.\d+Z$/, 'Z')) +
            ' <i style="color:' + C.dim + ';font-style:normal">(' + esc(fmtAgo(iso)) + ')</i></span>';
    }
    function passColor(p) {
        if (p == null) return C.dim;
        if (p >= 0.9) return C.good;
        if (p >= 0.6) return C.warn;
        return C.bad;
    }
    function badge(text, color) {
        return '<span style="display:inline-block;padding:1px 8px;border-radius:999px;font-size:10px;' +
            'border:1px solid ' + color + ';color:' + color + '">' + esc(text) + '</span>';
    }
    function mapLimit(items, limit, fn) {
        return new Promise(function (resolve) {
            var out = new Array(items.length), next = 0, active = 0, done = 0;
            if (!items.length) return resolve(out);
            function tick() {
                while (active < limit && next < items.length) {
                    (function (i) {
                        active++;
                        Promise.resolve(fn(items[i], i))
                            .then(function (v) { out[i] = v; }, function (e) { out[i] = { __err: String(e) }; })
                            .then(function () {
                                active--; done++;
                                if (done === items.length) resolve(out); else tick();
                            });
                    })(next++);
                }
            }
            tick();
        });
    }

    /* ------------------------------------------------------------------ api */
    function detailText(j) {
        var d = j && (j.detail != null ? j.detail : j.error);
        if (d == null) return '';
        if (Array.isArray(d)) {
            return d.map(function (x) {
                return x && x.msg ? x.msg + (x.loc ? ' @ ' + x.loc.join('.') : '') : String(x);
            }).join('; ');
        }
        return typeof d === 'string' ? d : JSON.stringify(d);
    }
    function api(path) {
        var url = BASE + '/' + String(path || '').replace(/^\//, '');
        return fetch(url, { credentials: 'same-origin' }).then(function (r) {
            return r.json().then(function (j) {
                if (!r.ok) throw new Error(detailText(j) || (r.status + ' ' + r.statusText));
                return j;
            }, function () {
                if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
                return {};
            });
        });
    }
    /* Airflow caps `limit` at 100, so a full DAG list has to walk `offset`. */
    function listDags() {
        var size = 100, rows = [];
        function page(off) {
            return api('dags?limit=' + size + '&offset=' + off).then(function (j) {
                var got = (j && j.dags) || [];
                rows = rows.concat(got);
                var total = j && j.total_entries;
                if (total == null || rows.length >= total || !got.length) return rows;
                return page(off + size);
            });
        }
        return page(0);
    }
    function runsFor(dagId, n) {
        return api('dags/' + encodeURIComponent(dagId) + '/dagRuns?limit=' + (n || WINDOW))
            .then(function (j) { return (j && j.dag_runs) || []; })
            .catch(function () { return []; });
    }
    function tasksFor(dagId) {
        return api('dags/' + encodeURIComponent(dagId) + '/tasks?limit=300')
            .then(function (j) { return (j && j.tasks) || []; })
            .catch(function () { return []; });
    }
    function importErrors() {
        return api('importErrors').then(function (j) { return (j && j.import_errors) || []; })
            .catch(function () { return []; });
    }

    /* --------------------------------------------------------------- stats */
    /* Same maths as the showcase: pass = success / (success + failed), i.e. the
       denominator counts completed runs only, never running or queued ones. */
    function stats(runs) {
        var s = { total: runs.length, success: 0, failed: 0, running: 0, queued: 0, other: 0,
                  pass: null, avg: null, med: null, lastState: null, lastAfter: null,
                  lastRunId: null, completed: 0 };
        var comp = 0, durSum = 0, durN = 0, durs = [];
        for (var i = 0; i < runs.length; i++) {
            var r = runs[i], st = r.state || 'other';
            if (s[st] != null) s[st]++; else s.other++;
            if (st === 'success' || st === 'failed') comp++;
            var dv = num(r.duration);
            if (dv != null) { durs.push(dv); durSum += dv; durN++; }
            if (i === 0) {
                s.lastState = st;
                s.lastAfter = r.run_after || r.logical_date;
                s.lastRunId = r.dag_run_id;
            }
        }
        s.completed = comp;
        if (comp > 0) s.pass = s.success / comp;
        if (durN) {
            s.avg = durSum / durN;
            durs.sort(function (a, b) { return a - b; });
            var mid = durs.length >> 1;
            s.med = durs.length % 2 ? durs[mid] : (durs[mid - 1] + durs[mid]) / 2;
        }
        return s;
    }

    /* ------------------------------------------------------------- markup */
    function kv(label, value, tip) {
        return '<div class="dp-kv"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' +
            '<span>' + esc(label) + '</span><b>' + value + '</b></div>';
    }
    function section(title, note, body) {
        return '<section class="dp-sec"><div class="dp-hd"><h3>' + esc(title) + '</h3>' +
            (note ? '<span class="dp-note">' + esc(note) + '</span>' : '') + '</div>' +
            '<div class="dp-grid">' + body + '</div></section>';
    }
    function sourceLine(what, path) {
        return '<div class="dp-src">source · ' + esc(what) + ' → <code>' + esc(path) + '</code></div>';
    }

    /* The property sheet: every DAG-level field the API returns, grouped the way
       a person reads them, plus the run statistics the page derives itself. */
    function sheetHtml(dag, ctx) {
        ctx = ctx || {};
        if (!dag) return '<div class="dp-empty">No DAG object to show.</div>';
        var s = ctx.stats;
        var out = [];

        var id = ['Identity', '', [
            kv('dag_id', '<code class="dp-id">' + esc(dag.dag_id) + '</code>'),
            kv('dag_display_name', dash(dag.dag_display_name)),
            kv('description', dag.description
                ? '<span style="white-space:pre-wrap">' + esc(dag.description) + '</span>' : dash('')),
            kv('owners', dash(dag.owners)),
            kv('tags', dag.tags && dag.tags.length
                ? dag.tags.map(function (t) {
                    var n = t && (t.name != null ? t.name : t);
                    return badge(n, C.cyan);
                }).join(' ') : dash('')),
            kv('is_paused', dag.is_paused ? badge('paused', C.bad) : badge('active', C.good)),
            kv('is_stale', yesNo(dag.is_stale)),
            kv('bundle_name', dash(dag.bundle_name)),
            kv('bundle_version', dash(dag.bundle_version)),
            kv('relative_fileloc', dag.relative_fileloc ? '<code>' + esc(dag.relative_fileloc) + '</code>' : dash('')),
            kv('fileloc', dag.fileloc ? '<code class="dp-path">' + esc(dag.fileloc) + '</code>' : dash(''),
               'path on the machine that runs the scheduler'),
            kv('last_parsed_time', when(dag.last_parsed_time)),
            kv('last_parse_duration', dag.last_parse_duration == null ? dash('') :
                esc((num(dag.last_parse_duration) * 1000).toFixed(1)) + ' ms'),
            kv('last_expired', when(dag.last_expired))
        ]];
        out.push(section(id[0], id[1], id[2].join('')));

        out.push(section('Schedule', 'timetable + next run', [
            kv('timetable_description', dash(dag.timetable_description)),
            kv('timetable_summary (cron)', dag.timetable_summary
                ? '<code>' + esc(dag.timetable_summary) + '</code>' : dash('')),
            kv('timetable_periodic', yesNo(dag.timetable_periodic)),
            kv('timetable_partitioned', yesNo(dag.timetable_partitioned)),
            kv('next_dagrun_logical_date', when(dag.next_dagrun_logical_date)),
            kv('next_dagrun_data_interval_start', when(dag.next_dagrun_data_interval_start)),
            kv('next_dagrun_data_interval_end', when(dag.next_dagrun_data_interval_end)),
            kv('next_dagrun_run_after', when(dag.next_dagrun_run_after)),
            kv('is_backfillable', yesNo(dag.is_backfillable)),
            kv('allowed_run_types', dash(dag.allowed_run_types))
        ].join('')));

        out.push(section('Limits & flags', 'concurrency + health', [
            kv('max_active_tasks', dash(dag.max_active_tasks)),
            kv('max_active_runs', dash(dag.max_active_runs)),
            kv('max_consecutive_failed_dag_runs', dash(dag.max_consecutive_failed_dag_runs)),
            kv('has_task_concurrency_limits', yesNo(dag.has_task_concurrency_limits)),
            kv('has_import_errors', dag.has_import_errors
                ? badge('import error', C.bad) : yesNo(false)),
            kv('file_token', dag.file_token
                ? '<code class="dp-path" title="' + esc(dag.file_token) + '">' +
                  esc(dag.file_token.slice(0, 28)) + '…</code>' : dash(''))
        ].join('')));

        /* statistics — derived here from the runs the caller already pulled */
        var statRows = [];
        if (s) {
            var pct = s.pass == null ? null : Math.round(s.pass * 100);
            statRows.push(kv('pass rate',
                s.pass == null ? '<span style="color:' + C.dim + '">— no completed runs</span>'
                    : '<b style="color:' + passColor(s.pass) + '">' + pct + '%</b> ' +
                      '<i style="color:' + C.dim + ';font-style:normal">' +
                      s.success + ' of ' + s.completed + ' completed</i>'));
            statRows.push(kv('success / failed / running / queued',
                '<b style="color:' + C.good + '">' + s.success + '</b> / ' +
                '<b style="color:' + C.bad + '">' + s.failed + '</b> / ' +
                '<b style="color:' + C.warn + '">' + s.running + '</b> / ' +
                '<b style="color:#5b6b82">' + s.queued + '</b>' +
                (s.other ? ' <span style="color:' + C.dim + '">(+ ' + s.other + ' other)</span>' : '')));
            statRows.push(kv('avg duration', fmtDur(s.avg)));
            statRows.push(kv('median duration', fmtDur(s.med)));
            statRows.push(kv('last state', s.lastState
                ? badge(s.lastState, s.lastState === 'success' ? C.good
                    : s.lastState === 'failed' ? C.bad : C.warn) : dash('')));
            statRows.push(kv('last run id', s.lastRunId ? '<code>' + esc(s.lastRunId) + '</code>' : dash('')));
            statRows.push(kv('last run after', when(s.lastAfter)));
            statRows.push(kv('runs in window', s.total + ' / ' + (ctx.window || WINDOW)));
        } else {
            statRows.push(kv('statistics', '<span style="color:' + C.dim + '">not loaded — pull dagRuns first</span>'));
        }
        out.push(section('Run statistics', 'from real dagRuns', statRows.join('')));

        /* tasks: summary here, the full row table in taskSectionHtml() */
        var tasks = ctx.tasks;
        if (tasks && tasks.length) {
            var ops = {}, owners = {}, mapped = 0, docs = 0, params = 0;
            tasks.forEach(function (t) {
                var op = (t.class_ref && t.class_ref.class_name) || t.operator_name || t.class_ref || '?';
                ops[op] = (ops[op] || 0) + 1;
                owners[t.owner || '—'] = (owners[t.owner || '—'] || 0) + 1;
                if (t.is_mapped) mapped++;
                if (t.doc_md) docs++;
                if (t.params && Object.keys(t.params).length) params++;
            });
            function hist(o) {
                return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }).map(function (k) {
                    return esc(k) + ' <b style="color:' + C.cyan + '">×' + o[k] + '</b>';
                }).join(' · ');
            }
            out.push(section('Tasks', tasks.length + ' task rows', [
                kv('task count', '<b style="color:' + C.cyan + '">' + tasks.length + '</b>'),
                kv('mapped tasks', mapped ? badge('is_mapped ×' + mapped, C.warn) : yesNo(false)),
                kv('operators', hist(ops)),
                kv('task owners', hist(owners)),
                kv('with doc_md', docs + ' / ' + tasks.length),
                kv('with params', params + ' / ' + tasks.length)
            ].join('')));
        } else if (tasks) {
            out.push(section('Tasks', '', '<div class="dp-empty">The API returned 0 tasks for this DAG — ' +
                'it may be paused, unparseable, or still loading.</div>'));
        }

        /* import errors are file-level; show them right on the DAG that failed */
        var errs = ctx.errors;
        if (errs && errs.length) {
            out.push(section('Import errors', errs.length + ' file(s)', errs.map(function (e) {
                var first = String(e.stack || e.message || '').split('\n')[0];
                return '<div class="dp-err"><code>' + esc(e.filename || '?') + '</code>' +
                    (e.timestamp ? '<span style="color:' + C.dim + '"> · ' + esc(e.timestamp) + '</span>' : '') +
                    '<div>' + esc(first) + '</div>' +
                    (e.stack ? '<pre class="dp-stack">' + esc(String(e.stack).slice(0, 4000)) + '</pre>' : '') +
                    '</div>';
            }).join('')) + sourceLine('import errors', '/airflow-api/importErrors'));
        }

        out.push(sourceLine('dag object', '/airflow-api/dags/' + encodeURIComponent(dag.dag_id)) +
                 (s ? sourceLine('runs', '/airflow-api/dags/' + encodeURIComponent(dag.dag_id) +
                     '/dagRuns?limit=' + (ctx.window || WINDOW)) : '') +
                 (tasks && tasks.length ? sourceLine('tasks', '/airflow-api/dags/' +
                     encodeURIComponent(dag.dag_id) + '/tasks?limit=300') : ''));
        return '<div class="dp-sheet">' + out.join('') + '</div>';
    }

    /* --------------------------------------------------------- task table */
    var TASK_COLS = [
        ['task_id', 'task_id'],
        ['operator', 'operator'],
        ['owner', 'owner'],
        ['retries', 'retries'],
        ['retry_delay', 'retry_delay'],
        ['trigger_rule', 'trigger_rule'],
        ['pool', 'pool'],
        ['queue', 'queue'],
        ['priority', 'priority_weight'],
        ['timeout', 'execution_timeout'],
        ['depends_on_past', 'depends_on_past'],
        ['mapped', 'is_mapped'],
        ['downstream', 'downstream']
    ];
    function taskValue(t, key) {
        switch (key) {
            case 'task_id': return '<code class="dp-id">' + esc(t.task_id) + '</code>' +
                (t.task_display_name && t.task_display_name !== t.task_id
                    ? '<div class="dp-sub">' + esc(t.task_display_name) + '</div>' : '');
            case 'operator': return esc((t.class_ref && t.class_ref.class_name) || t.operator_name || '—');
            case 'retries': return num(t.retries) == null ? '—' : esc(String(t.retries));
            case 'retry_delay': return esc(fmtTd(t.retry_delay));
            case 'priority': return num(t.priority_weight) == null ? '—' : esc(String(t.priority_weight));
            case 'timeout': return esc(fmtTd(t.execution_timeout));
            case 'depends_on_past': return yesNo(t.depends_on_past);
            case 'is_mapped': return yesNo(t.is_mapped);
            case 'downstream': {
                var d = t.downstream_task_ids || [];
                return d.length ? '<b style="color:' + C.cyan + '">' + d.length + '</b> <span style="color:' +
                    C.dim + '">' + esc(d.join(', ')) + '</span>' : yesNo(false);
            }
            default: return dash(t[key]);
        }
    }
    function taskTableHtml(tasks) {
        if (!tasks || !tasks.length) return '';
        var head = TASK_COLS.map(function (c) { return '<th>' + esc(c[0]) + '</th>'; }).join('');
        var body = tasks.map(function (t, i) {
            var cells = TASK_COLS.map(function (c) {
                return '<td title="' + esc(String(c[1])) + '">' + taskValue(t, c[1]) + '</td>';
            }).join('');
            var detail = [
                kv('class_ref', t.class_ref
                    ? '<code>' + esc((t.class_ref.module_path || '') + '.' + (t.class_ref.class_name || '')) + '</code>' : dash('')),
                kv('weight_rule', dash(t.weight_rule)),
                kv('wait_for_downstream', yesNo(t.wait_for_downstream)),
                kv('retry_exponential_backoff', t.retry_exponential_backoff
                    ? esc(fmtTd(t.retry_exponential_backoff)) : yesNo(false)),
                kv('pool_slots', dash(t.pool_slots)),
                kv('start_date', when(t.start_date)),
                kv('end_date', when(t.end_date)),
                kv('downstream_task_ids', dash(t.downstream_task_ids)),
                kv('template_fields', dash(t.template_fields)),
                kv('params', t.params && Object.keys(t.params).length
                    ? Object.keys(t.params).map(esc).join(', ') : dash('')),
                kv('extra_links', dash(t.extra_links)),
                kv('ui_color', t.ui_color ? '<code>' + esc(t.ui_color) + '</code> ' : ''),
                kv('doc_md', t.doc_md
                    ? '<pre class="dp-stack">' + esc(String(t.doc_md).slice(0, 3000)) + '</pre>'
                    : '<span style="color:' + C.dim + '">— no doc</span>')
            ].join('');
            return '<tr class="dp-row" data-i="' + i + '">' + cells + '</tr>' +
                '<tr class="dp-more" data-more="' + i + '" hidden><td colspan="' + TASK_COLS.length + '">' +
                '<div class="dp-grid">' + detail + '</div></td></tr>';
        }).join('');
        return '<div class="dp-tblwrap"><table class="dp-tbl"><thead><tr>' + head +
            '</tr></thead><tbody>' + body + '</tbody></table>' +
            '<div class="dp-src">click a row for the full task object · source · ' +
            '<code>/airflow-api/dags/{dag_id}/tasks?limit=300</code></div></div>';
    }
    function wireTaskTable(root) {
        var rows = root.querySelectorAll('tr.dp-row');
        for (var i = 0; i < rows.length; i++) {
            rows[i].addEventListener('click', function () {
                var more = root.querySelector('tr.dp-more[data-more="' + this.getAttribute('data-i') + '"]');
                if (more) more.hidden = !more.hidden;
            });
        }
    }
    function taskSectionHtml(tasks) {
        return section('Task properties', (tasks && tasks.length || 0) + ' rows · click a row to expand',
            tasks && tasks.length ? taskTableHtml(tasks)
                : '<div class="dp-empty">No task rows loaded.</div>');
    }

    /* ------------------------------------------------- all-DAG table */
    var TCOLS = [
        { k: 'dag_id', t: 'dag_id' },
        { k: 'schedule', t: 'schedule' },
        { k: 'paused', t: 'paused' },
        { k: 'stale', t: 'stale' },
        { k: 'owners', t: 'owners' },
        { k: 'tags', t: 'tags' },
        { k: 'tasks', t: 'tasks' },
        { k: 'pass', t: 'pass' },
        { k: 'success', t: 'ok' },
        { k: 'failed', t: 'fail' },
        { k: 'avg', t: 'avg' },
        { k: 'lastState', t: 'last state' },
        { k: 'lastAfter', t: 'last run' },
        { k: 'file', t: 'file' },
        { k: 'description', t: 'description' }
    ];
    function rowValues(entry) {
        var d = entry.dag, s = entry.stats || {};
        return {
            dag_id: d.dag_display_name || d.dag_id,
            raw: d.dag_id,
            schedule: d.timetable_summary || d.timetable_description || 'manual',
            paused: d.is_paused ? 1 : 0,
            stale: d.is_stale ? 1 : 0,
            owners: (d.owners || []).join(', '),
            tags: (d.tags || []).map(function (t) { return t && (t.name != null ? t.name : t); }).join(', '),
            tasks: entry.taskCount == null ? null : entry.taskCount,
            pass: s.pass == null ? null : s.pass,
            success: s.success == null ? null : s.success,
            failed: s.failed == null ? null : s.failed,
            avg: s.avg == null ? null : s.avg,
            lastState: s.lastState || '',
            lastAfter: s.lastAfter || '',
            file: d.relative_fileloc || '',
            description: d.description || ''
        };
    }
    function cellHtml(key, v) {
        if (key === 'dag_id') return '<code class="dp-id">' + esc(v.raw) + '</code>' +
            (v.dag_id !== v.raw ? '<div class="dp-sub">' + esc(v.dag_id) + '</div>' : '');
        if (key === 'paused') return v.paused ? badge('paused', C.bad) : '<span style="color:' + C.good + '">no</span>';
        if (key === 'stale') return v.stale ? badge('stale', C.warn) : '<span style="color:' + C.dim + '">no</span>';
        if (key === 'pass') return v.pass == null ? '<span style="color:' + C.dim + '">—</span>'
            : '<b style="color:' + passColor(v.pass) + '">' + Math.round(v.pass * 100) + '%</b>';
        if (key === 'success') return v.success == null ? '—'
            : '<b style="color:' + C.good + '">' + v.success + '</b>';
        if (key === 'failed') return v.failed == null ? '—'
            : '<b style="color:' + (v.failed ? C.bad : C.dim) + '">' + v.failed + '</b>';
        if (key === 'avg') return fmtDur(v.avg);
        if (key === 'tasks') return v.tasks == null ? '<span style="color:' + C.dim + '">—</span>'
            : '<b style="color:' + C.cyan + '">' + v.tasks + '</b>';
        if (key === 'lastState') return v.lastState ? badge(v.lastState,
            v.lastState === 'success' ? C.good : v.lastState === 'failed' ? C.bad : C.warn) : '—';
        if (key === 'lastAfter') return v.lastAfter ? '<span title="' + esc(v.lastAfter) + '">' +
            esc(fmtAgo(v.lastAfter)) + '</span>' : '—';
        if (key === 'tags') return v.tags ? esc(v.tags) : '<span style="color:' + C.dim + '">—</span>';
        if (key === 'description') return '<span class="dp-trunc">' + esc(v.description || '—') + '</span>';
        if (key === 'file') return '<code>' + esc(v.file || '—') + '</code>';
        return esc(v[key] == null ? '—' : v[key]);
    }
    function csvOf(rows) {
        var head = ['dag_id', 'display_name', 'schedule', 'is_paused', 'is_stale', 'owners', 'tags',
                    'tasks', 'pass_rate', 'success', 'failed', 'avg_duration_s', 'last_state',
                    'last_run_after', 'relative_fileloc', 'description'];
        function q(v) {
            v = v == null ? '' : String(v);
            return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
        }
        var lines = [head.join(',')];
        rows.forEach(function (e) {
            var r = rowValues(e), s = e.stats || {};
            lines.push([r.raw, r.dag_id, r.schedule, r.paused ? 'true' : 'false', r.stale ? 'true' : 'false',
                r.owners, r.tags, r.tasks == null ? '' : r.tasks,
                s.pass == null ? '' : s.pass.toFixed(3), s.success == null ? '' : s.success,
                s.failed == null ? '' : s.failed, s.avg == null ? '' : s.avg.toFixed(2),
                s.lastState || '', s.lastAfter || '', r.file, r.description].map(q).join(','));
        });
        return lines.join('\n');
    }
    function download(name, text, mime) {
        try {
            var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = name;
            document.body.appendChild(a);
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
            return true;
        } catch (e) { return false; }
    }

    /* Renders the searchable, sortable, exportable table of every DAG.
       opts: { onSelect(id), window, withTasks, onProgress(text) } */
    function renderTable(root, entries, opts) {
        opts = opts || {};
        /* mountTable() may run again on the same element (the showcase reopens its
           overlay) — drop the previous handler first or every click fires twice. */
        if (root.__dpTableClick) root.removeEventListener('click', root.__dpTableClick);
        var sortKey = 'dag_id', asc = true, query = '';
        root.innerHTML =
            '<div class="dp-bar">' +
            '<input class="dp-search" type="search" placeholder="Search dags, owners, files…" autocomplete="off">' +
            '<span class="dp-note"></span><span class="dp-sp"></span>' +
            '<button class="dp-btn" data-act="tasks">Load task counts</button>' +
            '<button class="dp-btn" data-act="csv">CSV</button>' +
            '<button class="dp-btn" data-act="json">JSON</button>' +
            '</div><div class="dp-tblwrap"><table class="dp-tbl dp-wide"><thead><tr>' +
            TCOLS.map(function (c) { return '<th data-k="' + c.k + '">' + esc(c.t) + '</th>'; }).join('') +
            '</tr></thead><tbody></tbody></table></div>' +
            '<div class="dp-src">pass rate = success ÷ (success + failed) over the last ' +
            (opts.window || WINDOW) + ' runs · source · <code>/airflow-api/dags</code></div>';

        var tbody = root.querySelector('tbody');
        var note = root.querySelector('.dp-note');
        var search = root.querySelector('.dp-search');

        function visible() {
            var out = entries.filter(function (e) {
                if (!query) return true;
                var v = rowValues(e);
                return (v.raw + ' ' + v.dag_id + ' ' + v.owners + ' ' + v.tags + ' ' + v.file + ' ' +
                        v.description + ' ' + v.schedule).toLowerCase().indexOf(query) !== -1;
            });
            out.sort(function (a, b) {
                var va = rowValues(a)[sortKey], vb = rowValues(b)[sortKey];
                var r;
                if (va == null && vb == null) r = 0;
                else if (va == null) r = 1;          /* nulls always last, both directions */
                else if (vb == null) r = -1;
                else if (typeof va === 'number' && typeof vb === 'number') r = va - vb;
                else r = String(va).localeCompare(String(vb));
                return asc ? r : -r;
            });
            return out;
        }
        function paint() {
            var rows = visible();
            tbody.innerHTML = rows.map(function (e) {
                var v = rowValues(e);
                return '<tr data-id="' + esc(e.dag.dag_id) + '" title="click for the full property sheet">' +
                    TCOLS.map(function (c) {
                        /* cellHtml(key, row) — the whole row object, never the bare cell
                           value: a null cell (task count not loaded yet) used to be passed
                           in and threw "reading 'tasks' of null", which failed the table. */
                        return '<td>' + cellHtml(c.k, v) + '</td>';
                    }).join('') + '</tr>';
            }).join('');
            note.textContent = rows.length + ' / ' + entries.length + ' dags' +
                (entries.some(function (e) { return e.taskCount != null; }) ? ' · task counts loaded' : '');
            var ths = root.querySelectorAll('th[data-k]');
            for (var i = 0; i < ths.length; i++) {
                var on = ths[i].getAttribute('data-k') === sortKey;
                ths[i].style.color = on ? C.cyan : '';
                ths[i].style.textDecoration = on ? 'underline' : '';
            }
            /* DAGAdvisor marks the rows whose window needs attention (failed
               runs or a pass rate under the bar) so the table reads at a
               glance. Guarded: the table works without the advisor file. */
            if (window.DAGAdvisor && DAGAdvisor.flagRows) DAGAdvisor.flagRows(tbody, rows);
        }
        var clickHandler = function (ev) {
            var t = ev.target;
            if (!t || !t.closest) return;
            var th = t.closest('th[data-k]');
            if (th) {
                var k = th.getAttribute('data-k');
                if (k === sortKey) asc = !asc; else { sortKey = k; asc = true; }
                paint();
                return;
            }
            var btn = t.closest('.dp-btn');
            if (btn) {
                var act = btn.getAttribute('data-act');
                if (act === 'csv') download('airflow-dag-properties.csv', csvOf(visible()), 'text/csv');
                else if (act === 'json')
                    download('airflow-dag-properties.json',
                        JSON.stringify(visible().map(function (e) { return e.dag; }), null, 2), 'application/json');
                else if (act === 'tasks') loadTaskCounts(btn);
                return;
            }
            var tr = t.closest('tr[data-id]');
            if (tr && opts.onSelect) opts.onSelect(tr.getAttribute('data-id'));
        };
        root.__dpTableClick = clickHandler;
        root.addEventListener('click', clickHandler);
        var qt = null;
        search.addEventListener('input', function () {
            var v = this.value.toLowerCase();
            clearTimeout(qt);
            qt = setTimeout(function () { query = v; paint(); }, 140);
        });
        function loadTaskCounts(btn) {
            btn.disabled = true;
            btn.textContent = 'Loading…';
            var done = 0;
            mapLimit(entries, CONCURRENCY, function (e) {
                return tasksFor(e.dag.dag_id).then(function (tasks) {
                    e.taskCount = tasks.length;
                    done++;
                    if (opts.onProgress) opts.onProgress('tasks ' + done + '/' + entries.length);
                });
            }).then(function () {
                btn.disabled = false;
                btn.textContent = 'Load task counts';
                paint();
            });
        }
        paint();
        return { reload: paint };
    }

    /* Load every DAG + its run statistics, then render the table. */
    function mountTable(root, opts) {
        if (!root) return Promise.reject(new Error('mountTable: no element'));
        opts = opts || {};
        root.innerHTML = '<div class="dp-empty"><span class="dp-spin"></span> Loading DAG list…</div>';
        return listDags().then(function (dags) {
            var seen = 0;
            return mapLimit(dags, CONCURRENCY, function (d) {
                return runsFor(d.dag_id, opts.window || WINDOW).then(function (runs) {
                    seen++;
                    if (opts.onProgress) opts.onProgress(seen + '/' + dags.length);
                    return { dag: d, stats: stats(runs), runs: runs };
                }, function () { return { dag: d, stats: null, runs: [] }; });
            });
        }).then(function (entries) {
            renderTable(root, entries, opts);
            return entries;
        }).catch(function (e) {
            root.innerHTML = '<div class="dp-empty" style="color:' + C.bad + '">Could not load DAGs: ' +
                esc(String(e && e.message || e)) + '</div>';
            throw e;
        });
    }

    /* Load one DAG (object + runs + tasks + import errors) and render its sheet. */
    function mountSheet(root, dagId, opts) {
        if (!root) return Promise.reject(new Error('mountSheet: no element'));
        opts = opts || {};
        root.innerHTML = '<div class="dp-empty"><span class="dp-spin"></span> Loading ' +
            esc(dagId) + '…</div>';
        var dag = null, runs = [], tasks = [], errs = [];
        return api('dags/' + encodeURIComponent(dagId))
            .then(function (d) { dag = d; })
            .then(function () { return runsFor(dagId, opts.window || WINDOW); })
            .then(function (r) { runs = r; return tasksFor(dagId); })
            .then(function (t) { tasks = t; return dag && dag.has_import_errors ? importErrors() : []; })
            .then(function (list) {
                errs = (list || []).filter(function (e) {
                    return !dag || !dag.fileloc || !e.filename || dag.fileloc.indexOf(e.filename) !== -1 ||
                        e.filename.indexOf(dag.relative_fileloc || '~') !== -1;
                });
                renderSheet(root, dag, { stats: stats(runs), runs: runs, tasks: tasks, errors: errs,
                                          window: opts.window || WINDOW });
                return { dag: dag, stats: stats(runs), tasks: tasks };
            })
            .catch(function (e) {
                root.innerHTML = '<div class="dp-empty" style="color:' + C.bad + '">Could not load ' +
                    esc(dagId) + ': ' + esc(String(e && e.message || e)) + '</div>';
                throw e;
            });
    }
    function renderSheet(root, dag, ctx) {
        /* DAGAdvisor (injected alongside this file) adds recommended config,
           versions, usage and remediation sections to every sheet, plus the
           delegated wiring that fills them in. Guarded: the properties panel
           must still work if the advisor file is ever missing. */
        var adv = (window.DAGAdvisor && DAGAdvisor.sectionsHtml) ? DAGAdvisor.sectionsHtml(dag, ctx) : '';
        root.innerHTML = sheetBar(dag) + sheetHtml(dag, ctx) + taskSectionHtml(ctx.tasks) + adv;
        wireTaskTable(root);
        if (window.DAGAdvisor && DAGAdvisor.wireSections) DAGAdvisor.wireSections(root, dag, ctx);
        var bar = root.querySelector('.dp-bar');
        if (!bar) return;
        bar.addEventListener('click', function (ev) {
            var t = ev.target;
            if (!t || !t.closest) return;
            var b = t.closest('.dp-btn');
            if (!b) return;
            var act = b.getAttribute('data-act');
            if (act === 'json') {
                var payload = { dag: dag, statistics: ctx.stats, runs: ctx.runs, tasks: ctx.tasks,
                                _source: BASE + '/dags/' + encodeURIComponent(dag.dag_id) };
                var text = JSON.stringify(payload, null, 2);
                copy(text, b);
            } else if (act === 'ui') {
                window.open('/airflow-ui/dags/' + encodeURIComponent(dag.dag_id), '_blank');
            } else if (act === 'showcase') {
                window.open('/airflow-showcase?dag=' + encodeURIComponent(dag.dag_id), '_blank');
            } else if (act === 'api') {
                window.open(BASE + '/dags/' + encodeURIComponent(dag.dag_id), '_blank');
            }
        });
    }
    function sheetBar(dag) {
        return '<div class="dp-bar"><b class="dp-title">' + esc(dag.dag_display_name || dag.dag_id) + '</b>' +
            '<code class="dp-id">' + esc(dag.dag_id) + '</code>' +
            (dag.is_paused ? badge('paused', C.bad) : badge('active', C.good)) +
            '<span class="dp-sp"></span>' +
            '<button class="dp-btn" data-act="json">Copy JSON</button>' +
            '<button class="dp-btn" data-act="api">Raw API</button>' +
            '<button class="dp-btn" data-act="showcase">Showcase</button>' +
            '<button class="dp-btn" data-act="ui">Open in UI ↗</button></div>';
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

    /* ------------------------------------------------------ style + panel */
    var CSS = [
        '.dp-sheet{display:flex;flex-direction:column;gap:14px}',
        '.dp-sec{border:1px solid ' + C.line + ';border-radius:10px;background:' + C.panel + ';overflow:hidden}',
        '.dp-hd{display:flex;align-items:baseline;gap:10px;padding:8px 12px;border-bottom:1px solid ' + C.line + ';background:rgba(11,14,20,.6)}',
        '.dp-hd h3{margin:0;font-size:10.5px;letter-spacing:.9px;text-transform:uppercase;color:' + C.cyan + '}',
        '.dp-note{font-size:10px;color:' + C.dim + '}',
        '.dp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:0 18px;padding:8px 12px 10px}',
        '.dp-kv{display:flex;justify-content:space-between;gap:10px;align-items:baseline;font-size:11.5px;padding:5px 0;border-bottom:1px dashed rgba(40,48,61,.55)}',
        '.dp-kv>span{color:' + C.dim + ';flex:none}',
        '.dp-kv>b{font-weight:600;text-align:right;word-break:break-word;min-width:0}',
        '.dp-id{color:' + C.cyan + ';font-family:inherit}',
        '.dp-path{word-break:break-all;color:' + C.good + ';font-size:10.5px}',
        '.dp-sub{font-size:10px;color:' + C.dim + ';font-weight:400;margin-top:2px}',
        '.dp-src{font-size:10px;color:' + C.dim + ';padding:6px 12px 9px;border-top:1px solid ' + C.line + ';background:rgba(11,14,20,.45)}',
        '.dp-src code{color:' + C.good + '}',
        '.dp-empty{display:flex;align-items:center;justify-content:center;gap:8px;padding:26px;color:' + C.dim + ';font-size:12px;text-align:center}',
        '.dp-err{padding:7px 0;border-bottom:1px dashed rgba(40,48,61,.55);font-size:11px}',
        '.dp-err code{color:' + C.bad + '}',
        '.dp-stack{margin:6px 0 0;padding:8px;background:' + C.bg + ';border:1px solid ' + C.line + ';border-radius:6px;' +
            'font-size:10.5px;line-height:1.5;color:' + C.warn + ';white-space:pre-wrap;max-height:260px;overflow:auto}',
        '.dp-tblwrap{overflow:auto;max-height:56vh;border:1px solid ' + C.line + ';border-radius:10px;background:' + C.panel + '}',
        '.dp-tbl{border-collapse:collapse;width:100%;font-size:11px}',
        '.dp-tbl th{position:sticky;top:0;z-index:1;background:#141a24;color:' + C.cyan + ';text-align:left;' +
            'font-size:10px;letter-spacing:.5px;text-transform:uppercase;padding:7px 9px;border-bottom:1px solid ' + C.line + ';white-space:nowrap;cursor:pointer}',
        '.dp-tbl td{padding:6px 9px;border-bottom:1px solid rgba(40,48,61,.5);vertical-align:top;max-width:340px}',
        '.dp-tbl tr.dp-row{cursor:pointer}',
        '.dp-tbl tr.dp-row:hover td{background:rgba(62,201,226,.07)}',
        '.dp-tbl tr.dp-more td{background:rgba(11,14,20,.6)}',
        '.dp-tbl tr.dp-more[hidden]{display:none}',
        '.dp-trunc{display:inline-block;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}',
        '.dp-wide td{max-width:420px}',
        '.dp-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:0 0 10px}',
        '.dp-title{font-size:13px}',
        '.dp-sp{flex:1}',
        '.dp-btn{font:inherit;font-size:10.5px;padding:5px 10px;border-radius:6px;cursor:pointer;border:1px solid ' + C.line +
            ';background:' + C.side + ';color:' + C.text + ';transition:.14s;white-space:nowrap}',
        '.dp-btn:hover{border-color:' + C.cyan + ';color:' + C.cyan + '}',
        '.dp-btn[disabled]{opacity:.5;cursor:default}',
        '.dp-search{font:inherit;font-size:11px;padding:5px 9px;border-radius:6px;border:1px solid ' + C.line +
            ';background:' + C.bg + ';color:' + C.text + ';min-width:190px}',
        '.dp-search:focus{outline:none;border-color:' + C.cyan + '}',
        '.dp-spin{display:inline-block;width:11px;height:11px;border:2px solid rgba(62,201,226,.25);border-top-color:' +
            C.cyan + ';border-radius:50%;animation:dpSp .7s linear infinite}',
        '@keyframes dpSp{to{transform:rotate(360deg)}}',
        /* floating panel (Airflow UI) */
        '.dp-fab{position:fixed;top:46px;right:10px;z-index:99998;font:11px/1 \'JetBrains Mono\',\'Kanit\',\'Segoe UI\',monospace;' +
            'display:flex;align-items:center;gap:6px;padding:7px 11px;cursor:pointer;border-radius:9px;' +
            'background:rgba(18,21,28,.95);border:1px solid ' + C.line + ';color:' + C.cyan + ';' +
            'box-shadow:0 6px 20px rgba(0,0,0,.45);backdrop-filter:blur(8px)}',
        '.dp-fab:hover{border-color:' + C.cyan + ';color:#fff}',
        '.dp-panel{position:fixed;top:82px;right:10px;z-index:99999;width:min(960px,calc(100vw - 20px));' +
            'height:min(72vh,720px);display:flex;flex-direction:column;border-radius:12px;overflow:hidden;' +
            'background:' + C.side + ';border:1px solid ' + C.line + ';box-shadow:0 26px 70px rgba(0,0,0,.6);' +
            'font-family:\'JetBrains Mono\',\'Kanit\',\'Noto Sans Thai\',\'Segoe UI\',monospace;font-size:12px;color:' + C.text + '}',
        '.dp-panel[hidden]{display:none}',
        '.dp-head{display:flex;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid ' + C.line +
            ';background:rgba(23,27,36,.96);flex-wrap:wrap}',
        '.dp-head b{font-size:12.5px;letter-spacing:.3px}',
        '.dp-status{font-size:10.5px;color:' + C.dim + '}',
        '.dp-x{font:inherit;font-size:12px;color:' + C.dim + ';background:transparent;border:1px solid ' + C.line +
            ';border-radius:6px;padding:3px 9px;cursor:pointer}',
        '.dp-x:hover{color:' + C.bad + ';border-color:' + C.bad + '}',
        '.dp-body{flex:1;display:flex;min-height:0}',
        '.dp-list{width:250px;flex:none;border-right:1px solid ' + C.line + ';overflow:auto;scrollbar-width:thin;background:rgba(11,14,20,.5)}',
        '.dp-item{display:block;width:100%;text-align:left;font:inherit;font-size:11px;color:' + C.text +
            ';background:transparent;border:0;border-bottom:1px solid rgba(40,48,61,.5);padding:8px 10px;cursor:pointer}',
        '.dp-item:hover{background:rgba(62,201,226,.08)}',
        '.dp-item.on{background:rgba(62,201,226,.14);box-shadow:inset 3px 0 0 ' + C.cyan + '}',
        '.dp-item .sc{display:block;font-size:9.5px;color:' + C.dim + ';margin-top:3px}',
        '.dp-main{flex:1;min-width:0;overflow:auto;padding:12px;scrollbar-width:thin}',
        '.dp-main::-webkit-scrollbar,.dp-list::-webkit-scrollbar,.dp-tblwrap::-webkit-scrollbar{width:7px;height:7px}',
        '.dp-main::-webkit-scrollbar-thumb,.dp-list::-webkit-scrollbar-thumb,.dp-tblwrap::-webkit-scrollbar-thumb{background:#263140;border-radius:4px}',
        '@media(max-width:760px){.dp-list{width:170px}.dp-panel{top:44px;height:min(80vh,640px)}}',
        '@media(prefers-reduced-motion:reduce){.dp-spin{animation:none}}'
    ].join('\n');

    function injectStyle() {
        if (document.getElementById('dp-style')) return;
        var st = document.createElement('style');
        st.id = 'dp-style';
        st.textContent = CSS;
        document.head.appendChild(st);
    }

    /* Floating panel: DAG list on the left, full property sheet on the right.
       This is what the relayed Airflow UI gets, so it has the same properties
       the portal pages have without leaving the UI. */
    function install(opts) {
        opts = opts || {};
        if (document.getElementById('dp-panel')) return window.DAGProps;
        BASE = opts.base || BASE;
        injectStyle();

        var fab = document.createElement('div');
        fab.id = 'dp-fab';
        fab.className = 'dp-fab';
        fab.textContent = '◈ Properties';
        fab.title = 'Detailed DAG + task properties';
        fab.setAttribute('role', 'button');
        fab.setAttribute('tabindex', '0');

        var panel = document.createElement('div');
        panel.id = 'dp-panel';
        panel.className = 'dp-panel';
        panel.hidden = true;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'DAG properties');
        panel.innerHTML =
            '<div class="dp-head"><b>DAG Properties</b>' +
            '<span class="dp-status" id="dpStatus">idle</span><span class="dp-sp"></span>' +
            '<input class="dp-search" id="dpSearch" type="search" placeholder="Search dags…" autocomplete="off">' +
            '<button class="dp-btn" data-act="all">All DAGs table</button>' +
            '<button class="dp-btn" data-act="workbench">Workbench</button>' +
            '<button class="dp-btn" data-act="refresh">Refresh</button>' +
            '<a class="dp-btn" style="text-decoration:none" href="/airflow-showcase?view=props" ' +
            'target="_blank" rel="noopener">Showcase ↗</a>' +
            '<button class="dp-x" data-act="close" title="Esc">✕</button></div>' +
            '<div class="dp-body"><div class="dp-list" id="dpList"></div><div class="dp-main" id="dpMain"></div></div>';

        document.body.appendChild(fab);
        document.body.appendChild(panel);

        var listEl = panel.querySelector('#dpList');
        var mainEl = panel.querySelector('#dpMain');
        var statusEl = panel.querySelector('#dpStatus');
        var entries = [], selected = null, mode = 'sheet', loaded = false;

        function status(t) { statusEl.textContent = t; }

        function loadList() {
            status('loading DAG list…');
            return listDags().then(function (dags) {
                entries = dags;
                paintList();
                status(dags.length + ' dags');
                loaded = true;
                if (!selected && dags.length) {
                    /* On a DAG detail page, start from THAT dag, not the
                       first alphabetically (admin_data_report). */
                    var urlDag = (location.pathname.match(/\/dags\/([^/?#]+)/) || [])[1];
                    urlDag = urlDag ? decodeURIComponent(urlDag) : null;
                    var inList = urlDag && dags.some(function (d) { return d.dag_id === urlDag; });
                    select(inList ? urlDag : dags[0].dag_id);
                }
                return dags;
            }).catch(function (e) {
                status('error');
                mainEl.innerHTML = '<div class="dp-empty" style="color:' + C.bad + '">Could not reach ' +
                    esc(BASE) + ': ' + esc(String(e && e.message || e)) + '</div>';
            });
        }
        function paintList() {
            var q = (panel.querySelector('.dp-search') || {}).value || '';
            q = q.toLowerCase();
            listEl.innerHTML = entries.filter(function (d) {
                if (!q) return true;
                return ((d.dag_id || '') + ' ' + (d.dag_display_name || '') + ' ' +
                        (d.owners || []).join(' ')).toLowerCase().indexOf(q) !== -1;
            }).map(function (d) {
                return '<button class="dp-item' + (d.dag_id === selected ? ' on' : '') +
                    '" data-id="' + esc(d.dag_id) + '">' + esc(d.dag_display_name || d.dag_id) +
                    '<span class="sc">' + esc(d.timetable_summary || d.timetable_description || 'manual') +
                    (d.is_paused ? ' · paused' : '') + (d.is_stale ? ' · stale' : '') + '</span></button>';
            }).join('') || '<div class="dp-empty">no match</div>';
        }
        function select(id) {
            selected = id;
            mode = 'sheet';
            paintList();
            status('loading ' + id + '…');
            mountSheet(mainEl, id).then(function () { status(id); }, function () { status('load failed'); });
        }

        fab.addEventListener('click', toggle);
        fab.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
        });
        listEl.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('.dp-item') : null;
            if (b) select(b.getAttribute('data-id'));
        });
        var searchEl = panel.querySelector('#dpSearch');
        var searchTimer = null;
        searchEl.addEventListener('input', function () {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(paintList, 130);
        });
        panel.addEventListener('click', function (e) {
            var t = e.target;
            if (!t || !t.closest) return;
            var b = t.closest('.dp-btn'), x = t.closest('.dp-x');
            if (x) { close(); return; }
            if (!b) return;
            var act = b.getAttribute('data-act');
            if (act === 'close') close();
            else if (act === 'refresh') { loaded = false; loadList(); if (selected) select(selected); }
            else if (act === 'all') showTable();
            else if (act === 'workbench') showWorkbench();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !panel.hidden) close();
        });

        function showTable() {
            mode = 'table';
            status('building table…');
            mountTable(mainEl, {
                onProgress: function (t) { status('runs ' + t); },
                onSelect: function (id) { select(id); }
            }).then(function (rows) { status(rows.length + ' dags · table'); },
                    function () { status('table failed'); });
        }
        /* The self-serve workbench: scan for failing DAGs + create watchdogs,
           generate new DAGs, and the Outdated detector. Guarded on the advisor
           file being present (it is injected on every page alongside this one). */
        function showWorkbench() {
            mode = 'workbench';
            if (!(window.DAGAdvisor && DAGAdvisor.mountWorkbench)) {
                mainEl.innerHTML = '<div class="dp-empty" style="color:' + C.bad +
                    '">DAGAdvisor not loaded on this page — the workbench needs it.</div>';
                return;
            }
            status('workbench');
            DAGAdvisor.mountWorkbench(mainEl, status);
        }
        function open() {
            panel.hidden = false;
            if (!loaded) loadList();
        }
        function close() { panel.hidden = true; }
        function toggle() { if (panel.hidden) open(); else close(); }

        if (opts.open || /(^|[?#&])props(=1|=open)?([&#]|$)/.test(location.search + location.hash)) open();

        window.DAGProps._panel = { open: open, close: close, toggle: toggle, reload: loadList };
        return window.DAGProps;
    }

    /* ------------------------------------------------------------- export */
    window.DAGProps = {
        version: '1',
        base: function (b) { if (b) BASE = b; return BASE; },
        api: api,
        listDags: listDags,
        runsFor: runsFor,
        tasksFor: tasksFor,
        importErrors: importErrors,
        stats: stats,
        esc: esc,
        fmtDur: fmtDur,
        fmtAgo: fmtAgo,
        fmtTd: fmtTd,
        sheetHtml: sheetHtml,
        taskTableHtml: taskTableHtml,
        taskSectionHtml: taskSectionHtml,
        wireTaskTable: wireTaskTable,
        csvOf: csvOf,
        download: download,
        renderTable: renderTable,
        mountTable: mountTable,
        mountSheet: mountSheet,
        injectStyle: injectStyle,
        install: install
    };
})();
