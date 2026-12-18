'use strict';

/* Adds the studio panel to the assistant page: five stages, the order they run in, a
   place to type the brief, and a canvas that draws the program graph.
   Run: node data/cd_airflow.cjs -t 60 patch_studio_ui.cjs [--dry] */

const fs = require('fs');
const path = require('path');
const DRY = process.argv.includes('--dry');

const PAGE = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'pages', 'wt-assistant.html');
const JS = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'studio.js');

let h = fs.readFileSync(PAGE, 'utf8');
if (h.includes('id="studio"')) {
    console.log('  already patched');
    process.exit(0);
}

/* ---- the tab, in the strip and in the panels -------------------------- */

h = h.replace(
    '<button data-tab="samples" role="tab">ถามตัวอย่าง<span class="n" data-count="samples">…</span></button>',
    '<button data-tab="studio" role="tab">studio<span class="n" data-count="studio">…</span></button>\n' +
    '        <button data-tab="samples" role="tab">ถามตัวอย่าง<span class="n" data-count="samples">…</span></button>'
);

h = h.replace(
    `        <section data-panel="samples">
          <h3>ถามตัวอย่าง</h3>
          <div id="samples"></div>
        </section>`,
    `        <section data-panel="studio">
          <h3>studio — ทำของใหม่</h3>
          <p class="note">โจทย์ก่อน → ดูแผน/แผนผังก่อน → โค้ดจริงเป็นขั้นสุดท้าย
            โค้ดที่ได้เป็น<b>ข้อเสนอ</b> ยังไม่ถูกเขียนลงไฟล์</p>
          <input id="st-question" class="mini" placeholder="โจทย์ เช่น หน้าเว็บสถานะ Airflow">
          <div id="st-brief"></div>
          <div id="st-stages"></div>
          <div id="st-out"></div>
          <div id="st-graph"></div>
        </section>
        <section data-panel="samples">
          <h3>ถามตัวอย่าง</h3>
          <div id="samples"></div>
        </section>`
);

/* ---- the styles ------------------------------------------------------- */

h = h.replace('</style>', `
/* the studio */
#rail .note{font:500 11px/1.5 var(--sans);color:var(--ink-faint);margin:6px 0 10px}
#rail .note b{color:var(--ink-dim)}
#rail input.st-in,#rail textarea.st-in{
  width:100%;padding:7px 9px;margin:0 0 8px;border-radius:7px;
  border:1px solid var(--line);background:var(--panel);color:var(--ink);
  font:500 12px/1.45 var(--sans);
}
#rail input.st-in:focus,#rail textarea.st-in:focus{outline:none;border-color:var(--line-hot)}
#st-brief .mini{margin:4px 0 8px}
#st-brief button{
  display:block;width:100%;text-align:left;margin-bottom:4px;padding:8px 10px;
  border-radius:7px;border:1px solid var(--line);background:var(--panel);
  color:var(--ink-dim);cursor:pointer;font:600 11px/1.3 var(--sans);
}
#st-brief button:hover{border-color:var(--line-hot);color:var(--ink)}
#st-brief button.on{background:var(--panel-2);border-color:var(--accent);color:var(--ink)}
#st-brief .sub{display:block;font:500 10px/1.4 var(--mono);color:var(--ink-faint);margin-top:3px}
#st-brief button:disabled{opacity:.5;cursor:not-allowed}
#st-out{margin-top:8px}
#st-out pre{
  margin:0;padding:9px;border-radius:7px;background:var(--panel);
  border:1px solid var(--line);font:500 10.5px/1.5 var(--mono);
  color:var(--ink-dim);max-height:260px;overflow:auto;white-space:pre-wrap;
  word-break:break-word;
}
#st-out .err{color:var(--hot);border-color:rgba(255,122,156,.35)}

/* the graph is drawn here: the panel is 420-560px, so the layout is deliberately
   vertical — a left-to-right tree needs more width than there is, and a squashed one
   cannot be read. */
#st-graph{margin-top:8px}
#st-graph svg{width:100%;height:auto;display:block;background:var(--panel);
  border:1px solid var(--line);border-radius:8px}
#st-graph .n-box{stroke:var(--line-hot);stroke-width:1.2}
#st-graph .n-start .n-box{stroke:var(--accent)}
#st-graph .n-end .n-box{stroke:var(--hot)}
#st-graph .n-decision .n-box{stroke:var(--warm)}
#st-graph .n-data .n-box{stroke:var(--accent-2)}
#st-graph text{font:500 9px var(--mono);fill:var(--ink-dim)}
#st-graph .e{stroke:var(--line-hot);stroke-width:1.2;fill:none}
#st-graph .elabel{font:500 8px var(--mono);fill:var(--ink-faint)}
#st-graph .legend{font:500 8.5px var(--mono);fill:var(--ink-faint)}
</style>`);

/* ---- the client ------------------------------------------------------- */

h = h.replace('<script src="/whatisthis.js"></script>',
    '<script src="/whatisthis.js"></script>\n  <script src="/studio.js" defer></script>');

if (!DRY) {
    fs.writeFileSync(PAGE, h);
    console.log('  page patched: a studio tab, its styles, and the client');
} else {
    console.log('  (dry run) page would be patched');
}

/* ---- the client file --------------------------------------------------- */

if (fs.existsSync(JS) && !DRY) {
    console.log('  studio.js already exists, left alone');
} else if (!DRY) {
    fs.writeFileSync(JS, fs.readFileSync(path.join(__dirname, 'studio_client_body.cjs'), 'utf8'));
    console.log('  studio.js written from studio_client_body.cjs');
}

// time: real 2026-12-16T04:04:06.027Z  |  warped 2026-12-16T04:04:30.419Z (+00:00:16.176)  |  5.0x  |  saved 16.176s  |  real 00:00:08.087  |  modelled 00:00:24.263  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
