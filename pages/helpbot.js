/* Sara Portal — wireframe thin-line · transparent · YT music audio-only · every page · :80 */
(function () {
    if (window.__helpBot) return;
    window.__helpBot = true;

    var style = document.createElement('style');
    style.textContent = [
        '#helpBotRoot{position:fixed;left:14px;bottom:72px;z-index:99999;font-family:"JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;pointer-events:none}',
        '#helpBotOrb{pointer-events:auto;position:relative;width:44px;height:44px;border-radius:50%;border:1.5px solid rgba(236,130,180,.7);cursor:pointer;color:#db2777;',
        'background:rgba(255,255,255,.3);backdrop-filter:none;-webkit-backdrop-filter:none;',
        'box-shadow:inset 0 0 0 1px rgba(255,255,255,.4),0 2px 10px rgba(236,130,180,.2);',
        'font-size:16px;line-height:1;display:flex;align-items:center;justify-content:center;transition:all .2s}',
        '#helpBotOrb::before{content:"";position:absolute;inset:3px;border-radius:50%;border:1px dashed rgba(167,139,250,.5);animation:hbSpin 14s linear infinite;pointer-events:none}',
        '#helpBotOrb:hover{border-color:#f472b6;color:#be185d;box-shadow:0 0 16px rgba(244,114,182,.4);transform:scale(1.06)}',
        '#helpBotOrb.open{border-radius:14px;width:auto;height:34px;padding:0 12px;font-size:11px;font-weight:700;letter-spacing:1px}',
        '#helpBotOrb.open::before{display:none}',
        '@keyframes hbSpin{to{transform:rotate(360deg)}}',
        '#helpBotPanel{display:none;pointer-events:auto;position:absolute;bottom:54px;left:0;width:min(380px,calc(100vw - 24px));',
        'background:rgba(255,255,255,.3);backdrop-filter:none;-webkit-backdrop-filter:none;',
        'border:1.5px solid rgba(244,114,182,.45);border-radius:18px;',
        'box-shadow:0 4px 24px rgba(236,130,180,.15),inset 0 0 0 1px rgba(255,255,255,.35);overflow:hidden;color:#4a044e}',
        '#helpBotPanel.open{display:flex;flex-direction:column;animation:hbPop .22s ease-out}',
        '@keyframes hbPop{from{opacity:0;transform:translateY(-6px) scale(.98)}to{opacity:1;transform:none}}',
        '#helpBotHead{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(244,114,182,.3);background:rgba(255,255,255,.2)}',
        '#helpBotHead .glyph{width:22px;height:22px;border:1.5px solid rgba(244,114,182,.6);border-radius:8px;',
        'display:flex;align-items:center;justify-content:center;font-size:11px;color:#db2777;background:rgba(255,255,255,.35)}',
        '#helpBotHead .t{font-size:11px;font-weight:800;letter-spacing:2px;color:#be185d}',
        '#helpBotHead .m{margin-left:auto;font-size:10px;color:#a21caf;letter-spacing:.5px}',
        '#helpBotModes{display:flex;gap:0;border-bottom:1px solid rgba(244,114,182,.3);background:rgba(255,255,255,.15)}',
        '#helpBotModes button{flex:1;background:transparent;border:none;border-bottom:2px solid transparent;',
        'padding:8px 4px;font-size:11.5px;color:#9d174d;cursor:pointer;font-family:inherit;letter-spacing:.5px;font-weight:600}',
        '#helpBotModes button.on{color:#db2777;border-bottom-color:#f472b6;background:rgba(244,114,182,.15)}',
        '#helpBotFeed{position:relative;max-height:min(48vh,360px);min-height:140px;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:8px;scroll-behavior:smooth}',
        '#helpBotFeed::-webkit-scrollbar{width:8px}',
        '#helpBotFeed::-webkit-scrollbar-track{background:rgba(255,255,255,.25);border-radius:8px;margin:4px 0}',
        '#helpBotFeed::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#f472b6,#a78bfa);border-radius:8px;border:2px solid rgba(255,255,255,.5);min-height:36px;box-shadow:0 0 6px rgba(244,114,182,.4)}',
        '#helpBotFeed::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,#ec4899,#8b5cf6);box-shadow:0 0 12px rgba(244,114,182,.7)}',
        '#helpBotFeed::-webkit-scrollbar-thumb:active{transform:scaleX(1.1)}',
        '#hbScrollRail{display:none;flex-direction:column;align-items:center;gap:4px;padding:4px 6px;border-left:1px solid rgba(244,114,180,.3);background:rgba(255,255,255,.2)}',
        '#hbScrollRail.on{display:flex}',
        '#hbScrollUp,#hbScrollDown{width:28px;height:28px;border-radius:10px;border:1px solid rgba(244,114,180,.5);background:rgba(255,255,255,.35);color:#be185d;font-size:13px;cursor:pointer;font-family:inherit;padding:0;transition:all .15s;display:flex;align-items:center;justify-content:center}',
        '#hbScrollUp:hover,#hbScrollDown:hover{border-color:#f472b6;background:rgba(244,114,182,.3);box-shadow:0 0 10px rgba(244,114,182,.4);transform:scale(1.08)}',
        '#hbScrollUp:active,#hbScrollDown:active{transform:scale(.92);background:rgba(244,114,182,.5)}',
        '#hbScrollUp.bump,#hbScrollDown.bump{animation:hbBump .28s ease}',
        '@keyframes hbBump{0%{transform:scale(1)}40%{transform:scale(1.18);box-shadow:0 0 14px rgba(244,114,182,.7)}100%{transform:scale(1)}}',
        '#hbFeedWrap{display:flex;min-height:140px;max-height:min(48vh,360px);overflow:hidden}',
        '#hbFeedWrap #helpBotFeed{flex:1;max-height:none;min-height:140px}',
        '.hb-track.fadeIn{animation:hbTrackIn .25s ease both}',
        '@keyframes hbTrackIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
        '.hb-track.pulse{animation:hbPulse .35s ease}',
        '@keyframes hbPulse{0%{box-shadow:0 0 0 rgba(244,114,182,0)}50%{box-shadow:0 0 16px rgba(244,114,182,.8);transform:translateX(4px)}100%{box-shadow:0 0 0 rgba(244,114,182,0)}}',
        '.hb-bub{max-width:94%;padding:8px 12px;border-radius:16px;font-size:13px;line-height:1.55;white-space:pre-wrap;word-break:break-word;font-weight:500}',
        '.hb-bub.u{align-self:flex-end;background:rgba(244,114,182,.3);border:1px solid rgba(236,130,180,.5);color:#4a044e;border-bottom-right-radius:4px}',
        '.hb-bub.a{align-self:flex-start;background:rgba(255,255,255,.3);border:1px solid rgba(255,255,255,.5);color:#3b0764;border-bottom-left-radius:4px}',
        '.hb-meta{font-size:10px;color:#c026d3;margin-top:5px;letter-spacing:.3px;font-weight:600}',
        '.hb-link{display:inline-block;margin-top:6px;font-size:11px;color:#be185d;text-decoration:none;',
        'border:1px solid rgba(244,114,180,.5);padding:4px 11px;border-radius:999px;background:rgba(255,255,255,.3);transition:all .15s;font-weight:600}',
        '.hb-link:hover{border-color:#f472b6;color:#9d174d;background:rgba(244,114,182,.2)}',
        '.hb-track{display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid rgba(244,114,180,.4);',
        'border-radius:12px;background:rgba(255,255,255,.25);cursor:pointer;transition:all .15s;font-size:12.5px;font-weight:500}',
        '.hb-track:hover{border-color:#f472b6;background:rgba(244,114,180,.18)}',
        '.hb-track.playing{border-color:#f472b6;background:rgba(244,114,180,.25);box-shadow:0 0 10px rgba(244,114,182,.3)}',
        '.hb-track .n{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#4a044e}',
        '.hb-track .p{color:#db2777;font-size:14px;flex-shrink:0}',
        '#helpBotPlayer{display:none;border-top:1px solid rgba(244,114,180,.3);padding:8px 10px;gap:6px;align-items:center;background:rgba(255,255,255,.2)}',
        '#helpBotPlayer.on{display:flex}',
        '#helpBotPlayer .now{flex:1;font-size:11.5px;color:#4a044e;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}',
        '#helpBotPlayer button{background:rgba(255,255,255,.3);border:1px solid rgba(244,114,180,.5);color:#be185d;',
        'border-radius:10px;min-width:30px;height:26px;font-size:12px;cursor:pointer;font-family:inherit;padding:0 6px;transition:all .12s}',
        '#helpBotPlayer button:hover{border-color:#f472b6;background:rgba(244,114,180,.2)}',
        '#helpBotPlayer button.act{border-color:#f472b6;color:#db2777;background:rgba(244,114,180,.25)}',
        '#helpBotVol{display:flex;align-items:center;gap:4px}',
        '#helpBotVolBar{width:52px;height:4px;-webkit-appearance:none;appearance:none;background:rgba(244,114,180,.35);border-radius:4px;outline:none}',
        '#helpBotVolBar::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;border-radius:50%;background:#f472b6;cursor:pointer;box-shadow:0 0 6px rgba(244,114,182,.5)}',
        '#helpBotYTWrap{position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden}',
        '#helpBotForm{display:flex;gap:6px;padding:9px 10px;border-top:1px solid rgba(244,114,180,.3);background:rgba(255,255,255,.2)}',
        '#helpBotInput{flex:1;background:rgba(255,255,255,.35);border:1.5px solid rgba(244,114,180,.45);border-radius:999px;',
        'color:#4a044e;padding:8px 14px;font-size:13px;font-family:inherit;outline:none;transition:all .15s;font-weight:500}',
        '#helpBotInput::placeholder{color:#d946ef}',
        '#helpBotInput:focus{border-color:#f472b6;background:rgba(255,255,255,.5);box-shadow:0 0 0 3px rgba(244,114,182,.2)}',
        '#helpBotSend{background:rgba(244,114,182,.3);border:1.5px solid rgba(244,114,180,.6);color:#be185d;border-radius:999px;',
        'padding:0 14px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;transition:all .15s}',
        '#helpBotSend:hover{border-color:#f472b6;background:rgba(244,114,182,.45);color:#9d174d}',
        '#helpBotSend:disabled{opacity:.45;cursor:wait}',
        '.hb-chip{font-size:11px;color:#be185d;border:1px solid rgba(244,114,180,.45);border-radius:999px;padding:4px 11px;',
        'cursor:pointer;background:rgba(255,255,255,.3);transition:all .15s;letter-spacing:.2px;font-weight:600}',
        '.hb-chip:hover{border-color:#f472b6;color:#9d174d;background:rgba(244,114,180,.2)}',
        '.hb-chip.hb-hist{border-style:dashed;border-color:rgba(167,139,250,.55);color:#7e22ce;background:rgba(255,255,255,.35)}',
        '.hb-chip.hb-hist:hover{border-color:#a78bfa;background:rgba(167,139,250,.15)}',
        '#helpBotHints{display:flex;flex-wrap:wrap;gap:5px;padding:0 10px 9px;background:rgba(255,255,255,.1)}',
        '@media(max-width:480px){#helpBotRoot{left:8px;bottom:66px}#helpBotPanel{width:calc(100vw - 16px)}}'
    ].join('');
    document.head.appendChild(style);

    var root = document.createElement('div');
    root.id = 'helpBotRoot';
    root.innerHTML = [
        '<div id="helpBotPanel" role="dialog" aria-label="Portal">',
        '  <div id="helpBotHead">',
        '    <span class="glyph">◈</span>',
        '    <span class="t">Portal</span>',
        '    <span class="m" id="helpBotSrc">local</span>',
        '  </div>',
        '  <div id="helpBotModes">',
        '    <button type="button" class="on" data-mode="chat">ค้น · ถาม</button>',
        '    <button type="button" data-mode="music">♪ เพลง</button>',
        '  </div>',
        '  <div id="hbFeedWrap">',
        '    <div id="helpBotFeed"></div>',
        '    <div id="hbScrollRail" aria-label="scroll">',
        '      <button type="button" id="hbScrollUp" title="เลื่อนขึ้น">▲</button>',
        '      <button type="button" id="hbScrollDown" title="เลื่อนลง">▼</button>',
        '    </div>',
        '  </div>',
        '  <div id="helpBotPlayer">',
        '    <span class="now" id="helpBotNow">—</span>',
        '    <div id="helpBotVol">',
        '      <button type="button" id="hbVolDown" title="เบาลง">🔉</button>',
        '      <input type="range" id="helpBotVolBar" min="0" max="100" value="70" />',
        '      <button type="button" id="hbVolUp" title="ดังขึ้น">🔊</button>',
        '      <button type="button" id="hbMute" title="ปิดเสียง">🔇</button>',
        '    </div>',
        '    <button type="button" id="hbPlayPause" title="เล่น/หยุด">⏸</button>',
        '    <button type="button" id="hbStop" title="หยุด">■</button>',
        '  </div>',
        '  <div id="helpBotHints"></div>',
        '  <form id="helpBotForm" autocomplete="off">',
        '    <input id="helpBotInput" type="text" placeholder="ค้นหา หรือพิมพ์อะไรก็ได้…" maxlength="2000" />',
        '    <button id="helpBotSend" type="submit">↗</button>',
        '  </form>',
        '</div>',
        '<button id="helpBotOrb" type="button" title="Portal" aria-label="Open portal">◈</button>',
        '<div id="helpBotYTWrap"><div id="helpBotYT"></div></div>'
    ].join('');
    document.body.appendChild(root);

    var panel = document.getElementById('helpBotPanel');
    var orb = document.getElementById('helpBotOrb');
    var feed = document.getElementById('helpBotFeed');
    var scrollRail = document.getElementById('hbScrollRail');
    var btnScrollUp = document.getElementById('hbScrollUp');
    var btnScrollDown = document.getElementById('hbScrollDown');
    var form = document.getElementById('helpBotForm');
    var input = document.getElementById('helpBotInput');
    var send = document.getElementById('helpBotSend');
    var srcEl = document.getElementById('helpBotSrc');
    var hints = document.getElementById('helpBotHints');
    var modesEl = document.getElementById('helpBotModes');
    var playerEl = document.getElementById('helpBotPlayer');
    var nowEl = document.getElementById('helpBotNow');
    var volBar = document.getElementById('helpBotVolBar');
    var btnVolUp = document.getElementById('hbVolUp');
    var btnVolDown = document.getElementById('hbVolDown');
    var btnMute = document.getElementById('hbMute');
    var btnPlay = document.getElementById('hbPlayPause');
    var btnStop = document.getElementById('hbStop');
    var busy = false;
    var greeted = false;
    var mode = 'chat';
    var ytApiReady = false;
    var ytPlayer = null;
    var ytVolume = 70;
    var ytMuted = false;
    var ytQueue = [];
    var ytIdx = -1;
    var ytMeta = { id: '', title: '' };
    var ytResumeAt = 0;
    var ytWasPlaying = false;
    var saveTick = 0;
    var wakeLock = null;
    var STATE_KEY = 'portalMusicState';
    var serverPushAt = 0;
    var remoteState = null;
    var lastMusicQuery = '';
    var refillBusy = false;
    var autoRefillAttempts = 0;

    function updateScrollRail() {
        try {
            var overflow = feed.scrollHeight - feed.clientHeight > 8;
            scrollRail.classList.toggle('on', overflow);
            var atTop = feed.scrollTop <= 2;
            var atBot = feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 4;
            btnScrollUp.disabled = atTop;
            btnScrollDown.disabled = atBot;
            btnScrollUp.style.opacity = atTop ? '.4' : '1';
            btnScrollDown.style.opacity = atBot ? '.4' : '1';
        } catch (e) {}
    }

    function bump(btn) {
        if (!btn) return;
        btn.classList.remove('bump');
        void btn.offsetWidth;
        btn.classList.add('bump');
    }

    function scrollFeed(dir) {
        var step = Math.max(80, Math.floor(feed.clientHeight * 0.55));
        feed.scrollTop += dir * step;
        bump(dir < 0 ? btnScrollUp : btnScrollDown);
        updateScrollRail();
        var meta = document.createElement('div');
        meta.className = 'hb-meta';
        meta.textContent = dir < 0 ? '▲ เลื่อนขึ้น' : '▼ เลื่อนลง';
        meta.style.opacity = '0';
        meta.style.transition = 'opacity .2s';
        feed.appendChild(meta);
        feed.scrollTop += dir < 0 ? -0 : 0;
        requestAnimationFrame(function () { meta.style.opacity = '1'; });
        setTimeout(function () {
            meta.style.opacity = '0';
            setTimeout(function () { try { meta.remove(); } catch (e) {} }, 250);
        }, 600);
    }

    if (btnScrollUp) btnScrollUp.addEventListener('click', function () { scrollFeed(-1); });
    if (btnScrollDown) btnScrollDown.addEventListener('click', function () { scrollFeed(1); });
    feed.addEventListener('scroll', function () { updateScrollRail(); }, { passive: true });
    window.addEventListener('resize', updateScrollRail);

    function makeTrackRow(t, i) {
        var row = document.createElement('div');
        row.className = 'hb-track fadeIn';
        row.setAttribute('data-id', t.id);
        row.innerHTML = '<span class="p">▶</span><span class="n"></span>';
        row.querySelector('.n').textContent = (i + 1) + '. ' + t.title;
        row.addEventListener('click', function () {
            ytIdx = i;
            ytMeta = { id: t.id, title: t.title };
            ytResumeAt = 0;
            autoRefillAttempts = 0;
            markTrackPlaying(t.id);
            row.classList.remove('pulse');
            void row.offsetWidth;
            row.classList.add('pulse');
            loadYTApi();
            playCurrent();
        });
        return row;
    }

    function appendTracksToFeed(startIdx, tracks) {
        var list = feed.querySelector('.hb-tracklist');
        if (!list) return;
        tracks.forEach(function (t, k) {
            list.appendChild(makeTrackRow(t, startIdx + k));
        });
        updateScrollRail();
    }

    async function refillQueueSameGenre() {
        if (refillBusy) return false;
        if (!lastMusicQuery || autoRefillAttempts >= 3) return false;
        refillBusy = true;
        autoRefillAttempts++;
        try {
            var suffixes = ['', ' playlist', ' mix', ' radio'];
            var qq = lastMusicQuery + (suffixes[autoRefillAttempts] || '');
            var res = await fetch('/api/whoisthis/search?type=youtube&limit=8&q=' + encodeURIComponent(qq));
            var data = await res.json().catch(function () { return {}; });
            var items = (data.items || data.results || []).filter(function (it) {
                return it && (it.id || it.url || it.video_id);
            });
            var fresh = items.map(function (it) {
                var id = it.id || extractVideoIdSafe(it.url || it.video_id || '');
                if (!id && it.video_id) id = extractVideoIdSafe('https://www.youtube.com/watch?v=' + it.video_id);
                if (!id && it.url) id = extractVideoIdSafe(it.url);
                return { id: id, title: it.title || id, url: it.url || '' };
            }).filter(function (t) {
                if (!t.id) return false;
                for (var i = 0; i < ytQueue.length; i++) if (ytQueue[i].id === t.id) return false;
                return true;
            });
            if (!fresh.length) { refillBusy = false; return false; }
            var start = ytQueue.length;
            ytQueue = ytQueue.concat(fresh);
            appendTracksToFeed(start, fresh);
            var head = feed.querySelector('.hb-tracklist .hb-meta');
            if (head) head.textContent = '♪ เพลย์ลิสต์ (' + ytQueue.length + ') — แนวเดิม: ' + lastMusicQuery;
            addBub('bot', '↻ เติมเพลงแนว "' + lastMusicQuery + '" +' + fresh.length + ' เพลง · เล่นต่ออัตโนมัติ', 'auto-refill · same genre');
            saveMusicState();
            refillBusy = false;
            return true;
        } catch (e) {
            refillBusy = false;
            return false;
        }
    }

    function buildMusicState() {
        var pos = 0;
        if (ytPlayer && ytPlayer.getCurrentTime) {
            try { pos = Math.floor(ytPlayer.getCurrentTime() || 0); } catch (e) { pos = ytResumeAt; }
        } else {
            pos = ytResumeAt;
        }
        // reduce jitter: clamp pos to int, avoid floating point drift
        pos = Math.round(pos);
        var playing = false;
        if (ytPlayer && ytPlayer.getPlayerState) {
            try { playing = ytPlayer.getPlayerState() === 1; } catch (e) { playing = ytWasPlaying; }
        } else {
            playing = ytWasPlaying;
        }
        return {
            id: ytMeta.id,
            title: ytMeta.title,
            idx: ytIdx,
            vol: ytVolume,
            muted: ytMuted,
            pos: pos,
            playing: playing,
            q: ytQueue ? ytQueue.slice(0, 30) : [],
            gq: lastMusicQuery,
            t: Date.now()
        };
    }

    function pushMusicState(s) {
        if (!s || !s.id) return;
        var now = Date.now();
        if (now - serverPushAt < 2500) return;
        serverPushAt = now;
        try {
            var body = JSON.stringify({ state: s });
            if (navigator.sendBeacon) {
                navigator.sendBeacon('/api/helpbot/music-state', new Blob([body], { type: 'application/json' }));
            } else {
                fetch('/api/helpbot/music-state', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: body,
                    keepalive: true
                }).catch(function () {});
            }
        } catch (e) {}
    }

    // --- Realtime Preview Proto ---
    var replayPreview = false;
    var previewTimer = null;
    
    function startPreviewRealtime() {
        if (replayPreview) return;
        replayPreview = true;
        previewTimer = setInterval(function() {
            try {
                var s = buildMusicState();
                if (s.id) {
                    // Send preview state without persisting fully
                    var previewS = {
                        id: s.id,
                        title: s.title,
                        pos: s.pos,
                        playing: s.playing,
                        vol: s.vol,
                        q: s.q ? s.q.slice(0, 5) : []
                    };
                    // Update UI preview for live feedback (only if a page defines it)
                    if (window.updatePreview) window.updatePreview(previewS);
                }
            } catch (e) {}
        }, 1000);
    }

    function stopPreviewRealtime() {
        replayPreview = false;
        if (previewTimer) { clearInterval(previewTimer); previewTimer = null; }
    }

    // Auto-start preview when music page loads
    if (window.location.pathname.includes('/whoisthis') || window.location.pathname === '') {
        // Start preview after page load
        setTimeout(startPreviewRealtime, 2000);
    }

    // Preview UI styles.
    // 2026-12-19: removed `.previewing` + @keyframes pulse-preview. They animated
    // <body> opacity between 0.1 and 0.3 for the whole session, which read as a
    // dark veil over the page and let html.fx-amethyst's bottom pink glow
    // (rgba(255,107,181,.14)) bleed through as a red wash. The dead
    // --preview-alpha body property went with it. The preview interval itself
    // stays: it only forwards state to window.updatePreview when a page opts in.
    var style = document.createElement('style');
    style.textContent = `
        .hb-tracklist { transition: background .2s; }
    `;
    document.head.appendChild(style);

    function saveMusicState() {
        try {
            var s = buildMusicState();
            localStorage.setItem(STATE_KEY, JSON.stringify(s));
            pushMusicState(s);
        } catch (e) {}
    }

    function loadMusicState() {
        try {
            var raw = localStorage.getItem(STATE_KEY);
            if (!raw) return remoteState;
            var s = JSON.parse(raw);
            if (!s || !s.id) return remoteState;
            if (remoteState && remoteState.id && (remoteState.t || 0) > (s.t || 0)) return remoteState;
            return s;
        } catch (e) { return remoteState; }
    }

    function clearMusicState() {
        try { localStorage.removeItem(STATE_KEY); } catch (e) {}
        try {
            fetch('/api/helpbot/music-state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ clear: true }),
                keepalive: true
            }).catch(function () {});
        } catch (e) {}
    }

    async function hydrateRemoteState() {
        try {
            var res = await fetch('/api/helpbot/music-state');
            var data = await res.json().catch(function () { return {}; });
            if (data && data.ok && data.state && data.state.id) {
                remoteState = data.state;
                var local = null;
                try {
                    var raw = localStorage.getItem(STATE_KEY);
                    if (raw) local = JSON.parse(raw);
                } catch (e) {}
                if (!local || !local.id || (remoteState.t || 0) > (local.t || 0)) {
                    localStorage.setItem(STATE_KEY, JSON.stringify(remoteState));
                }
            }
        } catch (e) {}
    }

    async function requestWakeLock() {
        try {
            if (!('wakeLock' in navigator)) return;
            if (wakeLock) return;
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', function () { wakeLock = null; });
        } catch (e) {}
    }

    function releaseWakeLock() {
        try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) {}
    }

    function setupMediaSession() {
        if (!('mediaSession' in navigator)) return;
        try {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: ytMeta.title || 'YouTube',
                artist: 'Portal Music',
                album: 'audio only'
            });
            navigator.mediaSession.setActionHandler('play', function () {
                try { ytPlayer && ytPlayer.playVideo && ytPlayer.playVideo(); } catch (e) {}
                btnPlay.textContent = '⏸';
                ytWasPlaying = true;
                requestWakeLock();
            });
            navigator.mediaSession.setActionHandler('pause', function () {
                try { ytPlayer && ytPlayer.pauseVideo && ytPlayer.pauseVideo(); } catch (e) {}
                btnPlay.textContent = '▶';
                ytWasPlaying = false;
            });
            navigator.mediaSession.setActionHandler('nexttrack', function () { playNextTrack(); });
            navigator.mediaSession.setActionHandler('previoustrack', function () {
                if (ytIdx > 0) {
                    ytIdx--;
                    ytMeta = { id: ytQueue[ytIdx].id, title: ytQueue[ytIdx].title };
                    markTrackPlaying(ytMeta.id);
                    ytResumeAt = 0;
                    playCurrent();
                }
            });
        } catch (e) {}
    }

    function restoreMusicAfterLoad(s) {
        if (!s || !s.id) return;
        ytVolume = typeof s.vol === 'number' ? s.vol : ytVolume;
        ytMuted = !!s.muted;
        ytIdx = typeof s.idx === 'number' ? s.idx : 0;
        ytQueue = Array.isArray(s.q) ? s.q : [];
        if (s.gq) lastMusicQuery = s.gq;
        ytMeta = { id: s.id, title: s.title || s.id };
        ytResumeAt = Math.max(0, Math.floor(s.pos || 0));
        ytWasPlaying = !!s.playing;
        volBar.value = String(ytVolume);
        applyVolume();
        playerEl.classList.add('on');
        nowEl.textContent = ytMeta.title;
        markTrackPlaying(ytMeta.id);
        if (ytWasPlaying) {
            loadYTApi();
            if (ytPlayer && ytPlayer.loadVideoById) {
                try {
                    ytPlayer.loadVideoById({ videoId: ytMeta.id, startSeconds: ytResumeAt });
                    ytPlayer.setVolume(ytVolume);
                    if (ytMuted) ytPlayer.mute();
                    btnPlay.textContent = '⏸';
                    requestWakeLock();
                    setupMediaSession();
                } catch (e) { initYtPlayer(); }
            }
            setTimeout(function () {
                if (ytPlayer && ytPlayer.getPlayerState && ytPlayer.getPlayerState() !== 1) {
                    try { ytPlayer.playVideo(); } catch (e) {}
                }
            }, 800);
        } else {
            loadYTApi();
            if (ytPlayer && ytPlayer.cueVideoById) {
                try {
                    ytPlayer.cueVideoById({ videoId: ytMeta.id, startSeconds: ytResumeAt });
                } catch (e) {}
            }
            btnPlay.textContent = '▶';
        }
        setupMediaSession();
    }

    var CHIPS_CHAT = ['hub', 'system', 'เวลา', 'files'];
    var CHIPS_MUSIC = ['lofi chill', 'sleep rain', 'piano study', 'thai pop'];
    var SEARCH_HIST_KEY = 'portalSearchHistory';
    var searchHistory = [];

    function loadLocalHistory() {
        try {
            var raw = localStorage.getItem(SEARCH_HIST_KEY);
            if (!raw) return [];
            var a = JSON.parse(raw);
            return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x; }).slice(0, 30) : [];
        } catch (e) { return []; }
    }

    function saveLocalHistory() {
        try { localStorage.setItem(SEARCH_HIST_KEY, JSON.stringify(searchHistory.slice(0, 30))); } catch (e) {}
    }

    function rememberQuery(q, m) {
        q = String(q || '').trim().slice(0, 200);
        if (!q) return;
        searchHistory = searchHistory.filter(function (x) { return x !== q; });
        searchHistory.unshift(q);
        if (searchHistory.length > 30) searchHistory = searchHistory.slice(0, 30);
        saveLocalHistory();
        try {
            fetch('/api/helpbot/search-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ q: q, mode: m || mode }),
                keepalive: true
            }).catch(function () {});
        } catch (e) {}
        renderChips();
    }

    async function hydrateSearchHistory() {
        try {
            var res = await fetch('/api/helpbot/search-history');
            var data = await res.json().catch(function () { return {}; });
            if (data && data.ok && Array.isArray(data.history) && data.history.length) {
                var merged = data.history.slice();
                loadLocalHistory().forEach(function (q) {
                    if (merged.indexOf(q) === -1) merged.push(q);
                });
                searchHistory = merged.slice(0, 30);
                saveLocalHistory();
            } else if (!searchHistory.length) {
                searchHistory = loadLocalHistory();
            }
        } catch (e) {
            if (!searchHistory.length) searchHistory = loadLocalHistory();
        }
        renderChips();
    }

    function renderChips() {
        var defaults = mode === 'music' ? CHIPS_MUSIC : CHIPS_CHAT;
        var list = [];
        var hist = searchHistory;
        if (input && input.value && input.value.trim()) {
            var q = input.value.trim().toLowerCase();
            hist = hist.filter(function (h) { return h.toLowerCase().indexOf(q) !== -1; });
        }
        hist.forEach(function (h) { if (list.indexOf(h) === -1) list.push(h); });
        defaults.forEach(function (h) { if (list.indexOf(h) === -1) list.push(h); });
        hints.innerHTML = list.map(function (c) {
            var safe = String(c).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
            var isHist = searchHistory.indexOf(c) !== -1;
            return '<button type="button" class="hb-chip' + (isHist ? ' hb-hist' : '') + '" data-hist="' + (isHist ? '1' : '0') + '">' + safe + '</button>';
        }).join('');
    }
    searchHistory = loadLocalHistory();
    renderChips();

    if (input) {
        input.addEventListener('input', function () { renderChips(); });
    }

    hints.addEventListener('click', function (e) {
        var b = e.target.closest('.hb-chip');
        if (!b) return;
        input.value = b.textContent;
        input.focus();
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    });

    modesEl.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-mode]');
        if (!b) return;
        mode = b.getAttribute('data-mode');
        Array.prototype.forEach.call(modesEl.querySelectorAll('button'), function (x) {
            x.classList.toggle('on', x === b);
        });
        input.placeholder = mode === 'music' ? 'ค้นเพลงจาก YouTube…' : 'ค้นหา หรือพิมพ์อะไรก็ได้…';
        renderChips();
        input.focus();
    });

    function addBub(role, text, meta, openUrl) {
        var d = document.createElement('div');
        d.className = 'hb-bub ' + (role === 'user' ? 'u' : 'a');
        d.textContent = text;
        if (meta) {
            var m = document.createElement('div');
            m.className = 'hb-meta';
            m.textContent = meta;
            d.appendChild(m);
        }
        if (openUrl) {
            var a = document.createElement('a');
            a.className = 'hb-link';
            a.href = openUrl;
            a.textContent = '↗ ' + openUrl;
            d.appendChild(a);
        }
        feed.appendChild(d);
        feed.scrollTop = feed.scrollHeight;
        return d;
    }

    function extractVideoId(url) {
        if (!url) return '';
        var m = String(url).match(/[?&]v=([a-zA-Z0-9_-]{6,})/) ||
                String(url).match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/) ||
                String(url).match(/embed\/([a-zA-Z0-9_-]{6,})/);
        return m ? m[1] : '';
    }

    function loadYTApi() {
        if (ytApiReady || window.YT && window.YT.Player) {
            ytApiReady = !!(window.YT && window.YT.Player);
            if (ytApiReady && !ytPlayer) initYtPlayer();
            return;
        }
        var prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = function () {
            if (typeof prev === 'function') try { prev(); } catch (e) {}
            ytApiReady = true;
            if (!ytPlayer) initYtPlayer();
        };
        var s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(s);
    }

    function initYtPlayer() {
        if (ytPlayer || !window.YT || !window.YT.Player) return;
        try {
            ytPlayer = new YT.Player('helpBotYT', {
                height: '1',
                width: '1',
                playerVars: {
                    autoplay: 1,
                    playsinline: 1,
                    controls: 0,
                    rel: 0,
                    modestbranding: 1,
                    iv_load_policy: 3,
                    disablekb: 1,
                    fs: 0,
                    origin: location.origin
                },
                events: {
                    onReady: function () {
                        try {
                            ytPlayer.setVolume(ytVolume);
                            if (ytMuted) ytPlayer.mute();
                        } catch (e) {}
                        if (ytMeta.id) {
                            if (ytResumeAt > 0) {
                                try {
                                    ytPlayer.loadVideoById({ videoId: ytMeta.id, startSeconds: ytResumeAt });
                                    if (ytWasPlaying) ytPlayer.playVideo();
                                    else ytPlayer.pauseVideo();
                                } catch (e) { playCurrent(); }
                            } else {
                                playCurrent();
                            }
                        }
                        setupMediaSession();
                        requestWakeLock();
                    },
                    onStateChange: function (e) {
                        if (e.data === YT.PlayerState.PLAYING) {
                            ytWasPlaying = true;
                            btnPlay.textContent = '⏸';
                            requestWakeLock();
                            setupMediaSession();
                            saveMusicState();
                        } else if (e.data === YT.PlayerState.PAUSED) {
                            ytWasPlaying = false;
                            btnPlay.textContent = '▶';
                            saveMusicState();
                        } else if (e.data === YT.PlayerState.ENDED) {
                            playNextTrack();
                        } else if (e.data === YT.PlayerState.CUED) {
                            if (ytResumeAt > 0 && ytWasPlaying) {
                                try {
                                    ytPlayer.seekTo(ytResumeAt, true);
                                    ytPlayer.playVideo();
                                } catch (err) {}
                            }
                        }
                    }
                }
            });
        } catch (e) { /* retry on next play */ }
    }

    function playCurrent() {
        if (!ytPlayer || !ytMeta.id) return;
        loadYTApi();
        try {
            if (ytPlayer.loadVideoById) {
                if (ytResumeAt > 0) {
                    ytPlayer.loadVideoById({ videoId: ytMeta.id, startSeconds: ytResumeAt });
                } else {
                    ytPlayer.loadVideoById(ytMeta.id);
                }
            } else {
                ytPlayer.cueVideoById(ytMeta.id);
            }
            ytPlayer.setVolume(ytVolume);
            if (ytMuted) ytPlayer.mute();
        } catch (e) { initYtPlayer(); }
        ytResumeAt = 0;
        playerEl.classList.add('on');
        nowEl.textContent = ytMeta.title || ytMeta.id;
        btnPlay.textContent = '⏸';
        ytWasPlaying = true;
        requestWakeLock();
        setupMediaSession();
        saveMusicState();
    }

    function playNextTrack() {
        if (ytIdx + 1 < ytQueue.length) {
            ytIdx++;
            var t = ytQueue[ytIdx];
            ytMeta = { id: t.id, title: t.title };
            ytResumeAt = 0;
            markTrackPlaying(t.id);
            var row = feed.querySelector('.hb-track[data-id="' + t.id + '"]');
            if (row) {
                row.classList.remove('pulse');
                void row.offsetWidth;
                row.classList.add('pulse');
                try { row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
            }
            playCurrent();
            updateScrollRail();
        } else if (lastMusicQuery) {
            addBub('bot', '⏳ ใกล้จบเพลย์ลิสต์ — กำลังเติมเพลงแนวเดิม…', 'auto-next');
            refillQueueSameGenre().then(function (ok) {
                if (ok && ytIdx + 1 < ytQueue.length) {
                    playNextTrack();
                } else {
                    btnPlay.textContent = '▶';
                    nowEl.textContent = '—';
                    ytWasPlaying = false;
                    saveMusicState();
                }
            });
        } else {
            btnPlay.textContent = '▶';
            nowEl.textContent = '—';
            ytWasPlaying = false;
            saveMusicState();
        }
    }

    function markTrackPlaying(id) {
        Array.prototype.forEach.call(feed.querySelectorAll('.hb-track'), function (el) {
            el.classList.toggle('playing', el.getAttribute('data-id') === id);
        });
    }

    function applyVolume() {
        if (ytPlayer && ytPlayer.setVolume) {
            try {
                ytPlayer.setVolume(ytVolume);
                if (ytMuted) ytPlayer.mute();
                else ytPlayer.unMute && ytPlayer.unMute();
            } catch (e) {}
        }
        volBar.value = String(ytVolume);
        btnMute.classList.toggle('act', ytMuted);
        btnMute.textContent = ytMuted ? '🔊' : '🔇';
        saveMusicState();
    }

    btnVolUp.addEventListener('click', function () {
        ytVolume = Math.min(100, ytVolume + 10);
        ytMuted = false;
        applyVolume();
    });
    btnVolDown.addEventListener('click', function () {
        ytVolume = Math.max(0, ytVolume - 10);
        applyVolume();
    });
    btnMute.addEventListener('click', function () {
        ytMuted = !ytMuted;
        applyVolume();
    });
    volBar.addEventListener('input', function () {
        ytVolume = parseInt(volBar.value, 10) || 0;
        ytMuted = ytVolume === 0;
        applyVolume();
    });
    btnPlay.addEventListener('click', function () {
        if (!ytPlayer) { if (ytMeta.id) { loadYTApi(); playCurrent(); } return; }
        try {
            var st = ytPlayer.getPlayerState && ytPlayer.getPlayerState();
            if (st === YT.PlayerState.PLAYING) {
                ytPlayer.pauseVideo();
                btnPlay.textContent = '▶';
                ytWasPlaying = false;
                releaseWakeLock();
            } else {
                if (ytResumeAt > 0) {
                    try { ytPlayer.seekTo(ytResumeAt, true); } catch (e) {}
                }
                ytPlayer.playVideo();
                btnPlay.textContent = '⏸';
                ytWasPlaying = true;
                requestWakeLock();
                setupMediaSession();
            }
            saveMusicState();
        } catch (e) {}
    });
    btnStop.addEventListener('click', function () {
        try { ytPlayer && ytPlayer.stopVideo && ytPlayer.stopVideo(); } catch (e) {}
        ytMeta = { id: '', title: '' };
        ytQueue = [];
        ytIdx = -1;
        ytResumeAt = 0;
        ytWasPlaying = false;
        playerEl.classList.remove('on');
        btnPlay.textContent = '▶';
        nowEl.textContent = '—';
        markTrackPlaying('');
        releaseWakeLock();
        clearMusicState();
    });

    function setOpen(open) {
        panel.classList.toggle('open', open);
        orb.classList.toggle('open', open);
        orb.textContent = open ? '✕' : '◈';
        if (open) {
            input.focus();
            if (!greeted) {
                greeted = true;
                addBub('bot', 'เชื่อมต่อมิติแล้ว ◈\nพิมพ์เพื่อค้นในระบบ · เปิดหน้า · หรือ tab ♪ เพลง ค้นจาก YouTube (เสียงล้วน ไม่มี MV)', 'portal · thin-line');
            }
        }
    }
    orb.addEventListener('click', function () { setOpen(!panel.classList.contains('open')); });

    function pageContext() {
        return { page: location.pathname + location.search, title: document.title || '' };
    }

    function extractVideoIdSafe(url) {
        if (!url) return '';
        var m = String(url).match(/[?&]v=([a-zA-Z0-9_-]{6,})/) ||
                String(url).match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/) ||
                String(url).match(/embed\/([a-zA-Z0-9_-]{6,})/);
        return m ? m[1] : '';
    }

    async function searchMusic(q) {
        if (busy) return;
        busy = true;
        send.disabled = true;
        srcEl.textContent = '…';
        addBub('user', q, '♪ youtube music');
        try {
            var res = await fetch('/api/whoisthis/search?type=youtube&limit=8&q=' + encodeURIComponent(q));
            var data = await res.json().catch(function () { return {}; });
            var items = (data.items || data.results || []).filter(function (it) {
                return it && (it.id || it.url || it.video_id);
            });
            if (!items.length) {
                addBub('bot', 'ไม่เจอเพลง "' + q + '" — ลองคำอื่น', 'youtube');
            } else {
                lastMusicQuery = q;
                autoRefillAttempts = 0;
                ytQueue = items.map(function (it) {
                    var id = it.id || extractVideoIdSafe(it.url || it.video_id || '');
                    if (!id && it.video_id) id = extractVideoIdSafe('https://www.youtube.com/watch?v=' + it.video_id);
                    if (!id && it.url) id = extractVideoIdSafe(it.url);
                    return { id: id, title: it.title || id, url: it.url || '' };
                }).filter(function (t) { return t.id; });
                ytIdx = -1;
                var list = document.createElement('div');
                list.className = 'hb-bub a hb-tracklist';
                list.style.whiteSpace = 'normal';
                var head = document.createElement('div');
                head.textContent = '♪ เพลย์ลิสต์ (' + ytQueue.length + ') — แนว: ' + q;
                head.className = 'hb-meta';
                list.appendChild(head);
                ytQueue.forEach(function (t, i) {
                    list.appendChild(makeTrackRow(t, i));
                });
                feed.appendChild(list);
                feed.scrollTop = feed.scrollHeight;
                updateScrollRail();
                ytIdx = 0;
                ytMeta = { id: ytQueue[0].id, title: ytQueue[0].title };
                ytResumeAt = 0;
                markTrackPlaying(ytMeta.id);
                loadYTApi();
                playCurrent();
                addBub('bot', '▶ กำลังเล่น: ' + ytMeta.title + '\nจบเพลงแล้วจะเล่นต่อแนวเดิมอัตโนมัติ · แถบ ▲▼ เลื่อนเพลย์ลิสต์', 'youtube · auto-next');
            }
            srcEl.textContent = data.source || 'youtube';
        } catch (e) {
            addBub('bot', 'ค้นเพลงไม่ได้: ' + e.message, 'error');
            srcEl.textContent = 'offline';
        } finally {
            busy = false;
            send.disabled = false;
            input.focus();
        }
    }

    async function ask(text) {
        if (busy) return;
        busy = true;
        send.disabled = true;
        srcEl.textContent = '…';
        addBub('user', text, '');
        try {
            var ctx = pageContext();
            var res = await fetch('/api/whoisthis/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text, page: ctx.page, title: ctx.title })
            });
            var data = await res.json().catch(function () { return {}; });
            var reply = data.reply || data.response || data.error || '(no reply)';
            var metaBits = [];
            if (data.source) metaBits.push(data.source);
            if (data.meta) metaBits.push(data.meta);
            if (data.engine && data.engine !== 'WhoisThis') metaBits.push(data.engine);
            if (data.page_context) metaBits.push('ctx:' + data.page_context);
            addBub('bot', reply, metaBits.join(' · ') || 'local', data.open || null);
            srcEl.textContent = data.source || 'local';
        } catch (e) {
            addBub('bot', 'portal offline: ' + e.message, 'error');
            srcEl.textContent = 'offline';
        } finally {
            busy = false;
            send.disabled = false;
            input.focus();
        }
    }

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        var v = (input.value || '').trim();
        if (!v) return;
        input.value = '';
        rememberQuery(v, mode);
        if (mode === 'music') searchMusic(v);
        else ask(v);
    });

    /* persist position every 4s while playing */
    setInterval(function () {
        if (!ytMeta.id) return;
        if (ytPlayer && ytPlayer.getPlayerState) {
            try {
                var st = ytPlayer.getPlayerState();
                if (st === 1) {
                    ytResumeAt = Math.floor(ytPlayer.getCurrentTime() || 0);
                    ytWasPlaying = true;
                    saveMusicState();
                } else if (st === 2) {
                    ytResumeAt = Math.floor(ytPlayer.getCurrentTime() || 0);
                    saveMusicState();
                }
            } catch (e) {}
        }
    }, 4000);

    /* resume after refresh / screen unlock / tab return */
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') {
            var s = loadMusicState();
            if (s && s.playing && ytMeta.id && ytPlayer) {
                requestWakeLock();
                try {
                    var st = ytPlayer.getPlayerState && ytPlayer.getPlayerState();
                    if (st !== 1 && s.pos > 0) {
                        var cur = 0;
                        try { cur = Math.floor(ytPlayer.getCurrentTime() || 0); } catch (e) {}
                        if (Math.abs(cur - s.pos) > 5 || st === 0 || st === -1) {
                            ytPlayer.seekTo(s.pos, true);
                        }
                        ytPlayer.playVideo();
                        btnPlay.textContent = '⏸';
                        ytWasPlaying = true;
                    } else if (st !== 1) {
                        ytPlayer.playVideo();
                        btnPlay.textContent = '⏸';
                        ytWasPlaying = true;
                    }
                } catch (e) {}
            } else if (s && s.playing && !ytMeta.id) {
                restoreMusicAfterLoad(s);
            }
        } else {
            saveMusicState();
        }
    });

    window.addEventListener('pagehide', function () { saveMusicState(); });
    window.addEventListener('beforeunload', function () { saveMusicState(); });

    /* restore previous track on every page load — local first, then E:\ server memory */
    hydrateRemoteState().then(function () {
        var restored = loadMusicState();
        if (restored) {
            setTimeout(function () { restoreMusicAfterLoad(restored); }, 400);
        }
    });
    hydrateSearchHistory();

    loadYTApi();
})();
