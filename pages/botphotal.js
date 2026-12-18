/* Bot-Photal — the helper on every page.
 *
 * One floating button, bottom-right. Clicking it opens a compact modal that talks to
 * the same opencode gateway the full pages use, so there is one history rather than a
 * second one: sessions, chat, stop/abort and a small terminal (PowerShell + Node).
 *
 * Fast on purpose: nothing is fetched until the modal is first opened, sending uses
 * prompt_async (the gateway answers while we poll) instead of a blocking call, and the
 * session list is cached for a minute. Closing the modal never aborts a run; the tab
 * shows a badge when the answer lands. */

(function () {
    'use strict';
    if (window.__botphotal) return;
    window.__botphotal = true;

    function metaOff(name) {
        try {
            var m = document.querySelector('meta[name="' + name + '"]');
            return !!(m && m.getAttribute('content') === 'off');
        } catch (e) { return false; }
    }
    if (metaOff('Bot-Photal') || metaOff('whatisthis')) return;

    var API = '/opencode-api';
    var OKEY = 'botphotal.open';
    var TKEY = 'botphotal.shell';
    var MKEY = 'botphotal.model';
    var HKEY = 'botphotal.histsid';
/* Which opencode model answers. Stored per browser, validated against what the
   gateway actually serves — a model that vanished falls back instead of failing
   every question silently.

   2026-10-21: minimax-m3.1-flash-free, measured answering in 1.2-1.5 s here and
   free of charge. mimo-v2.6-flash-free is still LISTED by the gateway but its free
   tier is spent, so every call answers "Free usage limit reached" -- and a listed
   model that cannot answer does not trip the fallback below, because that fallback
   only notices a model that is missing from the list. Both are equally broken to a
   caller; one of them just looks healthy. The old default, space-bunny-free, is
   retired from the catalogue entirely.
   */

var modelId = 'opencode/minimax-m3.1-flash-free';
    try {
        /* One-time migration v2: re-pin picks the old default made, then pin the flag. */
        if (!localStorage.getItem(MKEY + '.v2')) {
            var prev = null;
            try { prev = localStorage.getItem(MKEY); } catch (e2) {}
            if (!prev || prev === 'opencode/space-bunny-free') prev = 'opencode/minimax-m3.1-flash-free';
            localStorage.setItem(MKEY, prev);
            localStorage.setItem(MKEY + '.v2', '1');
        }
        /* Migration v3: the two ids that are retired or out of quota. The check has
           to be by id, not by "is it in the served list" -- mimo is still served and
           still cannot answer, so the fallback below never trips for it. */
        if (!localStorage.getItem(MKEY + '.v3')) {
            var cur = null;
            try { cur = localStorage.getItem(MKEY); } catch (e3) {}
            if (!cur || cur === 'opencode/space-bunny-free' || cur === 'opencode/mimo-v2.6-flash-free') {
                localStorage.setItem(MKEY, 'opencode/minimax-m3.1-flash-free');
            }
            localStorage.setItem(MKEY + '.v3', '1');
        }
        modelId = localStorage.getItem(MKEY) || modelId;
    } catch (e) {}

    var shell = 'ps';
    try { shell = localStorage.getItem(TKEY) || 'ps'; } catch (e) { shell = 'ps'; }
    if (shell !== 'ps' && shell !== 'node') shell = 'ps';
    var termCtrl = null;

    var busy = false;
    var pollTimer = null;
    var booted = false;
    var unread = 0;
    var tab = 'chat';
    /* Files waiting to go with the next message. Kept server-side and referenced by
       path in the prompt: the agent reads them with its own file tools, which is the
       only way "อ่านไฟล์นี้ให้หน่อย" actually reads the file rather than a filename. */
    var pendingFiles = [];
    /* Where the person is, last known. Set once, only from a deliberate press of the
       location button — never on load, and never sent anywhere unless it is already
       known. Cached for the tab so Photal is not re-asking every message. */
    var place = null, locBusy = false, locState = '', locRun = null;
    var hsid = '';

    function $(id) { return document.getElementById(id); }
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* ---- answers as markdown, and plans as pictures ----
     *
     * Photal writes markdown. Every bubble used to show it as literal text, so ``` fences,
     * | tables | and ### headings appeared as the characters that spell them, and a plan
     * written as a diagram was a wall of source the reader had to hold in their head and
     * draw themselves. The ask was to see an answer as a flow, to get tables out of code,
     * and to plan by diagram. That is three features and it is one function.
     *
     * The security contract is the one render() in whatisthis.js already uses, and it is
     * not negotiable: escape the whole string first, then translate only constructs this
     * file generates itself. Nothing the model writes is ever emitted as markup, so a
     * retrieved file containing HTML cannot inject any into the page. One thing is
     * dynamic and it is bounded -- an href -- and it is only emitted after the scheme
     * passes an allowlist, because "[x](javascript:...)" is otherwise a working link.
     *
     * No diagram library. capabilities.md records that this machine serves its own assets
     * because the internet is the unreliable part, and both ps_visual.cjs and
     * deploy_out/shot_probe/plan_probe.cjs say in their opening lines that they draw plain
     * SVG specifically so as not to pull mermaid from a CDN. So flowchart is drawn here, to
     * SVG, and anything this does not understand falls back to showing its own source: a
     * plan never disappears because the renderer gave up. */
    var MD_LINK_SCHEME = /^(https?:|mailto:)/i;

    function mdCodeHtml(info, code) {
        var lang = String(info == null ? '' : info).trim();
        if (/^(mermaid|mmd|graph)$/i.test(lang)) return mdDiagramHtml(code);
        /* The code rides on the button rather than in an array keyed by index. An array
           grows for as long as the page is open and has to be kept in step with the DOM:
           drop an old entry and every button above it copies the wrong block. esc() has
           already made the text safe for an attribute, so there is nothing left to store. */
        var attr = lang ? ' data-lang="' + esc(lang) + '"' : '';
        return '<pre class="code"' + attr + ' data-copy="' + esc(code) + '">' +
            '<button class="copy" type="button" title="คัดลอกโค้ด">คัดลอก</button>' +
            '<code>' + esc(code) + '</code></pre>';
    }

    function mdSplitRow(line) {
        return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|')
            .map(function (c) { return c.trim(); });
    }

    /* The separator row is what separates a table from prose containing a vertical bar. */
    function mdIsSep(line) {
        return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) &&
            line.indexOf('-') >= 0;
    }

    function mdTableHtml(rows) {
        /* rows is header-then-body: the separator was consumed by the caller and never
           stored, so slicing off two rows silently ate the first body row. */
        var head = rows[0], body = rows.slice(1), h;
        h = '<div class="tblwrap"><table><thead><tr>';
        head.forEach(function (c) { h += '<th>' + mdInline(c) + '</th>'; });
        h += '</tr></thead><tbody>';
        body.forEach(function (r) {
            h += '<tr>';
            for (var i = 0; i < head.length; i++) h += '<td>' + mdInline(r[i] || '') + '</td>';
            h += '</tr>';
        });
        return h + '</tbody></table></div>';
    }

    function mdInline(s) {
        var out = esc(s), codes = [];
        /* Inline code is lifted out before anything else runs, and put back last. Left in
           place it loses: ** inside `**x**` became <code><strong>x</strong></code>, because
           the bold pass had already rewritten it by the time the code tag closed. */
        out = out.replace(/`([^`\n]+)`/g, function (m, c) {
            codes.push(c);
            return '\u0000C' + (codes.length - 1) + '\u0000';
        });
        out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
        out = out.replace(/(^|[\s(])\*([^*\s][^*\n]*)\*/g, '$1<em>$2</em>');
        out = out.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
            if (!MD_LINK_SCHEME.test(url)) return label;
            return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + label + '</a>';
        });
        return out.replace(/\u0000C(\d+)\u0000/g, function (m, i) {
            return '<code>' + codes[+i] + '</code>';
        });
    }

    /* ---- mermaid flowchart, drawn as SVG ----
     * Bounded on purpose: a direction, labelled nodes, labelled edges, and comments. A
     * subgraph, a class or a theme line is skipped rather than half-drawn, and anything
     * that is not a flowchart at all falls through to the source view. */
    /* The kinds this does not draw. Named rather than "anything that is not flowchart",
       because Photal writes a bare "A --> B" without a header more often than it writes a
       gantt, and refusing that would turn a drawable plan into a wall of source. Only a
       recognised non-flowchart kind is refused. */
    var MD_OTHER_DIAGRAMS = new RegExp('^(?:' + [
        'gantt', 'sequenceDiagram', 'classDiagram', 'stateDiagram', 'stateDiagram-v2',
        'erDiagram', 'journey', 'pie', 'quadrantChart', 'requirementDiagram', 'gitGraph',
        'mindmap', 'timeline', 'sankey-beta', 'xychart-beta', 'packet-beta', 'kanban',
        'radar', 'treemap', 'block-beta', 'architecture-beta', 'C4Context'
    ].join('|') + ')\\b', 'i');

    var MD_DIR_H = { TD: 1, TB: 1, BT: 1 };
    var MD_DIR_V = { LR: 1, RL: 1 };

    function mdNodeShape(s) {
        if (/^\(\(.*\)\)$/.test(s)) return 'circle';
        if (/^\(\[.*\]\)$/.test(s)) return 'stadium';
        if (/^\{\{.*\}\}$/.test(s)) return 'hex';
        if (/^\{.*\}$/.test(s)) return 'diamond';
        if (/^>.*\]$/.test(s)) return 'flag';
        if (/^\[.*\]$/.test(s)) return 'rect';
        if (/^\(.*\)$/.test(s)) return 'round';
        return 'rect';
    }

    function mdNodeLabel(s) {
        /* The closing group has to list \} on its own, not only the two-character \} \}. With
           only the pair, "{Diamond}" matched no closer at all and fell through to "return the
           whole token" -- so a diamond node was drawn with its braces in the label while its
           shape came out right, which is the kind of half-right that survives a glance. */
        var m = /^(?:\(\(|\(\[|\{\{|\[|\(|\{|>)([\s\S]*?)(\)\)|\]\)|\}\}|\]|\)|\})$/.exec(s.trim());
        return m ? m[1].trim() : s.trim();
    }

    function mdNodeId(s) {
        var t = String(s).trim();
        var m = /^([A-Za-z0-9_.-]+)/.exec(t);
        /* Trailing dashes belong to the edge, not the id. "B-->C" is the node B pointing
           at C, and reading the id as "B--" drew a fourth node called "B--". Dashes inside
           a name are legal in mermaid, so only the tail is stripped. */
        return m ? m[1].replace(/[-=.|\]]+$/, '') : t;
    }

    /* "A[Label]", "A(Round)", "A((Circle))", "A{Diamond}", "A{{Hex}}", "A>Flag]", or a bare
     * "A". The shape brackets sit after the id, so the id has to come off first -- run the
     * shape regexes on the whole token and "A[Label]" reads as a rect labelled "A[Label]",
     * which is a label nobody wrote. */
    function mdSplitNode(st) {
        var s = String(st).trim();
        var id = mdNodeId(s);
        var rest = s.slice(id.length).trim();
        /* Nothing but leftover edge punctuation, so this is a bare mention of a node that
           was already defined. Saying so matters: it is the difference between "A[First]"
           and a later "A", and the second must not overwrite the first. */
        if (!rest || /^[-=|>.\s]+$/.test(rest)) {
            return { id: id, label: id, shape: 'rect', explicit: false };
        }
        var label = mdNodeLabel(rest);
        return { id: id, label: label || id, shape: mdNodeShape(rest), explicit: true };
    }

    /* A --> B, A -- label --> B, A -->|label| B, A -.-> B, A ==> B. Returns null when the
     * statement holds no edge, and the caller treats it as a lone node. */
    function mdSplitEdge(st) {
        var re = /(-{2,3}>|={2,3}>|-{3}|-\.->|-\.-|={3})/;
        var m = re.exec(st);
        if (!m) return null;
        var left = st.slice(0, m.index);
        var right = st.slice(m.index + m[0].length);
        var label = '';
        var lb = /\|\s*([^|]*?)\s*\|\s*$/.exec(left);
        if (lb) { label = lb[1]; left = left.slice(0, lb.index); }
        var la = /^\s*\|\s*([^|]*?)\s*\|/.exec(right);
        if (la) { label = la[1]; right = right.slice(la[0].length); }
        /* A -- label --> B: the label sits between the dashes that opened the edge. */
        if (!label) {
            var b = /^(.*?)\s*-{2,}\s*(\S.*)$/.exec(left);
            if (b) { label = b[2]; left = b[1]; }
        }
        if (!label) {
            var a = /^(\S.*?)\s*-{2,}\s*$/.exec(right);
            if (a) { label = a[1]; right = a[2] || ''; }
        }
        left = left.replace(/[-=|]*\s*$/, '').trim();
        right = right.replace(/^\s*[-=|]*/, '').trim();
        if (!left || !right) return null;
        return { left: left, right: right, label: label.trim(),
                 kind: /[.]|={2}/.test(m[0]) ? 'dotted' : 'solid' };
    }

    function mdParseFlow(src) {
        var dir = null, nodes = {}, order = [], edges = [], first = true;
        function touch(n) {
            if (!nodes[n.id]) {
                nodes[n.id] = { id: n.id, label: n.label, shape: n.shape };
                order.push(n.id);
            } else if (n.explicit) {
                /* Only an explicit label may replace one. "A[First]" then a later "A --> B"
                   mentions A again with nothing attached, and taking that as the new label
                   turned four nodes of the first plan diagram into bare ids -- every node
                   that was both a target and later a source. */
                nodes[n.id].label = n.label;
            }
            return nodes[n.id];
        }
        var lines = String(src).split('\n');
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].replace(/%%.*$/, '').replace(/\s+$/, '');
            if (!line.trim()) continue;
            if (first) {
                first = false;
                /* The opening keyword decides whether this is a flowchart at all. A gantt
                   block parses into four nonsense nodes and renders as a picture that says
                   nothing, which is worse than admitting it was not drawn -- so every other
                   kind is refused here and shown as source instead. */
                if (MD_OTHER_DIAGRAMS.test(line.trim())) return null;
            }
            var head = /^\s*(?:flowchart|graph)\s+([A-Za-z]{2})\b/i.exec(line);
            if (head) { dir = head[1].toUpperCase(); continue; }
            if (/^\s*(?:flowchart|graph)\s*$/i.test(line)) { continue; }
            if (/^\s*(?:subgraph|end|classDef|class |style |linkStyle|click |%%)/i.test(line)) continue;
            var parts = line.split(';');
            for (var k = 0; k < parts.length; k++) {
                var st = parts[k].trim();
                if (!st) continue;
                /* A chain is one statement with several edges in it: "A --> B --> C" is two
                   edges, and stopping at the first left B drawn with nothing pointing at
                   it. Walk down the right-hand side until a piece holds no edge. */
                var rest = st, any = false, guard = 0;
                while (guard++ < 64) {
                    var e = mdSplitEdge(rest);
                    if (!e) break;
                    touch(mdSplitNode(e.left));
                    touch(mdSplitNode(e.right));
                    edges.push({ from: mdNodeId(e.left), to: mdNodeId(e.right),
                                 label: e.label, kind: e.kind });
                    any = true;
                    rest = e.right;
                }
                if (!any) touch(mdSplitNode(rest));
            }
        }
        if (!order.length) return null;
        if (!dir || (!MD_DIR_H[dir] && !MD_DIR_V[dir])) dir = 'TD';
        return { dir: dir, nodes: order.map(function (id) { return nodes[id]; }), edges: edges };
    }

    /* Longest path, relaxed until stable. A cycle gets whatever ordering it gets rather
     * than hanging: the loop is bounded by the node count, so a back edge settles it. */
    function mdLayers(order, edges) {
        var layer = {}, i;
        for (i = 0; i < order.length; i++) layer[order[i]] = 0;
        for (var pass = 0; pass <= order.length; pass++) {
            var changed = false;
            for (i = 0; i < edges.length; i++) {
                var want = layer[edges[i].from] + 1;
                if (layer[edges[i].to] < want) { layer[edges[i].to] = want; changed = true; }
            }
            if (!changed) break;
        }
        return layer;
    }

    var MD_CHAR = 6.9, MD_LINE = 15, MD_PADX = 13, MD_MINH = 30, MD_MAXW = 300;
    function mdNodeSize(n) {
        var lines = String(n.label).split('\n'), w = 0;
        lines.forEach(function (l) { w = Math.max(w, l.length * MD_CHAR + MD_PADX * 2); });
        w = Math.min(MD_MAXW, Math.max(56, w));
        var h = Math.max(MD_MINH, lines.length * MD_LINE + 14);
        if (n.shape === 'circle') { var d = Math.max(h, w * 0.62); w = d; h = d; }
        if (n.shape === 'diamond') { w = Math.min(MD_MAXW + 40, Math.max(96, w * 1.3)); h += 18; }
        if (n.shape === 'hex') w += 18;
        if (n.shape === 'flag') w += 14;
        return { w: Math.round(w), h: Math.round(h) };
    }

    function mdBox(n) {
        var c = '#12241f', s = '#2f6f63';
        if (n.shape === 'diamond') { s = '#3a5f8a'; }
        else if (n.shape === 'circle' || n.shape === 'stadium') { s = '#6b5a2f'; }
        else if (n.shape === 'hex') { s = '#5b3a6b'; }
        var t = '';
        if (n.shape === 'diamond') {
            t = '<polygon points="' + n.cx + ',' + (n.y) + ' ' + (n.x + n.w) + ',' + n.cy + ' ' +
                n.cx + ',' + (n.y + n.h) + ' ' + n.x + ',' + n.cy + '" fill="' + c + '" stroke="' + s + '"/>';
        } else if (n.shape === 'circle') {
            t = '<ellipse cx="' + n.cx + '" cy="' + n.cy + '" rx="' + (n.w / 2) +
                '" ry="' + (n.h / 2) + '" fill="' + c + '" stroke="' + s + '"/>';
        } else if (n.shape === 'stadium') {
            t = '<rect x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + n.h +
                '" rx="' + (n.h / 2) + '" ry="' + (n.h / 2) + '" fill="' + c + '" stroke="' + s + '"/>';
        } else {
            t = '<rect x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + n.h +
                '" rx="' + (n.shape === 'round' || n.shape === 'hex' ? n.h / 2 : 7) +
                '" fill="' + c + '" stroke="' + s + '"/>';
        }
        var lines = String(n.label).split('\n');
        var start = n.cy - (lines.length - 1) * MD_LINE / 2 + 4.5;
        for (var i = 0; i < lines.length; i++) {
            t += '<text x="' + n.cx + '" y="' + (start + i * MD_LINE) +
                '" class="lbl">' + esc(lines[i]) + '</text>';
        }
        return t;
    }

    function mdDiagramSvg(m) {
        var layer = mdLayers(m.nodes.map(function (n) { return n.id; }), m.edges);
        var byLayer = [], pos = {}, i;
        m.nodes.forEach(function (n) {
            var l = layer[n.id] || 0;
            (byLayer[l] = byLayer[l] || []).push(n);
        });
        var horiz = !!MD_DIR_V[m.dir];
        var GAP_MAIN = 46, GAP_CROSS = 22, PADX = 18, PADY = 16;
        var mainPos = 0, mainMax = [];
        for (i = 0; i < byLayer.length; i++) if (byLayer[i]) mainMax[i] = 0;
        byLayer.forEach(function (row) {
            var cross = 0, mx = 0;
            row.forEach(function (n) {
                var sz = mdNodeSize(n);
                n.w = sz.w; n.h = sz.h;
                /* Half the extent along the cross axis, which is the width for TD and the
                   height for LR. Using the height for both put every first node in a row at
                   cross = h/2 while its left edge needs cross = w/2, so wide nodes came out
                   with a negative x and hung off the left of the viewBox. */
                n.cross = cross + (horiz ? sz.h : sz.w) / 2;
                cross += (horiz ? sz.h : sz.w) + GAP_CROSS;
                mx = Math.max(mx, horiz ? sz.w : sz.h);
            });
            row.rowMain = mainPos;
            mainPos += mx + GAP_MAIN;
            row.rowCross = 0;
            row.rowLen = cross - GAP_CROSS;
        });
        var totalMain = Math.max(0, mainPos - GAP_MAIN);
        var totalCross = 0;
        byLayer.forEach(function (row) { totalCross = Math.max(totalCross, row.rowLen); });
        byLayer.forEach(function (row) {
            var off = (totalCross - row.rowLen) / 2;
            row.forEach(function (n) {
                var main = row.rowMain + (horiz ? n.w : n.h) / 2;
                if (m.dir === 'BT') main = totalMain - main;
                if (m.dir === 'RL') main = totalMain - main;
                var cross = off + n.cross;
                if (horiz) { n.cx = main; n.cy = cross; }
                else { n.cx = cross; n.cy = main; }
                n.x = n.cx - n.w / 2; n.y = n.cy - n.h / 2;
                pos[n.id] = n;
            });
        });
        var w = horiz ? totalMain : totalCross;
        var h = horiz ? totalCross : totalMain;
        w += PADX * 2; h += PADY * 2;
        var body = '', id = 'ar';
        m.edges.forEach(function (e) {
            var a = pos[e.from], b = pos[e.to];
            if (!a || !b) return;
            var x1, y1, x2, y2, d;
            if (horiz) {
                x1 = a.cx + (m.dir === 'RL' ? -a.w / 2 : a.w / 2); y1 = a.cy;
                x2 = b.cx + (m.dir === 'RL' ? b.w / 2 : -b.w / 2); y2 = b.cy;
                var mid = (x1 + x2) / 2;
                d = 'M' + x1 + ' ' + y1 + 'C' + mid + ' ' + y1 + ' ' + mid + ' ' + y2 + ' ' + x2 + ' ' + y2;
            } else {
                var down = b.cy > a.cy;
                y1 = a.cy + (down ? a.h / 2 : -a.h / 2); x1 = a.cx;
                y2 = b.cy + (down ? -b.h / 2 : b.h / 2); x2 = b.cx;
                var my = (y1 + y2) / 2;
                d = 'M' + x1 + ' ' + y1 + 'C' + x1 + ' ' + my + ' ' + x2 + ' ' + my + ' ' + x2 + ' ' + y2;
            }
            body += '<path d="' + d + '" class="ed' + (e.kind === 'dotted' ? ' dot' : '') +
                '" marker-end="url(#' + id + ')"/>';
            if (e.label) {
                var lx = (x1 + x2) / 2, ly = (y1 + y2) / 2;
                var lw = e.label.length * 6.2 + 10;
                body += '<rect x="' + (lx - lw / 2) + '" y="' + (ly - 9) + '" width="' + lw +
                    '" height="17" rx="4" class="eb"/>' +
                    '<text x="' + lx + '" y="' + (ly + 4) + '" class="el">' + esc(e.label) + '</text>';
            }
        });
        m.nodes.forEach(function (n) { body += mdBox(n); });
        return '<div class="diagram"><svg viewBox="0 0 ' + Math.round(w) + ' ' + Math.round(h) +
            '" width="' + Math.round(w) + '" height="' + Math.round(h) +
            '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="แผนภาพ">' +
            '<defs><marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" ' +
            'markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
            '<path d="M0 0L10 5L0 10z" fill="#4d8f80"/></marker></defs>' +
            '<g transform="translate(' + PADX + ' ' + PADY + ')">' + body + '</g></svg></div>';
    }

    function mdDiagramHtml(code) {
        var m = mdParseFlow(code);
        if (m) return mdDiagramSvg(m);
        /* Not a flowchart. Say which kind it was, and still show it -- a plan the renderer
           cannot draw must still be readable, or the feature silently loses work. */
        var kind = (/^\s*([A-Za-z]+)/.exec(String(code)) || [, 'diagram'])[1].toLowerCase();
        return '<pre class="code" data-lang="mermaid"><code>' + esc(code) + '</code></pre>' +
            '<div class="dgnote">วาดเป็นรูปได้เฉพาะ flowchart — ด้านบนคือ ' + esc(kind) +
            ' ที่ What เขียน อ่านจากซอร์สได้</div>';
    }

    function mdRender(text) {
        var src = String(text == null ? '' : text);
        var slots = [];
        /* Fences first. Everything inside one is verbatim, and this is what keeps a code
           sample that happens to contain ** or a pipe from being translated as markdown. */
        src = src.replace(/```([^\n`]*)\n?([\s\S]*?)(?:```|$)/g, function (m, info, code) {
            slots.push({ info: info, code: code.replace(/\n$/, '') });
            return '\u0000F' + (slots.length - 1) + '\u0000';
        });
        var lines = src.split('\n'), out = [], i = 0;
        while (i < lines.length) {
            var line = lines[i];
            if (!line.trim()) { i++; continue; }
            if (line.indexOf('\u0000F') >= 0) {
                /* A line that is nothing but a lifted fence. Falling through to the
                   paragraph pass dropped it on the floor, and then the restore had nothing
                   to put back -- so every fenced block rendered as an empty answer. */
                out.push(line.split(/(\u0000F\d+\u0000)/).map(function (part, idx) {
                    return (idx % 2) ? part : mdInline(part);
                }).join(''));
                i++;
                continue;
            }
            if (/^\s*\|/.test(line) && i + 1 < lines.length && mdIsSep(lines[i + 1])) {
                var rows = [mdSplitRow(line)];
                i += 2;
                while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(mdSplitRow(lines[i])); i++; }
                out.push(mdTableHtml(rows));
                continue;
            }
            var h = /^\s*(#{1,6})\s+(.*)$/.exec(line);
            if (h) {
                /* h1-h3 belong to the page chrome, so an answer's own "# " starts at h4. */
                var lv = Math.min(6, h[1].length + 3);
                out.push('<h' + lv + '>' + mdInline(h[2]) + '</h' + lv + '>');
                i++;
                continue;
            }
            if (/^\s*([-*+])\s+/.test(line)) {
                var ul = '';
                while (i < lines.length && /^\s*([-*+])\s+/.test(lines[i])) {
                    ul += '<li>' + mdInline(lines[i].replace(/^\s*([-*+])\s+/, '')) + '</li>';
                    i++;
                }
                out.push('<ul>' + ul + '</ul>');
                continue;
            }
            if (/^\s*\d+[.)]\s+/.test(line)) {
                var ol = '';
                while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
                    ol += '<li>' + mdInline(lines[i].replace(/^\s*\d+[.)]\s+/, '')) + '</li>';
                    i++;
                }
                out.push('<ol>' + ol + '</ol>');
                continue;
            }
            if (/^\s*>/.test(line)) {
                var bq = '';
                while (i < lines.length && /^\s*>/.test(lines[i])) {
                    bq += mdInline(lines[i].replace(/^\s*>\s?/, '')) + ' ';
                    i++;
                }
                out.push('<blockquote>' + bq.trim() + '</blockquote>');
                continue;
            }
            var para = '';
            while (i < lines.length && lines[i].trim() &&
                   !/^\s*(\||#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/.test(lines[i]) &&
                   lines[i].indexOf('\u0000F') < 0) {
                para += (para ? ' ' : '') + mdInline(lines[i].trim());
                i++;
            }
            if (para) out.push('<p>' + para + '</p>');
            else i++;
        }
        return out.join('').replace(/\u0000F(\d+)\u0000/g, function (m, k) {
            var s = slots[+k];
            return s ? mdCodeHtml(s.info, s.code) : '';
        });
    }

    /* Copy from a code block. navigator.clipboard needs a secure context, which the LAN
     * copy of this portal is not, so the textarea route is the one that actually works
     * here and the clipboard API is only the fast path. */
    function mdCopy(text, btn) {
        function done(okFlag) {
            if (!btn) return;
            var old = btn.textContent;
            btn.textContent = okFlag ? 'คัดลอกแล้ว' : 'กดไม่ได้';
            setTimeout(function () { btn.textContent = old; }, 1400);
        }
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(function () { done(true); },
                    function () { done(mdCopyFallback(text)); });
                return;
            }
        } catch (e) { /* falls through */ }
        done(mdCopyFallback(text));
    }

    function mdCopyFallback(text) {
        try {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', 'readonly');
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            var okFlag = document.execCommand('copy');
            document.body.removeChild(ta);
            return okFlag;
        } catch (e) { return false; }
    }

    /* One delegated handler for every copy button, attached once at load. A listener per
       render would have to be removed again by whichever of the three paths replaced the
       row, and a leaked one fires on every click for the life of the modal. */
    document.addEventListener('click', function (ev) {
        var el = ev.target;
        if (!el || !el.closest) return;
        var b = el.closest('#bjMsgs .copy');
        if (!b) return;
        ev.preventDefault();
        mdCopy(b.getAttribute('data-copy') || '', b);
    });


    function save(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }
    function load(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }

    /* Every call has a deadline. Without one a stalled proxy leaves the modal spinning
       forever with no error to show — which is exactly what an unresponsive gateway
       looks like from the user's chair. 90s covers a slow model run's bookkeeping
       calls; the answer itself arrives through the poll loop, not through these. */
    async function call(path, method, body, timeoutMs) {
        var opt = { method: method || 'GET', credentials: 'same-origin', headers: {} };
        if (body !== undefined) {
            opt.headers['Content-Type'] = 'application/json';
            opt.body = JSON.stringify(body);
        }
        var ctrl = null, timer = null;
        try {
            if (typeof AbortController !== 'undefined') {
                ctrl = new AbortController();
                opt.signal = ctrl.signal;
                timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 90000);
            }
            var r = await fetch(API + path, opt);
        } finally {
            if (timer) clearTimeout(timer);
        }
        var data = null;
        if (r.status !== 204) { try { data = await r.json(); } catch (e) { data = null; } }
        if (r.status === 401) throw new Error('ต้องเปิดด้วย token (เปิดจาก LAN โดยตรง)');
        if (r.status === 403) throw new Error('proxy ไม่อนุญาต: ' + ((data && data.path) || path));
        if (r.status === 502) throw new Error('opencode backend ยังไม่พร้อม (กำลังปลุก…)');
        if (!r.ok) throw new Error((data && (data.error || data.message)) || ('HTTP ' + r.status));
        return data;
    }

    async function termCall(cmd, signal) {
        var isNode = shell === 'node';
        var r = await fetch(isNode ? '/api/run-js' : '/api/run-ps', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            signal: signal || undefined,
            body: JSON.stringify(isNode ? { code: cmd, timeout_ms: 5000 } : { cmd: cmd, timeout_ms: 8000 })
        });
        var data = null;
        try { data = await r.json(); } catch (e) { data = null; }
        if (!r.ok) throw new Error((data && data.error) || ('HTTP ' + r.status));
        return data || {};
    }

    /* Names, not roles. "assistant"/"user" in the transcript is machine talk; the person
       reading the chat should see who is speaking. What is the bot; the user's own id
       comes from the server so two people in the same room are not both "user". */
    var PHOTAL_NAME = 'What';
    function label(role) {
        if (role === 'user') return userLabel();
        return PHOTAL_NAME;
    }
    /* The person's email, because "user_8f2c" tells them nothing and two browsers on the
       same machine look identical. Falls back through what the page already knows, then
       to a short local id — a label is never worth blocking the chat for. */
    var uidCache = { at: 0, id: '', email: '' };
    function userLabel() {
        if (uidCache.email) return uidCache.email;
        if (uidCache.id) return uidCache.id;
        try {
            var key = Object.keys(localStorage).filter(function (k) {
                return /saraUser|userEmail|mailSession|portalUser|account/i.test(k);
            });
            for (var i = 0; i < key.length; i++) {
                var v = String(localStorage.getItem(key[i]) || '');
                if (v.indexOf('@') > 1) { uidCache.email = v; return v; }
            }
            uidCache.id = key.length ? ('user_' + String(localStorage.getItem(key[0]) || '').slice(0, 8)) : 'user_local';
        } catch (e) { uidCache.id = 'user_local'; }
        return uidCache.id;
    }
    /* Ask the server who is signed in. Called once, silently, and only fills in the
       label — a failed lookup leaves whatever the local fallback found. */
    async function whoAmI() {
        try {
            var r = await fetch('/api/user/me', { credentials: 'same-origin' });
            var j = await r.json();
            var u = j && j.user;
            if (u && u.email) { uidCache.email = u.email; uidCache.at = Date.now(); return u.email; }
        } catch (e) { /* anonymous is a normal state here */ }
        return null;
    }

    function partHtml(p) {
        if (!p) return '';
        /* Assistant text goes through the markdown renderer; the other part types stay
           escaped, because they are the model's own tool log rather than something written
           to be read as a document. */
        if (p.type === 'text') return p.text ? '<div class="txt">' + mdRender(p.text) + '</div>' : '';
        if (p.type === 'reasoning') return p.text ? '<details class="rsn"><summary>reasoning</summary>' + esc(p.text) + '</details>' : '';
        if (p.type === 'tool') return '<div class="tool">tool · ' + esc(p.tool || 'call') + '</div>';
        if (p.type === 'file') return '<div class="tool">ไฟล์ · ' + esc(p.filename || p.name || 'file') + '</div>';
        if (p.type === 'step-start' || p.type === 'step-end' || p.type === 'snapshot') return '';
        return '<div class="tool">' + esc(p.type || 'part') + '</div>';
    }

    /* `stick` false is for live re-renders: opening a session should land at the newest
       message, but a poll arriving while you are reading further up must not move you. */
    /* The greeting, in both languages, shown at the top of an empty chat. Bilingual on purpose
       * because Photal answers in whichever language she is written to: showing only one of
       * them made the other feel like the wrong door. */
    var GREETING_TH = 'ถามอะไรก็ได้ รู้ทุกเรื่อง — ไม่รู้อย่างเดียวเรื่องตัวเองค่ะ';
    var GREETING_EN = 'Ask me anything. I know everything — I just don\'t know myself.';
    /* Shown only when there are no messages at all, which is what keeps it a greeting rather
       than a line that reappears on every poll. */
    function greetingHtml() {
        return '<div class="greet">' +
            '<div class="gl">' + esc(GREETING_TH) + '</div>' +
            '<div class="gl en">' + esc(GREETING_EN) + '</div>' +
            '<div class="gs">แนบไฟล์หรือรูปมาให้หนูอ่านก็ได้นะ · Attach a file or a photo if you like</div>' +
            '</div>';
    }

    function renderMessages(arr, stick) {
        var box = $('bjMsgs');
        if (!box) return;
        if (!arr.length) {
            box.innerHTML = greetingHtml();
            updateDown();
            return;
        }
        box.innerHTML = arr.map(function (m) {
            var role = (m.info && m.info.role) || 'assistant';
            var body = (m.parts || []).map(partHtml).join('');
            return '<div class="msg ' + esc(role) + '"><div class="who">' + esc(label(role)) + '</div>' +
                (body || '<div class="txt dim">…</div>') + '</div>';
        }).join('');
        if (stick === false) follow();
        else toBottom(false);
        updateDown();
    }

    function status(txt) {
        var el = $('bjStatus');
        if (el) el.textContent = txt;
    }

    window.__bjState = function () {
        var b = $('bjMsgs');
        return {
            busy: busy, tab: tab, booted: booted, hsid: hsid,
            user: userLabel(), place: place, locBusy: locBusy, locState: locState,
            scroll: b ? { top: b.scrollTop, h: b.scrollHeight, c: b.clientHeight, atBottom: atBottom(b) } : null
        };
    };
    function setBusy(on) {
        busy = !!on;
        var stop = $('bjStop');
        var send = $('bjSend');
        if (stop) stop.disabled = !busy;
        if (send) send.disabled = busy;
        dot(busy ? 'busy' : '');
    }

    /* ---- the corner badge: it says the machine is working, and where to look ----
     *
     * Asked for because the work was invisible from outside. A turn that reads files, waits
     * on the gateway and then answers looks like one frozen bubble; scrolled up, or with the
     * modal closed, there was nothing at all to say anything was happening. This is that
     * signal, and it lives in a corner on purpose: it is about the modal as a whole, not
     * about any one message, so it must not scroll away with the transcript.
     *
     * A counter, not a flag. Boot loads the transcript while the model list is still in
     * flight, and a plain on/off pair lets whichever finishes first switch the badge off
     * while the other is still going. Whoever finishes last turns it out.
     *
     * Its own small timer instead of a hook into the turn's elapsed clock: the badge has to
     * be right during a boot that never creates a turn at all, and lending one element's
     * writer to another element's clock is the coupling this file keeps paying for. It runs
     * only while the badge is visible, so an idle modal costs nothing. */
    var loadCount = 0, loadTimer = null, loadStaleTimer = null;

    /* How long the badge may stay up before it is closed by force. The badge
     * says "something is happening", and a hint that says it for ever is a
     * lie the reader can see: the answer arrives, the chat keeps spinning,
     * and the whole widget looks broken. A load whose end never comes (a
     * request that hangs, a path that throws between the start and the end)
     * is the case this covers. */
    var LOAD_STALE_MS = 90000;

    function loadStart() {
        loadCount++;
        var b = $('bjLoad');
        if (b) b.classList.remove('hide');
        if (loadStaleTimer) { clearTimeout(loadStaleTimer); loadStaleTimer = null; }
        loadStaleTimer = setTimeout(function () {
            loadStaleTimer = null;
            if (!loadCount) return;
            loadCount = 0;
            if (loadTimer) { clearInterval(loadTimer); loadTimer = null; }
            var bb = $('bjLoad');
            if (bb) bb.classList.add('hide');
        }, LOAD_STALE_MS);
        if (loadTimer) return;
        var t0 = Date.now();
        var step = function () {
            var el = $('bjLoad');
            if (!el || !loadCount) { loadTimer = null; return; }
            var out = el.querySelector('.e');
            /* The same warp the turn's counter uses, so the two numbers never disagree. */
            if (out) out.textContent = fmtElapsed(warpedMs(Math.max(0, Date.now() - t0)));
        };
        loadTimer = setInterval(step, 200);
        step();
    }

    function loadEnd() {
        loadCount = Math.max(0, loadCount - 1);
        if (loadCount) return;
        if (loadTimer) clearInterval(loadTimer);
        loadTimer = null;
        if (loadStaleTimer) { clearTimeout(loadStaleTimer); loadStaleTimer = null; }
        var b = $('bjLoad');
        if (b) b.classList.add('hide');
    }

    /* The stall watchdog, armed the instant the waiting row appears.
     *
     * It was written twice before it was armed in the right place, and both earlier spots
     * were wrong in the same way for the same measured reason. The POST that starts a turn
     * does not come back while the run is in flight, so nothing written after it executes at
     * all: a check inside the poll waited for a reply that had not been asked for yet, and a
     * check beside the poll waited for the POST to return. Traced 2026-10-08 with markers on
     * the live page: the last marker reached was showWait, and then nothing for the whole
     * run, with no exception raised anywhere. A watchdog placed downstream of the request it
     * is meant to bound cannot bound it.
     *
     * So it hangs off showWait(), the first thing a turn does, which is also the signal the
     * loading badge uses. It keeps its own stamp and its own alive flag, so it needs nothing
     * from the poll: that is what stops it inheriting the same coupling twice. */
    var stallT0 = 0, stallTimer = null, stallAlive = false;

    function stallStop() {
        /* Any text arriving is proof the model is alive, and every completion path already
           funnels through stopTimers(), so one flag covers "answered" and "finished". */
        stallAlive = true;
        if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
    }

    function stallStart() {
        stallStop();
        stallT0 = Date.now();
        stallAlive = false;
        var step = function () {
            stallTimer = null;
            if (stallAlive) return;
            if (Date.now() - stallT0 > STALL_MS) { stallFire(); return; }
            stallTimer = setTimeout(step, 1000);
        };
        stallTimer = setTimeout(step, 1000);
    }

    function stallFire() {
        if (stallAlive) return;
        stallAlive = true;
        if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
        stopTimers();
        setBusy(false);
        sseSession = ''; sseAfter = null;
        revealLive();
        var row = $('bjLive');
        if (row) {
            var slot = row.querySelector('.txt');
            if (slot) {
                slot.innerHTML = mdRender(
                    '**ยังตอบไม่ได้จ้า** — คิดไป ' + Math.round(STALL_MS / 1000) +
                    ' วินาทีแล้วยังไม่มีอะไรมาเลย\n\n' +
                    '**น่าจะ**เป็นโควตาของโมเดลฟรีที่ใช้อยู่หมดไปแล้ว (free tier limit)\n\n' +
                    'หนูไม่ได้ตรวจเจอว่าหมดจริงนะจ้า แค่ไม่มีอะไรกลับมาเลยในเวลาที่รอ ' +
                    'เท่านั้น ถ้าเป็นโควตา ลองใหม่อีกสักครู่ หรือเลือกโมเดลอื่นในช่องข้างบน');
            }
            var tk = row.querySelector('.took');
            if (tk) tk.textContent = fmtSec(Date.now() - stallT0) + ' · ' + dualStamp(Date.now());
            row.removeAttribute('id');
        }
        status('ยังไม่ได้คำตอบใน ' + Math.round(STALL_MS / 1000) + ' วินาที — น่าจะโควตาฟรีหมด');
    }

    function dot(state) {
        var d = $('bjDot');
        if (!d) return;
        d.className = 'dot' + (state ? ' ' + state : '');
        arms(state);
    }

    /* ---- arm gestures -------------------------------------------------------
       The bot moves its arms, and the gesture follows the state the dot has
       already been carrying: hands up and waving while idle, one arm pointing
       while it is working, both arms up when an answer lands. The classes are
       read by /responsive.css (.mx-greet / .mx-point / .mx-cheer) and do
       nothing when prefers-reduced-motion is on.

       No timing of its own on purpose. The dot is the state signal that existed
       before the arms, so following it means the two cannot disagree, and a
       second timer here would be one more thing to leak when a turn is
       stopped. -- 2026-10-07 */
    function arms(state) {
        var f = $('bjBot');
        if (!f) return;
        f.className = 'mx-bot mx-head ' +
            (state === 'busy' ? 'mx-point' :
             state === 'cheer' ? 'mx-cheer' : 'mx-greet');
    }

    /* Both arms up, then back to idle after 900ms. The timer is stored so a
       second cheer inside the first one does not leave two timers racing to
       write the same class -- the classic bug in this file's own history with
       re-armed poll callbacks. clearTimeout then set means the last call wins. */
    var cheerT = null;
    function cheer() {
        arms('cheer');
        if (cheerT) clearTimeout(cheerT);
        cheerT = setTimeout(function () {
            cheerT = null;
            arms('');
        }, 900);
    }

    /* ---- uploads ---- */

    function renderFiles() {
        var box = $('bjFiles');
        if (!box) return;
        if (!pendingFiles.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
        box.style.display = 'flex';
        box.innerHTML = pendingFiles.map(function (f, i) {
            var chip = '<span class="fchip' + (f.preview ? ' img' : '') + '">' +
                (f.preview ? '<img src="' + esc(f.preview) + '" alt="">' : '') +
                '<b title="' + esc(f.path) + '">' + esc(f.name) + '</b>' +
                '<i>' + Math.max(1, Math.round(f.bytes / 1024)) + ' KB</i>' +
                '<button type="button" data-i="' + i + '" title="เอาออก">×</button></span>';
            return chip;
        }).join('');
    }

    function bytesHuman(n) {
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
        return (n / 1048576).toFixed(1) + ' MB';
    }

    /* ---- where am I ----
     * The browser holds the position, not the server: navigator.geolocation asks the
     * person, and the browser only answers if they agree. Three deliberate choices:
     *   - never called on load. A chat window must not light up a location prompt.
     *   - low accuracy is requested, the right trade for "which city am I in" — it is a
     *     cell/Wi-Fi fix rather than a GPS ping, so it is faster and less precise.
     *   - a refusal is a normal answer, not an error. Photal is told "location unknown" and
     *     carries on; she must not claim to know where the person is.
     * Only the resolved place name and weather are kept in the prompt — the raw lat/long
     * stays in the browser, because a rounded city name is what helps pick a suggestion. */
    async function locate() {
        /* A second press while one is in flight must join the first lookup, not start a
           competing one and hand back a half-resolved place. */
        if (locRun) return locRun;
        locRun = runLocate();
        try { return await locRun; }
        finally { locRun = null; }
    }

    async function runLocate() {
        if (!navigator.geolocation) {
            locState = 'no-api';
            status('เบราว์เซอร์นี้ไม่ให้เช็คตำแหน่งจ้า');
            return null;
        }
        locBusy = true; locState = 'asking';
        status('ขอสิทธิ์เช็คตำแหน่งอยู่นะ…');
        var btn = $('bjLoc');
        if (btn) { btn.disabled = true; btn.classList.add('busy'); }
        try {
            var pos = await new Promise(function (res, rej) {
                navigator.geolocation.getCurrentPosition(res, rej, {
                    enableHighAccuracy: false, timeout: 12000, maximumAge: 600000
                });
            });
            locState = 'got';
            var lat = pos.coords.latitude, lon = pos.coords.longitude;
            var r = await fetch('/api/botphotal/place?lat=' + lat + '&lon=' + lon, { credentials: 'same-origin' });
            var j = await r.json();
            if (!j || !j.ok) throw new Error((j && j.error) || 'HTTP ' + r.status);
            place = j;
            var bits = [j.city || j.district || j.label].filter(Boolean);
            var w = j.weather;
            var line = 'ตอนนี้อยู่' + (bits.length ? ' ' + bits[0] : 'ที่กำลังหาเอง') +
                (w ? ' อากาศ ' + Math.round(w.temp) + '°C ' + (w.desc || '') : '');
            status(line + ' จำไว้แล้วนะ 💛');
            return place;
        } catch (e) {
            /* code 1 is PERMISSION_DENIED — that is the person saying no, not a fault. */
            locState = (e && e.code === 1) ? 'denied' : 'failed';
            status(locState === 'denied'
                ? 'ไม่เปิดสิทธิ์เช็คตำแหน่งนะ — ไม่เป็นไรเลยจ้า'
                : 'เช็คตำแหน่งไม่ได้จ้า: ' + ((e && e.message) || 'ไม่ทราบสาเหตุ'));
            place = null;
            return null;
        } finally {
            locBusy = false;
            if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
            paintLocBtn();
        }
    }

    function paintLocBtn() {
        var btn = $('bjLoc');
        if (!btn) return;
        if (place) {
            btn.classList.add('on');
            btn.textContent = '📍 ' + ((place.city || place.label || 'ที่นี่').slice(0, 18));
            btn.title = 'ตำแหน่ง: ' + (place.label || '-') + '\nกดซ้ำเพื่อเช็คใหม่';
        } else if (locBusy) {
            btn.textContent = '…'; btn.title = 'กำลังเช็คตำแหน่ง';
        } else {
            btn.classList.remove('on');
            btn.textContent = '📍 ตำแหน่ง';
            btn.title = 'ให้หนูรู้ว่าตอนนี้คุณอยู่ที่ไหน จะได้แนะนำใกล้ตัว';
        }
    }

    /* The one line Photal gets about place. Deliberately small: it is context, not the
       question. Being explicit that the location is unknown is the part that matters —
       it stops her quietly assuming somewhere and giving confident advice about a city
       the person is not in. That failure mode is worse than saying "I don't know". */
    function placeLine() {
        if (place) {
            var s = 'ผู้ใช้แจ้งว่าตอนนี้อยู่: ' + (place.label || place.city || 'ไม่ทราบพื้นที่');
            if (place.weather) s += ' · อากาศ ' + Math.round(place.weather.temp) + '°C ' + (place.weather.desc || '');
            return s;
        }
        if (locState === 'denied') return 'ผู้ใช้ไม่เปิดสิทธิ์เช็คตำแหน่ง — ห้ามเดาว่าอยู่ที่ไหน ถามเองถ้าจำเป็น';
        if (locState === 'asking' || locState === 'got') return 'ผู้ใช้กำลังเช็คตำแหน่งอยู่';
        return 'ยังไม่ทราบตำแหน่งผู้ใช้ — ห้ามเดา ถ้าจำเป็นให้ถามว่าอยู่เขตหรือจังหวัดไหน';
    }

    async function upload(file) {
        if (!file) return;
        if (file.size > 12 * 1024 * 1024) { status('ไฟล์ใหญ่เกิน 12 MB จ้า เล็กหน่อยนะ'); return; }
        status('กำลังรับไฟล์ ' + file.name + ' อยู่นะ…');
        try {
            var b64 = await new Promise(function (res, rej) {
                var fr = new FileReader();
                fr.onload = function () { res(String(fr.result || '').split(',')[1] || ''); };
                fr.onerror = function () { rej(new Error('อ่านไฟล์ไม่ได้')); };
                fr.readAsDataURL(file);
            });
            var r = await fetch('/api/botphotal/upload', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fileName: file.name, mime: file.type, content: b64 })
            });
            var j = await r.json();
            if (!j || !j.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
            pendingFiles.push(j);
            renderFiles();
            status('รับไฟล์ ' + j.name + ' แล้วนะ (' + bytesHuman(j.bytes) + ')');
        } catch (e) {
            status('รับไฟล์ไม่ได้จ้า: ' + e.message);
        }
    }

    function showBadge(n) {
        unread = n;
        var b = $('bjBadge');
        if (!b) return;
        b.textContent = n > 0 ? String(n > 99 ? '99+' : n) : '';
        b.className = 'badge' + (n > 0 ? ' on' : '');
    }

    /* --- scroll to bottom ---
     * A chat that grows while you read is the annoying part: you scroll up to re-read
     * something, the answer arrives, and your place is gone. So the button only shows
     * when the view is genuinely detached from the bottom, and it carries a count of what
     * you missed rather than nagging with a permanent pill. */
    function atBottom(box) {
        if (!box) return true;
        return box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    }
    function updateDown() {
        var box = $('bjMsgs'), b = $('bjDown');
        if (!box || !b) return;
        var near = atBottom(box);
        b.classList.toggle('show', !near);
        var missed = Math.max(0, Math.round((box.scrollHeight - box.scrollTop - box.clientHeight) / 60));
        var n = b.querySelector('.n');
        if (n) n.textContent = missed > 99 ? '99+' : String(missed);
    }
function toBottom(smooth) {
        var box = $('bjMsgs');
        if (!box) return;
        try { box.scrollTo({ top: box.scrollHeight, behavior: smooth === false ? 'auto' : 'smooth' }); }
        catch (e) { box.scrollTop = box.scrollHeight; }
        unread = 0;
        /* Every long answer re-measures itself here. Cheap (a scrollHeight read on the
           visible bubbles) and it has to run after text changes, not only after insert. */
        requestAnimationFrame(markScrollable);
        updateDown();
    }
    /* Only follow the tail when the person is already there. Yanking them down mid-read is
        the exact behaviour the button exists to avoid. */
    function follow() {
        var box = $('bjMsgs');
        if (!box) return;
        if (atBottom(box)) box.scrollTop = box.scrollHeight;
        else updateDown();
        var live = $('bjLive');
        if (live) {
            var slot = live.querySelector('.txt');
            /* A growing answer inside a capped bubble would otherwise push its own tail out
               of view. Scroll it along, but only while the person has not started reading
               further up inside it. */
            if (slot && !slot.classList.contains('scrolled') &&
                slot.scrollHeight > slot.clientHeight + 2) slot.scrollTop = slot.scrollHeight;
        }
        requestAnimationFrame(markScrollable);
    }

    /* The bubble is capped in CSS; this adds the "there is more below" fade to the ones that
       actually overflow, and lets go again once they fit. Done after paint because the
       scrollHeight of a freshly-inserted node is not reliable before layout. */
    function markScrollable() {
        var rows = $('bjMsgs');
        if (!rows) return;
        rows.querySelectorAll('.txt').forEach(function (el) {
            var over = el.scrollHeight > el.clientHeight + 2;
            el.classList.toggle('scrollable', over);
            el.classList.remove('scrolled');
        });
    }
    /* Once a person has started reading inside a bubble they should not be yanked back to
       the bottom every time more text arrives. */
    function watchBubbleScroll() {
        var box = $('bjMsgs');
        if (!box || box.dataset.bubbleWatch) return;
        box.dataset.bubbleWatch = '1';
        box.addEventListener('scroll', function () {
            var el = box.querySelector('.txt.scrollable');
            if (el && el.scrollTop > 8) el.classList.add('scrolled');
        }, { passive: true });
        /* Content-driven, not scroll-driven. A bubble can start overflowing because text
           was streamed into it or because the window narrowed, and in neither case does a
           scroll event fire — so the "there is more below" hint simply never appeared.
           Any change to the message list re-measures, which is a handful of scrollHeight
           reads over a few dozen nodes. */
        if (typeof MutationObserver === 'function') {
            var mo = new MutationObserver(function () {
                requestAnimationFrame(markScrollable);
            });
            mo.observe(box, { childList: true, subtree: true, characterData: true });
        }
        if (typeof ResizeObserver === 'function') {
            /* Covers the other direction: the window narrows and every bubble changes
               whether it fits. */
            try { new ResizeObserver(function () { markScrollable(); }).observe(box); }
            catch (e) { /* older browser: the observer above still covers text changes */ }
        }
    }

    function stopTimers() {
        /* clearTimeout, not clearInterval: the poll chain re-arms itself with setTimeout so
           only one request is ever in flight. */
        if (pollTimer) clearTimeout(pollTimer);
        pollTimer = null;
        stopElapsedClock();
        stallStop();
        var w = $('bjWait');
        /* Paired with the row, not with the function. stopTimers() is called from six places
           and only some of them follow a showWait(), so an unconditional loadEnd() could take
           a count that belongs to a boot still in flight and switch the badge off while the
           transcript was still coming in. The row is the token: it exists if and only if a
           turn incremented the count. */
        if (w) { loadEnd(); w.remove(); }
    }

    async function loadMessages() {
        /* The E:\ copy is the only history that is ours. The gateway sessions this modal
           used to drive belonged to the coding agent and are full of its tool chatter, so
           reading them back is how old agent messages ended up above today's chat. The
           session dropdown is gone for the same reason. */
        var entries = await histLoad();
        if (entries.length) {
            renderHist(entries);
            status('จำได้แล้วนะ (' + entries.length + ')');
            return;
        }
        renderMessages([]);
        status('อยู่ตรงนี้จ้า พิมพ์มาเลยได้เลยนะ 💛');
    }

    /* Model list from the gateway itself (one fast call), so the picker only offers
       what this machine can actually serve. A saved id that vanished falls back to
       space-bunny-free instead of failing every question. */
    var modelCache = { at: 0, ids: [] };
    async function loadModels() {
        if (Date.now() - modelCache.at < 300000 && modelCache.ids.length) return modelCache.ids;
        var ids = [];
        try {
            var r = await fetch('/api/botphotal/models', { credentials: 'same-origin' });
            var j = await r.json();
            if (j && j.ok && Array.isArray(j.models)) ids = j.models;
        } catch (e) { /* gateway unreachable: keep fallback */ }
        if (!ids.length) ids = ['opencode/minimax-m3.1-flash-free'];
        if (ids.indexOf(modelId) === -1) { modelId = ids[0]; save(MKEY, modelId); }
        modelCache = { at: Date.now(), ids: ids };
        var sel = $('bjModel');
        if (sel) {
            sel.innerHTML = ids.map(function (id) {
                return '<option value="' + esc(id) + '"' + (id === modelId ? ' selected' : '') + '>' + esc(id) + '</option>';
            }).join('');
            sel.value = modelId;
        }
        return ids;
    }

    /* Durable history on E:\. The gateway keeps the live context; this keeps the copy
       that survives a rebuilt gateway or a deleted session. Fire-and-forget on purpose:
       storage must never break a chat.
       Keyed on hsid, not the gateway session id: the direct chat path never creates a
       gateway session, so keying on that id silently dropped every message of a normal chat
       and only the occasional gateway fallback was ever remembered. */
    function histSid() {
        if (!hsid) {
            hsid = load(HKEY) || '';
            if (!hsid) {
                hsid = 'photal-' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '').replace(/-/g, '');
                save(HKEY, hsid);
            }
        }
        return hsid;
    }
    /* Duplicates are recognised by position in the conversation, not by text.
       *
       * Matching on content was wrong in both directions. Two genuinely identical short
       * replies — "ค่ะ", "ok", one emoji — collided and the second was dropped, so the
       * durable history filled with user messages and no answers, and the transcript came
       * back empty. Meanwhile the streaming path and the completing path can both write the
       * same turn, and those did need collapsing.
       *
       * A counter per role does both correctly: each turn has its own slot, so the second
       * write for that turn is recognised as the same one, and a repeated word is a new
       * slot and is kept. */
    var savedKeys = {};
    var histSeq = { user: 0, assistant: 0 };
    async function histSave(role, text, force, modelOverride) {
        var k = histSid();
        if (!k || !text) return;
        if (force) histSeq[role]++;
        var key = role + '#' + histSeq[role];
        var stamp = String(text).slice(0, 200);
        if (!force && savedKeys[key] === stamp) return;
        savedKeys[key] = stamp;
        if (Object.keys(savedKeys).length > 600) savedKeys = {};
        try {
            await fetch('/api/botphotal/history', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sid: k, role: role, text: String(text).slice(0, 20000), model: modelOverride || modelId })
            });
        } catch (e) { /* advisory only */ }
    }
    async function histLoad() {
        var k = histSid();
        if (!k) return [];
        try {
            var r = await fetch('/api/botphotal/history?sid=' + encodeURIComponent(k), { credentials: 'same-origin' });
            var j = await r.json();
            var entries = (j && j.entries) || [];
            /* Replay what is on disk so the next turn's counter continues from here.
               Without this, a reload restarts the counters at zero and the next reply lands
               on a slot that already holds an earlier message — which is what dropped every
               answer from the stored transcript. */
            var seenRole = { user: 0, assistant: 0 };
            entries.forEach(function (e) {
                if (!e || !e.role || e.text == null) return;
                seenRole[e.role] = (seenRole[e.role] || 0) + 1;
                savedKeys[e.role + '#' + seenRole[e.role]] = String(e.text).slice(0, 200);
            });
            histSeq.user = seenRole.user || 0;
            histSeq.assistant = seenRole.assistant || 0;
            return entries;
        } catch (e) { return []; }
    }
    function renderHist(entries) {
        var box = $('bjMsgs');
        if (!box || !entries.length) return false;
        box.innerHTML = entries.map(function (e) {
            var isUser = e.role === 'user';
            return '<div class="msg ' + (isUser ? 'user' : 'assistant') + '"><div class="who">' +
                esc(label(isUser ? 'user' : 'assistant')) +
                (!isUser && e.model ? ' · ' + esc(e.model) : '') + '</div><div class="txt">' +
                /* Only the assistant's side. Your own message comes back as you typed it:
                   a pasted snippet should not reappear as a table, and a question that
                   happens to contain a pipe should not turn into one. */
                (isUser ? esc(e.text) : mdRender(e.text)) + '</div></div>';
        }).join('');
        toBottom(false);
        return true;
    }

    async function boot() {
        if (booted) return;
        booted = true;
        status('กำลังตื่นอยู่นะ…');
        loadStart();
        try {
            /* Resolved here, once, before anything renders. Fetching after the history
               paint leaves the first few messages stamped with the placeholder label. */
            /* Who Am I and the transcript are on the critical path; the model list is
               not. The default model is already valid, so fetching the full provider
               list in the background lets the modal open and send without waiting for
               a 65-model response. */
            var whoP = whoAmI();
            loadModels().catch(function () {});
            /* After the model list is in: the picker is the widest single item in the header
               and it is only known once the fetch lands, so fitting has to happen again. */
            var who = await whoP;
            if (who) {
                var head = document.querySelector('#bjHead .t');
                if (head) head.title = 'กำลังคุยกับ ' + who;
            }
            await loadMessages();
            loadEnd();
        } catch (e) {
            status('ตื่นไม่ขึ้นจ้า: ' + e.message);
            renderMessages([]);
            loadEnd();
        }
    }

    function addOptimistic(role, text) {
        var box = $('bjMsgs');
        if (!box) return null;
        var empty = box.querySelector('.empty');
        if (empty) empty.remove();
        var d = document.createElement('div');
        d.className = 'msg ' + role;
        d.innerHTML = '<div class="who">' + esc(label(role)) + '</div><div class="txt">' +
            (role === 'assistant' ? mdRender(text) : esc(text)) + '</div>';
        box.appendChild(d);
        toBottom(false);
        return d;
    }

    /* Two separate rows, not one row with two parts. The waiting row holds only the shimmer
       bar, and the live row is created alongside it the moment words arrive. Nesting the
       live row inside the waiting row looked tidier but meant stopTimers() — which removes
       the waiting row when a turn ends — deleted the answer along with the spinner. The
       text would stream in, then blank the instant it finished. */
    function showWait() {
        var box = $('bjMsgs');
        if (!box || $('bjWait')) return Date.now();
        var t0 = Date.now();
        var w = document.createElement('div');
        w.id = 'bjWait';
        w.className = 'msg assistant';
        w.innerHTML = '<div class="who">' + esc(PHOTAL_NAME) + '</div>' +
            '<div class="wait"><span class="t">กำลังคิดอยู่นะ… 0s</span></div>';
        box.appendChild(w);
        /* An answer landed: both arms up for a moment. Fired before the busy dot
           clears, so the class is overwritten by dot('') a tick later and this
           is a gesture that happens rather than a state that persists. -- 2026-10-07 */
        cheer();
        toBottom(false);
        /* Its own clock, started here. The poll loop used to own this number, and two
           things were wrong with that: a 600ms poll cannot look like a clock, and a turn
           that never reached the poll at all -- a dropped request, a stalled fetch -- left
           the row frozen on "0s", which reads as a hang while work is actually happening.
           The stamp lives on the row so revealLive() hands the same one to the answer row
           instead of starting a second clock from zero. */
        /* The badge goes up here for the same reason the row does: from this line until
           stopTimers() runs, the machine is doing something nobody can see from outside. */
        loadStart();
        stallStart();
        w.dataset.t0 = String(t0);
        startElapsedClock(t0);
        return t0;
    }

    /* First words have arrived: the shimmer bar has done its job.
     *
     * The waiting row is *converted into* the answer row rather than left behind and a new
     * one added. It used to be removed and replaced, which left the old row's "Photal" label
     * in the list with an empty body: one answer rendered as a bare name followed by the
     * real bubble, and it looked like Photal had answered several times. Reusing the node
     * means the name is written once and there is exactly one row per turn. */
    /* `turn` marks the row as belonging to the question now in flight. Without it there was no
       way to tell this turn's answer from the previous turn's finished row, and a stale
       part from the stream would be written into an old message — the reply appeared twice,
       and later questions seemed to replace earlier ones instead of following them. */
    var liveTurn = 0;
    function revealLive(turn) {
        if ($('bjLive')) return;
        var w = $('bjWait');
        if (!w) {
            /* No waiting row (a stream event beat the placeholder): make the row here. */
            w = document.createElement('div');
            w.className = 'msg assistant';
            w.innerHTML = '<div class="who">' + esc(PHOTAL_NAME) + '</div>';
            $('bjMsgs').appendChild(w);
        }
        var sp = w.querySelector('.wait');
        if (sp) sp.remove();
        w.id = 'bjLive';
        liveTurn = turn || (liveTurn + 1);
        w.dataset.turn = String(liveTurn);
        var txt = document.createElement('div');
        txt.className = 'txt';
        w.appendChild(txt);
        /* The elapsed counter moves here with the answer. It used to live only in the
           waiting row, and that row is removed the moment the first words arrive — so the
           time was visible while there was nothing to read and gone exactly when there was
           something to read. A turn takes 7 to 20 seconds here, which is long enough to
           want to watch and long enough that "did it finish or did it stick" is the first
           question asked of it. */
        var took = document.createElement('div');
        took.className = 'took';
        /* The waiting row's stamp, not Date.now(): revealLive() runs when the first words
           arrive, and a clock restarted here understates the wait by however long the turn
           had already been running. */
        took.dataset.t0 = String(Number(w.dataset.t0) || Date.now());
        w.appendChild(took);
        toBottom(false);
    }

    /* Seconds as they should be read: a tenth under ten, whole after. "3.4s" tells you it
       is moving; "3s" can be three seconds or three and a half and you cannot tell. */
    function fmtSec(ms) {
        var s = Math.max(0, ms) / 1000;
        return (s < 10 ? s.toFixed(1) : String(Math.round(s))) + 's';
    }

    /* ---- the elapsed clock, on the timewarp this project already runs on ----
     *
     * What was wrong: both counters were painted once per poll. A 600ms poll cannot look
     * like a clock, and a dropped request or a stalled fetch froze the number for good --
     * a counter that exists but is not running, which is what the old timewarp element on
     * the waiting row had become.
     *
     * The factor is this project's own, not a new invention: 5 is warpFactor's default and
     * its ceiling (chocolate_server/whatisthis/root.cjs, env TIMESESSION_FACTOR), and 3 is
     * what the older runs used. Fast first and slower after, because the first seconds are
     * the ones being watched and past ten a tenth of a second carries nothing worth a
     * repaint.
     *
     * The switch is on the number being read, not on real time, and that is the whole
     * point of putting it here. Keyed to real seconds, ten of them is two seconds of
     * watching at 5x and a turn that finishes in twenty never reaches the slower phase at
     * all -- so the half of the behaviour that was asked for would be invisible on exactly
     * the turns people are still watching. Keyed to the displayed value, the fast phase is
     * the first two real seconds whatever the turn goes on to do.
     *
     * Which forces the arithmetic to be an integral rather than a factor multiplied into
     * the elapsed time on every tick. Those two look the same in one line and are not:
     * "elapsed * factor", re-decided each tick, reads 10s at two seconds and then 6s the
     * instant the factor drops -- the number goes backwards, which is worse than the freeze
     * it replaced. So the phases are joined at the switch and each tick adds to what is
     * already on screen. That is also why the displayed value, not the wall clock, is what
     * decides the phase.
     *
     * Precision follows the same argument: hundredths under a second, tenths to ten, whole
     * after. At 5x a hundredth of real time is 0.05s on screen, which is the only place a
     * second decimal is still moving.
     *
     * The warp stops when the turn does. A counter still advancing at 5x once the answer is
     * on screen is not a fast clock, it is a wrong one -- so the finished row is frozen at
     * the real total and stamped with the real time. */
    var WARP_FAST = 5;
    var WARP_SLOW = 3;
    var WARP_SLOW_AFTER_MS = 10000;
    var ELAPSED_TICK_FINE = 100;
    var ELAPSED_TICK_COARSE = 1000;

    /* How long a turn may sit there with nothing to read before it is called dead.
     *
     * The free model window is an allowance, not a promise. When it is spent the gateway
     * accepts the prompt, holds the session open, emits session.status with
     * {type:'retry', action:{reason:'free_tier_limit'}} and then produces nothing at all --
     * no text, no error, no done. Measured 2026-10-08: the waiting row sat at
     * "กำลังคิดอยู่นะ... 427s" over an empty bubble, and nothing on screen said why. A spinner
     * that never ends and never explains is worse than a refusal, because the reader cannot
     * tell working from dead and keeps waiting.
     *
     * Generous, because a real agentic turn does read files and use tools, and it only counts
     * while the answer has not started: text arriving is visible proof the model is alive. */
    var STALL_MS = 180000;

    /* Real milliseconds at which the display reaches WARP_SLOW_AFTER_MS at WARP_FAST.
       Derived, not typed: change a factor and the join moves with it. */
    var WARP_SWITCH_REAL_MS = WARP_SLOW_AFTER_MS / WARP_FAST;

    /* Real elapsed -> displayed elapsed. Continuous at the join by construction: both
       branches return WARP_SLOW_AFTER_MS when realMs is WARP_SWITCH_REAL_MS. */
    function warpedMs(realMs) {
        if (realMs <= WARP_SWITCH_REAL_MS) return realMs * WARP_FAST;
        return WARP_SLOW_AFTER_MS + (realMs - WARP_SWITCH_REAL_MS) * WARP_SLOW;
    }

    function tickDelayFor(realMs) {
        return realMs < WARP_SWITCH_REAL_MS ? ELAPSED_TICK_FINE : ELAPSED_TICK_COARSE;
    }

    function fmtElapsed(ms) {
        var s = Math.max(0, ms) / 1000;
        if (s < 1) return s.toFixed(2) + 's';
        if (s < 10) return s.toFixed(1) + 's';
        return String(Math.round(s)) + 's';
    }

    /* The project's clock, not the browser's.
     *
     * toLocaleTimeString() wrote "02:48:11" with no zone on it, which reads as the reader's
     * own wall clock and is simply wrong for anyone outside this timezone. Everything else
     * here already stamps UTC+7 / UTC-5 / UTC-4: whoisthis.cjs:164 builds it by shifting the
     * epoch a whole number of hours, botflow.html:120 joins the three with " · ", and
     * Get-DualTimestamp does the same on the PowerShell side. This follows that, so a stamp in
     * a chat bubble and a stamp in a log can be read against each other.
     *
     * Fixed hour offsets, no DST, on purpose: -4 and -5 are wrong twice a year under DST, but
     * every other stamp in this project makes the same simplification, and being the one
     * exception would cost more than it saves.
     *
     * The row shows the time of day, because three full date-times do not fit on a 344px
     * bubble and the date is almost never the part you are checking. The full stamps go in
     * the title, so hovering still gives the exact value. */
    /* One definition of "which instant is this", because the two formatters below each need
       it and a bad argument must not take either of them down. Number('nonsense') is NaN and
       new Date(NaN).toISOString() raises RangeError; guarding only the first one left the
       second throwing, which is exactly how a fix lands in half the places it was meant to. */
    function stampBase(ms) {
        var t = Number(ms);
        return isFinite(t) ? t : Date.now();
    }

    function zoneStamp(ms, offsetHours) {
        return new Date(stampBase(ms) + offsetHours * 3600000).toISOString().slice(11, 19);
    }

    function dualStamp(ms) {
        var t = stampBase(ms);
        return 'UTC+7 ' + zoneStamp(t, 7) + ' · UTC-5 ' + zoneStamp(t, -5) +
            ' · UTC-4 ' + zoneStamp(t, -4);
    }

    function dualTitle(ms) {
        var t = stampBase(ms);
        return [7, -5, -4].map(function (h) {
            return (h > 0 ? 'UTC+' + h : 'UTC' + h) + ' ' +
                new Date(t + h * 3600000).toISOString().slice(0, 19).replace('T', ' ');
        }).join('\n');
    }

    /* The waiting row's own text is the label, read back off the element rather than
       written out here, so this cannot drift from the markup about a word. */
    var waitLabel = null;
    function labelFor(el) {
        if (!waitLabel) waitLabel = String(el.textContent || '').replace(/\s*[\d.]+s\s*$/, '');
        return waitLabel;
    }

    /* One stamp, both rows, so the number cannot jump at the moment the answer row
       replaces the waiting one. */
    function paintElapsedNow(t0) {
        var ms = Math.max(0, Date.now() - t0);
        var shown = fmtElapsed(warpedMs(ms));
        var w = $('bjWait');
        if (w) {
            var wt = w.querySelector('.wait .t');
            if (wt) wt.textContent = labelFor(wt) + ' ' + shown;
        }
        var live = $('bjLive');
        if (live) {
            var el = live.querySelector('.took');
            if (el) el.textContent = shown;
        }
        return ms;
    }

    /* clearTimeout and a self-rearming chain, not clearInterval: the delay changes at ten
       seconds and an interval cannot express that. Same shape as the poll chain. */
    var elapsedTimer = null;
    var elapsedT0 = 0;

    function stopElapsedClock() {
        if (elapsedTimer) clearTimeout(elapsedTimer);
        elapsedTimer = null;
    }

    function startElapsedClock(t0) {
        stopElapsedClock();
        elapsedT0 = t0;
        var step = function () {
            paintElapsedNow(elapsedT0);
            elapsedTimer = setTimeout(step, tickDelayFor(Math.max(0, Date.now() - elapsedT0)));
        };
        paintElapsedNow(elapsedT0);
        elapsedTimer = setTimeout(step, ELAPSED_TICK_FINE);
    }
    /* The old paintElapsed() is gone rather than left unused: the clock above owns both
       counters now, and a second writer of the same text is the thing this file has now
       paid for twice. */



    /* ---- sessions: list, rename, delete ----
     * Three things that did not exist: sessions you can name, sessions you can delete, and
     * no ceiling on how many you keep. The list comes from the gateway, filtered
     * server-side to Photal's own sessions so a delete can never reach anything else on this
     * machine.
     *
     * The history key (hsid) and the gateway session id are different things, and they are
     * kept in different variables on purpose. Conflating them is what made "delete this
     * session" ambiguous — the same id was doing both jobs. */
    var sessList = [];
    var lastSessId = '';
    function currentSessId() { return lastSessId || ''; }

    async function loadSessionList() {
        try {
            var r = await fetch('/api/botphotal/sessions', { credentials: 'same-origin' });
            var j = await r.json();
            if (!j || !j.ok) return;
            sessList = j.sessions || [];
        } catch (e) { sessList = []; }
        var sel = $('bjSessList');
        if (!sel) return;
        sel.innerHTML = sessList.length
            ? sessList.map(function (s) {
                return '<option value="' + esc(s.id) + '">' + esc(String(s.title || s.id).replace(/^[Bb]ot-[Jj]oy\s+/, '')) + '</option>';
            }).join('')
            : '<option value="">ยังไม่มี session</option>';
        paintSessNote();
    }
    function paintSessNote() {
        var note = $('bjSessNote');
        if (!note) return;
        /* Whether the room being chatted in is actually in the list yet. A new chat has no
           gateway session until its first message, so "not found" is normal here and
           must not read as something being lost. */
        note.textContent = sessList.length
            ? ('เก็บไว้ ' + sessList.length + ' ห้อง — ตั้งชื่อห้องที่กำลังคุย หรือห้องที่เลือกในลิสต์')
            : 'ยังไม่มี session — พิมพ์อะไรสักอย่างเพื่อเริ่มห้องแรก';
    }

    async function renameSession(title) {
        /* The session being chatted in, or — if nothing has been said yet — the one
           highlighted in the list. Refusing outright was wrong: the panel is right there
           showing sessions, and "set a name" reasonably means "that one". */
        var sel = $('bjSessList');
        var id = currentSessId() || (sel && sel.value) || '';
        if (!id) { status('ยังไม่มีห้องให้ตั้งชื่อจ้า — พิมพ์อะไรสักอย่างก่อน หรือเลือกห้องในลิสต์'); return; }
        var t = String(title || '').trim().slice(0, 80);
        if (!t) { status('ชื่อว่างอยู่จ้า'); return; }
        var r = await fetch('/api/botphotal/sessions/rename', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id, title: t })
        }).then(function (x) { return x.json(); }).catch(function () { return { ok: false, error: 'network' }; });
        if (r && r.ok) { status('ตั้งชื่อเป็น "' + t + '" เรียบร้อยจ้า'); await loadSessionList(); }
        else status('ตั้งชื่อไม่ได้จ้า: ' + ((r && r.error) || 'unknown'));
    }

    async function deleteSession() {
        var sel = $('bjSessList');
        var id = sel && sel.value;
        if (!id) { status('เลือกห้องที่จะลบก่อนจ้า'); return; }
        var row = sessList.find(function (s) { return s.id === id; });
        var label = row ? String(row.title || '').replace(/^[Bb]ot-[Jj]oy\s+/, '') : id;
        /* Confirmed, because the gateway has no undo for a delete and this list holds
           every conversation. The E:\ copy survives, and the dialog says so. */
        if (!window.confirm('ลบห้อง "' + label + '" เลยไหมจ้า?\n\nประวัติที่บันทึกไว้ใน E: ยังอยู่ค่ะ')) return;
        var r = await fetch('/api/botphotal/sessions/delete', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        }).then(function (x) { return x.json(); }).catch(function () { return { ok: false, error: 'network' }; });
        if (r && r.ok) {
            status('ลบห้อง "' + label + '" แล้วจ้า');
            if (id === lastSessId) lastSessId = '';
            await loadSessionList();
        } else status('ลบไม่ได้จ้า: ' + ((r && r.error) || 'unknown'));
    }

    /* ---- streaming ----
     * Polling asked the same question every 600ms and Photal stayed silent until the run
     * finished — on this box that is 10 to 30 seconds of nothing, which is what made the
     * chat feel slow even though the server overhead is now ~20ms. The gateway publishes
     * `message.part.updated` over its event stream, and the text arrives on it as it is
     * written, so the answer can appear while it is still being produced.
     *
     * The poll stays. It is what confirms completion, and it is the only thing that works
     * if the stream is refused — so a blocked EventSource costs the old behaviour rather
     * than the chat.
     *
     * The length guard matters: events can arrive out of order or repeat, and painting a
     * shorter text over a longer one makes the answer flicker backwards mid-sentence. */
    /* `sseAfter` is what stopped one answer from being painted as several. A
     * message.part.updated event carries no turn id, so a part belonging to the *previous*
     * turn — replayed on reconnect, or still queued when the next message was sent — was
     * accepted as the new answer. The same reply then appeared in a fresh row each time and
     * the transcript filled with copies. Only a message newer than the one this turn answers
     * is treated as the answer. */
    var sse = null, sseSession = '', sseMsg = '', sseText = '', sseAfter = null;
    var lastSent = '';
    var turnSeq = 0;
    function sseOpen() {
        if (sse) return;
        if (typeof EventSource === 'undefined') return;
        try { sse = new EventSource('/opencode-api/event'); }
        catch (e) { sse = null; return; }
        sse.addEventListener('message', function (ev) {
            var j;
            try { j = JSON.parse(ev.data); } catch (e) { return; }
            if (!j || j.type !== 'message.part.updated') return;
            var pr = j.properties || {}, p = pr.part || {};
            if (pr.sessionID !== sseSession) return;
            if (p.type !== 'text' || !p.text) return;
            /* Ignore anything that is not this turn's answer. */
            if (sseAfter && p.messageID === sseAfter) return;
            /* The echo of the message just sent is the commonest stale part, so it is
               filtered by its leading text as well as by id — the id can be unknown for a
               moment after the request returns. */
            if (sseAfter && !sseMsg && typeof lastSent === 'string' && lastSent &&
                p.text.slice(0, 40) === lastSent.slice(0, 40)) return;
            if (!sseAfter && sseMsg && p.messageID === sseMsg) return;
            /* A new messageID means a new turn; start its text from empty rather than
               carrying the previous answer into it. */
            if (p.messageID !== sseMsg) { sseMsg = p.messageID || ''; sseText = ''; }
            if (p.text.length <= sseText.length) return;
            sseText = p.text;
            /* The turn currently in flight, so a late part from a finished run cannot land
               in the row that run already used. */
            revealLive(turnSeq);
            /* Written into the row's own .txt, not its textContent — the row also holds the
               "Photal" label, and overwriting the whole node would erase it. */
            var box = $('bjLive');
            var slot = box && box.querySelector('.txt');
            if (slot) { slot.textContent = sseText; follow(); }
        });
    }

    /* A message with files attached carries their paths in the prompt, because the
       agent has to be told to go and read them. Sending an empty question with only
       files is allowed — "อ่านไฟล์นี้" with no words is a real thing to say. */
    /* ---------- Photal's internet access ----------
       A latch plus a heuristic. The latch is the honest control — press it and every
       message goes out with a search behind it. The heuristic catches the common case
       without a click, but only for questions where being out of date would actually
       show: weather, news, prices, dates, "who/what/when", and the words that mean
       "now". Anything else is conversation and is sent as-is.
       */
var webLatch = false;
function webWanted(text) {
    if (webLatch) return true;
    var t = String(text || '').toLowerCase();
    /* A short message is almost always chat. */
    if (t.length < 12) return false;
    var triggers = [
        'ล่าสุด', 'ตอนนี้', 'วันนี้', 'ตอนนี้นี้', 'ราคา', 'ข่าว', 'สภาพอากาศ', 'อากาศ',
        'ใครคือ', 'ใครเป็น', 'อะไรคือ', 'ที่ไหน', 'เมื่อไร', 'กี่ปี', 'เท่าไร', 'เช่ค',
        'latest', 'news', 'today', 'now', 'current', 'weather', 'price', 'who is',
        'what is', 'when did', 'where is', 'how much'
    ];
    for (var i = 0; i < triggers.length; i++) {
        if (t.indexOf(triggers[i]) >= 0) return true;
    }
    return false;
}
async function webLookup(text) {
    if (!webWanted(text)) return '';
    var btn = $('bjWeb');
    /* Re-asserted rather than assumed: the latch is a one-shot when it was off. */
    var wasLatched = webLatch;
    webLatch = false;
    if (btn) { btn.setAttribute('aria-pressed', 'false'); btn.classList.remove('on'); }
    /* A slow search must not delay the chat request. The lookup is advisory context,
       so it gets a short deadline and the message is sent either way. */
    var ctrl = null, timer = null;
    try {
        if (typeof AbortController !== 'undefined') {
            ctrl = new AbortController();
            timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 4000);
        }
        var r = await fetch('/api/botphotal/web?q=' + encodeURIComponent(String(text).slice(0, 200)) + '&limit=5',
            { credentials: 'same-origin', signal: ctrl ? ctrl.signal : undefined });
        var j = await r.json();
        if (!j || !j.context) return '';
        return j.context + (wasLatched ? '' : '');
    } catch (e) {
        /* No internet, or the search is down: the question still goes out. Photal is a
           companion first and a search engine second. */
        return '';
    } finally {
        if (timer) clearTimeout(timer);
    }
}
function toggleWeb() {
    webLatch = !webLatch;
    var b = $('bjWeb');
    if (b) { b.setAttribute('aria-pressed', webLatch ? 'true' : 'false'); b.classList.toggle('on', webLatch); }
    status(webLatch ? 'เปิดค้นเว็บอยู่จ้า · ถามอะไรก็ได้' : 'ปิดค้นเว็บแล้วจ้า');
}

async function send(overrideText) {
        var inp = $('bjIn');
        var files = pendingFiles.slice();
        pendingFiles = [];
        renderFiles();
        var text = (typeof overrideText === 'string' ? overrideText : (inp ? inp.value.trim() : ''));
        if ((!text && !files.length) || busy) return;
        /* Claim the turn synchronously. Awaiting boot first left a window where two
           rapid clicks/keys both passed the busy check and each started a gateway turn
           for the same message. */
        busy = true;
        setBusy(true);
        await boot();
        if (inp) inp.value = '';
        /* Resolved before the parts are built: placeLine() is a snapshot, so a lookup
           that is still in flight would otherwise bake in "location unknown" and answer
           the question from the stale side. Only waits on one the person already started
           by pressing the location button — a plain message must never stall behind a
           permission prompt. */
        if (locRun) await locate().catch(function () {});

        /* Photal's internet access.
         *
         * The search runs here, on our own server, and the results arrive as text in the
         * prompt. It is deliberately not a tool call for the model to make: tool calls on
         * this gateway do not come back, which is exactly what used to leave a turn
         * hanging with nothing on screen. Searching before sending cannot hang the way a
         * tool call can — worst case the search is slow, finds nothing, or fails, and the
         * question goes out unchanged.
         *
         * Searched when the button is latched on, or when the message reads like a
         * question about something that changes. Small talk is left alone: searching on
         * every "hi" would slow the common case for no gain. */
        var webHit = await webLookup(text).catch(function () { return ''; });
        if (webHit) status('ค้นเว็บแล้วจ้า · กำลังตอบ…');
        var ctx = '[ผู้ใช้ปัจจุบัน: ' + userLabel() + ' · บทบาท: ผู้ใช้]\n[บริบท: ' + placeLine() + ']';
        if (webHit) ctx += '\n' + webHit;
        /* Two prompt bodies: the flat one for the direct chat path, the parts array for
           the gateway fallback. Both carry the context — dropping it from the fallback
           would make the behaviour depend on which path happened to answer. */
        var parts = [{ type: 'text', text: text }];
        parts.push({ type: 'text', text: ctx });
        var flat = [text, ctx].filter(Boolean).join('\n\n');
        files.forEach(function (f) {
            /* Text goes in the prompt itself. The agent's read tool hangs on this
               gateway, so "อ่านไฟล์นี้" has to arrive as content or it arrives as a
               promise the model cannot keep. Images are described instead — a small model
               cannot see them, and pretending otherwise produces confident nonsense. */
            var note;
            if (f.text != null) {
                note = '[ไฟล์ที่แนบ: ' + f.name + ']\n' +
                    (f.truncated ? '(เนื้อหาถูกตัดไว้ที่ 12000 ตัวอักษร)\n' : '') +
                    '```\n' + f.text + '\n```\n' +
                    'อ่านไฟล์นี้แล้วตอบเลยค่ะ';
            } else if (f.isImage) {
                note = '[ผู้ใช้แนบรูป: ' + f.name + '] — โมเดลนี้มองไม่เห็นรูป ให้ถามกลับว่าเห็นอะไรในรูปได้ไหม แล้วค่อยช่วยต่อ';
            } else {
                note = '[แนบไฟล์] ' + f.name + '\n' + f.agentHint;
            }
            parts.push({ type: 'text', text: note });
            /* The direct path gets the same attachment text. Building only the parts
               array meant a file attached to a normal message reached the gateway and
               never the path that actually answers. */
            flat += '\n\n' + note;
        });
        addOptimistic('user', text || ('(ส่งไฟล์ ' + files.length + ' รายการ)'));
        showWait();
        status('ส่งให้แล้วนะ…');

        /* ---- one path, the one that actually works ----
         * The modal used to drive a gateway session itself. That session runs the coding
         * agent: on a chatty message it reaches for tools, this gateway's tools do not
         * return, and the turn stalls — and mid-stall the model emits patch parts at the
         * project. /api/botphotal/chat is the maintained route for exactly this, it builds
         * the persona prompt, and it returns partial text while the answer is still being
         * written. Driving the gateway from here bypassed all of that.
         *
         * The raw gateway path stays only as a last resort, and even then only when the
         * managed route could not be reached at all. */
        /* A deadline, and one retry.
         *
         * The turn is a model call, and a model call on a busy machine can
         * take a minute; the budget below is the server's own (it answers
         * /api/botphotal/chat within askTimeoutSec), so the client gives up
         * slightly later than the server does and says so, instead of the
         * spinner turning for ever. A network error is worth one more try:
         * the usual cause is the gateway restarting under the reader's feet,
         * and the second attempt is the one that works. */
        var CHAT_BUDGET_MS = 200000;
        var sent = null;
        var lastErr = null;
        for (var attempt = 0; attempt < 2 && !sent; attempt++) {
            if (attempt) {
                status('ลองใหม่อีกครั้ง…');
                await new Promise(function (r) { setTimeout(r, 1500); });
            }
            var ctrl = null;
            var timer = null;
            try {
                if (typeof AbortController !== 'undefined') {
                    ctrl = new AbortController();
                    timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, CHAT_BUDGET_MS);
                }
                sent = await fetch('/api/botphotal/chat', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    signal: ctrl ? ctrl.signal : undefined,
                    body: JSON.stringify({
                        message: flat, context: ctx, model: modelId, hsid: histSid(),
                        page: String(location.pathname).slice(0, 120)
                    })
                }).then(function (r) { return r.json().catch(function () { return null; }); });
            } catch (e) {
                lastErr = e;
                sent = null;
            } finally {
                if (timer) clearTimeout(timer);
            }
        }
        if (!sent) {
            var timeout = lastErr && (lastErr.name === 'AbortError' || lastErr.code === 20);
            sent = { ok: false, error: timeout ? 'ตอบไม่ทัน (เกินเวลาที่ตั้งไว้)' : 'เน็ตมีปัญหา' };
        }

        if (!sent || !sent.ok) {
            stopTimers(); setBusy(false);
            var err = (sent && (sent.error || 'HTTP error')) || 'gateway ไม่ตอบ';
            /* Put the question back. The input was cleared before the request
             * went out, and a failed send must not take the person's words with
             * it -- they would have to type the whole thing again. */
            if (inp && text && !files.length) inp.value = text;
            status('ส่งไม่ผ่านจ้า: ' + err + ' — ข้อความยังอยู่ในช่อง กดส่งอีกครั้งได้เลย');
            addOptimistic('assistant', 'error: ' + err);
            return;
        }
        histSave('user', text || ('(ส่งไฟล์ ' + files.length + ' รายการ)'), true);
        /* Answer already in hand: the fast backend won the race. */
        if (sent.fast && sent.text) {
            stopTimers(); setBusy(false);
            /* Never claim the requested model answered when a fallback did.
             * mimo-v2.6-flash-free is still catalogued but returns free-limit
             * 429 here; the server reports the model that actually spoke. */
            if (sent.fallback && sent.requested && sent.model !== sent.requested) {
                var why = '';
                var attempts = sent.attempts || [];
                for (var ai = 0; ai < attempts.length; ai++) {
                    if (attempts[ai].model === sent.requested) {
                        why = String(attempts[ai].error || '');
                        break;
                    }
                }
                var quota = /free[- ]?usage|free[- ]?limit|provider\.free-limit|429/i.test(why);
                var noteText = '[model fallback] requested ' + sent.requested +
                    (quota ? ' is out of free quota' : (why ? ' failed: ' + why.slice(0, 160) : ' was unavailable')) +
                    '; answered by ' + sent.model;
                addOptimistic('assistant', noteText);
                status('answered by ' + sent.model + ' (requested ' + sent.requested + ')');
            } else {
                status('ตอบแล้วจ้า 💛');
            }
            addOptimistic('assistant', sent.text);
            /* The history records the model that spoke, not the one requested. */
            histSave('assistant', sent.text, true, sent.model);
            return;
        }

        var id = sent.id;
        if (id) {
            lastSessId = id;
            sseSession = id;
            sseMsg = '';
            sseText = '';
            /* The id of the message just sent, plus its text as a second guard. The answer
               arrives under a different id, so anything still queued from an earlier turn is
               filtered out instead of being painted as if it were this reply. */
            lastSent = text || '';
            fetch('/api/botphotal/last-message-id?id=' + encodeURIComponent(id), {
                credentials: 'same-origin',
                headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
            })
                .then(function (r) { return r.json(); })
                .then(function (j) { if (j && j.ok) sseAfter = j.messageID || null; })
                .catch(function () { sseAfter = null; });
            sseOpen();
            /* Name the session from the first thing they said. Only sent once, and only
               when the gateway has no title yet, so an existing name is never overwritten
               by whatever happened to be typed later. */
            if (sent.first) {
                fetch('/api/botphotal/sessions/title', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: id, text: text, page: String(location.pathname).slice(0, 60) })
                }).then(function () { return loadSessionList(); }).catch(function () { });
            }
        }
        var tries = 0;
        var shown = '';
        /* Identifies this turn for the row it creates. A counter rather than the message
           id: it only has to be unique within this page, and it is available immediately
           whereas the id arrives from a round trip. */
        var turn = ++turnSeq;
        /* Started before the request is sent, so the counter reflects the real wait rather
           than starting after the ack. */
        var t0 = Date.now();
        /* Set once this turn has finished, whatever finished it.
         *
         * Polls are chained, never overlapped. `setInterval` started a new poll while the
         * previous one was still awaiting its request, and because the gateway serialises
         * reads while it is generating, each extra request queued behind the model run —
         * so the pile-up slowed the very run being waited on. Asking once and waiting for
         * the answer keeps exactly one read in flight. The gap also lets the UI repaint,
         * which a tight loop of awaits would not. */
        var ended = false;
        var fails = 0;


        var poll = async function () {
            if (ended) return;
            tries++;
            try {
                /* The gateway reports the session's messages from the beginning, and `limit` bounds how
                   * many are scanned — not which end. With a longer transcript the tail fell
                   * off the list, `lastUser` landed on the wrong message, and the previous
                   * turn's answer was returned again as if it were this one. That is the
                   * duplication: the same reply reappearing under every new question.
                   *
                   * Ordered newest-first and cut to a small window, so the turn being
                   * answered is always in view regardless of how long the chat has been. */
                var q = await fetch('/api/botphotal/reply?id=' + encodeURIComponent(id), {
                    credentials: 'same-origin',
                    headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
                })
                    .then(function (r) { return r.json(); });
                /* A read that came back is a healthy connection again, so the consecutive
                   failure count starts over. Otherwise a few scattered timeouts spread over
                   a long turn would add up to a false "unreachable". */
                fails = 0;
                /* The stream writes into the live row as text arrives; the poll's job is to
                   confirm the run is over. Overwriting the stream with a polled snapshot
                   would replace a growing answer with a stale — or empty — copy of it.

                   The elapsed-time counter is updated here as well. It used to live on its
                   own 500ms interval, which meant two timers per turn fighting over the
                   same row; one loop doing both is less work and cannot disagree. */
                /* The elapsed counters are deliberately not touched here any more. They
                   used to be painted from this loop, which meant the number on screen was
                   really "as of the last poll" -- and two loops writing the same text is
                   exactly what the old note about a 500ms interval was warning about,
                   reintroduced. startElapsedClock() owns both rows and repaints ten times
                   a second, so this loop only has to decide *whether* the turn is over. */
                if (q && q.text && q.text.length > shown.length) {
                    revealLive();
                    var liveRow = $('bjLive');
                    var slot = liveRow ? liveRow.querySelector('.txt') : null;
                    stallStop();
                    if (slot) { slot.textContent = q.text; follow(); }
                    shown = q.text;
                    if (sseText.length < q.text.length) sseText = q.text;
                }

                if (q && q.done) {
                    if (ended) return;
                    ended = true;
                    pollTimer = null;
                    /* Clears the elapsed-time ticker and the shimmer row. The live row is a
                       sibling of that row, so the answer survives this. */
                    stopTimers(); setBusy(false);
                    /* Stop listening to this turn, or a late event from it repaints the
                       finished answer underneath the next question. */
                    sseSession = ''; sseAfter = null;
                    if (q.error) {
                        status('ตอบไม่สำเร็จจ้า: ' + q.error);
                        addOptimistic('assistant', 'error: ' + q.error);
                        return;
                    }
                    /* The streamed text wins ties: it is what was actually written, and
                       the polled copy can be a truncated snapshot of it. */
                    var finalText = sseText.length >= (q.text || '').length ? sseText : (q.text || sseText);
                    var text = finalText || '(ตอบว่างจ้า)';
                    /* Only a row this turn created may receive this answer. The stream is long-lived and
                     * can deliver a part for a run that has already finished; writing that
                     * into whatever row happened to hold #bjLive — including the completed
                     * row from the turn before — is precisely how one answer was rendered
                     * several times and why messages appeared to overwrite each other.
                     * Anything not created for this turn gets a row of its own instead. */
                    var row = $('bjLive');
                    if (!row) {
                        /* Reuse the waiting row rather than appending: appending left the
                           "Photal" label of the waiting row above the answer, so a single
                           reply looked like two. */
                        revealLive(turn);
                        row = $('bjLive');
                    }
                    if (row) {
                        var slot2 = row.querySelector('.txt');
                        /* The markdown lands here and not during the stream. Re-parsing a
                       growing answer ten times a second rebuilds the whole document each
                       time -- which flickers, destroys any text the reader has selected,
                       and cannot render a fence that is only half typed yet. The stream
                       above stays plain text on purpose. */
                    if (slot2) slot2.innerHTML = mdRender(text);
                        /* Turned back into an ordinary row. Left as #bjLive it stayed the
                           one element the stream and the next poll would both write into,
                           which is how a single answer ended up replacing the previous
                           message instead of being added after it. */
                        row.removeAttribute('id');
                        /* Frozen at the real total. The counter was still ticking from the
                           row's own start, not from the turn's, so a row created mid-turn by
                           a stray stream event would have understated the wait by however
                           long the turn had already been running. */
                        var tk = row.querySelector('.took');
                        if (tk) {
                            /* Warp off, and the reason it is worth saying out loud: the
                               ticking number is a timewarp reading, and a timewarp reading
                               left running once the work is done is not a fast clock, it
                               is a wrong one. The total here is the real elapsed time and
                               the stamp beside it is the real time it finished. */
                            var finished = Date.now();
                            tk.textContent = fmtSec(finished - t0) + ' · ' + dualStamp(finished);
                            /* The precise value is one hover away: the row itself only has
                               room for the time of day in three zones. */
                            tk.title = dualTitle(finished);
                        }
                    } else {
                        addOptimistic('assistant', text);
                    }
                    /* Any waiting row still standing has done its job. */
                    var waitEl = $('bjWait');
                    if (waitEl) {
                        var sp = waitEl.querySelector('.wait');
                        if (sp) sp.remove();
                        waitEl.remove();
                    }
                    /* `force` closes this turn's assistant slot. The streaming path may already have opened
                       it; without this the reply was never stored and the transcript came
                       back with questions and no answers. */
                    histSave('assistant', finalText || '', true);
                    status('ตอบแล้วจ้า 💛');
                    if (!$('bjModal').classList.contains('open')) showBadge(unread + 1);
                    return;
                }
                /* Bounded by wall-clock, not by a count of polls. With chained polls a count
                   no longer means a duration — a slow gateway stretches every gap — so a
                   try limit either gave up far too early or hung on far too long.
                   Ten minutes is well past any real answer and still refuses to spin
                   forever. */
                /* Armed only after this request came back and the turn is still going.
                 *
                 * Scheduling the next poll up front, before the request, left a callback
                 * already in flight whenever the turn ended: the `done` branch cleared the
                 * timer, but that callback still ran and armed another one, so the turn
                 * kept polling for tens of seconds after the answer had already arrived —
                 * until the give-up limit. That is what looked like Photal having stopped: the
                 * reply was there and finished while the button stayed dead. */
                if (Date.now() - t0 > 600000) {
                    ended = true; pollTimer = null; stopTimers(); setBusy(false);
                    /* The answer may well have been written while we were waiting. Showing
                       what arrived beats telling the user nothing happened. */
                    var late = sseText || shown;
                    if (late) {
                        revealLive(turn);
                        var lr = $('bjLive');
                        if (lr) {
                            var lsl = lr.querySelector('.txt');
                            if (lsl) lsl.textContent = late;
                            lr.removeAttribute('id');
                        }
                        histSave('assistant', late, true);
                        status('ตอบแล้วจ้า 💛 (ช้าจ้านะ)');
                    } else {
                        status('นานช้ากว่าปกตินิดนึง ลองใหม่อีกทีนะ');
                    }
                }
            } catch (e) {
                /* A failed read is not a failed turn. The gateway queues reads behind the
                   model run, so one may simply have timed out while the answer was still
                   being written — abandoning the turn there is what left Photal looking like
                   it had stopped answering, with the run still going on the gateway.
                   So keep going, but only for a while: a read that keeps failing means the
                   endpoint itself is unreachable, and retrying that forever leaves the
                   button dead with nothing to show for it. */
                if (ended) return;
                fails++;
                if (fails >= 8) {
                    ended = true; pollTimer = null; stopTimers(); setBusy(false);
                    var got = sseText || shown;
                    if (got) {
                        revealLive(turn);
                        var gr = $('bjLive');
                        if (gr) {
                            var gsl = gr.querySelector('.txt');
                            if (gsl) gsl.textContent = got;
                            gr.removeAttribute('id');
                        }
                        histSave('assistant', got, true);
                        status('ตอบแล้วจ้า 💛 (เชื่อมต่อไม่ดีจ้า)');
                    } else {
                        status('อ่านคำตอบไม่ได้จ้า: ' + e.message);
                    }
                    return;
                }
                status('อ่านคำตอบยังไม่ทันจ้า · รอต่อนะ…');
            }
/* Re-arm only after this request came back, and only while the turn is
               genuinely still going.

               * Armed up front, before the request, a callback was always in flight when
               the turn ended: `stopTimers()` cleared a handle that had already fired, so
               the stale callback resumed, re-armed, and the turn polled on for tens of
               seconds past the answer — the button stayed dead while the reply sat
               finished on screen. That is what read as Photal having stopped.

               * The guard must be `!ended` alone. Adding `pollTimer == null` looked safer
               but broke it the other way: the first poll never re-armed, because its own
               * handle was still set, so one poll ran, `done` never arrived and the turn
               * sat until the give-up limit. */
            if (!ended) pollTimer = setTimeout(poll, 700);
        };
        /* Chain rather than interval: one request in flight at a time. See poll(). */
        pollTimer = setTimeout(poll, 700);
    }

async function abortRun() {
        /* The run lives in the managed route's session, not one of ours, so the abort has
           to go there. Aborting a session id this modal no longer owns did nothing. */
        /* The id matters. Aborting without one used to fall back to "the most recent session on
       the server", so pressing stop could cancel a different person's answer instead of
       your own. */
    try {
        await fetch('/api/botphotal/abort', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: lastSessId })
        });
    } catch (e) {}
        /* Same reason as on completion: a stopped turn must stop repainting, or its last
           streamed text lands under whatever is asked next. */
        sseSession = ''; sseAfter = null;
        stopTimers(); setBusy(false);
        status('หยุดให้แล้วนะ');
        await loadMessages().catch(function () {});
    }

    /* "new" no longer creates a gateway session. The direct chat path does not use one, so
       minting an empty agent session on every press only produced dead sessions in the
       gateway's list and a wasted round trip. The gateway session is still created
       lazily if the direct path ever fails and the fallback needs somewhere to run. */
    async function newChat() {
        stopTimers(); setBusy(false);
        /* A new chat is a new history file and a new gateway session. The old ones stay
           put and stay in the list — "new" is not "throw away". */
        hsid = '';
        save(HKEY, '');
        lastSessId = '';
        sseSession = ''; sseAfter = null; sseMsg = ''; sseText = '';
        renderMessages([]);
        status('เปิดห้องใหม่ให้แล้วนะจ้า');
        loadSessionList().catch(function () {});
    }

    function termPrint(text, cls) {
        var box = $('bjTermOut');
        if (!box) return;
        var line = document.createElement('div');
        if (cls) line.className = cls;
        line.textContent = text;
        box.appendChild(line);
        while (box.childNodes.length > 300) box.removeChild(box.firstChild);
        box.scrollTop = box.scrollHeight;
    }

    function termReset() {
        /* Terminal state lives only in this tab: there is no server-side shell session.
           A reset therefore means stopping the in-flight request, clearing the visible
           transcript and input, and returning to the known-good PowerShell default. */
        if (termCtrl) {
            try { termCtrl.abort(); } catch (e) {}
            termCtrl = null;
        }
        shell = 'ps';
        save(TKEY, shell);
        var sel = $('bjShell');
        if (sel) sel.value = shell;
        var out = $('bjTermOut');
        if (out) out.innerHTML = '';
        var inp = $('bjTermIn');
        if (inp) inp.value = '';
        termPrint('terminal reset — ready (PowerShell)', 'dim');
    }

    async function termRun() {
        var inp = $('bjTermIn');
        var cmd = inp ? inp.value.trim() : '';
        if (!cmd) return;
        inp.value = '';
        termPrint((shell === 'node' ? 'node> ' : 'ps> ') + cmd, 'pr');
        if (cmd === 'clear') { $('bjTermOut').innerHTML = ''; return; }
        if (cmd === 'reset') { termReset(); return; }
        if (cmd === 'help') {
            termPrint('ps/node สลับเชลล์ · clear ล้างจอ · reset รีเซ็ต terminal · help ช่วยเหลือ (Enter = รัน, Shift+Enter = ขึ้นบรรทัดใหม่)', 'dim');
            return;
        }
        termPrint('running…', 'dim');
        if (typeof AbortController !== 'undefined') {
            termCtrl = new AbortController();
        } else {
            termCtrl = null;
        }
        try {
            var r = await termCall(cmd, termCtrl && termCtrl.signal);
            var out = String((r && r.out) || '').trim();
            termPrint(out || '(no output)', r && r.ok === false ? 'er' : '');
            termPrint('[exit ' + (r.exit == null ? '?' : r.exit) + ' · ' + (r.ms || 0) + 'ms]', 'dim');
        } catch (e) {
            termPrint('error: ' + e.message, 'er');
        } finally {
            termCtrl = null;
        }
    }

    function setTab(name) {
        tab = name === 'term' ? 'term' : 'chat';
        var chat = tab === 'chat';
        $('bjChatView').style.display = chat ? '' : 'none';
        $('bjTermView').style.display = chat ? 'none' : '';
        $('bjTabChat').classList.toggle('on', chat);
        $('bjTabTerm').classList.toggle('on', !chat);
    }

    function setOpen(on) {
        var modal = $('bjModal');
        if (!modal) return;
        modal.classList.toggle('open', !!on);
        save(OKEY, on ? '1' : '0');
        if (on) {
            showBadge(0);
            boot().catch(function () {});
            setTimeout(function () {
                var inp = tab === 'term' ? $('bjTermIn') : $('bjIn');
                if (inp) inp.focus();
            }, 60);
        }
    }

    function autoOpenFromUrl() {
        /* The /photal, /botphotal and /bot-photal routes all redirect to this page with one of
           these query flags. Open the existing modal rather than building a separate
           chat page: a second page would need a second transcript and would recreate
           the duplicate-message problems the aliases are meant to avoid. */
        try {
            if (/(?:^|[?&])(?:photal|botphotal)=open(?:$|&)/.test(String(location.search || ''))) setOpen(true);
        } catch (e) {}
    }

    function mount() {
        if ($('bjRoot')) return;
        var css = [
            /* bottom:16px put the tab under the Windows taskbar and, on shorter windows, behind the
       browser's own chrome — which is what "cannot see it when I shrink the window" was.
       Lifted clear of both, and the modal gets the remaining space above it. */
            '#bjRoot{position:fixed;right:16px;bottom:56px;z-index:2147483001;font:13px/1.5 "Segoe UI",system-ui,sans-serif;color:#e6e9f2;max-height:calc(100vh - 72px);display:flex;flex-direction:column;justify-content:flex-end}',
            /* ---- the Photal tab: a flash FX you can actually see ----
               Four things were wrong with the old button. It was a flat pill; its glow
               only appeared on hover, so at rest it looked like every other tab on the
               portal; the busy dot was the same teal as the idle dot, so "thinking" and
               "here" looked identical; and the whole thing sat under a full-bleed
               gradient that made the label hard to read.

               Now: a teal/violet aurora drifts behind it on a 9s cycle, a second layer
               sweeps across every 6s, the dot switches colour when she is working, and the
               label has a text-shadow so it stays legible over the moving light. All of it
               respects prefers-reduced-motion, and the animations are transform/opacity
               only so they stay off the compositor-cheap list and do not add the jank the
               portal's global flash was causing. */
            '#bjTab{position:relative;isolation:isolate;overflow:hidden;display:flex;align-items:center;gap:8px;' +
            'padding:9px 16px;border-radius:999px;cursor:pointer;border:1px solid rgba(127,227,214,.45);' +
            'background:linear-gradient(135deg,#0d2b33,#16183a 55%,#1d1430);color:#bdfaf2;font-weight:700;' +
            'letter-spacing:.14em;text-transform:uppercase;font-size:11px;flex:none;' +
            'box-shadow:0 6px 22px rgba(0,0,0,.45),0 0 0 1px rgba(127,227,214,.08),inset 0 1px 0 rgba(255,255,255,.08);' +
            'transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .18s ease,border-color .18s ease}',
            '#bjTab::before{content:"";position:absolute;inset:-40%;z-index:-1;' +
            'background:conic-gradient(from 0deg,rgba(79,214,200,.55),rgba(167,139,250,.5),rgba(94,234,212,.42),rgba(79,214,200,.55));' +
            'filter:blur(15px);opacity:.5;animation:bjAurora 9s linear infinite}',
            '#bjTab::after{content:"";position:absolute;inset:0;z-index:-1;' +
            'background:linear-gradient(105deg,transparent 30%,rgba(255,255,255,.28) 48%,transparent 62%);' +
            'background-size:260% 100%;animation:bjSheen 6s cubic-bezier(.5,0,.3,1) infinite}',
            '#bjTab>span,#bjTab{text-shadow:0 0 10px rgba(79,214,200,.45),0 1px 2px rgba(0,0,0,.7)}',
            '@keyframes bjAurora{to{transform:rotate(360deg)}}',
            '@keyframes bjSheen{0%{background-position:180% 0}100%{background-position:-80% 0}}',
            '#bjTab:hover{border-color:#7fe3d6;color:#fff;transform:translateY(-2px);' +
            'box-shadow:0 10px 30px rgba(0,0,0,.55),0 0 22px rgba(79,214,200,.4),inset 0 1px 0 rgba(255,255,255,.12)}',
            '#bjTab:active{transform:translateY(0)}',
            '#bjTab:focus-visible{outline:2px solid #7fe3d6;outline-offset:3px}',
            '#bjTab .dot{width:8px;height:8px;border-radius:50%;background:#4fd6c8;flex:none;' +
            'box-shadow:0 0 0 3px rgba(79,214,200,.16),0 0 10px rgba(79,214,200,.9);' +
            'animation:bjPulse 2.6s ease-in-out infinite}',
            '#bjTab .dot.busy{background:#fbbf24;box-shadow:0 0 0 3px rgba(251,191,36,.2),0 0 12px rgba(251,191,36,.95);' +
            'animation:bjPulse .9s ease-in-out infinite}',
            '@keyframes bjPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.28);opacity:.72}}',
            '@media(prefers-reduced-motion:reduce){#bjTab::before{animation:none;opacity:.34}' +
            '#bjTab::after{animation:none}#bjTab .dot{animation:none}}',
            '#bjTab .badge{display:none;min-width:18px;height:18px;border-radius:9px;background:#f87171;color:#fff;font-size:11px;align-items:center;justify-content:center;padding:0 5px}',
            '#bjTab .badge.on{display:inline-flex}',
            '#bjModal{display:none;flex-direction:column;flex:none;width:min(400px,calc(100vw - 32px));height:min(580px,calc(100vh - 120px));margin-bottom:10px;border-radius:14px;overflow:hidden;border:1px solid #262c3a;background:#10141c;box-shadow:0 18px 50px rgba(0,0,0,.5)}',
            '#bjModal.open{display:flex}',
            /* Six controls plus the title and the model picker do not fit across 400px. The row was
               overflowing and pushing the close button off the right edge. The fix is to
               let the picker take the slack and to stop the buttons wrapping — min-width:0
               alone achieved the first by squeezing them until their own text broke onto
               a second line, which is worse than the problem it solved. */
            '#bjHead{display:flex;align-items:center;gap:5px;padding:8px 9px;border-bottom:1px solid #262c3a;background:#141927;min-width:0;overflow:hidden}',
            '#bjHead .t{flex:none;white-space:nowrap;margin-right:auto}',
            '#bjHead button{min-width:0;padding:4px 7px;white-space:nowrap;flex:none}',
            '#bjHead .t{font-weight:700}',
            '#bjHead .m{font-size:10.5px;color:#7c8499}',
            '#bjModel{flex:1 1 auto;min-width:60px;max-width:150px;background:#0b0e14;color:#5eead4;border:1px solid #2a4a44;border-radius:7px;padding:2px 4px;font-size:10.5px}',
            '#bjMsgs .msg{animation:bjIn .25s ease both}',
            '@keyframes bjIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
            '#bjSlide{overflow:hidden;border-top:1px solid #262c3a;background:#0d1117;padding:7px 0}',
            '#bjSlideTrack{display:inline-flex;gap:8px;padding:0 10px;white-space:nowrap;animation:bjSlide 26s linear infinite;will-change:transform}',
            '#bjSlide:hover #bjSlideTrack{animation-play-state:paused}',
            '@keyframes bjSlide{from{transform:translateX(0)}to{transform:translateX(-50%)}}',
            '.bjChip{flex:none;font-size:11px;color:#9fd8cf;border:1px solid #2a4a44;background:#12211d;border-radius:999px;padding:5px 12px;cursor:pointer}',
            '.bjChip:hover{border-color:#5eead4;color:#fff}',
            '#bjHead button{padding:4px 8px;font-size:11px;border-radius:7px;border:1px solid #2a3142;background:#171b26;color:#cfd6e6;cursor:pointer}',
            '#bjHead button.on{background:#5eead4;border-color:#5eead4;color:#06251f;font-weight:700}',
            '#bjHead button:disabled{opacity:.45;cursor:not-allowed}',
            '#bjSub{display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid #262c3a;font-size:11px;color:#7c8499}',
            '#bjSub>span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
            '#bjSub button{flex:none;padding:3px 9px;font-size:10.5px;border-radius:999px;border:1px solid #2a3142;background:#171b26;color:#cfd6e6;cursor:pointer}',
            '#bjSub button:hover{border-color:#5eead4;color:#5eead4}',
            '#bjSessPanel{border-bottom:1px solid #262c3a;background:#0d1117;padding:8px 10px;display:flex;flex-direction:column;gap:7px}',
            '#bjSessPanel.hide{display:none}',
            '#bjSessPanel .srow{display:flex;gap:6px;align-items:center}',
            '#bjSessPanel input{flex:1;min-width:0;background:#0b0e14;color:#e6e9f2;border:1px solid #262c3a;border-radius:7px;padding:4px 7px;font:inherit;font-size:11px}',
            '#bjSessPanel select{flex:1;min-width:0;background:#0b0e14;color:#cfd6e6;border:1px solid #262c3a;border-radius:7px;padding:4px 6px;font-size:11px}',
            '#bjSessPanel button{padding:4px 9px;font-size:11px;border-radius:7px;border:1px solid #2a3142;background:#171b26;color:#cfd6e6;cursor:pointer;flex:none}',
            '#bjSessPanel button:hover{border-color:#5eead4;color:#5eead4}',
            '#bjSessPanel #bjSessDel:hover{border-color:#ff8b8b;color:#ff8b8b}',
            '#bjSessPanel .snote{font-size:10.5px;color:#6f7a8f}',
            /* Toolbox: the /assistant panel, tool, MCP, settings and memory
               catalog, brought into the chat modal. A click fills the composer;
               it never sends on the person's behalf. */
            '#bjToolPanel{border-bottom:1px solid #262c3a;background:#0d1117;padding:8px 10px;display:flex;flex-direction:column;gap:7px;max-height:280px;overflow-y:auto}',
            '#bjToolPanel.hide{display:none}',
            '#bjToolPanel .trow{display:flex;gap:5px;flex-wrap:wrap;position:sticky;top:-8px;background:#0d1117;padding-bottom:4px;z-index:1}',
            '#bjToolPanel .trow button{flex:none;padding:3px 9px;font-size:10.5px;border-radius:999px;border:1px solid #2a3142;background:#171b26;color:#cfd6e6;cursor:pointer}',
            '#bjToolPanel .trow button.on{background:#5eead4;border-color:#5eead4;color:#06251f;font-weight:700}',
            '#bjToolPanel .tlist{display:flex;flex-direction:column;gap:5px}',
            '#bjToolPanel .titem{display:flex;gap:7px;align-items:baseline;width:100%;text-align:left;padding:6px 8px;border:1px solid #2a3142;background:#141927;color:#cfd6e6;border-radius:7px;cursor:pointer;font-size:11px}',
            '#bjToolPanel .titem:hover{border-color:#5eead4;color:#5eead4}',
            '#bjToolPanel .titem b{font-weight:600;color:#9fd8cf;flex:none}',
            '#bjToolPanel .titem span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#7c8499}',
            '#bjToolPanel .tnote{font-size:10.5px;color:#6f7a8f;line-height:1.5}',
            '#bjToolPanel .tmem{display:flex;gap:6px;border-top:1px solid #262c3a;padding-top:7px}',
            '#bjToolPanel .tmem input{flex:1;min-width:0;background:#0b0e14;color:#e6e9f2;border:1px solid #262c3a;border-radius:7px;padding:4px 7px;font:inherit;font-size:11px}',
            '#bjToolPanel .tmem button{flex:none;padding:4px 9px;font-size:11px;border-radius:7px;border:1px solid #2a3142;background:#171b26;color:#cfd6e6;cursor:pointer}',
            '#bjToolPanel .tmem button:hover{border-color:#5eead4;color:#5eead4}',
            '#bjMsgs{flex:1;overflow-y:auto;overflow-x:hidden;padding:12px;display:flex;flex-direction:column;gap:10px;' +
            'scrollbar-width:thin;scrollbar-color:#2f3a4a #10141c}',
            '#bjMsgs::-webkit-scrollbar{width:10px}',
            '#bjMsgs::-webkit-scrollbar-track{background:#10141c;border-left:1px solid #232a36}',
            '#bjMsgs::-webkit-scrollbar-thumb{background:#2f3a4a;border-radius:6px;border:2px solid #10141c}',
            '#bjMsgs::-webkit-scrollbar-thumb:hover{background:#41506380;background:#415063}',
            '#bjMsgs .msg{animation:bjIn .25s ease both}',
            '@keyframes bjIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
            '#bjMsgs .msg img{max-width:100%;max-height:220px;border-radius:8px;margin-top:6px;border:1px solid #2a3142;display:block}',
            '#bjFiles{display:none;gap:6px;flex-wrap:wrap;padding:7px 10px 0}',
            '#bjFiles .fchip{display:inline-flex;align-items:center;gap:6px;max-width:200px;padding:4px 7px;border:1px solid #2a4a44;background:#12211d;border-radius:8px;font-size:11px;color:#9fd8cf}',
            '#bjFiles .fchip img{width:22px;height:22px;object-fit:cover;border-radius:4px;flex:none}',
            '#bjFiles .fchip b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
            '#bjFiles .fchip i{font-style:normal;color:#6f8a86;font-size:10px;flex:none}',
            '#bjFiles .fchip button{background:transparent;border:0;color:#7f9b96;cursor:pointer;font-size:13px;line-height:1;padding:0 2px}',
            '#bjFiles .fchip button:hover{color:#ff8b8b}',
            '#bjPick{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}',
            '#bjAttach{cursor:pointer}',
            '#bjLoc{cursor:pointer;font-size:11px;white-space:nowrap;max-width:130px;overflow:hidden;text-overflow:ellipsis}',
            '#bjLoc.on{background:#5eead4;border-color:#5eead4;color:#06251f;font-weight:700}',
            '#bjLoc.busy{opacity:.7}',
            '#bjWeb{cursor:pointer;font-size:11px;white-space:nowrap}',
            /* Latched on, so it reads as a mode rather than a momentary press. */
            '#bjWeb.on{background:#7dd3fc;border-color:#7dd3fc;color:#082f49;font-weight:700}',
            /* ---- message bubbles ----
               Each turn is its own bubble with the speaker above it, so a long exchange
               reads as separate messages instead of one wall of text — which is what the
               left-border-only styling amounted to.
               A long answer is capped and scrolls inside its own bubble. Without the cap
               one detailed reply pushes everything else out of the panel and you have to
               scroll the whole chat to get back to the conversation; with it, the bubble
               stays a readable object and the answer is still all there. */
            '#bjMsgs{gap:12px}',
            '#bjMsgs .msg{display:flex;flex-direction:column;gap:5px;max-width:92%;}',
            '#bjMsgs .user{align-self:flex-end;align-items:flex-end}',
            '#bjMsgs .assistant{align-self:flex-start;align-items:flex-start}',
            '#bjMsgs .who{font-size:10.5px;letter-spacing:.5px;color:#7c8499;padding:0 4px}',
            '#bjMsgs .user .who{color:#c4b5fd}#bjMsgs .assistant .who{color:#5eead4}',
            '#bjMsgs .txt{white-space:pre-wrap;word-break:break-word;border-radius:12px;padding:8px 11px;' +
            'max-height:min(280px,42vh);overflow-y:auto;scrollbar-width:thin;scrollbar-color:#3a4657 #0b0e14;' +
            'overscroll-behavior:contain}',
            '#bjMsgs .txt::-webkit-scrollbar{width:8px}',
            '#bjMsgs .txt::-webkit-scrollbar-track{background:#0b0e14;border-radius:6px}',
            '#bjMsgs .txt::-webkit-scrollbar-thumb{background:#3a4657;border-radius:6px;border:2px solid #0b0e14}',
            '#bjMsgs .txt::-webkit-scrollbar-thumb:hover{background:#4d5b70}',
            '#bjMsgs .user .txt{background:#241f3d;border:1px solid #3b3163;color:#e8e4f7}',
            '#bjMsgs .assistant .txt{background:#0f1d1b;border:1px solid #23443f;color:#e2f5f1}',
            /* A bubble that actually scrolls says so, otherwise the cut-off text just looks
               like the message ended there. */
            '#bjMsgs .txt.scrollable{position:relative}',
            '#bjMsgs .txt.scrollable::after{content:"";position:sticky;bottom:-8px;display:block;height:26px;margin:0 -11px -8px;' +
            'background:linear-gradient(rgba(15,29,27,0),rgba(15,29,27,.95));pointer-events:none}',
            /* The fade is a hint that there is more, so it stops nagging once they have
               scrolled. Leaving it up over text someone is reading is worse than not
               having it at all. */
            '#bjMsgs .txt.scrollable.scrolled::after{opacity:0}',
            '#bjMsgs .user .txt.scrollable::after{background:linear-gradient(rgba(36,31,61,0),rgba(36,31,61,.95))}',
            '#bjMsgs .tool{font-size:11px;color:#dcdcaa}',
            '#bjMsgs .empty{color:#7c8499;text-align:center;margin:auto 0;font-size:12px}',
            /* The greeting is a welcome, not an empty state: it is centred but readable,
               and it is the only thing on screen when a chat is new. */
            '#bjMsgs .greet{margin:auto 0;padding:18px 14px;text-align:center;border-radius:14px;' +
            'background:linear-gradient(180deg,rgba(15,29,27,.9),rgba(16,20,28,.6));border:1px solid #23443f;max-width:100%}',
            '#bjMsgs .greet .gl{font-size:14px;color:#bdfaf2;letter-spacing:.2px}',
            '#bjMsgs .greet .gl.en{font-size:12.5px;color:#8fb8b2;margin-top:4px;font-style:italic}',
            '#bjMsgs .greet .gs{margin-top:9px;font-size:11px;color:#6f8a86}',
            '#bjMsgs .wait{font-size:12px;color:#5eead4}',
        /* The elapsed time, on the answer row. Dim on purpose: it is the answer to "is it
           still working", not part of the answer, and at full strength a row of numbers
           reads as content. Monospace so the digits do not shuffle sideways as they
           count, which is the whole reason to bother. */
        '#bjMsgs .took{font-family:"JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;font-size:10.5px;color:#5c6a78;padding:2px 4px 0;letter-spacing:.3px}',
            /* The badge is absolutely placed and the modal was not a positioning context of
               its own, so without this it anchored to the floating button and parked itself
               outside the panel. Declared next to the badge so the reason is where it bites. */
            '#bjModal{position:relative}',
            /* ---- answers as markdown, plans as pictures. Scoped to .txt, which is every
               bubble's body in this modal, so no new class had to be plumbed through four
               call sites. The user side stays escaped on purpose. ---- */        '#bjMsgs .txt p{margin:.35em 0}',
        '#bjMsgs .txt>*:first-child{margin-top:0}',
        '#bjMsgs .txt h4,#bjMsgs .txt h5,#bjMsgs .txt h6{margin:.7em 0 .3em;line-height:1.3;color:#bdfaf2}',
        '#bjMsgs .txt h4{font-size:14px}',
        '#bjMsgs .txt h5{font-size:13px}',
        '#bjMsgs .txt h6{font-size:12.5px;color:#8fb8b2}',
        '#bjMsgs .txt ul,#bjMsgs .txt ol{margin:.3em 0 .3em 1.15em;padding:0}',
        '#bjMsgs .txt li{margin:.12em 0}',
        '#bjMsgs .txt code{font-family:"JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;font-size:.92em;' +
            'background:#0f1520;border:1px solid #1e2634;border-radius:4px;padding:1px 4px}',
        '#bjMsgs .txt blockquote{margin:.4em 0;padding:.2em 0 .2em .7em;' +
            'border-left:2px solid #2f6f63;color:#8fb8b2}',
        '#bjMsgs .txt a{color:#5eead4}',
        '#bjMsgs .txt .tblwrap{overflow-x:auto;margin:.45em 0}',
        '#bjMsgs .txt table{border-collapse:collapse;font-size:11.5px;min-width:100%}',
        '#bjMsgs .txt th,#bjMsgs .txt td{border:1px solid #1e2634;padding:4px 7px;' +
            'text-align:left;vertical-align:top}',
        '#bjMsgs .txt th{background:#101a20;color:#bdfaf2;font-weight:600;white-space:nowrap}',
        '#bjMsgs .txt tbody tr:nth-child(even) td{background:#0d141a}',
        '#bjMsgs .txt pre.code{position:relative;margin:.45em 0;padding:8px 10px;background:#0b1017;' +
            'border:1px solid #1e2634;border-radius:8px;overflow-x:auto;' +
            'font-family:"JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;font-size:11.5px;line-height:1.5;color:#cfe8e2}',
        '#bjMsgs .txt pre.code code{background:none;border:none;padding:0;font-size:inherit}',
        '#bjMsgs .txt pre.code .copy{position:absolute;top:5px;right:5px;font:inherit;font-size:10px;' +
            'color:#7d9a95;background:#101a20;border:1px solid #23333a;border-radius:5px;' +
            'padding:2px 6px;cursor:pointer;opacity:0;transition:opacity .12s}',
        '#bjMsgs .txt pre.code:hover .copy,#bjMsgs .txt pre.code .copy:focus{opacity:1}',
        '#bjMsgs .txt .diagram{margin:.5em 0;padding:6px;background:#0b1017;' +
            'border:1px solid #1e2634;border-radius:8px;overflow-x:auto}',
        '#bjMsgs .txt .diagram svg{display:block;max-width:100%;height:auto}',
        '#bjMsgs .txt .diagram .lbl{font:12.5px ui-sans-serif,system-ui,sans-serif;' +
            'fill:#dff7f1;text-anchor:middle}',
        '#bjMsgs .txt .diagram .ed{fill:none;stroke:#3f7d70;stroke-width:1.6}',
        '#bjMsgs .txt .diagram .ed.dot{stroke-dasharray:4 4}',
        '#bjMsgs .txt .diagram .eb{fill:#0b1017;stroke:#23333a}',
        '#bjMsgs .txt .diagram .el{font:10.5px ui-sans-serif,system-ui,sans-serif;' +
            'fill:#8fb8b2;text-anchor:middle}',
        '#bjMsgs .txt .dgnote{margin:.2em 0 .5em;font-size:10.5px;color:#6f8a86;font-style:italic}',
            /* bottom:84px, not 12px, and this number is measured rather than guessed. The
               composer is 71px tall and the badge measured at y794-827 inside it -- floating
               over the textarea, which is the one place a status pill must not be. 84 clears
               it with room to spare and still sits in the bottom-right corner. pointer-events
               is off so a stray click on it can never reach the send button underneath, and
               max-width plus the ellipsis mean a long status cannot grow past the panel. */
            '#bjModal .load{position:absolute;right:12px;bottom:84px;z-index:6;pointer-events:none;' +
            'max-width:calc(100% - 24px);display:flex;align-items:center;' +
            'gap:7px;padding:6px 11px 6px 9px;border-radius:999px;background:rgba(14,24,30,.94);' +
            'border:1px solid #2f6f63;color:#bdfaf2;font-size:11.5px;letter-spacing:.2px;' +
            'box-shadow:0 6px 18px rgba(0,0,0,.45)}',
            '#bjModal .load.hide{display:none}',
            '#bjModal .load .spin{width:11px;height:11px;flex:0 0 auto;border-radius:50%;' +
            'border:2px solid rgba(94,234,212,.25);border-top-color:#5eead4;animation:bjsload .7s linear infinite}',
            '#bjModal .load .l{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
            '#bjModal .load .e{font-family:"JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;font-size:10.5px;color:#7d9a95}',
            '@keyframes bjsload{to{transform:rotate(360deg)}}',
            '@media (prefers-reduced-motion:reduce){#bjModal .load .spin{animation:none}}',
            '#bjMsgs .msg.assistant.tall,#bjMsgs .msg.user.tall{max-width:100%}',
            /* --- waiting FX: was a blinking ▓▓▓ bar, which read as "broken" and flickered
               with the portal pulse. Replaced with a soft sweeping shimmer over the
               placeholder row: one slow pass, no opacity strobe, no layout shift. --- */
            '#bjMsgs .wait{position:relative;padding:7px 10px 7px 34px;border-radius:8px;overflow:hidden;' +
            'background:#0f1520;border:1px solid #1e2634;font-size:11.5px;color:#8fb8b2;letter-spacing:.2px}',
            '#bjMsgs .wait::before{content:"";position:absolute;inset:0;border-radius:8px;' +
            'background:linear-gradient(100deg,transparent 12%,rgba(94,234,212,.13) 46%,rgba(94,234,212,.05) 58%,transparent 86%);' +
            'background-size:260% 100%;animation:bjSweep 2.6s cubic-bezier(.4,0,.2,1) infinite}',
            '#bjMsgs .wait::after{content:"";position:absolute;left:11px;top:50%;width:14px;height:14px;margin-top:-7px;' +
            'border-radius:50%;border:2px solid rgba(94,234,212,.22);border-top-color:#5eead4;' +
            'animation:bjSpin .95s linear infinite}',
            '@keyframes bjSweep{0%{background-position:170% 0}100%{background-position:-60% 0}}',
            '@keyframes bjSpin{to{transform:rotate(360deg)}}',
            '@media(prefers-reduced-motion:reduce){#bjMsgs .wait::before{animation:none}' +
            '#bjMsgs .wait::after{animation-duration:2.4s}}',
            /* --- scroll-to-bottom: appears only when there is somewhere to go, so it is
               never in the way on a short chat --- */
            '#bjDown{position:absolute;right:22px;bottom:74px;width:32px;height:32px;border-radius:50%;' +
            'display:none;align-items:center;justify-content:center;cursor:pointer;z-index:6;' +
            'background:rgba(15,20,30,.94);border:1px solid #2a4a44;color:#5eead4;font-size:13px;line-height:1;' +
            'box-shadow:0 4px 16px rgba(0,0,0,.5);transition:transform .15s ease,opacity .15s ease}',
            '#bjDown.show{display:flex}',
            '#bjDown:hover{transform:translateY(-2px);border-color:#5eead4}',
            '#bjDown .n{position:absolute;top:-4px;right:-4px;min-width:16px;height:16px;padding:0 3px;' +
            'border-radius:8px;background:#fbbf24;color:#3b2600;font-size:9.5px;font-weight:700;' +
            'display:flex;align-items:center;justify-content:center}',
            /* The wrapper exists only to anchor the scroll-to-bottom button. It has to carry the
       flex/min-height itself — without that, #bjMsgs sizes to its content, the modal
       overflows instead of the chat, and the scrollbar never appears at all. */
            '#bjBody{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}',
            '#bjFoot{border-top:1px solid #262c3a;padding:9px 10px;display:flex;gap:8px;align-items:flex-end}',
            '#bjIn{flex:1;resize:none;height:52px;font:inherit;color:#e6e9f2;background:#0b0e14;border:1px solid #262c3a;border-radius:8px;padding:8px 9px}',
            '#bjSend{background:#5eead4;border:1px solid #5eead4;color:#06251f;font-weight:700;border-radius:8px;padding:8px 12px;cursor:pointer}',
            '#bjSend:disabled{opacity:.45;cursor:not-allowed}',
            '#bjTermView{display:flex;flex-direction:column;flex:1;min-height:0}',
            '#bjTermBar{display:flex;gap:6px;align-items:center;padding:7px 10px;border-bottom:1px solid #262c3a;font-size:11px;color:#7c8499}',
            '#bjTermBar button{padding:4px 9px;font-size:11px;border-radius:7px;border:1px solid #2a3142;background:#171b26;color:#cfd6e6;cursor:pointer;flex:none}',
            '#bjTermBar button:hover{border-color:#5eead4;color:#5eead4}',
            '#bjShell{background:#0b0e14;color:#cfd6e6;border:1px solid #262c3a;border-radius:7px;padding:4px 6px;font-size:11px}',
            '#bjTermOut{flex:1;overflow-y:auto;margin:0;padding:9px 10px;font-family:Consolas,monospace;font-size:11.5px;white-space:pre-wrap;word-break:break-word}',
            '#bjTermOut .pr{color:#5eead4}#bjTermOut .er{color:#f87171}#bjTermOut .dim{color:#7c8499}',
            '#bjTermFoot{display:flex;gap:8px;padding:9px 10px;border-top:1px solid #262c3a}',
            '#bjTermIn{flex:1;background:#0b0e14;color:#e6e9f2;border:1px solid #262c3a;border-radius:8px;padding:8px 9px;font:12px Consolas,monospace;resize:none;height:44px}',
            '@media(max-width:560px){#bjRoot{right:8px;bottom:48px}#bjModal{width:calc(100vw - 16px);height:calc(100vh - 96px)}}'
        ].join('\n');
        var style = document.createElement('style');
        style.id = 'bjStyle';
        style.textContent = css;
        document.head.appendChild(style);

        var root = document.createElement('div');
        root.id = 'bjRoot';
        root.innerHTML =
            '<div id="bjModal" role="dialog" aria-label="What">' +
            '<div id="bjHead"><span class="t">What</span>' +
            '<button id="bjTabChat" class="on" type="button">chat</button>' +
            '<button id="bjTabTerm" type="button">term</button>' +
            '<button id="bjNew" type="button" title="session ใหม่">new</button>' +
            '<button id="bjStop" type="button" disabled>stop</button>' +
            '<button id="bjClose" type="button">×</button></div>' +
            '<div id="bjSub"><span id="bjStatus">พร้อม</span>' +
            /* The model picker lives here, not in the header. In the header it was the
               widest item and there was no room for it: the row either overflowed (taking
               the close button off screen) or squeezed every other control until its label
               broke onto two lines. Down here there is a whole row for it. */
            '<select id="bjModel" title="เลือกโมเดล opencode"></select>' +
            '<button id="bjSessBtn" type="button" title="session — คลิกเพื่อจัดการ">session</button>' +
            '<button id="bjToolBtn" type="button" title="panel / tool / MCP / settings จาก /assistant">toolbox</button></div>' +
            '<div id="bjSessPanel" class="hide">' +
            '<div class="srow"><input id="bjSessName" maxlength="80" placeholder="ตั้งชื่อ session นี้…" />' +
            '<button id="bjSessSave" type="button" title="บันทึกชื่อ">save</button></div>' +
            '<div class="srow"><select id="bjSessList" title="session ทั้งหมด"></select>' +
            '<button id="bjSessOpen" type="button">เปิด</button>' +
            '<button id="bjSessDel" type="button" title="ลบ session ที่เลือก">ลบ</button></div>' +
            '<div class="snote" id="bjSessNote"></div></div>' +
            '<div id="bjToolPanel" class="hide">' +
            '<div class="trow">' +
            '<button type="button" data-t="panels" class="on">panels</button>' +
            '<button type="button" data-t="tools">tools</button>' +
            '<button type="button" data-t="mcp">MCP</button>' +
            '<button type="button" data-t="settings">settings</button>' +
            '<button type="button" data-t="memory">memory</button></div>' +
            '<div class="tlist" id="bjToolList"><div class="tnote">กำลังโหลด catalog จาก /assistant…</div></div>' +
            '<div class="tmem"><input id="bjMemIn" maxlength="220" placeholder="ให้หนูจำไว้ว่า…" />' +
            '<button id="bjMemAdd" type="button">จำไว้</button>' +
            '<button id="bjMemClear" type="button" title="ล้างความจำที่เรียนรู้ไว้">ล้าง</button></div></div>' +
            '<div id="bjChatView" style="display:flex;flex-direction:column;flex:1;min-height:0">' +
            '<div id="bjBody"><div id="bjMsgs"></div>' +
            '<button id="bjDown" type="button" title="เลื่อนลงล่างสุด" aria-label="เลื่อนลงล่างสุด">&#8595;<span class="n"></span></button></div>' +
            '<div id="bjSlide" title="slideboard — กดเพื่อถามทันที"><div id="bjSlideTrack"></div></div>' +
            '<div id="bjFiles"></div>' +
            '<input type="file" id="bjPick" multiple>' +
            '<div id="bjFoot"><button id="bjAttach" type="button" title="แนบไฟล์หรือรูป">📎</button>' +
            '<button id="bjLoc" type="button" title="ให้หนูรู้ว่าตอนนี้คุณอยู่ที่ไหน จะได้แนะนำใกล้ตัว">📍 ตำแหน่ง</button>' +
            '<button id="bjWeb" type="button" aria-pressed="false" title="ให้หนูค้นเว็บก่อนตอบ — เปิดค้างไว้ หรือกดครั้งเดียวเพื่อค้นรอบนี้">🔍 เว็บ</button>' +
            '<textarea id="bjIn" placeholder="ถาม What… (Enter = ส่ง, Shift+Enter = ขึ้นบรรทัดใหม่)"></textarea>' +
            '<button id="bjSend" type="button">send</button></div></div>' +
            '<div id="bjLoad" class="load hide"><span class="spin"></span>' +
            '<span class="l">กำลังโหลดงานอยู่</span><span class="e"></span></div>' +
            '<div id="bjTermView" style="display:none">' +
            '<div id="bjTermBar"><select id="bjShell"><option value="ps">PowerShell</option><option value="node">Node</option></select>' +
            '<button id="bjTermReset" type="button" title="หยุดคำสั่งที่กำลังรัน ล้างจอ และกลับไป PowerShell">reset</button>' +
            '<span>Enter = รัน · Shift+Enter = ขึ้นบรรทัดใหม่</span></div>' +
            '<pre id="bjTermOut"></pre>' +
            '<div id="bjTermFoot"><textarea id="bjTermIn" placeholder="พิมพ์คำสั่ง…"></textarea>' +
            '<button id="bjRun" type="button">run</button></div></div></div>' +
            /* mx-bot / mx-head wrap the word so the arms have a shoulder to hang
               from and the nod has something to rotate. The arms themselves are
               two empty spans -- all of the shape is in /responsive.css, so the
               gesture can be retuned without touching this file.

               #bjBot sits OUTSIDE the button, not inside it. #bjTab is
               overflow:hidden with a 999px radius, so anything inside it is
               clipped to the pill and an arm reaching outside it would be cut in
               half. The wrapper is the positioning context instead: it has no
               overflow rule, so the arms are free to leave the pill. Keeping it
               a span (not a button) means the arms are decoration and never take
               a click meant for the tab. -- 2026-10-07 */
            '<span id="bjBotWrap">' +
            '<span id="bjBot" class="mx-bot mx-head mx-greet" aria-hidden="true">' +
            '<span class="mx-arm l"><span class="mx-forearm"></span></span>' +
            '<span class="mx-arm r"><span class="mx-forearm"></span></span>' +
            '</span>' +
            '<button id="bjTab" type="button">' +
            '<span id="bjDot" class="dot"></span>What<span id="bjBadge" class="badge"></span></button>' +
            '</span>';
        (document.body || document.documentElement).appendChild(root);

        $('bjShell').value = shell;

                /* Slideboard: quick questions on a slow marquee. One tap asks immediately —
           it is a helper, not a form. Hover pauses the rail. */
        var QUICK = [
            'เช็คสถานะเครื่องตอนนี้',
            'ไฟล์อะไรเปลี่ยนล่าสุด',
            'สรุปสิ่งที่ทำวันนี้',
            'เปิดเพลงให้หน่อย',
            'อากาศกรุงเทพตอนนี้',
            'ช่วยเขียนสคริปต์สำรองข้อมูล'
        ];
        var track = $('bjSlideTrack');
        if (track) {
            var chips = QUICK.concat(QUICK).map(function (q) {
                return '<button type="button" class="bjChip" data-q="' + esc(q) + '">' + esc(q) + '</button>';
            }).join('');
            track.innerHTML = chips;
            track.addEventListener('click', function (e) {
                var b = e.target && e.target.closest ? e.target.closest('.bjChip') : null;
                if (!b || busy) return;
                var inp = $('bjIn');
                if (inp) inp.value = b.getAttribute('data-q') || '';
                setTab('chat');
                send();
            });
        }
        $('bjModel').addEventListener('change', function () {
            modelId = this.value || modelId;
            save(MKEY, modelId);
            status('เปลี่ยนเป็น ' + modelId + ' แล้วจ้า');
        });
        $('bjAttach').addEventListener('click', function () { $('bjPick').click(); });
        $('bjLoc').addEventListener('click', function () { locate(); });
        $('bjWeb').addEventListener('click', toggleWeb);
        $('bjDown').addEventListener('click', function () { toBottom(true); });
        watchBubbleScroll();
        $('bjMsgs').addEventListener('scroll', updateDown, { passive: true });
        window.addEventListener('resize', updateDown);
        $('bjPick').addEventListener('change', function () {
            var files = Array.prototype.slice.call(this.files || []);
            this.value = '';
            files.forEach(upload);
        });
        $('bjFiles').addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('button[data-i]') : null;
            if (!b) return;
            pendingFiles.splice(Number(b.getAttribute('data-i')), 1);
            renderFiles();
        });
        /* Paste an image straight into the chat: the common case on Windows is a
           screenshot in the clipboard, not a file dialog. */
        $('bjIn').addEventListener('paste', function (e) {
            var items = (e.clipboardData && e.clipboardData.items) || [];
            var files = [];
            for (var i = 0; i < items.length; i++) {
                if (items[i].kind === 'file') {
                    var f = items[i].getAsFile();
                    if (f) files.push(f);
                }
            }
            if (files.length) { e.preventDefault(); files.forEach(upload); }
        });
        /* Drag a file onto the transcript. */
        ['dragenter', 'dragover'].forEach(function (ev) {
            $('bjModal').addEventListener(ev, function (e) {
                e.preventDefault();
                $('bjModal').classList.add('drop');
            });
        });
        ['dragleave', 'drop'].forEach(function (ev) {
            $('bjModal').addEventListener(ev, function (e) {
                e.preventDefault();
                $('bjModal').classList.remove('drop');
            });
        });
        $('bjModal').addEventListener('drop', function (e) {
            var files = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
            files.forEach(upload);
        });
        $('bjTab').addEventListener('click', function () {
            setOpen(!$('bjModal').classList.contains('open'));
        });
        $('bjClose').addEventListener('click', function () { setOpen(false); });
        $('bjTabChat').addEventListener('click', function () { setTab('chat'); });
        $('bjTabTerm').addEventListener('click', function () { setTab('term'); });
        $('bjSend').addEventListener('click', send);
        $('bjIn').addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
        });
        $('bjStop').addEventListener('click', abortRun);
        $('bjNew').addEventListener('click', newChat);
        /* ---- toolbox: the /assistant catalog, imported into this modal ----
         * Nothing here sends a message by itself. A click writes the ready
         * question into the composer so the person stays in control of the turn. */
        var toolCatalog = null;
        var toolTab = 'panels';
        function bjFill(text) {
            var inp = $('bjIn');
            if (!inp) return;
            setTab('chat');
            inp.value = text;
            inp.focus();
            try { inp.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
            status('ใส่คำถามไว้แล้ว — กด send เพื่อถามจ้า');
        }
        async function loadToolCatalog() {
            var list = $('bjToolList');
            if (!list) return;
            try {
                var r = await fetch('/api/botphotal/catalog', { credentials: 'same-origin' });
                var j = await r.json();
                if (!j || !j.ok) throw new Error((j && j.error) || 'catalog unavailable');
                toolCatalog = j;
                renderToolTab();
            } catch (e) {
                list.innerHTML = '<div class="tnote">โหลด catalog ไม่ได้: ' + esc(e.message) + '</div>';
            }
        }
        function renderToolTab() {
            var list = $('bjToolList');
            if (!list || !toolCatalog) return;
            var rows = [];
            if (toolTab === 'panels') {
                rows = (toolCatalog.panels || []).map(function (x) {
                    return { label: x.id, sub: 'เปิด ' + x.url,
                        q: 'เปิด ' + x.url + ' แล้วอธิบายว่าทำอะไรได้บ้าง' };
                });
            } else if (toolTab === 'tools') {
                rows = (toolCatalog.tools || []).map(function (x) {
                    return { label: x.id, sub: x.description || x.name || '',
                        q: 'อธิบายเครื่องมือ ' + x.id + ' ใน /assistant/tools แล้วบอกวิธีเรียกใช้' };
                });
            } else if (toolTab === 'mcp') {
                rows = (toolCatalog.mcp || []).map(function (x) {
                    return { label: x.name, sub: 'MCP · ' + x.status,
                        q: 'ใช้ MCP ' + x.name + ' ตรวจสอบงานที่เกี่ยวข้องตอนนี้' };
                });
            } else if (toolTab === 'settings') {
                rows = (toolCatalog.settings || []).map(function (k) {
                    return { label: k, sub: 'setting',
                        q: 'อธิบายค่า setting ' + k + ' ใน /assistant/settings ว่าควรปรับอะไรได้บ้าง' };
                });
            } else {
                rows = (toolCatalog.memory || []).slice().reverse().map(function (m) {
                    return { label: (m.kind || 'usage') + ' · ' + String(m.at || '').slice(5, 16),
                        sub: m.text || '',
                        q: 'จากที่จำไว้เมื่อ ' + String(m.at || '').slice(0, 16) + ': ' + (m.text || '') };
                });
            }
            if (!rows.length) {
                list.innerHTML = '<div class="tnote">' +
                    (toolTab === 'memory' ? 'ยังไม่มีความจำ — พิมพ์ด้านล่างแล้วกด จำ'
                        : 'ไม่มีรายการในหมวดนี้ (backend อาจยังไม่ตอบ)') + '</div>';
                return;
            }
            list.innerHTML = rows.map(function (x, i) {
                return '<button type="button" class="titem" data-i="' + i + '"><b>' +
                    esc(x.label) + '</b><span>' + esc(x.sub) + '</span></button>';
            }).join('');
            list.onclick = function (e) {
                var b = e.target && e.target.closest ? e.target.closest('.titem') : null;
                if (!b) return;
                var row = rows[Number(b.getAttribute('data-i'))];
                if (row) bjFill(row.q);
            };
        }
        async function loadToolMemory() {
            try {
                var r = await fetch('/api/botphotal/memory', { credentials: 'same-origin' });
                var j = await r.json();
                toolCatalog = toolCatalog || {};
                toolCatalog.memory = (j && j.entries) || [];
                if (toolTab === 'memory') renderToolTab();
            } catch (e) { /* the rest of the toolbox still works without memory */ }
        }
        async function addToolMemory() {
            var inp = $('bjMemIn');
            var text = inp ? inp.value.trim() : '';
            if (!text) { status('พิมพ์สิ่งที่ให้จำก่อนจ้า'); return; }
            try {
                var r = await fetch('/api/botphotal/memory', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: text })
                });
                var j = await r.json();
                if (!j || !j.ok) throw new Error((j && j.error) || 'save failed');
                inp.value = '';
                status('จำไว้แล้วจ้า (' + j.count + ' รายการ)');
                await loadToolMemory();
            } catch (e) { status('บันทึกความจำไม่ได้: ' + e.message); }
        }
        async function clearToolMemory() {
            if (!window.confirm('ล้างความจำที่เรียนรู้ไว้ทั้งหมด?')) return;
            try {
                var r = await fetch('/api/botphotal/memory/reset', { method: 'POST', credentials: 'same-origin' });
                var j = await r.json();
                status('ล้างความจำแล้วจ้า (' + (j && j.count || 0) + ' รายการ)');
                await loadToolMemory();
            } catch (e) { status('ล้างไม่ได้: ' + e.message); }
        }
        $('bjToolBtn').addEventListener('click', function () {
            var p = $('bjToolPanel');
            var closed = p.classList.toggle('hide');
            this.classList.toggle('on', !closed);
            if (!closed) {
                if (!toolCatalog) loadToolCatalog().catch(function () {});
                loadToolMemory().catch(function () {});
            }
        });
        $('bjToolPanel').addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('.trow button') : null;
            if (!b) return;
            toolTab = b.getAttribute('data-t') || 'panels';
            var self = this;
            Array.prototype.forEach.call(self.querySelectorAll('.trow button'), function (x) {
                x.classList.toggle('on', x === b);
            });
            if (toolTab === 'memory') loadToolMemory().catch(function () {});
            else renderToolTab();
        });
        $('bjMemAdd').addEventListener('click', addToolMemory);
        $('bjMemClear').addEventListener('click', clearToolMemory);
        $('bjSessBtn').addEventListener('click', function () {
            var p = $('bjSessPanel');
            /* classList.toggle returns true when the class was ADDED, i.e. when the panel
               just closed. Naming it `open` while it holds "true = hidden" is how the
               list load got skipped and the panel looked broken. */
            var closed = p.classList.toggle('hide');
            if (!closed) loadSessionList().catch(function () {});
        });
        $('bjSessSave').addEventListener('click', function () {
            renameSession($('bjSessName').value);
        });
        $('bjSessName').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); renameSession(e.target.value); }
        });
        $('bjSessDel').addEventListener('click', deleteSession);
        $('bjSessOpen').addEventListener('click', function () {
            var sel = $('bjSessList');
            var id = sel && sel.value;
            if (!id) { status('ยังไม่มีห้องให้เปิดจ้า'); return; }
            var row = sessList.find(function (s) { return s.id === id; });
            var name = row ? String(row.title || '').replace(/^What\s*[·-]\s*/, '') : id;
            /* Switching sessions only points the header at another conversation. It does
               not merge histories, so say what it did rather than implying the two are
               now one thing. */
            status('เปิดห้อง "' + name + '" ไว้แล้วจ้า — พิมพ์ต่อได้เลย');
            var cur = $('bjSessList');
            if (cur) cur.value = id;
            loadMessages().catch(function () {});
        });
        $('bjShell').addEventListener('change', function () {
            shell = this.value === 'node' ? 'node' : 'ps';
            save(TKEY, shell);
            termPrint('shell: ' + (shell === 'node' ? 'Node' : 'PowerShell'), 'dim');
        });
        $('bjRun').addEventListener('click', termRun);
        $('bjTermReset').addEventListener('click', termReset);
        $('bjTermIn').addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); termRun(); }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && $('bjModal').classList.contains('open')) setOpen(false);
        });

        var wasOpen = false;
        try { wasOpen = localStorage.getItem(OKEY) === '1'; } catch (e) { wasOpen = false; }
        if (wasOpen) setOpen(true);
        autoOpenFromUrl();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
})();
