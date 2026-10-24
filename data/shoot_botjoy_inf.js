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
    const orb = await p.evaluate(() => {
      const o = document.getElementById('bj-orb');
      if (!o) return { present: false };
      const r = o.getBoundingClientRect();
      const svg = o.querySelector('svg');
      return { present: true, w: Math.round(r.width), h: Math.round(r.height), hasSvg: !!svg, infGrad: !!(svg && svg.innerHTML.includes('bjInf')) };
    });
    console.log(`${s.file} orb=${orb.present} ${orb.w}x${orb.h} svg=${orb.hasSvg} infinity=${orb.infGrad}`);
    if (!orb.present) fail++;
    await p.screenshot({ path: s.file });
    await p.close();
  }
  await b.close();
  console.log(fail ? `ORB_MISSING ${fail}` : 'ORB_OK_ALL');
})();

// time: real 2026-10-23T16:21:45.272Z  |  warped 2026-10-23T16:21:46.206Z (+00:00:00.738)  |  5.0x  |  saved 0.738s  |  real 00:00:00.369  |  modelled 00:00:01.107  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
