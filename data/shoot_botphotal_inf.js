const { chromium } = require('playwright');

(async () => {
  const b = await chromium.launch();
  const shots = [
    { url: 'http://127.0.0.1/airflow', file: 'data/shot_af_merged.png', act: null },
    { url: 'http://127.0.0.1/airflow', file: 'data/shot_af_tab_board.png', act: 'board' },
    { url: 'http://127.0.0.1/airflow', file: 'data/shot_af_tab_toolkit.png', act: 'toolkit' },
    { url: 'http://127.0.0.1/airflow-board', file: 'data/shot_af_board_only.png', act: null },
    { url: 'http://127.0.0.1/airflow-toolkit', file: 'data/shot_af_toolkit_only.png', act: null }
  ];
  let fail = 0;
  for (const s of shots) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await p.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForTimeout(2500);
    if (s.act) {
      await p.click(`#tabs button[data-pane="${s.act}"]`).catch(() => {});
      await p.waitForTimeout(2500);
    }
    /* The widget is the modal, not the old orb: root #bjRoot, launcher button
       #bjTab (pages/botphotal.js). The old #bj-orb probe found nothing on every
       shot, so this script reported ORB_MISSING no matter how healthy the page
       was. */
    const w = await p.evaluate(() => {
      const o = document.getElementById('bjRoot');
      if (!o) return { present: false };
      const t = document.getElementById('bjTab');
      const r = (t || o).getBoundingClientRect();
      return { present: true, w: Math.round(r.width), h: Math.round(r.height), tab: !!t, open: o.querySelector('#bjModal.open') !== null };
    });
    console.log(`${s.file} widget=${w.present} launcher=${w.tab} ${w.w}x${w.h} open=${w.open}`);
    if (!w.present) fail++;
    await p.screenshot({ path: s.file });
    await p.close();
  }
  await b.close();
  console.log(fail ? `PHOTAL_MISSING ${fail}` : 'PHOTAL_OK_ALL');
})();

// time: real 2026-12-16T04:04:06.143Z  |  warped 2026-12-16T04:04:30.767Z (+00:00:16.408)  |  5.0x  |  saved 16.408s  |  real 00:00:08.203  |  modelled 00:00:24.611  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
