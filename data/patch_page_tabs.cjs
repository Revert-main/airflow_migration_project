'use strict';

/* Rewrites the assistant page's layout: a sliding, tabbed side panel with a three-line
   handle, and a conversation column that is deliberately smaller than the panel.

   What the user asked for, and what it means in the markup:
     - the rail becomes a slide-over drawer, not a fixed column
     - a ⋯ handle (three lines) opens and closes it
     - its content is tabbed: layers / memory / registry / samples
     - the chat area is small, so the panels have room

   The small chat is the part worth explaining. The panel is where the machine's state
   lives — 14 layers, memory counts, the model list — and none of it is a conversation.
   Giving the chat the whole width meant scrolling a page of numbers to get to a text box.
   So the layout is a narrow conversation and a wide panel, and the panel is what you
   look at while you wait.

   Run: node data/patch_page_tabs.cjs [--dry] */

const fs = require('fs');
const path = require('path');

const P = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'pages', 'wt-assistant.html');
const DRY = process.argv.includes('--dry');
let c = fs.readFileSync(P, 'utf8');

const edits = [];

/* ---- 1. the grid becomes a drawer + a narrow conversation ---------------- */

edits.push({
    name: 'layout grid',
    from: '#wrap{display:grid;grid-template-columns:270px 1fr;height:calc(100% - 61px)}',
    to: `#wrap{display:grid;grid-template-columns:1fr 420px;height:calc(100% - 61px)}

/* The panel is a drawer, not a column. Closed it is 420px wide and holds the machine's
   state; open it slides over the conversation from the right and is 560px, which is
   enough for a list of layers with their paths on one line. The conversation keeps a
   deliberate share of the width rather than taking what is left, because the panel is
   what you read while a 3.4 token/s model is thinking. */
#wrap.rail-open{grid-template-columns:1fr 560px}`
});

/* ---- 2. the rail becomes the drawer -------------------------------------- */

edits.push({
    name: 'rail as drawer',
    from: `#rail{
  border-right:1px solid var(--line);padding:18px 16px;overflow:auto;
  background:rgba(17,24,37,.5);
}`,
    to: `#rail{
  border-left:1px solid var(--line);padding:14px 16px 18px;overflow:auto;
  background:rgba(17,24,37,.72);backdrop-filter:blur(10px);
  display:flex;flex-direction:column;min-width:0;
}

/* Tabs. One panel visible at a time: four lists stacked in 420px means every one of
   them is a scroll. Tabs keep the conversation column's height budget for the thing
   that is actually being read. */
#rail-tabs{display:flex;gap:2px;margin:0 0 12px;flex:0 0 auto}
#rail-tabs button{
  flex:1;padding:7px 4px;border:1px solid transparent;border-radius:7px;
  background:transparent;color:var(--ink-faint);cursor:pointer;
  font:600 10px/1.2 var(--sans);letter-spacing:.04em;
}
#rail-tabs button:hover{color:var(--ink-dim);background:rgba(255,255,255,.03)}
#rail-tabs button.on{background:var(--panel-2);border-color:var(--line-hot);color:var(--ink)}
#rail-tabs .n{display:block;font:500 9px/1.3 var(--mono);color:var(--ink-faint);margin-top:2px}

#rail-panels{flex:1 1 auto;min-height:0;overflow:auto}
#rail-panels > section{display:none}
#rail-panels > section.on{display:block}

/* The three-line handle. Placed on the boundary so it reads as a door edge, and kept
   in the flow rather than fixed, so it cannot overlap the composer. */
#grip{
  position:absolute;left:0;top:50%;transform:translate(-50%,-50%);
  width:22px;height:64px;border:1px solid var(--line-hot);border-radius:11px;
  background:var(--panel);display:flex;align-items:center;justify-content:center;
  cursor:pointer;z-index:20;padding:0;
}
#grip:hover{border-color:var(--accent-2)}
#grip span{display:block;width:10px;height:2px;background:var(--ink-dim);border-radius:2px}
#grip span + span{margin-top:3px}
#grip[aria-expanded="true"]{background:var(--panel-2);border-color:var(--accent-2)}`
});

