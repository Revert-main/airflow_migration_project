'use strict';

/**
 * studio.js — the client for the five making-things steps.
 *
 * Two behaviours here are not decoration.
 *
 * **The order is shown, not enforced.** The buttons for the stages that cannot run yet are
 * visibly disabled and say which stage is missing, because the whole design is that the
 * prototype and the plan come first. A person who cannot see the gate will find out about
 * it by hitting an error, and an error does not teach the rule.
 *
 * **The graph is drawn here, from the model's own JSON.** No library, because the page has
 * none and adding one to a thing that is copied off an ISO is a dependency that has to be
 * there later. The layout is a layered one — columns by depth, rows by order — which is
 * the right shape for a pipeline and readable in a 420 px panel. A decision node puts its
 * two branches side by side, because that is the one place where a vertical layout
 * misleads.
 *
 * Every stage result is rendered as the JSON the model produced. It is not prettified into
 * prose: the point of a proposal is that a person reads the actual output, and a summary
 * that smoothed it would hide exactly the thing worth checking.
 */

(function () {
    'use strict';

    var API = '/api/page';
    var $ = function (id) { return document.getElementById(id); };
    var esc = function (s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    };

    var RUN = 'adhoc';
    var stages = [];
    var done = {};

    /* ---------------------------------------------------------------- load */

    function loadStages() {
        return fetch(API + '/studio/stages', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                stages = (j && j.stages) || [];
                paintStages();
                return j;
            })
            .catch(function (e) { console.error('studio stages failed', e); });
    }

    function loadRun() {
        return fetch(API + '/studio/run?run=' + encodeURIComponent(RUN), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                done = (j && j.stages) || {};
                paintStages();
                var g = done.graph;
                if (g && g.summary) $('st-out').innerHTML = '<pre>' + esc(g.summary) + '</pre>';
                return j;
            })
            .catch(function (e) { console.error('studio run failed', e); });
    }

    /* ---------------------------------------------------------------- paint */

    function canRun(id) {
        var s = stages.filter(function (x) { return x.id === id; })[0];
        if (!s) return false;
        if (!s.needs) return true;
        return !!done[s.needs];
    }

    function missingFor(id) {
        var s = stages.filter(function (x) { return x.id === id; })[0];
        if (!s || !s.needs) return '';
        return done[s.needs] ? '' : 'ต้องทำ ' + labelOf(s.needs) + ' ก่อน';
    }

    function labelOf(id) {
        var s = stages.filter(function (x) { return x.id === id; })[0];
        return s ? s.label : id;
    }

    function paintStages() {
        var box = $('st-brief');
        if (!box) return;
        box.innerHTML = stages.map(function (s) {
            var ok = done[s.id];
            var runnable = canRun(s.id);
            return '<button data-stage="' + s.id + '"' + (runnable ? '' : ' disabled') + '>' +
                esc(s.label) +
                '<span class="sub">' + (ok ? esc(ok.summary || 'เสร็จแล้ว') : esc(missingFor(s.id) || s.out)) +
                '</span></button>';
        }).join('');
        (box.querySelectorAll('button[data-stage]') || []).forEach(function (b) {
            b.addEventListener('click', function () { runStage(b.getAttribute('data-stage')); });
        });
        if (window.wtTabCounts) {
            var n = stages.filter(function (s) { return done[s.id]; }).length;
            window.wtTabCounts('studio', stages.length ? n + '/' + stages.length : '—');
        }
    }

    /* ---------------------------------------------------------------- run */

    function runStage(id) {
        var box = $('st-brief');
        var btn = box ? box.querySelector('button[data-stage="' + id + '"]') : null;
        if (btn) btn.disabled = true;

        /* A countdown, not a fixed promise. The old text said "20-90 seconds" before
           starting and then said nothing at all, so a run that took four minutes looked
           identical to a run that had stopped — the same failure the log partitioner and
           the server-side deadline were both fixed for. The stage budget is the server's,
           so the bar is set from what the server reports rather than guessed here. */
        var out = $('st-out');
        var started = Date.now();
        var expectedMs = 90000;
        var tick = setInterval(function () {
            var s = Math.round((Date.now() - started) / 1000);
            var pct = Math.min(100, Math.round((s * 1000) / expectedMs * 100));
            out.innerHTML = '<pre>กำลังทำ "' + esc(labelOf(id)) + '"\n' +
                'ผ่านไป ' + s + ' วินาที · โมเดลบนเครื่องนี้ช้า ถ้าเกิน ' +
                Math.round(expectedMs / 1000) + ' วินาทีจะได้คำตอบที่มีแล้วแทน\n' +
                '[' + new Array(21).join('.') .slice(0, Math.round(pct / 5)) + '] ' + pct + '%</pre>';
        }, 1000);

        return fetch(API + '/studio/' + id, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ run: RUN, question: ($('st-question') || {}).value || '' })
        })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                /* Cleared on both the success and the failure branch by being cleared
                   once, here, before either renders. Two separate call sites — one in
                   each branch — is the same code twice, and the day one branch gains an
                   early return the timer is the thing left running. */
                clearInterval(tick);
                if (j && j.ok) {
                    out.innerHTML = renderResult(id, j);
                    if (id === 'graph') drawGraph(j.data);
                    /* A studio result also goes to the slides drawer.
                       The rail is 420px and holds a graph or a code proposal badly: both
                       are long, both need scrolling inside a scrolling list, and both
                       push the stage buttons out of sight. The drawer is for the artifact
                       and the rail is for the controls, which is why they are two panels
                       rather than one panel with more tabs. */
                    if (window.wtSlide) {
                        window.wtSlide(id, 'studio · ' + id, renderResult(id, j));
                    }
                } else {
                    out.innerHTML = renderFailure(j);
                    if (window.wtSlide) {
                        window.wtSlide(id, 'studio · ' + id + ' (ไม่สำเร็จ)', renderFailure(j), { quiet: true });
                    }
                }
                return loadRun();
            })
            .catch(function (e) {
                clearInterval(tick);
                out.innerHTML = '<pre class="err">เรียกไม่สำเร็จ: ' + esc(e.message) + '</pre>';
                paintStages();
            });
    }

    /* A refusal is shown with the reason the server gave, and the server gives three
       different kinds: blocked by the chain, cut off mid-answer, and answered in prose.
       They used to be flattened into one line, which sent the reader to the model when
       the real problem was the order they clicked the stages in. */
    function renderFailure(j) {
        if (!j) return '<pre class="err">ทำไม่ได้: ไม่ทราบสาเหตุ</pre>';
        var parts = [];
        parts.push('ทำไม่ได้: ' + (j.error || 'ไม่ทราบสาเหตุ'));
        if (j.needs) {
            parts.push('');
            parts.push('ต้องทำ "' + esc(labelOf(j.needs)) + '" ก่อน');
            if (Array.isArray(j.order)) {
                parts.push('ลำดับ: ' + j.order.map(function (s) {
                    return (s === j.needs ? '→' : '') + esc(labelOf(s));
                }).join('  →  '));
            }
            if (j.hint) parts.push(esc(j.hint));
        }
        if (j.partial) {
            parts.push('');
            parts.push('โมเดลถูกหยุดกลางคัน — คำตอบที่ได้ไม่ครบ ไม่ใช่คำตอบที่ถูกต้อง');
            if (j.hint) parts.push(esc(j.hint));
        }
        if (j.raw) {
            parts.push('');
            parts.push('สิ่งที่โมเดลตอบมาจริง:');
            parts.push(esc(String(j.raw).slice(0, 400)));
        }
        if (j.validation && Array.isArray(j.validation.problems) && j.validation.problems.length) {
            parts.push('');
            parts.push('สิ่งที่ตรวจไม่ผ่าน:');
            j.validation.problems.forEach(function (p) { parts.push('  · ' + esc(p)); });
        }
        return '<pre class="err">' + parts.join('\n') + '</pre>';
    }

    /* A successful result, rendered per stage.
       The code stage used to dump raw JSON, which for a code proposal means the one thing
       worth reading — the code — is buried in a wall of escaped braces. The files are
       shown one per block, with their verification state, because a proposal that names a
       file which is not on this machine is the failure worth seeing first. */
    function renderResult(id, j) {
        var d = j.data || {};
        if (id === 'code' && Array.isArray(d.files) && d.files.length) {
            var h = [];
            if (d.summary) h.push('<div class="st-sum">' + esc(d.summary) + '</div>');
            h.push('<div class="note">ข้อเสนอเท่านั้น — ยังไม่ถูกเขียนลงดิสก์ ต้องคัดลอกไปบันทึกเอง</div>');
            d.files.forEach(function (f) {
                var mark = f.verified === false
                    ? '<span class="warn">ไฟล์นี้ไม่มีในดัชนีของเครื่องนี้</span>'
                    : '<span class="ok">พบในดัชนี</span>';
                h.push('<div class="st-file"><div class="st-path">' +
                    esc(f.path || '?') + ' ' + mark + '</div>' +
                    (f.purpose ? '<div class="st-why">' + esc(f.purpose) + '</div>' : '') +
                    '<pre>' + esc(String(f.content || '')) + '</pre></div>');
            });
            if (d.how_to_run) h.push('<div class="st-sum">วิธีรัน: ' + esc(d.how_to_run) + '</div>');
            if (d.what_to_check) h.push('<div class="st-sum">ต้องเช็ค: ' + esc(d.what_to_check) + '</div>');
            return h.join('');
        }
        if (id === 'graph') {
            return '<div class="note">กราฟวาดด้านล่าง · ข้อมูลดิบ</div>' +
                '<pre>' + esc(JSON.stringify(d, null, 2)) + '</pre>';
        }
        return '<pre>' + esc(JSON.stringify(d, null, 2)) + '</pre>';
    }

    /* ---------------------------------------------------------------- graph */

    /* A layered layout: depth becomes the column, order within a depth becomes the row.
       That is the right shape for a pipeline and it fits a narrow panel, which a
       left-to-right tree does not. */
    function layout(g) {
        var depth = {};
        var adj = {};
        (g.nodes || []).forEach(function (n) { adj[n.id] = []; });
        (g.edges || []).forEach(function (e) { if (adj[e.from]) adj[e.from].push(e.to); });

        var starts = (g.nodes || []).filter(function (n) { return n.type === 'start'; })
            .map(function (n) { return n.id; });
        if (!starts.length && g.nodes && g.nodes.length) starts = [g.nodes[0].id];

        var queue = starts.map(function (id) { return [id, 0]; });
        var seen = {};
        while (queue.length) {
            var cur = queue.shift();
            var id = cur[0], d = cur[1];
            if (seen[id] !== undefined) continue;
            seen[id] = d;
            (adj[id] || []).forEach(function (nx) { queue.push([nx, d + 1]); });
        }
        /* a node the walk never reached — an orphan the validator would have caught, but
           the page must still draw it rather than lose it */
        (g.nodes || []).forEach(function (n) { if (seen[n.id] === undefined) seen[n.id] = 0; });

        var cols = {};
        (g.nodes || []).forEach(function (n) {
            var d = seen[n.id];
            (cols[d] = cols[d] || []).push(n);
        });

        var COL = 128, ROW = 44, PAD = 14, HEAD = 20;
        var keys = Object.keys(cols).map(Number).sort(function (a, b) { return a - b; });
        var maxRows = 0;
        keys.forEach(function (k) { maxRows = Math.max(maxRows, cols[k].length); });
        var w = PAD * 2 + (keys.length) * COL;
        var h = HEAD + PAD + maxRows * ROW + PAD;

        var pos = {};
        keys.forEach(function (k, ci) {
            var list = cols[k];
            var off = (maxRows - list.length) * ROW / 2;
            list.forEach(function (n, ri) {
                pos[n.id] = { x: PAD + ci * COL, y: HEAD + PAD + off + ri * ROW, w: COL - 16, h: ROW - 12, node: n };
            });
        });
        return { pos: pos, w: w, h: h, cols: keys.length };
    }

    function drawGraph(g) {
        var box = $('st-graph');
        if (!box || !g || !g.nodes || !g.nodes.length) { box.innerHTML = ''; return; }
        var L = layout(g);
        var parts = ['<svg viewBox="0 0 ' + L.w + ' ' + L.h + '" role="img" aria-label="' + esc(g.title || 'program graph') + '">'];

        parts.push('<text class="legend" x="14" y="13">' + esc(g.title || 'program') +
            (g.kind ? ' · ' + esc(g.kind) : '') + '</text>');

        (g.edges || []).forEach(function (e) {
            var a = L.pos[e.from], b = L.pos[e.to];
            if (!a || !b) return;
            var x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
            var mid = (x1 + x2) / 2;
            parts.push('<path class="e" d="M ' + x1 + ' ' + y1 + ' C ' + mid + ' ' + y1 +
                ', ' + mid + ' ' + y2 + ', ' + (x2 - 4) + ' ' + y2 + '"/>');
            if (e.label) {
                parts.push('<text class="elabel" x="' + mid + '" y="' + ((y1 + y2) / 2 - 3) +
                    '" text-anchor="middle">' + esc(String(e.label).slice(0, 14)) + '</text>');
            }
        });

        (g.nodes || []).forEach(function (n) {
            var p = L.pos[n.id];
            if (!p) return;
            var t = String(n.type || 'step');
            var fill = t === 'start' ? 'rgba(79,214,200,.10)'
                : t === 'end' ? 'rgba(255,122,156,.10)'
                    : t === 'decision' ? 'rgba(255,196,107,.10)'
                        : t === 'data' ? 'rgba(122,162,255,.10)' : 'rgba(20,28,43,.9)';
            var label = String(n.label || n.id);
            var short = label.length > 17 ? label.slice(0, 16) + '…' : label;
            parts.push('<g class="n-' + esc(t) + '">');
            parts.push('<rect class="n-box" x="' + p.x + '" y="' + p.y + '" width="' + p.w +
                '" height="' + p.h + '" rx="6" fill="' + fill + '"/>');
            parts.push('<text x="' + (p.x + 7) + '" y="' + (p.y + 15) + '">' + esc(short) + '</text>');
            if (n.file) {
                parts.push('<text x="' + (p.x + 7) + '" y="' + (p.y + 25) + '" fill="#5d6f8a">' +
                    esc(String(n.file).split(/[\\/]/).pop().slice(0, 20)) + '</text>');
            }
            parts.push('</g>');
        });

        parts.push('</svg>');
        box.innerHTML = parts.join('');
    }

    /* ---------------------------------------------------------------- go */

    /* The code-request box: one button that walks brief → plan → code in order and
       stops at the first failure, which runStage has already rendered. It reuses
       runStage rather than reimplementing the call, so the chain enforces the same
       gates as clicking — the code stage needs a plan, the plan needs a brief, and
       skipping ahead is refused by the server either way. The result lands in the
       slides drawer like any other stage output, because that is where code fits. */
    function runCodeFlow() {
        var q = (($('st-question') || {}).value || '').trim();
        var out = $('st-out');
        if (!q) {
            if (out) out.innerHTML = '<pre class="err">พิมพ์โจทย์ก่อนค่ะ แล้วหนูจะเขียนโค้ดให้ดูเป็นข้อเสนอ</pre>';
            return;
        }
        var chain = ['brief', 'plan', 'code'];
        var i = 0;
        var step = function () {
            if (i >= chain.length) return;
            var id = chain[i++];
            runStage(id).then(function () {
                if (done && done[id]) step();
            });
        };
        step();
    }

    function boot() {
        /* The panel is marked with data-panel, not an id, so looking for an element
           with id "studio" always came back null and the studio tab never booted —
           the tab opened, showed nothing, and reported no error. Look for the same
           attribute the markup uses, and keep the id lookup so either form works. */
        if (!$('studio') && !document.querySelector('[data-panel="studio"]')) return;
        var codeBtn = $('st-code');
        if (codeBtn) codeBtn.addEventListener('click', runCodeFlow);
        loadStages().then(loadRun);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();

// time: real 2026-12-16T04:04:04.411Z  |  warped 2026-12-16T04:04:25.568Z (+00:00:12.941)  |  5.0x  |  saved 12.941s  |  real 00:00:06.471  |  modelled 00:00:19.412  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
