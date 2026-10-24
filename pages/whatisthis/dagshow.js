(function(){
const DS_NS = 'http://www.w3.org/2000/svg';
  const DS_VW = 920, DS_VH = 330, DS_PAD = 30, DS_NW = 205, DS_NH = 66, DS_PW = 140, DS_PH = 46, DS_GAP = 28;
  const DS_WRAP = 4, DS_COLS = 4, DS_ROW = 18, DS_ROWGAP = 20;
  /* The stage is ~600px wide on the home column, so everything inside the viewBox
     is drawn at roughly 0.62 scale on screen. The node and label sizes below are
     tuned for that: at the old sizes the text came out ~6px and the whole graph
     read as a cut-off "shot". */
  const DS_STATPAD = 36, DS_VH_MIN = 300;
  const dsG = document.getElementById('dsG');
  const dsNow = document.getElementById('dsNow');
  const dsPhase = document.getElementById('dsPhase');
  const dsTabs = Array.prototype.slice.call(document.querySelectorAll('.dsTab'));
  let dsIdx = 0, dsTimers = [], dsToken = 0, dsPlan = null;
  /* auto-next is on by default and stays on: a tab click only holds the rotation
     for a few seconds, it does not switch the carousel off for good (that is what
     used to leave the panel frozen on one example). */
  let dsAuto = true, dsHoldUntil = 0;
  try { dsAuto = localStorage.getItem('dsAuto') !== '0'; } catch (e) {}
  function dsHold(ms){ dsHoldUntil = Date.now() + (ms || 9000); }

  function dsEl(t, a){ const e = document.createElementNS(DS_NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; }
  function dsAt(ms, fn){ dsTimers.push(setTimeout(fn, ms)); }
  function dsClear(){ dsTimers.forEach(clearTimeout); dsTimers = []; }

  function dsLayout(dag){
    const layer = {};
    dag.tasks.forEach(t => { layer[t.id] = 0; });
    for (let k = 0; k < dag.tasks.length; k++){
      dag.tasks.forEach(t => {
        dag.edges.forEach(([a, b]) => { if (b === t.id) layer[t.id] = Math.max(layer[t.id], layer[a] + 1); });
      });
    }
    const maxL = Math.max.apply(null, dag.tasks.map(t => layer[t.id]));
    const waves = [];
    for (let l = 0; l <= maxL; l++) waves.push(dag.tasks.filter(t => layer[t.id] === l).map(t => t.id));
    const layers = [['__trigger']].concat(waves, [['__done']]);
    const pos = {};
    let vh = DS_VH + DS_STATPAD;
    const wrap = layers.length > DS_WRAP;
    const cols = wrap ? DS_COLS : layers.length;
    const slot = (DS_VW - DS_PAD * 2) / cols;
    const rows = wrap ? Math.ceil(layers.length / cols) : 1;
    const band = [];
    if (wrap){
      let y = DS_PAD * .6;
      for (let r = 0; r < rows; r++){
        const from = r * cols, to = Math.min(layers.length, from + cols);
        let maxIds = 1;
        for (let li = from; li < to; li++) maxIds = Math.max(maxIds, layers[li].length);
        const bh = maxIds * DS_NH + (maxIds - 1) * DS_GAP + DS_ROW * 2;
        band.push({ y: y, h: bh });
        y += bh + DS_ROWGAP;
      }
      vh = y - DS_ROWGAP + DS_PAD * .6 + DS_STATPAD;
    }
    if (vh < DS_VH_MIN) vh = DS_VH_MIN;
    layers.forEach((ids, li) => {
      const r = wrap ? Math.floor(li / cols) : 0;
      const j = wrap ? li % cols : li;
      const v = (wrap && r % 2 === 1) ? (cols - 1 - j) : j;
      const cx = DS_PAD + slot * (v + .5);
      const top = wrap ? band[r].y : 0;
      const bh = wrap ? band[r].h : DS_VH;
      ids.forEach((id, ri) => {
        const pill = (id === '__trigger' || id === '__done');
        const w = pill ? DS_PW : DS_NW, h = pill ? DS_PH : DS_NH;
        if (pill){ pos[id] = { x: cx - w / 2, y: top + (bh - h) / 2, w: w, h: h, pill: true, row: r }; }
        else {
          const tot = ids.length * DS_NH + (ids.length - 1) * DS_GAP;
          pos[id] = { x: cx - w / 2, y: top + (bh - tot) / 2 + ri * (DS_NH + DS_GAP), w: w, h: h, pill: false, row: r };
        }
      });
    });
    const edges = [];
    layers[1].forEach(id => edges.push(['__trigger', id]));
    dag.edges.forEach(e => edges.push(e));
    const hasOut = {};
    dag.edges.forEach(e => { hasOut[e[0]] = 1; });
    dag.tasks.forEach(t => { if (!hasOut[t.id]) edges.push([t.id, '__done']); });
    return { pos: pos, waves: waves, edges: edges, vh: vh };
  }

  function dsSet(id, state, dur){
    const g = dsG.querySelector('[data-node="' + id + '"]');
    if (!g) return;
    g.setAttribute('class', 'dsNode ' + (g.getAttribute('data-kind') === 'pill' ? 'pill ' : '') + state);
    const chip = g.querySelector('.chip text');
    if (chip) chip.textContent = state;
    const d = g.querySelector('.dur');
    if (d && dur) d.textContent = dur;
    Array.prototype.forEach.call(dsG.querySelectorAll('[data-to="' + id + '"]'), function(p){
      p.setAttribute('class', 'dsEdge ' + (state === 'running' ? 'flow' : state === 'success' ? 'done' : ''));
      p.setAttribute('marker-end', state === 'success' ? 'url(#dsArrG)' : 'url(#dsArr)');
    });
  }

  function dsBuild(dag){
    const plan = dsLayout(dag);
    dsPlan = plan;
    document.getElementById('dsSvg').setAttribute('viewBox', '0 0 ' + DS_VW + ' ' + plan.vh);
    while (dsG.firstChild) dsG.removeChild(dsG.firstChild);
    plan.edges.forEach((e, i) => {
      const A = plan.pos[e[0]], B = plan.pos[e[1]];
      if (!A || !B) return;
      let d;
      if (B.row > A.row){
        const ax = A.x + A.w / 2, ay = A.y + A.h, bx = B.x + B.w / 2, by = B.y;
        const dy = Math.max(22, (by - ay) * .42);
        d = 'M' + ax + ',' + ay + ' C' + ax + ',' + (ay + dy) + ' ' + bx + ',' + (by - dy) + ' ' + bx + ',' + by;
      } else if (B.x + B.w / 2 >= A.x + A.w / 2){
        const x1 = A.x + A.w, y1 = A.y + A.h / 2, x2 = B.x, y2 = B.y + B.h / 2;
        const dx = Math.max(34, (x2 - x1) * .45);
        d = 'M' + x1 + ',' + y1 + ' C' + (x1 + dx) + ',' + y1 + ' ' + (x2 - dx) + ',' + y2 + ' ' + x2 + ',' + y2;
      } else {
        const x1 = A.x, y1 = A.y + A.h / 2, x2 = B.x + B.w, y2 = B.y + B.h / 2;
        const dx = Math.max(34, (x1 - x2) * .45);
        d = 'M' + x1 + ',' + y1 + ' C' + (x1 - dx) + ',' + y1 + ' ' + (x2 + dx) + ',' + y2 + ' ' + x2 + ',' + y2;
      }
      const p = dsEl('path', {
        'class': 'dsEdge',
        'd': d,
        'data-to': e[1],
        'marker-end': 'url(#dsArr)'
      });
      dsG.appendChild(p);
      dsAt(60 + i * 50, function(){ p.style.opacity = 1; });
    });
    const order = ['__trigger'].concat([].concat.apply([], plan.waves), ['__done']);
    order.forEach((id, i) => {
      const P = plan.pos[id];
      const pill = P.pill;
      const g = dsEl('g', { 'class': 'dsNode queued' + (pill ? ' pill' : ''), 'data-node': id, 'data-kind': pill ? 'pill' : 'task', 'transform': 'translate(' + P.x + ',' + P.y + ')' });
      const inner = dsEl('g', { 'class': 'nIn' });
      inner.style.animationDelay = (i * 70) + 'ms';
      inner.appendChild(dsEl('rect', { 'class': 'box', 'width': P.w, 'height': P.h, 'rx': pill ? 18 : 6 }));
      if (pill){
        const t1 = dsEl('text', { 'class': 'name', 'x': P.w / 2, 'y': 20 });
        t1.textContent = id === '__trigger' ? '⊙ TRIGGER' : '✓ SUCCESS';
        inner.appendChild(t1);
        const t2 = dsEl('text', { 'class': 'sub', 'x': P.w / 2, 'y': 36 });
        t2.textContent = id === '__trigger' ? dag.sched : 'dag runs green';
        inner.appendChild(t2);
      } else {
        const task = dag.tasks.find(t => t.id === id);
        const t1 = dsEl('text', { 'class': 'name', 'x': 14, 'y': 25 });
        t1.textContent = id;
        inner.appendChild(t1);
        const chip = dsEl('g', { 'class': 'chip' });
        chip.appendChild(dsEl('rect', { 'x': 14, 'y': 34, 'width': 76, 'height': 22, 'rx': 3 }));
        const ct = dsEl('text', { 'x': 52, 'y': 50 });
        ct.textContent = 'queued';
        chip.appendChild(ct);
        inner.appendChild(chip);
        const dur = dsEl('text', { 'class': 'dur', 'x': P.w - 14, 'y': 50 });
        dur.textContent = '';
        inner.appendChild(dur);
        const tip = dsEl('title');
        tip.textContent = id + ' · ' + (task ? task.dur : '') + ' · simulated';
        inner.appendChild(tip);
      }
      g.appendChild(inner);
      g.addEventListener('click', function(ev){
        if (!RM) burstAt(ev.clientX, ev.clientY, 9);
        dsPhase.textContent = 'inspect · ' + id;
      });
      dsG.appendChild(g);
    });
    return plan;
  }

  function dsRun(dag, plan, token){ if (token !== dsToken) return;
    const sp = dag.speed || 1;
    dsSet('__trigger', 'running');
    dsAt(350 * sp, function(){ if (token !== dsToken) return; dsSet('__trigger', 'success'); dsNow.textContent = 'trigger · ' + dag.sched; });
    let t = 800 * sp;
    const totalW = plan.waves.length;
    plan.waves.forEach(function(wave, wi){
      wave.forEach(function(id, i){
        dsAt(t + i * 320 * sp, function(){
          if (token !== dsToken) return;
          dsSet(id, 'running');
          dsNow.textContent = 'running · ' + id;
          dsPhase.textContent = 'wave ' + (wi + 1) + '/' + totalW + ' · ' + id;
        });
        dsAt(t + i * 320 * sp + 900 * sp, function(){
          if (token !== dsToken) return;
          const task = dag.tasks.find(x => x.id === id);
          dsSet(id, 'success', task ? task.dur : '');
        });
      });
      t += (wave.length - 1) * 320 * sp + 900 * sp + 260 * sp;
    });
    dsAt(t, function(){
      if (token !== dsToken) return;
      dsSet('__done', 'success');
      dsPhase.textContent = 'success · ' + dag.tasks.length + '/' + dag.tasks.length + ' tasks green';
      dsNow.textContent = 'success · ' + dag.id;
    });
    dsAt(t + 2700, function(){
      if (token !== dsToken) return;
      if (dsAuto && Date.now() >= dsHoldUntil) dsRender((dsIdx + 1) % DS_DAGS.length);
      else dsRender(dsIdx);
    });
  }

  function dsRender(i){ dsClear();
    dsToken++;
    dsIdx = i;
    const dag = DS_DAGS[i];
    dsTabs.forEach(function(b){ b.classList.toggle('on', +b.dataset.dag === i); });
    const act = dsTabs[i];
    if (act && act.scrollIntoView) act.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    document.getElementById('dsDagId').textContent = dag.id;
    document.getElementById('dsSched').textContent = dag.sched + ' · ' + dag.owner;
    document.getElementById('dsTasks').textContent = dag.tasks.length + ' tasks';
    document.getElementById('dsTags').innerHTML = dag.tags.map(function(t){ return '<span class="dsTag">' + t + '</span>'; }).join('');
    const plan = dsBuild(dag);
    document.getElementById('dsWavesN').textContent = plan.waves.length + (plan.waves.length > 1 ? ' waves' : ' wave');
    if (dsHintEl) dsHintEl.textContent = (i + 1) + '/' + DS_DAGS.length + (dsAuto ? ' · auto next' : ' · paused');
    const token = dsToken;
    if (RM){
      dsSet('__trigger', 'success');
      plan.waves.forEach(function(wave){
        wave.forEach(function(id){
          const task = dag.tasks.find(x => x.id === id);
          dsSet(id, 'success', task ? task.dur : '');
        });
      });
      dsSet('__done', 'success');
      dsPhase.textContent = 'static view · reduced motion';
      dsNow.textContent = dag.id + ' · graph ready';
      return;
    }
    dsPhase.textContent = 'graph loaded · starting run…';
    dsNow.textContent = dag.id + ' · graph ready';
    dsAt(750, function(){ dsRun(dag, plan, token); });
  }

  dsTabs.forEach(function(b){
    b.addEventListener('click', function(){
      dsHold(); dsRender(+b.dataset.dag);
    });
  });

  /* ---- next / prev / auto ---- */
  const dsPrevBtn = document.getElementById('dsPrev');
  const dsNextBtn = document.getElementById('dsNext');
  const dsAutoBtn = document.getElementById('dsAuto');
  const dsHintEl = document.getElementById('dsHint');
  function dsGo(step){ dsHold(); dsRender((dsIdx + step + DS_DAGS.length) % DS_DAGS.length); }
  function dsPaintAuto(){
    dsAutoBtn.classList.toggle('on', dsAuto);
    dsAutoBtn.textContent = dsAuto ? 'auto' : 'paused';
    dsAutoBtn.title = dsAuto ? 'กำลังเลื่อนอัตโนมัติ · กดเพื่อหยุด' : 'หยุดแล้ว · กดเพื่อเลื่อนต่ออัตโนมัติ';
  }
  if (dsPrevBtn) dsPrevBtn.onclick = function(){ dsGo(-1); };
  if (dsNextBtn) dsNextBtn.onclick = function(){ dsGo(1); };
  if (dsAutoBtn) dsAutoBtn.onclick = function(){
    dsAuto = !dsAuto;
    dsHoldUntil = 0;
    try { localStorage.setItem('dsAuto', dsAuto ? '1' : '0'); } catch (e) {}
    dsPaintAuto();
    dsRender(dsIdx);
  };
  /* arrow keys work once the showcase is on screen */
  if (dsPrevBtn) {
    addEventListener('keydown', function(e){
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const r = document.getElementById('dagShow').getBoundingClientRect();
      if (r.bottom < 80 || r.top > innerHeight - 80) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      dsGo(e.key === 'ArrowRight' ? 1 : -1);
    });
  }
  dsPaintAuto();
  dsRender(0);

  /* ---------- sparkle cursor trail ---------- */
  const SPARK_C = ['#35a8ff','#3ef2e2','#3ff5a7','#ffd23f','#ff4f9b','#ffffff'];
  const SPARK_G = ['✦','✧','★','+','·','✺'];
  let lastSpark = 0, liveSpark = 0;
  if (FINE && !RM){
    addEventListener('pointermove', function(e){
      const now = performance.now();
      if (now - lastSpark < 75) return;
      lastSpark = now;
      if (liveSpark > 36) return;
      const s = document.createElement('span');
      s.className = 'spark';
      s.textContent = SPARK_G[(Math.random()*SPARK_G.length)|0];
      s.style.left = (e.clientX + (Math.random()*18-9)) + 'px';
      s.style.top  = (e.clientY + (Math.random()*18-9)) + 'px';
      s.style.color = SPARK_C[(Math.random()*SPARK_C.length)|0];
      s.style.fontSize = (9 + Math.random()*9) + 'px';
      document.body.appendChild(s);
      liveSpark++;
      s.addEventListener('animationend', function(){ s.remove(); liveSpark--; }, { once:true });
    }, { passive:true });
  }

  /* ---------- click star burst ---------- */
  function burstAt(x, y, n){
    for (let i = 0; i < n; i++){
      const p = document.createElement('i');
      p.className = 'burst';
      p.style.left = x + 'px';
      p.style.top = y + 'px';
      p.style.background = SPARK_C[(Math.random()*SPARK_C.length)|0];
      p.style.color = p.style.background;
      const a = Math.random()*Math.PI*2, d = 26 + Math.random()*56;
      p.style.setProperty('--bx', (Math.cos(a)*d).toFixed(1)+'px');
      p.style.setProperty('--by', (Math.sin(a)*d).toFixed(1)+'px');
      document.body.appendChild(p);
      p.addEventListener('animationend', function(){ p.remove(); }, { once:true });
    }
  }
  if (!RM){
    addEventListener('pointerdown', function(e){ burstAt(e.clientX, e.clientY, 7 + ((Math.random()*5)|0)); }, { passive:true });
  }

  /* ---------- 3D tilt on cards ---------- */
  if (FINE && !RM){
    Array.prototype.forEach.call(
      document.querySelectorAll('.dagShow,.aiCard,.login,.clock,.section .miniCard'),
      function(el){
        el.addEventListener('pointerenter', function(){ el.style.animation = 'none'; });
        el.addEventListener('pointermove', function(e){
          const r = el.getBoundingClientRect();
          const px = (e.clientX - r.left)/r.width - .5;
          const py = (e.clientY - r.top)/r.height - .5;
          el.style.transform = 'perspective(750px) rotateX(' + (-py*4.5).toFixed(2) + 'deg) rotateY(' + (px*5.5).toFixed(2) + 'deg)';
        });
        el.addEventListener('pointerleave', function(){ el.style.transform = ''; });
      }
    );
  }

  /* ---------- konami code easter egg ---------- */
  const KONAMI = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
  let kIdx = 0;
  addEventListener('keydown', function(e){
    if (/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
    const k = (e.key || '').length === 1 ? e.key.toLowerCase() : e.key;
    if (k === KONAMI[kIdx]){
      kIdx++;
      if (kIdx === KONAMI.length){
        kIdx = 0;
        const on = document.body.classList.toggle('konami');
        if (typeof toast === 'function') toast(on ? 'KONAMI ∞ unlocked · เปิดโหมดสีรุ้ง' : 'konami off · กลับโหมดปกติ', 'ok');
        if (on && !RM) burstAt(innerWidth/2, innerHeight/2, 40);
      }
    } else {
      kIdx = (k === KONAMI[0]) ? 1 : 0;
    }
  });
})();