/* ---- 3. the conversation column ----------------------------------------- */

edits.push({
    name: 'narrow chat',
    from: '#main{display:flex;flex-direction:column;min-width:0}',
    to: `#main{display:flex;flex-direction:column;min-width:0;position:relative}
#main .measurer{display:none}`
});

edits.push({
    name: 'log padding',
    from: '#log{flex:1;overflow:auto;padding:26px 34px 8px;scroll-behavior:smooth}',
    to: '#log{flex:1;overflow:auto;padding:18px 22px 8px;scroll-behavior:smooth}'
});

edits.push({
    name: 'composer padding',
    from: `#composer{
  border-top:1px solid var(--line);background:rgba(11,15,22,.86);
  padding:16px 34px 20px;backdrop-filter:blur(8px);
}`,
    to: `#composer{
  border-top:1px solid var(--line);background:rgba(11,15,22,.86);
  padding:10px 22px 12px;backdrop-filter:blur(8px);
}`
});

/* ---- 4. the responsive rule stops hiding the panel ----------------------- */

edits.push({
    name: 'small screens',
    from: `#rail{display:none}`,
    to: `#wrap{grid-template-columns:1fr 0}
  #rail{position:fixed;right:0;top:61px;bottom:0;width:min(92vw,420px);z-index:30;
    transform:translateX(100%);transition:transform .22s ease}
  #wrap.rail-open #rail{transform:none}`
});

let applied = 0;
for (const e of edits) {
    if (c.includes(e.from)) { c = c.replace(e.from, e.to); applied++; }
    else console.log('  NOT FOUND: ' + e.name);
}

/* ---- 5. the markup: handle, tabs, panels -------------------------------- */

const railOld = /<aside id="rail">[\s\S]*?<\/aside>/;
const railNew = `<button id="grip" aria-expanded="true" aria-controls="rail" title="เปิด/ปิดแผงข้อมูล">
        <span></span><span></span><span></span>
      </button>

    <aside id="rail">
      <div id="rail-tabs" role="tablist">
        <button data-tab="layers" class="on" role="tab">ชั้นข้อมูล<span class="n" data-count="layers">…</span></button>
        <button data-tab="memory" role="tab">ความจำ<span class="n" data-count="memory">…</span></button>
        <button data-tab="registry" role="tab">registry<span class="n" data-count="registry">…</span></button>
        <button data-tab="samples" role="tab">ถามตัวอย่าง<span class="n" data-count="samples">…</span></button>
      </div>
      <div id="rail-panels">
        <section data-panel="layers" class="on">
          <h3>ชั้นข้อมูลที่อ่านไว้</h3>
          <div id="layers"></div>
        </section>
        <section data-panel="memory">
          <h3>ความจำ</h3>
          <div id="memory"></div>
        </section>
        <section data-panel="registry">
          <h3>registry</h3>
          <div id="registry"></div>
        </section>
        <section data-panel="samples">
          <h3>ถามตัวอย่าง</h3>
          <div id="samples"></div>
        </section>
      </div>
    </aside>`;

if (railOld.test(c)) { c = c.replace(railOld, railNew); applied++; }
else console.log('  NOT FOUND: rail markup');

if (!DRY) fs.writeFileSync(P, c);
console.log('  ' + (DRY ? 'would apply ' : 'applied ') + applied + ' of ' + (edits.length + 1) + ' edits to ' + path.basename(P));

// time: real 2026-12-16T04:04:06.027Z  |  warped 2026-12-16T04:04:30.416Z (+00:00:16.174)  |  5.0x  |  saved 16.174s  |  real 00:00:08.087  |  modelled 00:00:24.261  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
