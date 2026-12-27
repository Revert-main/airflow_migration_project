/* whatisthis — the client.
 *
 * One page, one job: take a question, show the answer and let the user open the file
 * the answer came from. No framework, no build step, because the thing being installed
 * has to run from a folder copied off an ISO.
 *
 * Two behaviours worth knowing about:
 *  - The answer can take a minute on this hardware, so every turn shows what it is
 *    waiting for. "ค้นหาในดัชนี… / ให้โมเดลตอบ… / ไม่มีโมเดล ตอบจากดัชนี" — the user
 *    should never be left staring at a blank box wondering whether it broke.
 *  - Citations are the point. Clicking one fetches the real lines from the real file
 *    and shows them, so a wrong answer is checkable rather than merely improbable.
 */
(function () {
    'use strict';

    var API = '/api/page';
    var session = (function () {
        try {
            var k = 'wt.session';
            var v = localStorage.getItem(k);
            if (!v) { v = 's' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem(k, v); }
            return v;
        } catch (e) { return 's' + Date.now().toString(36); }
    })();

var state = {
        busy: false, health: null, lastFiles: {},
        /* The opencode model id the composer is set to. Mirrors the registry
           preference; kept here so the picker can show the current value without a
           round-trip, and so a failed save can roll back to what is really on disk. */
        chatModel: '',
        /* The model's own names -- the long name, the set, the aliases -- and the list
           they belong to. They are not ids, so they are kept apart from the id list. */
        modelNames: {},
        termModels: [], termDefault: '', termUsable: [],
    /* Attachments for this conversation only. The session id is generated here, in the
       page, and is not a login of any kind: it names a scratch directory on this machine
       that is deleted when the service restarts or after two idle hours, and it is
       refused if it contains anything but [A-Za-z0-9_-]. Generating it client-side means
       two tabs do not share attachments, which is the correct behaviour — a file dropped
       into one conversation should not silently answer questions in another. */
    attachSession: null,
    attached: []
};
    var $ = function (id) { return document.getElementById(id); };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }

    function stamp(ms) {
        if (ms == null) return '';
        return ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s';
    }

    /* A short-lived message in the corner, for things that happened but are not the
       conversation: a file that would not attach, an action that did not work. Putting
       these in the transcript would make them look like answers, and the transcript is
       the one place on the page the user reads as a record of what was said. */
    var toastTimer = null;
    function toast(msg) {
        var el = document.getElementById('toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'toast';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.classList.add('on');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.classList.remove('on'); }, 6000);
    }

    /* The model writes markdown-ish text. Rendering it with innerHTML would let a
       retrieved file inject markup into the page, so only a known-safe subset is
       translated: fenced code, inline code, bold, and citation markers. */
    function render(txt) {
        var blocks = [];
        var out = esc(txt);
        out = out.replace(/```([\s\S]*?)```/g, function (m, code) {
            blocks.push('<pre><code>' + code.replace(/^\n/, '').replace(/\n$/, '') + '</code></pre>');
            return '\u0000B' + (blocks.length - 1) + '\u0000';
        });
        out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>');
        out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
        out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
        out = out.replace(/\[(\d{1,2})\]/g, function (m, n) {
            return '<span class="cite" data-cite="' + n + '">[' + n + ']</span>';
        });
        out = out.replace(/\u0000B(\d+)\u0000/g, function (m, i) { return blocks[+i]; });
        return out;
    }

    function log() { var l = $('log'); return l; }
    function atBottom() {
        var l = log();
        return l.scrollHeight - l.scrollTop - l.clientHeight < 120;
    }
    function stick() { if (atBottom()) log().scrollTop = log().scrollHeight; }

    function turn(html) {
        var d = document.createElement('div');
        d.className = 'turn';
        d.innerHTML = html;
        log().appendChild(d);
        stick();
        return d;
    }

    /* Two layers, labelled apart: files open in the peek viewer, web hits open their
       URL in a new tab. A web citation rendered as a peek link opened the file viewer
       on a page title it could never find — the click promised one thing and did
       another. Anchors without data-path are not picked up by wireCitations, so the
       two behaviours cannot cross. */
    function citationsHtml(cites) {
        if (!cites || !cites.length) return '';
        var files = cites.filter(function (c) { return !c.web; });
        var webs = cites.filter(function (c) { return !!c.web; });
        var out = '';
        if (files.length) {
            out += '<div class="cites"><div class="t">อ้างอิงจากไฟล์จริง</div><ol>' +
                files.map(function (c) {
                    return '<li><a data-src="' + esc(c.source) + '" data-path="' + esc(c.path) +
                        '" data-from="' + c.from + '">' + esc(c.path) + '</a> ' +
                        '<span class="ly">บรรทัด ' + c.from + (c.to && c.to !== c.from ? '-' + c.to : '') +
                        ' · ' + esc(c.source) + '</span></li>';
                }).join('') + '</ol></div>';
        }
        if (webs.length) {
            out += '<div class="cites"><div class="t">อ้างอิงจากเว็บ</div><ol>' +
                webs.map(function (c) {
                    var label = esc(c.path || c.url || 'ลิงก์');
                    var meta = esc(String(c.source || '').replace(/^web:/, '')) +
                        (c.url ? ' · ' + esc(c.url) : '');
                    return c.url
                        ? '<li><a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + label + '</a> ' +
                          '<span class="ly">' + meta + '</span></li>'
                        : '<li>' + label + ' <span class="ly">' + meta + '</span></li>';
                }).join('') + '</ol></div>';
        }
        return out;
    }

    /* ---------------- music ---------------- */

    /* A player that reports its own failures.
     *
     * Two rounds of guessing produced two wrong answers, so the reasoning is written
     * down here rather than left implicit:
     *
     *   - oEmbed cannot be the check. It proves a video exists and is public; it says
     *     nothing about embedding, which is the only question this page has.
     *   - Reading the embed page's HTML cannot be the check either. YouTube fetches the
     *     player's state client-side now, so the server-rendered page carries no
     *     playability information at all.
     *   - The innertube player API cannot be the check, and this is the trap. Asked
     *     without a visitor token it answers UNPLAYABLE with the reason "Video
     *     unavailable" — the identical string the user is seeing. A server-side probe
     *     built on it would therefore "confirm" the failure it invented.
     *
     * What is left is the player's own error codes, which are the documented reasons and
     * can only be had from a player that is actually running. So the player is created
     * through the IFrame API rather than as a bare iframe: an <iframe> gives no error
     * event at all, so a blocked video looked exactly like a slow one. Now it does not,
     * and the message says which reason it was instead of leaving a black box.
     *
     * Measured on this box: 37 of 38 videos from live searches load without error, so a
     * blocked one is a minority and this path is the exception, not the rule. */
    var YT_ORIGIN = 'https://www.youtube-nocookie.com';
    var YT_FALLBACK = 'https://www.youtube.com';
    var ytApiReady = null;

    /* Why a video will not play here, in the words of a person, not of a spec. */
    var YT_ERRORS = {
        2: 'ลิงก์ผิดรูปแบบ (เลข id ไม่ถูกต้อง)',
        5: 'วิดีโอเสียหรือเล่นไม่ได้บนเครื่องนี้',
        100: 'วิดีโอถูกลบหรือเป็นวิดีโอส่วนตัว',
        101: 'เจ้าของวิดีโอปิดการฝังไว้ — เล่นในหน้านี้ไม่ได้ ให้กด ↗ เปิดใน YouTube',
        150: 'เจ้าของวิดีโอปิดการฝังไว้ — เล่นในหน้านี้ไม่ได้ ให้กด ↗ เปิดใน YouTube'
    };

    function loadYtApi() {
        if (ytApiReady) return ytApiReady;
        ytApiReady = new Promise(function (resolve, reject) {
            if (window.YT && window.YT.Player) return resolve();
            var prev = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = function () { if (prev) prev(); resolve(); };
            var s = document.createElement('script');
            s.src = 'https://www.youtube.com/iframe_api';
            s.onerror = function () { reject(new Error('โหลดตัวเล่น YouTube ไม่ได้')); };
            document.head.appendChild(s);
            setTimeout(function () { reject(new Error('โหลดตัวเล่น YouTube ไม่ทัน')); }, 20000);
        });
        /* A failed load must not poison the next attempt: otherwise one bad network moment
         * leaves the promise rejected for the rest of the session and every later click
         * fails with the same message however good the network becomes. */
        ytApiReady.catch(function () { ytApiReady = null; });
        return ytApiReady;
    }

    function mediaHtml(items) {
        if (!items || !items.length) return '';
        var rows = items.map(function (m, i) {
            var id = esc(m.videoId || m.id || '');
            return '<li class="trk" data-yt="' + id + '" data-url="' + esc(m.url) + '" tabindex="0" role="button" ' +
                'aria-label="เล่น ' + esc(m.title) + '">' +
                '<img class="trk-thumb" loading="lazy" src="' +
                esc(m.thumb || ('https://i.ytimg.com/vi/' + id + '/hqdefault.jpg')) + '" alt="">' +
                '<span class="trk-txt"><b>' + (i + 1) + '. ' + esc(m.title) + '</b>' +
                '<small>กดเพื่อเล่น</small></span>' +
                '<a class="trk-out" href="' + esc(m.url) + '" target="_blank" rel="noopener" ' +
                'title="เปิดใน YouTube">↗</a></li>';
        }).join('');
        return '<div class="media"><div class="t">เพลงที่เล่นได้ — กดที่เพลงเพื่อเล่น</div>' +
            '<ul>' + rows + '</ul>' +
            '<div class="player" data-slot></div></div>';
    }

    /* One player, replaced on every click. Five stacked iframes would be five videos
     * playing over each other, and a music request on a 4 GB box does not need that. */
    function wireMedia(root) {
        var list = root.querySelectorAll('.media .trk');
        if (!list.length) return;
        var slot = root.querySelector('.media .player');
        var current = null;

        function say(msg, cls) {
            if (!slot) return;
            var prev = slot.querySelector('.yt-fail');
            if (prev) prev.remove();
            if (!msg) return;
            var p = document.createElement('p');
            p.className = 'yt-fail ' + (cls || '');
            p.textContent = msg;
            slot.appendChild(p);
        }

        function play(btn) {
            var id = btn.getAttribute('data-yt');
            var url = btn.getAttribute('data-url') || '';
            if (!id || !slot) return;
            say('');
            if (current && current.destroy) { try { current.destroy(); } catch (e) { /* already gone */ } }
            slot.innerHTML = '';
            list.forEach(function (b) { b.classList.toggle('on', b === btn); });

            var host = document.createElement('div');
            slot.appendChild(host);

            /* The first attempt is nocookie, which does not write a viewing cookie. The
             * second is www.youtube.com, for the case where something on the machine
             * blocks the nocookie host specifically — an adblock list, a proxy — and the
             * symptom is a blank player with no error anyone can see. One retry, because a
             * second identical attempt tells us nothing new. */
            var attempts = [YT_ORIGIN, YT_FALLBACK];

            function attempt(n) {
                loadYtApi().then(function () {
                    current = new YT.Player(host, {
                        width: '100%',
                        height: '100%',
                        videoId: id,
                        playerVars: { autoplay: 1, rel: 0, modestbranding: 1 },
                        events: {
                            onReady: function () { say(''); },
                            onError: function (e) {
                                if (n + 1 < attempts.length) { return attempt(n + 1); }
                                current = null;
                                say((YT_ERRORS[e.data] || ('เล่นไม่ได้ (รหัส ' + e.data + ')')) +
                                    (url ? ' — เปิดใน YouTube' : ''), 'bad');
                            }
                        }
                    });
                }).catch(function (err) {
                    if (n + 1 < attempts.length) return attempt(n + 1);
                    say(err.message + ' — ถ้าเครื่องต่อเน็ตไม่ได้ เพลงจะเล่นไม่ได้ทั้งหน้านี้');
                });
            }
            attempt(0);
        }

        for (var i = 0; i < list.length; i++) {
            (function (btn) {
                btn.addEventListener('click', function (e) {
                    /* The ↗ opens YouTube itself; it must not also start the embed. */
                    if (e.target && e.target.closest && e.target.closest('.trk-out')) return;
                    play(btn);
                });
                btn.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(btn); }
                });
            })(list[i]);
        }
    }

    /* ---------------- health ---------------- */

    function paintHealth(h) {
        state.health = h;
        var s = h.index || {};
        $('c-index').textContent = 'index: ' + (s.documents || 0) + ' ส่วน / ' + (s.textMB || 0) + ' MB';
        $('c-index').className = 'chip good';

        /* The header reports the model that will answer, which is the opencode one from
           the registry — not whatever local server happens to be listening. The health
           payload still lists Ollama/LM Studio because the health screen is about what
           is running on the box, but nothing answers from them any more, so naming one
           here told the reader something false. */
        paintModelChip();
        $('c-time').textContent = 'indexed ' + new Date(s.builtAt || Date.now()).toLocaleString();
        $('c-time').className = 'chip';

        var byId = {};
        ((s.bySource) || []).forEach(function (x) { byId[x.id] = x; });
        $('layers').innerHTML = ((s.bySource) || []).map(function (x) {
            return '<button class="layer" data-src="' + esc(x.id) + '">' +
                '<span class="n">' + esc(x.label) + '</span>' +
                '<span class="c">' + x.chunks + ' ส่วน · ' + esc(x.root) + '</span></button>';
        }).join('') || '<div class="chip warn">ยังไม่มีดัชนีเลยค่ะ</div>';

        /* Same reasoning as the header chip: name the opencode model, not a local server
           that no longer answers anything. */
        var introModel = state.registry && state.registry.preference && state.registry.preference.effective;
        $('intro-src').textContent = introModel
            ? 'โมเดล: ' + introModel
            : 'โมเดล: อัตโนมัติ (opencode)';
        /* The first words on the page, and they are a promise about scope rather than a
           feature list: everything is answerable except the deep questions about
           Bot-Photal herself, for which there is no evidence anywhere. Every question is
           searched in the files here and online at the same time and the two are
           combined, which is what "รู้ทุกเรื่อง" rests on — the local index alone could
           not honestly say it. */
        $('intro').innerHTML =
            '<b>สวัสดีค่ะ หนู Bot-Photal</b>เองค่ะ ผู้ช่วยสาวประจำเครื่องนี้ ถามอะไรก็ได้ ยกเว้นเรื่องลึกๆ ของหนูเอง — เพราะหนูรู้ทุกเรื่อง ยกเว้นเรื่องตัวหนูค่ะ\n\n' +
            'ทุกคำถามหนูจะค้น<b>พร้อมกันทั้งในไฟล์ของเครื่องนี้และบนเว็บ</b> แล้วรวมเป็นคำตอบเดียว ' +
            'ในเครื่องนี้หนูคุ้ยไฟล์ไว้ <b>' + (s.documents || 0) + ' ส่วน</b> จาก <b>' +
            ((s.bySource || []).length) + ' ชั้น</b> ตอบพร้อมอ้างอิงชื่อไฟล์และบรรทัด ' +
            'เช่น ไฟล์อยู่ตรงไหน ค่าตั้งคืออะไร สคริปต์ทำงานยังไง DAG ตัวไหนทำอะไร\n' +
            'ส่วนเรื่องทั่วไปข้างนอก เว็บช่วยตอบและอ้างอิงเป็นลิงก์ให้ ' +
            'ถ้าไม่รู้จริงๆ หนูบอกตรงๆ ว่าไม่รู้ ไม่มั่วขึ้นมาเองค่ะ\n\n' +
            'ข้อยกเว้นเดียวคือ <b>เรื่องลึกๆ ของหนูเอง</b> — ใครสร้างหนู ใช้โมเดลอะไร ' +
            'และหนูเกิดมายังไง เรื่องพวกนี้ไม่มีเขียนไว้ที่ไหนให้หนูหยิบมาอ้างได้ พูดไปก็มั่ว หนูเลยขอไม่ตอบค่ะ' +
            (h.memory && h.memory.turns ? '\n\nหนูจำการคุยทั้งหมดไว้ <b>' + h.memory.turns + ' ครั้ง</b> ' +
                'เก็บแยกเป็นไฟล์รายวัน ทำให้ถามต่อจากเมื่อกี้ได้ แม้ปิดเครื่องไปแล้วเปิดใหม่' : '');

        paintMemory(h.memory);
        if (window.wtTabCounts) {
            window.wtTabCounts('layers', (s.bySource || []).length);
        }
    }

    /* Memory health, shown as facts rather than a vibe. The numbers that matter are
       whether anything is stored at all and when it was last written: an assistant that
       has quietly stopped remembering looks exactly like one that never did. */
    function paintMemory(m) {
        if (!m) {
            $('memory').innerHTML = '<div class="chip warn">ความจำ: ไม่ทราบ</div>';
            return;
        }
        var age = m.lastWriteAgeSec;
        var when = 'ยังไม่เคยคุย';
        if (age !== null && age !== undefined) {
            when = age < 90 ? 'คุยล่าสุดเมื่อ ' + age + ' วินาทีที่แล้ว'
                : age < 5400 ? 'คุยล่าสุดเมื่อ ' + Math.round(age / 60) + ' นาทีที่แล้ว'
                : 'คุยล่าสุดเมื่อ ' + Math.round(age / 3600) + ' ชั่วโมงที่แล้ว';
        }
        if (window.wtTabCounts) window.wtTabCounts('memory', m.turns);
        var cls = m.turns ? 'good' : 'warn';
        $('memory').innerHTML =
            '<div class="chip ' + cls + '">' + m.turns + ' ครั้ง · ' + m.days + ' วัน · ' + m.MB + ' MB</div>' +
            '<div class="mini">' + when +
            (m.hitRate !== null && m.hitRate !== undefined ? ' · ค้นเจอ ' + m.hitRate + '%' : '') +
            (m.oldest ? ' · เก่าสุด ' + m.oldest : '') + '</div>' +
            (m.lastError ? '<div class="chip bad">ผิดพลาด: ' + esc(m.lastError) + '</div>' : '') +
            '<button class="act" id="mem-prune">ล้างเก่ากว่า ' + m.retentionDays + ' วัน</button>';

        var prune = $('mem-prune');
        if (prune) prune.addEventListener('click', function () {
            prune.disabled = true;
            fetch(API + '/memory/prune', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                credentials: 'same-origin',
                body: '{}'
            }).then(function (r) { return r.json(); })
              .then(function () { prune.disabled = false; loadHealth(); })
              .catch(function (e) { console.error(e); prune.disabled = false; });
        });
    }

    /* The registry: everything the assistant knows about the machine, by id. Rendered as
       counts plus whatever is actually wrong, rather than as a list of 35 skill names
       nobody scrolls to. */
    /* The chip that names the model is painted from the registry, and the registry is a
       separate request from the health one. Painting the chip inside the health handler
       alone made it a race: health is the fast answer and registry the slow one, so on a
       cold page the header said "model: ไม่มี (ตอบจากดัชนี)" — a claim that the assistant
       has no model — while the assistant was answering with one, and nothing repainted it
       afterwards. Both handlers call this, so whichever answer lands last wins and the
       chip always matches the registry it was painted from. */
    function paintModelChip() {
        var pref = state.registry && state.registry.preference;
        var modelName = pref && pref.effective;
        if (modelName) {
            $('c-model').textContent = 'model: ' + modelName.slice(0, 46);
            $('c-model').className = 'chip good';
        } else {
            $('c-model').textContent = 'model: ไม่มี (ตอบจากดัชนี)';
            $('c-model').className = 'chip warn';
        }
    }

    function paintRegistry(reg) {
        paintModelChip();
        if (!reg || !reg.ok === false && !reg.counts) {
            $('registry').innerHTML = '<div class="chip warn">registry: ไม่ทราบ</div>';
            return;
        }
        var c = reg.counts || {};
        var rows = [
            ['source', c.sources + ' ชั้น' + (c.sourcesPresent !== c.sources ? ' (หาย ' + (c.sources - c.sourcesPresent) + ')' : '')],
            /* opencode models, not local LLM servers. The old count came from probing
               Ollama/LM Studio, so it read "2 ตัว" while the answers came from a
               completely different set. localModels is reported on its own line so a
               local backend that exists is still visible rather than silently dropped. */
            ['model (opencode)', c.models + ' ตัว'],
            ['model (local, ไม่ได้ใช้ตอบ)', c.localModels == null ? '-' : (c.localModels + ' ตัว')],
            ['skill', c.skills + ' ตัว'],
            ['action', c.actions + ' รายการ'],
            ['hub', c.hubCards + ' การ์ด']
        ];
        var html = rows.map(function (r) {
            return '<div class="mini"><b>' + r[0] + '</b> ' + r[1] + '</div>';
        }).join('');

        /* Model picker over the opencode list. "อัตโนมัติ" means: use whatever the
           opencode server would use, which is the same default the terminal tab gets,
           so the two tabs cannot answer with different models.
           The project's own names come first: the long name, the set and the aliases.
           They are not ids, so a picker with only the ids cannot offer them -- and a
           stored alias was invisible here, which made a working setting look unset. */
        var pref = (reg.preference && reg.preference.modelId) || '';
        var sets = reg.modelSets || {};
        var setAliases = {};
        for (var sn in sets) {
            if (!Object.prototype.hasOwnProperty.call(sets, sn)) continue;
            var al = sets[sn].aliases || {};
            for (var an in al) {
                if (Object.prototype.hasOwnProperty.call(al, an)) setAliases[an] = al[an];
            }
        }
        var g = modelNameGroups({ longs: reg.longNames || [], sets: Object.keys(sets), aliases: setAliases });
        html += '<select id="model-pref" class="mini">' +
            '<option value="">อัตโนมัติ (ตามที่ opencode เลือก)</option>' +
            nameGroup('ชื่อยาวของโปรเจกต์', g.longs, pref) +
            nameGroup('ชุดโมเดลของโปรเจกต์', g.sets, pref) +
            nameGroup('ชื่อเต็มของโปรเจกต์', g.aliases, pref) +
            (reg.models || []).map(function (m) {
                return nameOption(m.id, pref);
            }).join('') + '</select>';

        if (reg.preference) {
            if (reg.preference.stale) {
                html += '<div class="chip warn">โมเดลที่เคยเลือกไม่มีแล้ว: ' +
                    esc(reg.preference.modelId) + ' — ใช้ตัวแรกแทน</div>';
            }
            html += '<div class="mini"><b>ใช้งานจริง</b> ' +
                esc(reg.preference.effective || 'ยังไม่มีโมเดล') + '</div>';
        }

        if (reg.problems && reg.problems.length) {
            html += reg.problems.map(function (p) {
                return '<div class="chip bad">' + esc(p) + '</div>';
            }).join('');
        }

        /* The portal's front doors, as links. The registry only carries them; the page
           is what makes them clickable. External origins open in a new tab (the portal
           is port 80, this page is not), same-origin routes stay in this tab. */
        if (reg.hub && reg.hub.cards && reg.hub.cards.length) {
            html += '<div class="mini"><b>hub</b> เปิดที่ portal ได้เลยค่ะ</div>' +
                reg.hub.cards.map(function (c) {
                    var href = c.href || c.route || '#';
                    var ext = /^https?:\/\//.test(href);
                    return '<div class="mini">· <a href="' + esc(href) + '"' +
                        (ext ? ' target="_blank" rel="noopener"' : '') + '>' +
                        esc(c.label || c.id) + '</a>' +
                        (c.desc ? ' — ' + esc(c.desc) : '') + '</div>';
                }).join('');
        }

        var missing = (reg.sources || []).filter(function (s) { return !s.present; });
        if (missing.length) {
            html += missing.map(function (s) {
                return '<div class="chip bad">ไม่พบ ' + esc(s.id) + '</div>';
            }).join('');
        }

        if (window.wtTabCounts) {
            window.wtTabCounts('registry', c.sources + '/' + c.models + '/' + c.skills);
        }
        $('registry').innerHTML = html;

        /* The status card draws itself from its own fetch, and it must not be able to
           take the model picker down with it. That is not a hypothetical: the previous
           version of paintStatusFields read three variables ($smbStatus, $ubuntuStatus,
           $crossStatus) that were declared nowhere, threw a ReferenceError on its first
           line, and because this call sat BEFORE the change listener below, the picker
           silently stopped saving models — a dead settings block costing a working one.
           A guard makes the two failures independent. */
        try { paintStatusFields(); }
        catch (e) { console.error('status card failed', e); }

        var sel = $('model-pref');
        if (sel) sel.addEventListener('change', function () {
            var want = sel.value;
            var prev = state.chatModel;
            /* Disabled while saving so a second change cannot race the first and
               leave the panel showing one model while another is on disk. */
            sel.disabled = true;
            /* The composer's picker mirrors this setting, so it is updated here too.
               Otherwise the panel would say one model and the composer another, which
               is the drift this setting was supposed to end. */
            state.chatModel = want;
            fetch(API + '/registry/preference', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ modelId: want })
            }).then(function (r) { return r.json(); })
              .then(function (j) {
                  if (!j || !j.ok) { sel.value = pref; state.chatModel = prev; return; }
                  /* Re-read the registry rather than trusting the POST response. The
                     POST only says "written to disk"; it does not say which model will
                     actually answer, and that depends on the preference still being in
                     the opencode list. Reloading makes the "ใช้งานจริง" line and the
                     chat header agree with each other immediately, instead of the panel
                     showing the new choice while the header still showed the old one. */
                  return loadRegistry().then(function () {
                      loadHealth();
                      wtNoteModel(null);
                      /* The composer's picker shows the saved name, so it is repainted
                         from the registry that was just read -- the same source of truth
                         the panel is showing. */
                      paintChatModels(state.termModels || [], state.termDefault || '', state.termUsable || []);
                  });
              })
              .catch(function (e) { console.error(e); sel.value = pref; state.chatModel = prev; })
              .finally(function () { sel.disabled = false; });
        });
    }

    /* Which model the last answer came from, shown next to the composer so a
       substitution is visible instead of silent. brain.ask falls back to a local
       Ollama/LM Studio model when the chosen opencode model cannot answer, and that
       used to happen with nothing on screen saying so. */
    function wtNoteModel(m) {
        var el = $('wt-model-note');
        if (!el) return;
        if (!m) { el.textContent = ''; el.className = 'wt-model-note'; return; }
        var viaOc = m.viaOpencode;
        var asked = m.requested || m.preferredModel;
        var spoke = m.model;
        var changed = !!(asked && spoke && asked !== spoke) || !!m.fallback;
        el.className = 'wt-model-note' + ((viaOc && !changed) ? '' : ' warn');
        el.textContent = 'ตอบโดย: ' + (m.backend || '?') + ' / ' + (spoke || '?') +
            (changed ? '  (ขอ: ' + (asked || '?') + ')' :
             (viaOc ? '' : '  (โมเดลที่เลือกใช้ไม่ได้ — ตอบจากตัวสำรอง)'));
    }

    /* The status card: SMB, WSL, desktop, Docker, the Ubuntu/Mint services and the
       cross-platform line — each with the side picker (which machine this section is
       about) and the standard status list (all five values the schema allows), plus
       the scan that measures both machines for real.
 *
       Drawn after the model picker in paintRegistry and idempotent: paintRegistry
       runs again on every registry reload, so the card is replaced rather than
       appended, or a reload would stack six more copies of itself. */
    function paintStatusFields() {
        var old = $('wt-status-card');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        var host = $('registry');
        if (!host) return;

        var card = document.createElement('div');
        card.id = 'wt-status-card';
        card.style.marginTop = '10px';
        card.innerHTML =
            '<div class="mini"><b>สถานะระบบ — Windows และ Ubuntu/Mint</b></div>' +
            '<div class="mini" style="opacity:.85">แต่ละส่วนเลือกฝั่งได้เอง (ทั้งสองฝั่ง / วินโดวส์ / ' +
            'อูบูนตู / มินต์) และเลือกค่าสถานะได้ครบ 5 ค่า — ออนไลน์ · ออฟไลน์ · ข้อจำกัด · ' +
            'ข้อผิดพลาด · ไม่ทราบ</div>' +
            '<div id="wt-status-rows"><span class="chip warn">กำลังโหลดรายการสถานะ…</span></div>' +
            '<div class="mini"><button class="ghost" type="button" id="wt-status-scan">' +
            'สแกนทั้งสองเครื่อง (วัดจริง)</button> <span class="mini" id="wt-status-note"></span></div>' +
            '<div class="out" id="wt-status-out"></div>';
        host.appendChild(card);

        var btn = $('wt-status-scan');
        if (btn) btn.onclick = runStatusScan;
        loadStatusFields();
    }

    function statusOptions(list, current) {
        return (list || []).map(function (o) {
            return '<option value="' + esc(o) + '"' +
                (String(o) === String(current) ? ' selected' : '') + '>' + esc(o) + '</option>';
        }).join('');
    }

    function loadStatusFields() {
        return fetch(API + '/status', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                if (!j || !j.ok) throw new Error((j && j.error) || 'ไม่ได้รับคำตอบจาก /status');
                state.statusSections = j.sections || [];
                paintStatusRows(j);
                var note = $('wt-status-note');
                if (note && j.scannedAt) {
                    note.textContent = 'สแกนล่าสุด ' +
                        String(j.scannedAt).replace('T', ' ').slice(0, 19) + ' น.';
                }
                return j;
            })
            .catch(function (e) {
                var rows = $('wt-status-rows');
                if (rows) {
                    rows.innerHTML = '<span class="chip bad">เปิดรายการสถานะไม่ได้: ' +
                        esc(e.message) + '</span>';
                }
            });
    }

    function paintStatusRows(j) {
        var rows = $('wt-status-rows');
        if (!rows) return;
        var html = (j.sections || []).map(function (s) {
            var side;
            if (s.sideKey) {
                side = '<select class="mini" data-status-key="' + esc(s.sideKey) +
                    '" data-kind="side" title="' + esc(s.sideLabel || 'ฝั่งที่ใช้งาน') + '">' +
                    statusOptions(s.sideOptions, s.sideValue) + '</select> ';
            } else {
                /* The cross-platform row has no picker of its own: it is the summary
                   of every fact on every side, so saying "ทุกฝั่ง" here is the truth
                   rather than a disabled control. */
                side = '<span class="chip" title="สรุปทุกฝั่งที่วัดได้">ทุกฝั่ง</span> ';
            }
            return '<div class="mini" data-status-row="' + esc(s.id) + '">' +
                '<b>' + esc(s.label || s.statusKey) + '</b> ' + side +
                '<select class="mini" data-status-key="' + esc(s.statusKey) +
                '" data-kind="status">' + statusOptions(s.statusOptions, s.statusValue) + '</select>' +
                (s.locked ? ' <span class="chip warn">ล็อกโดย ' + esc(s.from || 'สภาพแวดล้อม') + '</span>' : '') +
                '</div>';
        }).join('');
        rows.innerHTML = html || '<span class="chip warn">ไม่มีรายการสถานะ</span>';

        var selects = rows.querySelectorAll('select[data-status-key]');
        Array.prototype.forEach.call(selects, function (sel) {
            sel.addEventListener('change', function () {
                saveStatusSetting(sel.getAttribute('data-status-key'), sel.value, sel);
            });
        });
    }

    /* One setting at a time, so a refused save cannot lose the other five. The value
       is sent as the key/value the schema knows, and the page re-reads the settings on
       failure rather than leaving a select showing a value the server did not take. */
    function saveStatusSetting(key, value, sel) {
        var note = $('wt-status-note');
        if (sel) sel.disabled = true;
        if (note) note.textContent = 'กำลังบันทึก…';
        return fetch(API + '/status/save', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ key: key, value: value })
        }).then(function (r) { return r.json(); })
          .then(function (j) {
              if (!j || !j.ok) throw new Error((j && j.error) || 'บันทึกไม่ได้');
              if (note) note.textContent = 'บันทึกแล้ว ' + new Date().toLocaleTimeString();
              if (j.notes && j.notes.length) console.warn('status save notes', j.notes);
          })
          .catch(function (e) {
              if (note) note.textContent = 'บันทึกไม่ได้: ' + e.message;
              if (sel) return loadStatusFields();
          })
          .then(function () { if (sel) sel.disabled = false; });
    }

    /* The scan: one request that measures Windows (PowerShell services, port 445,
       the desktop session, docker, wsl -l -v) and the Linux side (the ports WSL
       forwards, the Airflow API, docker inside the distro, the Mint VM's power
       state), then shows each section's answer with the per-side readings under it.
 *
       Applying the numbers is a second, separate click. The scan reports what it
       measured; the settings only change when the person says so — a scan that
       silently overwrote a hand-picked status would make the picker decorative. */
    function runStatusScan() {
        var btn = $('wt-status-scan');
        var note = $('wt-status-note');
        var out = $('wt-status-out');
        if (btn) btn.disabled = true;
        if (note) note.textContent = 'กำลังสแกนทั้งสองเครื่อง… (วัดจริง อาจใช้เวลา 15-40 วินาที)';
        if (out) out.innerHTML = '';
        return fetch(API + '/status/scan', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                if (!j || !j.ok) throw new Error((j && j.error) || 'สแกนไม่สำเร็จ');
                paintScanResult(j);
                if (note) {
                    note.textContent = 'สแกนเสร็จใน ' + stamp(j.ms) +
                        (j.cached ? ' (ใช้ผลเดิม)' : '') +
                        ((j.errors && j.errors.length) ? ' · วัดไม่ได้ ' + j.errors.length + ' จุด' : '');
                }
                return j;
            })
            .catch(function (e) {
                if (note) note.textContent = 'สแกนไม่สำเร็จ: ' + esc(e.message);
            })
            .then(function () { if (btn) btn.disabled = false; });
    }

    /* The chip class comes from the server's own option list, not from a copy of the
       Thai words here: a client that hard-codes the vocabulary offers values the
       schema can refuse, and colours them by a list that can drift. */
    function statusChip(status, options) {
        var list = (options && options.status) || [];
        var i = list.indexOf(status);
        var cls = i === 0 ? 'chip good' : (i === 1 || i === 3) ? 'chip bad' : 'chip warn';
        return '<span class="' + cls + '">' + esc(status) + '</span>';
    }

    function paintScanResult(j) {
        var out = $('wt-status-out');
        if (!out) return;
        out.innerHTML = (j.sections || []).map(function (s) {
            return '<div class="mini"><b>' + esc(s.label || s.id) + '</b> ' +
                statusChip(s.status, j.options) + ' ' + esc(s.detail || '') + '</div>';
        }).join('') +
            (j.sides ? scanSideLines(j) : '') +
            (j.errors && j.errors.length
                ? '<div class="mini"><span class="chip warn">จุดที่วัดไม่ได้ ' + j.errors.length + '</span></div>' +
                  j.errors.map(function (e) {
                      return '<div class="mini" style="opacity:.8">· ' + esc(e) + '</div>';
                  }).join('')
                : '');

        var apply = document.createElement('button');
        apply.className = 'ghost';
        apply.type = 'button';
        apply.id = 'wt-status-apply';
        apply.textContent = 'ใช้ค่าที่สแกนได้ทั้งหมด';
        apply.onclick = function () { applyScanResult(j, apply); };
        out.appendChild(apply);
    }

    /* The raw readings, per machine, so "both machines were checked" is visible rather
       than asserted: each section's own detail is the combined answer, and this is
       what each side actually said. */
    function scanSideLines(j) {
        var names = { windows: 'วินโดวส์', ubuntu: 'อูบูนตู', mint: 'มินต์' };
        var lines = [];
        ['windows', 'ubuntu', 'mint'].forEach(function (side) {
            var bag = j.sides[side] || {};
            var ids = Object.keys(bag);
            if (!ids.length) return;
            lines.push('<div class="mini"><b>ฝั่ง' + names[side] + '</b> ' +
                ids.map(function (id) {
                    return esc(id) + '=' + statusChip(bag[id].status, j.options) +
                        ' (' + esc(bag[id].detail || '') + ')';
                }).join(' · ') + '</div>');
        });
        return lines.join('');
    }

    function applyScanResult(j, btn) {
        var note = $('wt-status-note');
        var patch = {};
        (j.sections || []).forEach(function (s) {
            if (s.statusKey) patch[s.statusKey] = s.status;
        });
        if (btn) btn.disabled = true;
        if (note) note.textContent = 'กำลังบันทึกค่าที่สแกนได้…';
        return fetch(API + '/status/save', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ settings: patch })
        }).then(function (r) { return r.json(); })
          .then(function (x) {
              if (!x || !x.ok) throw new Error((x && x.error) || 'บันทึกไม่ได้');
              if (note) note.textContent = 'บันทึกค่าสแกนแล้ว ' + new Date().toLocaleTimeString();
              return loadStatusFields();
          })
          .catch(function (e) {
              if (note) note.textContent = 'บันทึกค่าสแกนไม่ได้: ' + esc(e.message);
          })
          .then(function () { if (btn) btn.disabled = false; });
    }

    function loadRegistry() {
        return fetch(API + '/registry', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j) { state.registry = j; paintRegistry(j); } return j; })
            .catch(function (e) { console.error('registry failed', e); });
    }

    function loadHealth() {
        return fetch(API + '/health', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.ok) paintHealth(j); return j; })
            .catch(function (e) {
                $('c-index').textContent = 'index: เรียกไม่ได้';
                $('c-index').className = 'chip bad';
                console.error('health failed', e);
            });
    }

    /* ---------------- ask ---------------- */

    function setBusy(on) {
        state.busy = on;
        $('go').disabled = on;
        $('q').disabled = on;
    }

    function ask(question) {
        if (state.busy || !question.trim()) return;
        setBusy(true);

        turn('<div class="q"><span>' + esc(question) + '</span></div>');

        var node = turn(
            '<div class="a">' +
            '<div class="meta"><span class="who">Bot-Photal</span>' +
            '<span class="chip" data-stage>กำลังค้นหาในดัชนี…</span></div>' +
            '<div class="body"><div class="thinking"><i></i><i></i><i></i> อ่านไฟล์ที่เกี่ยวข้อง</div></div>' +
            '<details class="activity" open><summary>กำลังทำอะไรอยู่…</summary><ul data-activity></ul></details>' +
            '</div>');
        var stage = node.querySelector('[data-stage]');
        var body = node.querySelector('.body');
        var activity = node.querySelector('[data-activity]');
        var logStep = function (msg) {
            if (!activity) return;
            var li = document.createElement('li');
            li.textContent = (new Date().toLocaleTimeString('th-TH')) + ' · ' + msg;
            activity.appendChild(li);
            activity.scrollTop = activity.scrollHeight;
        };

        var t0 = Date.now();
        var streaming = false;
        var staging = false;

        /* The stage label is the only progress signal there is, so it has to change when
           something actually happens rather than counting seconds. Retrieval answers in
           150ms; opencode then needs tens of seconds to start writing, and on this box it
           arrives as one block rather than word by word, so the label is what tells the
           wait apart from a hang. The old label quoted a 3.4 token/second rate, which was
           measured on a local model this path stopped using. */
        var tick = setInterval(function () {
            var s = ((Date.now() - t0) / 1000).toFixed(1);
            if (streaming) stage.textContent = 'กำลังเขียนคำตอบ… ' + s + ' วิ';
            else if (!staging) stage.textContent = 'หนูกำลังคุ้ยดัชนี… ' + s + ' วิ';
        }, 500);

        var paint = function (j) {
            var from = j.from;
            /* Each source of an answer is labelled, because the label is the honest
               part: "ตอบจากดัชนี" tells the user the model did not answer, and
               "จาก registry" tells them the answer came from a folder listing and a
               discovery probe rather than from a file. The registry label was missing,
               so those answers were shown as "จากดัชนี" and looked like file hits.

               `web` needed its own label for the same reason, and it was worse: the
               fallback caught it and called every online answer "ตอบจากดัชนี", which is
               the exact opposite of where it came from. Now that every question is also
               searched online, that fallback would have mislabelled most answers on the
               page — so the label says what was actually combined, in the order the
               evidence was weighed: the web, plus how many local files backed it. */
            var label = from === 'model' ? ('โมเดล: ' + (j.backend || '') + ' · ' + stamp(j.ms))
                : from === 'index' ? ('ตอบจากดัชนี (ไม่มีโมเดล) · ' + stamp(Date.now() - t0))
                    : from === 'meta' ? 'จากสถิติดัชนี'
                        : from === 'registry' ? 'จาก registry (รายการที่ระบบตรวจพบ)'
                                    : from === 'memory' ? 'จากความจำของบทสนทนา'
                                        : from === 'music' ? ('เพลงจาก YouTube' +
                                            (j.query ? ' · "' + j.query + '"' : '') + ' · ' + stamp(j.ms))
                                            : from === 'music-off' ? 'การเล่นเพลงปิดอยู่ (หน้าตั้งค่า /setup)'
                                                : from === 'web' ? ('ตอบจากเว็บ' +
                                                    (j.web && j.web.engines && j.web.engines.length
                                                        ? ' (' + j.web.engines.join(', ') + ')' : '') +
                                                    (j.localCount ? ' + ไฟล์ในเครื่อง ' + j.localCount + ' ส่วน' : '') +
                                                    (j.model ? ' · ' + j.model : '') + ' · ' + stamp(j.ms))
                                                    : 'จากดัชนี';

            /* A cut-off answer is not a finished one, and it must not look finished.
               The server sends partial:true when the model was stopped at its budget
               with text already on screen; showing that in the same green "โมเดล" chip
               as a complete answer is how a truncated reply gets acted on as if it were
               the whole thing. So the chip is amber, it says it was cut off, and the
               reason is in the tooltip. */
            if (j.partial) {
                label = 'ตอบไม่จบ (โมเดลถูกหยุดกลางคัน) · ' + stamp(j.ms || (Date.now() - t0));
                stage.textContent = label;
                stage.className = 'chip warn';
                stage.title = (j.reason || 'หยุดกลางคัน') +
                    (j.deadline ? ' — โมเดลช้ากว่าเวลาที่กำหนด ลองลดความยาวคำตอบในหน้าตั้งค่า' : '');
            } else {
                stage.textContent = label;
                stage.className = 'chip ' + (from === 'model' ? 'good' : (from === 'index' ? 'warn' : ''));
                /* A memory answer is weaker evidence than a file, and must not look equal. */
                if (from === 'memory' && j.note) stage.title = j.note;
                if (j.modelError) stage.title = 'โมเดลตอบไม่ได้: ' + j.modelError;
            }

            /* Where the answer came from is the one thing a citation cannot say, because
               a citation points at a chunk, not at the fact that the chunk was in a file
               you dropped into this conversation a minute ago. Two shapes: the attachment
               answered it, or the attachment was one of the sources. Both are worth
               stating — the first because it is surprising, the second because without
               it a reader assumes the machine index did all the work. */
            if (j.fromAttach) stage.textContent += ' · จากไฟล์ที่แนบ';

            body.innerHTML = render(j.answer) + mediaHtml(j.media) + citationsHtml(j.citations);
            wireMedia(node);
            if (j.fromAttach) {
                body.insertAdjacentHTML('beforeend',
                    '<div class="chip ' + (j.attachOnly ? 'good' : '') + '" style="margin-top:12px" ' +
                    'title="ไฟล์เหล่านี้อยู่ชั่วคราวในเครื่องนี้เท่านั้น ลบเมื่อบริการรีสตาร์ท หรือทิ้งไว้ 2 ชั่วโมง">' +
                    (j.attachOnly ? 'ตอบจากไฟล์ที่คุณแนบเท่านั้น'
                        : 'มีคำตอบส่วนหนึ่งจากไฟล์ที่คุณแนบ') + '</div>');
            }
            if (j.partial) {
                body.insertAdjacentHTML('beforeend',
                    '<div class="chip warn" style="margin-top:12px">ข้อความนี้ถูกหยุดกลางคัน ' +
                    esc(j.reason || '') + ' — อาจไม่ครบ ถ้าต้องการทั้งหมดลองลดความยาวคำตอบ ' +
                    'หรือเปิดการย้ายไปใช้การ์ดในโมเดล</div>');
            }
            wireCitations(node, j.citations);
        };

        /* `paint` replaces the whole body, so anything wired into it is thrown away with
         * the previous content. Media is wired inside paint for exactly that reason —
         * wiring it once here would leave the player dead after the first re-render. */

        var failed = function (msg) {
            clearInterval(tick);
            stage.textContent = 'ผิดพลาดค่ะ อุ๊บส์…';
            stage.className = 'chip bad';
            body.textContent = msg;
            setBusy(false);
        };

        /* Streaming, with a fallback to the single-shot route.
         *
         * The single-shot route works and is kept: it is what a non-browser client uses,
         * and if the stream cannot start for any reason the answer still arrives. The
         * difference is only whether the user watches the text arrive or stares at a
         * spinner for 45 seconds. */
        /* The two switches travel with the question, not with the page load, because
           both are per-conversation decisions. The web switch in particular is read here
           at the moment of asking: leaving it on the server from the wizard meant the
           composer had no say at all, and "the switch in the chat does nothing" is exactly
           what it looked like. */
        var payload = { question: question, useWeb: $('web-on').checked };
        if (state.attachSession && state.attached.length) payload.attach = state.attachSession;

        fetch(API + '/ask/stream', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
            body: JSON.stringify(payload)
        }).then(function (res) {
            if (!res.ok || !res.body || !res.headers.get('content-type') ||
                res.headers.get('content-type').indexOf('event-stream') === -1) {
                /* the server (or an old install) does not stream: take the normal path */
                return res.json().then(function (j) { clearInterval(tick); if (!j || !j.ok) failed((j && j.error) || 'ไม่ได้คำตอบ'); else { paint(j); setBusy(false); $('q').focus(); } });
            }

            var reader = res.body.getReader();
            var dec = new TextDecoder();
            var buf = '';
            /* Whether the answer has arrived, and separately whether it arrived as text.
             * These are not the same question and conflating them is what broke every
             * non-model answer: a registry, meta or music reply is delivered in a single
             * `done` frame and has no `delta` at all, so a flag set only by deltas read
             * "nothing arrived" the instant the stream closed — and the page replaced the
             * answer that was already on screen with "ไม่ได้คำตอบ". Every question the
             * model did not have to answer was therefore shown as a failure. */
            var seenText = false;
            var seenAnswer = false;

            var handle = function (ev, data) {
                if (ev === 'sources') {
                    /* Sub-second, and it turns the wait from a mystery into a fact. */
                    stage.textContent = 'เจอแล้ว! พบ ' + data.hits.length + ' ไฟล์ · กำลังอ่าน…';
                    stage.className = 'chip';
                    logStep('พบ ' + data.hits.length + ' ไฟล์ที่เกี่ยวข้อง' + (data.memory ? ' + ความจำ ' + data.memory + ' รายการ' : ''));
                } else if (ev === 'delta' && data.text) {
                    if (!seenText) logStep('โมเดลเริ่มเขียนคำตอบ');
                    seenText = true;
                    seenAnswer = true;
                    streaming = true;
                    staging = false;
                    body.innerHTML = render(data.text);
                    stage.textContent = 'กำลังเขียนคำตอบ…';
                } else if (ev === 'stage' && data.text) {
                    /* The server's own word on what is happening — which model, how long
                       it has been thinking. It is more honest than a local counter and it
                       is the difference between "slow" and "stuck". */
                    if (!seenText) { staging = true; stage.textContent = data.text; }
                    logStep(data.text);
                } else if (ev === 'done') {
                    seenAnswer = true;
                    clearInterval(tick);
                    logStep('เสร็จสิ้น — ' + (data && data.from ? data.from : 'done'));
                    /* Which model answered, shown under the composer. brain.ask falls back
                       to a local Ollama/LM Studio model when the chosen opencode model
                       cannot serve the question, and that substitution was invisible. */
                    wtNoteModel(data && data.backend ? data : null);
                    paint(data);
                    setBusy(false);
                    $('q').focus();
                } else if (ev === 'error') {
                    failed(data.error || 'ไม่ได้คำตอบ');
                }
            };

                    return (function pump() {
                        return reader.read().then(function (r) {
                            if (r.done) {
                                clearInterval(tick);
                                /* Only a stream that ended without an answer is a failure.
                                 * One that ended after `done` is a success, however few
                                 * tokens of it streamed. */
                                if (!seenAnswer) failed('ไม่ได้คำตอบ');
                                return;
                            }
                            buf += dec.decode(r.value, { stream: true });
                            var i;
                            while ((i = buf.indexOf('\n\n')) >= 0) {
                                var raw = buf.slice(0, i);
                                buf = buf.slice(i + 2);
                                var ev = (raw.match(/^event: (.+)$/m) || [])[1];
                                var dt = (raw.match(/^data: (.+)$/m) || [])[1];
                                if (!ev || !dt) continue;
                                /* A bad JSON frame may be skipped, but an exception thrown
                                 * by the handler may not: `done` runs paint(), and a throw
                                 * inside it used to be swallowed here, so the page sat on
                                 * "reading files" for ever while the answer had already
                                 * arrived. A failure that shows nothing is indistinguishable
                                 * from a failure with no cause, which is the one thing this
                                 * handler cannot be. */
                                var data = null;
                                try { data = JSON.parse(dt); }
                                catch (e) { console.warn('[whatisthis] bad ' + ev + ' frame', e); continue; }
                                try { handle(ev, data); }
                                catch (e) {
                                    console.error('[whatisthis] ' + ev + ' handler threw', e);
                                    failed('แสดงคำตอบไม่สำเร็จ: ' + (e && e.message ? e.message : e));
                                    return;
                                }
                            }
                            return pump();
                        });
                    })();
        }).catch(function (e) {
            clearInterval(tick);
            failed('เรียกเซิร์ฟเวอร์ไม่สำเร็จ: ' + e.message);
        });
    }

    /* ---------------- peek at the real file ---------------- */

    function wireCitations(node, cites) {
        (node.querySelectorAll('.cites a[data-path]') || []).forEach(function (a) {
            a.addEventListener('click', function (ev) {
                ev.preventDefault();
                peek(a.getAttribute('data-src'), a.getAttribute('data-path'), +a.getAttribute('data-from'));
            });
        });
        (node.querySelectorAll('.cite[data-cite]') || []).forEach(function (s) {
            s.addEventListener('click', function () {
                var n = +s.getAttribute('data-cite');
                var c = (cites || [])[n - 1];
                if (c) peek(c.source, c.path, c.from);
            });
        });
    }

    /* There is no "read any file" endpoint on purpose — the assistant shows only what
       it actually indexed, which is the same set it claims to know. */
    function peek(source, path, from) {
        var key = source + '|' + path;
        $('peek-path').textContent = path + '  (บรรทัด ' + from + ')';
        $('peek-body').textContent = 'กำลังอ่าน…';
        $('peek').classList.add('on');
        if (state.lastFiles[key]) return paintPeek(state.lastFiles[key].text, state.lastFiles[key].from, from);
        var q = '?path=' + encodeURIComponent(path) + '&line=' + encodeURIComponent(from);
        fetch(API + '/search' + q, { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                var hit = ((j.hits || [])[0]) || null;
                var rec = hit
                    ? { text: hit.text, from: hit.from }
                    : { text: '(ไม่พบส่วนนี้ในดัชนี)', from: 1 };
                state.lastFiles[key] = rec;
                paintPeek(rec.text, rec.from, from);
            })
            .catch(function (e) { $('peek-body').textContent = 'อ่านไม่ได้: ' + e.message; });
    }

    /* `from` in a citation is a line number in the ORIGINAL file, while the excerpt is
       one chunk that starts at `chunkFrom`. Slicing by the absolute number returns
       nothing at all — which is exactly what it did, so the panel opened empty. */
    function paintPeek(text, chunkFrom, wantFrom) {
        var lines = String(text).split('\n');
        var base = Number(chunkFrom) || 1;
        var want = Number(wantFrom) || base;
        var start = Math.max(0, Math.min(want - base - 2, Math.max(0, lines.length - 12)));
        $('peek-body').textContent = lines.slice(start, start + 60).map(function (l, i) {
            var no = base + start + i;
            return (no === want ? '▶ ' : '  ') + no + '  ' + l;
        }).join('\n');
    }

    /* ---------------- samples ---------------- */

    var SAMPLES = [
        'worker_concurrency อยู่ไฟล์ไหน และตั้งเท่าไหร่',
        'gs deploy ต้องแก้อะไรบ้าง',
        'mode chat ใช้ port อะไร',
        'DAG ตัวไหนทำอะไรบ้าง',
        'หน้าเว็บอยู่ตรงไหนบ้าง',
        'คุณคือใคร',
        'คุณรู้อะไรบ้าง'
    ];

    /* ---------------- wiring ---------------- */

    $('form').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = $('q').value;
        if (!v.trim()) return;
        $('q').value = '';
        $('q').style.height = 'auto';
        ask(v);
    });

    $('q').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('form').dispatchEvent(new Event('submit')); }
    });
    $('q').addEventListener('input', function () {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 180) + 'px';
    });

    $('hints').innerHTML = SAMPLES.slice(0, 3).map(function (s) {
        return '<span class="hint">' + esc(s) + '</span>';
    }).join('');
    $('hints').querySelectorAll('.hint').forEach(function (h) {
        h.addEventListener('click', function () { ask(h.textContent); });
    });

    $('samples').innerHTML = SAMPLES.map(function (s) {
        return '<button class="layer"><span class="n">' + esc(s) + '</span></button>';
    }).join('');
    $('samples').querySelectorAll('.layer').forEach(function (b) {
        b.addEventListener('click', function () { ask(b.querySelector('.n').textContent); });
    });

    /* ---------------- mode terminal ---------------- */

    /* The model list comes from the machine, not from this file: a model installed
       tomorrow appears without a code change. The preselected model is the one the
       server names, because a name written here is a name that goes stale: this
       file asked for space-bunny-free for months after it was retired from the
       catalogue, and the picker then silently showed something else instead. */
    /* The project's own names for its models: the long name, the set, and the
       project-scoped aliases. They arrive with the model list and are kept here,
       because they are not model ids -- the page cannot invent them either, since a
       name the server does not resolve answers with "no such model". */
    function modelNameGroups(names) {
        names = names || {};
        var aliases = [];
        var map = names.aliases || {};
        for (var k in map) {
            if (Object.prototype.hasOwnProperty.call(map, k) && aliases.indexOf(k) === -1) aliases.push(k);
        }
        var sets = (names.sets || []).map(function (s) {
            return (s && s.name) ? s.name : s;
        });
        return { longs: names.longs || [], sets: sets, aliases: aliases };
    }

    /* One option row per name, with the selected one marked. Shared by the three
       pickers so they cannot disagree about what a name looks like. */
    function nameOption(v, want, label) {
        return '<option value="' + esc(v) + '"' + (v === want ? ' selected' : '') + '>' +
            esc(label || v) + '</option>';
    }
    function nameGroup(label, items, want, labeller) {
        if (!items.length) return '';
        return '<optgroup label="' + esc(label) + '">' +
            items.map(function (i) { return nameOption(i, want, labeller ? labeller(i) : i); }).join('') +
            '</optgroup>';
    }

    function loadTermModels() {
        var sel = $('term-model');
        var chat = $('chat-model');
        return fetch(API + '/opencode/models', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                var models = (j && j.models) || [];
                var usable = (j && j.usable) || [];
                var want = (j && j.default) || usable[0] || '';
                /* The project's names travel with the ids, because the long name -- the
                   one that survives a change of default -- is not an id and a picker that
                   only knows the ids cannot offer it. */
                state.modelNames = {
                    longs: (j && j.longNames) || [],
                    sets: (j && j.sets) || [],
                    aliases: (j && j.aliases) || {}
                };
                /* Kept so the picker can be repainted from the registry without asking
                   the model list again. */
                state.termModels = models;
                state.termDefault = want;
                state.termUsable = usable;
                state.termContextFloor = (j && j.contextFloor) || 0;
                state.termDroppedByContext = (j && j.droppedByContext) || [];
                var g = modelNameGroups(state.modelNames);
                if (sel) sel.innerHTML = (models.length || g.longs.length || g.aliases.length)
                    ? nameGroup('ชื่อยาวของโปรเจกต์', g.longs, want) +
                      nameGroup('ชุดโมเดลของโปรเจกต์', g.sets, want) +
                      nameGroup('ชื่อเต็มของโปรเจกต์', g.aliases, want) +
                      models.map(function (m) { return nameOption(m, want); }).join('')
                    : '<option value="">ไม่มีโมเดลเลยค่ะ</option>';
                paintChatModels(models, want, usable);
                if (window.wtTabCounts) {
                    window.wtTabCounts('terminal', models.length ? models.length + ' โมเดล' : '—');
                }
                return j;
            })
            .catch(function (e) {
                if (sel) sel.innerHTML = '<option value="">โหลดรายชื่อไม่ได้ค่ะ</option>';
                paintChatModels([], '');
                console.error('terminal models failed', e);
            });
    }

    /* The composer's model picker. Same source as the terminal tab's list, but it
       writes the registry preference rather than a local variable, so the chat, the
       terminal tab and the registry panel are always looking at one setting instead of
       three that can drift apart.
       Models that can actually answer are listed before the rest. Which ones those are
       is the server's answer, not a guess from the name: the old guess put every
       `opencode/*` model in the "works now" group, and the ones among them that need
       an API key this machine does not have answered with an error instead. */
    function paintChatModels(models, current, usable) {
        var sel = $('chat-model');
        if (!sel) return;
        if (!sel.dataset.wired) {
            sel.dataset.wired = '1';
            sel.addEventListener('change', function () {
                var want = sel.value;
                sel.disabled = true;
                setChatModel(want).finally(function () { sel.disabled = false; });
            });
        }
        var g = modelNameGroups(state.modelNames);
        if (!models.length && !g.longs.length && !g.sets.length && !g.aliases.length) {
            sel.innerHTML = '<option value="">ไม่มีโมเดลค่ะ</option>';
            sel.disabled = true;
            return;
        }
        sel.disabled = false;
        var free = [], keyed = [], small = [];
        var dropped = state.termDroppedByContext || [];
        models.forEach(function (m) {
            /* Three buckets, not two, and each one is actually filled. A conditional
               expression used as a statement evaluates and discards — the old line never
               pushed, so ใช้ได้เลย and ต้องใช้คีย์ API were always empty and only the project
               names ever showed. A model the context floor dropped is neither usable (its
               window is too small for whole-file reading) nor keyed (it needs no API key);
               it gets its own group so the reader sees the real reason it was not offered. */
            var bucket;
            if (usable && usable.length) {
                if (usable.indexOf(m) !== -1) bucket = free;
                else if (dropped.indexOf(m) !== -1) bucket = small;
                else bucket = keyed;
            } else {
                bucket = (/-free$/.test(m) || /^opencode\//.test(m)) ? free : keyed;
            }
            bucket.push(m);
        });
        /* The saved preference wins over the server's default. The default is the set's
           default -- the model the project uses now -- while the saved preference is the
           name the person actually chose, which may be an alias or the long name, and
           either way it is the thing that is on disk. */
        var want = state.chatModel || current || (free[0] || '');
        var floorNote = state.termContextFloor ? ' (>=' + state.termContextFloor + 'tok)' : '';
        sel.innerHTML = '<option value=""' + (want ? '' : ' selected') + '>อัตโนมัติ</option>' +
            nameGroup('ชื่อยาวของโปรเจกต์ (' + g.longs.length + ')', g.longs, want) +
            nameGroup('ชุดโมเดลของโปรเจกต์ (' + g.sets.length + ')', g.sets, want) +
            nameGroup('ชื่อเต็มของโปรเจกต์ (' + g.aliases.length + ')', g.aliases, want) +
            nameGroup('ใช้ได้เลย (' + free.length + ')', free, want) +
            nameGroup('context น้อยเกินไป' + floorNote + ' (' + small.length + ')', small, want) +
            nameGroup('ต้องใช้คีย์ API (' + keyed.length + ')', keyed, want);
    }

    /* Saving from the composer writes the same registry preference the registry tab
       writes, so there is one setting and one source of truth. The registry is reloaded
       afterwards so the panel and the header update too. */
    function setChatModel(id) {
        var prev = state.chatModel;
        state.chatModel = id || '';
        var sel = $('chat-model');
        var rollback = function () {
            /* A rejected save must not leave the picker showing a model that is not on
               disk — the next question would then be answered by something the person
               did not actually choose. */
            state.chatModel = prev;
            if (sel) sel.value = prev || '';
        };
        return fetch(API + '/registry/preference', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ modelId: state.chatModel })
        }).then(function (r) { return r.json(); })
          .then(function (j) {
              if (!j || !j.ok) { rollback(); return null; }
              return loadRegistry().then(function () { loadHealth(); return j; });
          })
          .catch(function (e) { console.error('model save failed', e); rollback(); return null; });
    }

    /* The terminal panel used to be a console: one prompt, one <pre>, and the whole
       conversation thrown away on the next run. It is a chat now — same turn structure
       as the portal's own conversation — because an agent run is a conversation, not a
       command. The transport is unchanged: one opencode run per message, no shell. */

    function termTurn(who, cls) {
        var t = document.createElement('div');
        t.className = 'term-turn ' + cls;
        var meta = document.createElement('div');
        meta.className = 'meta';
        var w = document.createElement('span');
        w.className = 'who';
        w.textContent = who;
        meta.appendChild(w);
        var body = document.createElement('div');
        body.className = 'body';
        t.appendChild(meta); t.appendChild(body);
        $('term-log').appendChild(t);
        $('term-log').scrollTop = $('term-log').scrollHeight;
        return { meta: meta, body: body, root: t };
    }
    function termChip(turn, text) {
        var c = document.createElement('span');
        c.className = 'chip';
        c.textContent = text;
        turn.meta.appendChild(c);
    }

    /* Choice A: render the `debug` object runOpencode returns when the checkbox
       was on (argv, exit code, stderr, non-JSON stdout lines). Absent → no-op. */
    function termShowDebug(turn, j) {
        var d = j && j.debug;
        if (!d) return;
        var lines = [];
        if (d.argv) lines.push('$ ' + d.argv.join(' '));
        if (d.exitCode !== undefined && d.exitCode !== null) lines.push('exit=' + d.exitCode + (d.signal ? ' signal=' + d.signal : ''));
        if (d.outBytes !== undefined) lines.push('stdoutBytes=' + d.outBytes);
        if (d.stderr) lines.push('--- stderr ---\n' + d.stderr);
        if (d.rawLines && d.rawLines.length) lines.push('--- non-json stdout ---\n' + d.rawLines.join('\n'));
        if (!lines.length) return;
        var pre = document.createElement('pre');
        pre.className = 'dbg';
        pre.textContent = lines.join('\n');
        turn.body.appendChild(pre);
        $('term-log').scrollTop = $('term-log').scrollHeight;
    }

    function termAsk() {
        var q = ($('term-q').value || '').trim();
        if (!q) return;
        var btn = $('term-go');
        if (btn.disabled) return;          /* one run at a time, as before */

        var you = termTurn('คุณ', 'you');
        you.body.textContent = q;
        $('term-q').value = '';

        var bot = termTurn('opencode', 'bot');
        bot.body.className = 'body waiting';
        $('term-note').textContent = '';

        btn.disabled = true;
        var t0 = Date.now();
        /* An agent run takes minutes. The elapsed time goes on the turn itself, so a
           long run reads as working and the number is where you look for it. */
        var tick = setInterval(function () {
            termChip(bot, Math.round((Date.now() - t0) / 1000) + ' วินาที…');
        }, 1000);

        fetch(API + '/opencode/run', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                prompt: q,
                model: ($('term-model') || {}).value || '',
                /* Choice A (owner-authorized 2026-12-21): debug checkbox → CLI
                   --log-level debug --print-logs + a `debug` object on the reply. */
                debug: !!($('term-debug') || {}).checked
            })
        }).then(function (res) {
            return res.json().then(function (j) { return { status: res.status, j: j }; });
        }).then(function (x) {
            clearInterval(tick);
            btn.disabled = false;
            bot.body.className = 'body';
            var j = x.j || {};
            if (!j.ok && !j.partial) {
                bot.body.className = 'body err';
                bot.body.textContent = j.error || ('รันไม่สำเร็จ (' + x.status + ')');
                termShowDebug(bot, j);
                return;
            }
            var pre = document.createElement('pre');
            pre.textContent = j.output || j.partial || '(opencode ไม่ได้พิมพ์อะไร)';
            bot.body.appendChild(pre);
            if (j.usage && j.usage.tokens) termChip(bot, j.usage.tokens + ' tokens');
            if (j.usage && j.usage.cost) termChip(bot, '$' + j.usage.cost);
            if (j.sessionId) termChip(bot, 'session ' + j.sessionId.slice(-8));
            termChip(bot, (((j.ms || (Date.now() - t0)) / 1000).toFixed(0)) + ' วินาที');
            if (j.truncated) {
                $('term-note').textContent = 'ผลลัพธ์ยาวเกินขีดจำกัด อาจถูกตัดท้าย ๆ';
            }
            termShowDebug(bot, j);
        }).catch(function (e) {
            clearInterval(tick);
            btn.disabled = false;
            bot.body.className = 'body err';
            bot.body.textContent = 'เรียกไม่สำเร็จ: ' + e.message;
        });
    }

    $('term-form').addEventListener('submit', function (e) { e.preventDefault(); termAsk(); });
    /* Enter sends, shift+enter breaks the line — the same convention as the main
       composer, so the muscle memory carries over. */
    $('term-q').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); termAsk(); }
    });
    $('term-clear').addEventListener('click', function () {
        $('term-log').innerHTML = '';
        $('term-note').textContent = '';
        $('term-q').focus();
    });

    $('layers').addEventListener('click', function (e) {
        var b = e.target.closest('.layer');
        if (!b) return;
        $('layers').querySelectorAll('.layer').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        ask('อะไรอยู่ในชั้น ' + b.querySelector('.n').textContent);
    });

    /* ---------------------------------------------------------------- attachments */

    function newSession () {
        var bytes = new Uint8Array(12);
        (window.crypto || window.msCrypto).getRandomValues(bytes);
        return Array.prototype.map.call(bytes, function (b) {
            return ('0' + b.toString(16)).slice(-2);
        }).join('');
    }

    function humanSize (n) {
        if (n < 1024) return n + ' B';
        if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
        return (n / 1048576).toFixed(1) + ' MB';
    }

    function paintAttached () {
        var box = $('attached');
        if (!state.attached.length) { box.hidden = true; box.innerHTML = ''; return; }
        box.hidden = false;
        var total = state.attached.reduce(function (a, f) { return a + f.bytes; }, 0);
        var shown = state.attached.slice(0, 6);
        box.innerHTML =
            shown.map(function (f, i) {
                return '<span class="att" title="' + esc(f.rel) + '">' +
                    '<b>' + esc(f.rel.length > 34 ? '…' + f.rel.slice(-33) : f.rel) + '</b>' +
                    '<span class="att-sum">' + humanSize(f.bytes) + '</span>' +
                    '<button class="x" data-off="' + esc(f.rel) + '" title="เอาออก">×</button>' +
                    '</span>';
            }).join('') +
            (state.attached.length > shown.length
                ? '<span class="att-sum">+ ' + (state.attached.length - shown.length) + ' ไฟล์</span>' : '') +
            '<span class="att-sum">รวม ' + humanSize(total) + '</span>' +
            '<button class="att-ttl" id="att-clear">เอาออกทั้งหมด</button>';
    }

    $('attached').addEventListener('click', function (e) {
        var off = e.target.getAttribute && e.target.getAttribute('data-off');
        if (off) {
            state.attached = state.attached.filter(function (f) { return f.rel !== off; });
            paintAttached();
            return;
        }
        if (e.target.id === 'att-clear') {
            if (!state.attachSession) { state.attached = []; paintAttached(); return; }
            fetch(API + '/attach/clear', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ session: state.attachSession })
            }).catch(function () { /* it expires on its own */ });
            state.attached = [];
            state.attachSession = null;
            paintAttached();
        }
    });

    function attachFiles (fileList, label) {
        var files = Array.prototype.slice.call(fileList || []);
        if (!files.length) return;
        if (!state.attachSession) state.attachSession = newSession();

        /* Sent one at a time, in order, and awaited. A folder dropped in can be a few
           hundred files; one request with all of them base64-encoded is a body the server
           refuses, and the refusal arrives after the user has already waited. Sending
           them separately means a partial failure still attaches the rest, and the chip
           row fills in progressively so the wait is visible rather than silent. */
        var btn = $('btn-file');
        btn.setAttribute('aria-busy', 'true');
        var queue = files.slice();
        var refused = [];

        function next () {
            if (!queue.length) {
                btn.removeAttribute('aria-busy');
                paintAttached();
                if (refused.length) {
                    var names = refused.slice(0, 3).map(function (r) {
                        return r.name + ' (' + r.reason + ')';
                    }).join(', ');
                    toast('อุ๊บส์ แนบไม่ได้ ' + refused.length + ' ไฟล์: ' + names +
                        (refused.length > 3 ? ' …' : ''));
                }
                return;
            }
            var f = queue.shift();
            var rel = f.webkitRelativePath || f.name;
            var reader = new FileReader();
            reader.onerror = function () { refused.push({ name: rel, reason: 'อ่านไม่ได้' }); next(); };
            reader.onload = function () {
                var b64 = String(reader.result || '').split(',')[1] || '';
                fetch(API + '/attach', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ session: state.attachSession, files: [{ name: f.name, rel: rel, base64: b64 }] })
                }).then(function (r) { return r.json(); }).then(function (j) {
                    if (!j || !j.ok) { refused.push({ name: rel, reason: (j && j.error) || 'เซิร์ฟเวอร์ปฏิเสธ' }); }
                    else {
                        (j.refused || []).forEach(function (x) { refused.push(x); });
                        state.attached = j.files || state.attached;
                        paintAttached();
                    }
                    next();
                }).catch(function () { refused.push({ name: rel, reason: 'ส่งไม่ถึง' }); next(); });
            };
            reader.readAsDataURL(f);
        }
        if (label) $('q').placeholder = 'ถามเกี่ยวกับไฟล์ที่แนบได้เลย หรือถามอย่างอื่นก็ได้ค่ะ';
        next();
    }

    $('btn-file').addEventListener('click', function () { $('file-in').click(); });
    $('btn-folder').addEventListener('click', function () { $('folder-in').click(); });
    $('file-in').addEventListener('change', function () { attachFiles(this.files); this.value = ''; });
    $('folder-in').addEventListener('change', function () { attachFiles(this.files); this.value = ''; });

    /* Drag and drop onto the whole conversation area. The composer buttons do the same
       thing for people who will not discover a drop target, and this is here for the
       people who will not find the buttons. */
    ['dragenter', 'dragover'].forEach(function (ev) {
        document.addEventListener(ev, function (e) {
            if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') === -1) return;
            e.preventDefault();
            $('wrap').classList.add('dropping');
        });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
        document.addEventListener(ev, function (e) {
            if (ev === 'drop' && e.dataTransfer) {
                e.preventDefault();
                if (e.dataTransfer.files && e.dataTransfer.files.length) attachFiles(e.dataTransfer.files);
            }
            $('wrap').classList.remove('dropping');
        });
    });

    $('btn-reindex').addEventListener('click', function () {
        var b = this;
        b.disabled = true; b.textContent = 'กำลังอ่าน…';
        fetch(API + '/reindex', { method: 'POST', credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function () { b.disabled = false; b.textContent = 'reindex'; return loadHealth(); })
            .catch(function () { b.disabled = false; b.textContent = 'reindex'; });
    });

    /* The conversation view is cleared. The memory is not: `/reset` deliberately does
       not delete the store, because a button labelled "reset" wiping months of history
       is a surprise nobody forgives. Removing a day is an explicit act on
       /api/page/memory/forget. */
    /* ---------------- the sliding panel ---------------- */

    /* The panel is a drawer with one panel visible at a time.
     *
     * The state is kept in localStorage rather than in memory because the drawer and the
     * tab are the two things a person sets once and then never thinks about again. The
     * previous behaviour — a fixed 270px column with four lists stacked — meant every
     * list was a scroll and the numbers nobody needed were always in the way of the
     * conversation. */
    var railKey = 'wt.rail';
    var tabKey = 'wt.tab';

    function setTab(name) {
        var tabs = document.querySelectorAll('#rail-tabs button');
        for (var i = 0; i < tabs.length; i++) {
            var on = tabs[i].getAttribute('data-tab') === name;
            tabs[i].className = on ? 'on' : '';
            tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
        }
        var panels = document.querySelectorAll('#rail-panels > section');
        for (var j = 0; j < panels.length; j++) {
            panels[j].className = panels[j].getAttribute('data-panel') === name ? 'on' : '';
        }
        try { localStorage.setItem(tabKey, name); } catch (e) { /* private mode */ }
    }

    function setRail(open) {
        var wrap = $('wrap') || document.querySelector('#wrap');
        var grip = $('grip');
        if (!wrap) return;
        if (open) wrap.classList.add('rail-open');
        else wrap.classList.remove('rail-open');
        if (grip) grip.setAttribute('aria-expanded', open ? 'true' : 'false');
        try { localStorage.setItem(railKey, open ? '1' : '0'); } catch (e) { /* private mode */ }
    }

    (function wirePanel() {
        var wrap = $('wrap') || document.querySelector('#wrap');
        if (!wrap) return;

        var open = true, tab = 'layers';
        try { open = localStorage.getItem(railKey) !== '0'; } catch (e) { /* default open */ }
        try { tab = localStorage.getItem(tabKey) || 'layers'; } catch (e) { /* default */ }
        setRail(open);
        setTab(tab);

        (function () {
            var grip = $('grip');
            if (!grip) return;
            grip.addEventListener('click', function () {
                setRail(!(wrap.className.indexOf('rail-open') !== -1));
            });
        })();

        var tabs = document.querySelectorAll('#rail-tabs button');
        for (var i = 0; i < tabs.length; i++) {
            (function (b) {
                b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); });
            })(tabs[i]);
        }

        /* Escape closes it, because a drawer that covers the conversation and cannot be
           dismissed with the keyboard is a trap. */
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && wrap.className.indexOf('rail-open') !== -1) {
                var peek = $('peek');
                if (peek && peek.className.indexOf('on') !== -1) return;
                setRail(false);
            }
        });

        /* Counts on the tabs, so the panel says what is in it before you open it. */
        var setCount = function (name, n) {
            var el = document.querySelector('[data-count="' + name + '"]');
            if (el) el.textContent = (n === undefined || n === null) ? '—' : String(n);
        };
        window.wtTabCounts = setCount;
    })();

    $('btn-reset').addEventListener('click', function () {
        fetch(API + '/reset', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: '{}'
        }).then(function () { log().innerHTML = ''; loadHealth(); });
    });

    $('peek-x').addEventListener('click', function () { $('peek').classList.remove('on'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('peek').classList.remove('on'); });

    /* ---------------------------------------------------------------- slides */

    /* The drawer opens itself, but only for the things that are worth interrupting for.
       A user who has just asked a question and is reading the answer does not want a
       panel opening over the conversation because something routine happened, and a
       drawer that opens on everything is a drawer that gets closed and then ignored.

       So: studio results and long generated code open it, because those are the things
       that do not fit in the transcript; routine answers never do. On a narrow screen it
       is not opened at all, since there it covers the answer. */
    var slides = { items: [], open: false };

    function slidesOpen (on) {
        slides.open = on;
        $('wrap').classList.toggle('slides-open', on);
    }

    function slidesWide () { return window.innerWidth > 820; }

    function addSlide (kind, title, html, opts) {
        var o = opts || {};
        var id = 'sl-' + Date.now() + '-' + Math.floor(Math.random() * 1e4);
        slides.items.unshift({ id: id, kind: kind, title: title, html: html });
        if (slides.items.length > 12) slides.items.length = 12;
        paintSlides();
        /* The newest slide is the reason the drawer exists, so it opens — unless the user
           closed it deliberately in the last few seconds, which is the signal that they
           are reading and do not want it back. */
        if (slidesWide() && !o.quiet && Date.now() - (slides.lastClose || 0) > 8000) {
            slidesOpen(true);
        }
    }

    function paintSlides () {
        var body = $('slides-body');
        if (!slides.items.length) {
            body.innerHTML = '<div id="slides-empty" class="note">ยังไม่มีสไลด์ค่ะ — กราฟหรือโค้ดจาก studio จะกระโดดมาโผล่ที่นี่เอง</div>';
            $('slides-title').textContent = 'สไลด์';
            return;
        }
        $('slides-title').textContent = 'สไลด์ · ' + slides.items.length;
        body.innerHTML = slides.items.map(function (it, i) {
            return '<details class="sl"' + (i === 0 ? ' open' : '') + '>' +
                '<summary>' + esc(it.title) + '<span class="k">' + esc(it.kind) + '</span></summary>' +
                '<div class="in">' + it.html + '</div>' +
                '</details>';
        }).join('');
    }

    $('slides-x').addEventListener('click', function () {
        slides.lastClose = Date.now();
        slidesOpen(false);
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && slides.open && !$('peek').classList.contains('on')) {
            slides.lastClose = Date.now();
            slidesOpen(false);
        }
    });

    /* Opened by studio, which lives in studio.js and cannot reach these closures. It is
       a function on window for the same reason window.wtTabCounts is: the two files are
       loaded independently and neither should have to know about the other's internals. */
    window.wtSlide = addSlide;

    paintSlides();

    loadHealth();
    loadRegistry();
    /* The composer's picker reflects the saved preference, so the registry is loaded
       before the model list: paintChatModels needs to know what is selected, and the
       list arriving first would preselect a default that is not the saved one. */
    loadRegistry().then(function (reg) {
        state.chatModel = (reg && reg.preference && reg.preference.modelId) || '';
        return loadTermModels();
    });
    setTimeout(loadHealth, 4000);
    setTimeout(loadRegistry, 1200);
})();

// time: real 2026-12-26T13:03:20.107Z  |  warped 2026-12-26T13:03:20.605Z (+00:00:00.319)  |  5.0x  |  saved 0.319s  |  real 00:00:00.159  |  modelled 00:00:00.478  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
