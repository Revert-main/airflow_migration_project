'use strict';
/* ---------------------------------------------------------------------------
 * File        : ps_visual.cjs
 * Description : Render a run's evidence as images.
 *
 *   before_after.png  one axis per metric: a filled bar is what the probe
 *                     measured, a dashed marker is what the plan declares.
 *                     The marker is never a second bar, so the row reads as a
 *                     single comparison rather than two lists stacked up.
 *   plan.png          the pipeline as it executes, with UTC+7 clock times.
 *   timeline.gif      the same pipeline animated; a finished run ends on a
 *                     frame where every stage reads done.
 *
 * Input  : argv[2] = run bundle JSON, argv[3] = output dir, argv[4] = ffmpeg.exe
 * Output : plan.png, before_after.png, frame_NN.png, timeline.gif
 *
 * Rendering is chromium through the project's own playwright, fed SVG written
 * by hand. No graphviz, no mermaid, no canvas library, no build step: none of
 * those are installed here, and an SVG string always works.
 * ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [BUNDLE, OUTDIR, FFMPEG] = process.argv.slice(2);
if (!BUNDLE || !OUTDIR) {
    console.error('usage: node ps_visual.cjs <bundle.json> <outdir> [ffmpeg.exe]');
    process.exit(2);
}

/* ---------- theme ------------------------------------------------------- */
const PAL = {
    bg: '#0f1115', panel: '#161a22', grid: '#252a35', ink: '#e8eaed',
    dim: '#8b93a1', accent: '#4f7cff', good: '#3ddc97', warn: '#ffb454',
    bad: '#ff5c5c', target: '#b47cff',
};
const TZ = 'UTC+7';
const BOX_W = 168;
const BOX_H = 92;
const GAP = 32;
const PAD_L = 28;

const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const num = (v, digits = 1) =>
    (v == null || Number.isNaN(Number(v)) ? 'n/a' : Number(v).toFixed(digits));

/* Every clock in these images is UTC+7: the project runs on Bangkok time and
 * they are read next to Airflow, which shows UTC+7. */
const clock = (iso) => {
    const m = String(iso || '').match(/(\d{2}:\d{2}:\d{2})/);
    return m ? m[1] : '--:--:--';
};
const stamp = (iso) => (iso ? `${clock(iso)} ${TZ}` : 'not set');

/* ---------- bundle ------------------------------------------------------ */
fs.mkdirSync(OUTDIR, { recursive: true });
const run = JSON.parse(fs.readFileSync(BUNDLE, 'utf8'));
const steps = run.plan && run.plan.length ? run.plan : [];
const finished = run.finished === true;

/* ---------- shared page furniture --------------------------------------- */
function document_(title, subtitle, badges, body, w, h) {
    let cursor = w - PAD_L;
    const badgeXml = badges.map(({ label, color }) => {
        cursor -= 112;
        const xml = `<rect x="${cursor}" y="24" width="112" height="26" rx="13" fill="${color}" opacity="0.18" stroke="${color}"/>`
            + `<text x="${cursor + 56}" y="42" text-anchor="middle" font-family="Segoe UI,sans-serif" font-size="12" font-weight="600" fill="${color}">${esc(label)}</text>`;
        cursor -= 6;
        return xml;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`
        + `<rect width="${w}" height="${h}" fill="${PAL.bg}"/>`
        + `<text x="${PAD_L}" y="40" font-family="Segoe UI,sans-serif" font-size="21" fill="${PAL.ink}" font-weight="600">${esc(title)}</text>`
        + `<text x="${PAD_L}" y="64" font-family="Segoe UI,sans-serif" font-size="13" fill="${PAL.dim}">${esc(subtitle)}</text>`
        + badgeXml + body + '</svg>';
}

/* A row of pipeline boxes joined by arrows. `stateOf` decides how far the run
 * has got, so the plan and the timeline cannot disagree about ordering. */
function pipeline(y, stateOf) {
    const n = Math.max(steps.length, 1);
    let out = '';
    for (let i = 0; i < n - 1; i += 1) {
        const x1 = PAD_L + i * (BOX_W + GAP) + BOX_W;
        const x2 = x1 + GAP;
        const lit = stateOf(i) === 'done';
        out += `<line x1="${x1}" y1="${y + BOX_H / 2}" x2="${x2}" y2="${y + BOX_H / 2}" stroke="${lit ? PAL.accent : PAL.grid}" stroke-width="2"/>`;
        out += `<polygon points="${x2 - 7},${y + BOX_H / 2 - 5} ${x2},${y + BOX_H / 2} ${x2 - 7},${y + BOX_H / 2 + 5}" fill="${lit ? PAL.accent : PAL.grid}"/>`;
    }
    steps.forEach((step, i) => {
        const x = PAD_L + i * (BOX_W + GAP);
        const state = step.ok === false ? 'failed' : stateOf(i);
        const color = { done: PAL.good, running: PAL.accent, failed: PAL.bad }[state] || PAL.grid;
        const ink = state === 'queued' ? PAL.dim : PAL.ink;
        out += `<rect x="${x}" y="${y}" width="${BOX_W}" height="${BOX_H}" rx="10" fill="${PAL.panel}" stroke="${color}" stroke-width="${state === 'running' ? 2.5 : 1.5}"/>`;
        out += `<text x="${x + 12}" y="${y + 24}" font-family="Segoe UI,sans-serif" font-size="14" fill="${ink}" font-weight="600">${i + 1}. ${esc(step.stage)}</text>`;
        out += `<text x="${x + 12}" y="${y + 44}" font-family="Consolas,monospace" font-size="11.5" fill="${PAL.dim}">${esc(step.detail)}</text>`;
        out += `<text x="${x + 12}" y="${y + 63}" font-family="Consolas,monospace" font-size="11.5" fill="${PAL.dim}">${esc(clock(step.ended_at || step.started_at || step.scheduled_at))} ${TZ}</text>`;
        out += `<text x="${x + 12}" y="${y + 81}" font-family="Consolas,monospace" font-size="11.5" fill="${color}">${state} ${num(step.ms, 0)}ms</text>`;
        if (state === 'running') {
            out += `<circle cx="${x + BOX_W - 16}" cy="${y + 20}" r="5" fill="${PAL.accent}">`
                + `<animate attributeName="opacity" values="1;0.2;1" dur="1s" repeatCount="indefinite"/></circle>`;
        }
    });
    return out;
}

const pipelineWidth = (n) => PAD_L * 2 + n * BOX_W + (n - 1) * GAP;

/* ---------- 1. before / after ------------------------------------------ */
/* SPEC is the single source for which metrics get drawn and under which key
 * each is read. Adding a metric here is the only edit needed: a key that is
 * present in `targets` but misspelled in SPEC is reported at the bottom of the
 * page rather than silently dropped, which is how the free-RAM row went
 * missing once already. */
const SPEC = [
    { key: 'free_ram_gb', label: 'free RAM', digits: 2, unit: 'GB', dir: 'up' },
    { key: 'dag_files', label: 'DAG files', digits: 0, unit: 'files', dir: 'up' },
    { key: 'schedule_rows', label: 'schedule rows', digits: 0, unit: 'rows', dir: 'up' },
    { key: 'ps_runs_per_day', label: 'PowerShell runs/day', digits: 0, unit: 'runs', dir: 'up' },
    { key: 'opencode_agents', label: 'agents wired', digits: 0, unit: 'agents', dir: 'up' },
    { key: 'visuals', label: 'visual artifacts', digits: 0, unit: 'files', dir: 'up' },
];

function targetRows() {
    const current = run.current || {};
    const targets = run.targets || {};
    return SPEC
        .filter((s) => targets[s.key] != null)
        .map((s) => ({ ...s, measured: current[s.key], target: targets[s.key] }));
}

function orphanTargets() {
    const known = new Set(SPEC.map((s) => s.key));
    return Object.keys(run.targets || {}).filter((k) => !known.has(k));
}

function verdict(row) {
    if (row.measured == null) return { code: 'unknown', color: PAL.dim, text: 'not measured' };
    const gap = row.target - row.measured;
    if (gap === 0) return { code: 'met', color: PAL.good, text: 'at target' };
    if ((gap > 0) === (row.dir === 'up')) {
        return { code: 'short', color: PAL.warn, text: `gap ${num(Math.abs(gap), row.digits)} ${row.unit}`.trim() };
    }
    return { code: 'over', color: PAL.good, text: `over by ${num(Math.abs(gap), row.digits)} ${row.unit}`.trim() };
}

function beforeAfter() {
    const rows = targetRows();
    const orphans = orphanTargets();
    const rowH = 64;
    const y0 = 156;
    const labelX = PAD_L;
    const axisX = PAD_L + 216;
    const axisW = 452;
    const gapX = 1152;
    const w = 1180;
    const h = y0 + rows.length * rowH + 96 + (orphans.length ? 26 : 0);
    const short = rows.filter((r) => verdict(r).code === 'short').length;
    const barH = 18;

    let body = '';
    // legend: one bar shape, one marker shape, matching what the rows use
    body += `<rect x="${labelX}" y="86" width="26" height="12" rx="3" fill="${PAL.accent}"/>`;
    body += `<text x="${labelX + 34}" y="96" font-family="Segoe UI,sans-serif" font-size="13" fill="${PAL.dim}">before, measured by the probe</text>`;
    body += `<line x1="${labelX + 300}" y1="86" x2="${labelX + 300}" y2="104" stroke="${PAL.target}" stroke-width="2.5" stroke-dasharray="4 3"/>`;
    body += `<text x="${labelX + 312}" y="96" font-family="Segoe UI,sans-serif" font-size="13" fill="${PAL.dim}">after, declared by the plan (not measured yet)</text>`;

    rows.forEach((row, i) => {
        const top = y0 + i * rowH;
        const barY = top + 10;
        const mid = barY + barH / 2;
        const v = verdict(row);
        const scale = Math.max(row.measured || 0, row.target || 0) || 1;
        const barLen = Math.round(((row.measured || 0) / scale) * axisW);
        const markX = axisX + Math.round((row.target / scale) * axisW);

        body += `<text x="${labelX}" y="${mid + 5}" font-family="Segoe UI,sans-serif" font-size="14" fill="${PAL.ink}">${esc(row.label)}</text>`;

        // axis track, so an empty row still shows the scale it sits on
        body += `<rect x="${axisX}" y="${barY}" width="${axisW}" height="${barH}" rx="3" fill="${PAL.panel}"/>`;
        if (barLen > 0) {
            body += `<rect x="${axisX}" y="${barY}" width="${barLen}" height="${barH}" rx="3" fill="${PAL.accent}"/>`;
        }
        body += `<text x="${axisX + axisW + 14}" y="${mid + 5}" font-family="Consolas,monospace" font-size="13" fill="${row.measured == null ? PAL.dim : PAL.ink}">${esc(num(row.measured, row.digits))} ${esc(row.unit)}</text>`;

        // the target is a marker on the same axis, never a second bar
        body += `<line x1="${markX}" y1="${barY - 7}" x2="${markX}" y2="${barY + barH + 7}" stroke="${PAL.target}" stroke-width="2.5" stroke-dasharray="4 3"/>`;
        body += `<text x="${gapX}" y="${mid + 5}" text-anchor="end" font-family="Consolas,monospace" font-size="13" fill="${v.color}">${esc(v.text)}</text>`;
        body += `<line x1="${labelX}" y1="${top + rowH - 10}" x2="${w - PAD_L}" y2="${top + rowH - 10}" stroke="${PAL.grid}" stroke-width="1"/>`;
    });

    body += `<text x="${labelX}" y="${h - 50}" font-family="Segoe UI,sans-serif" font-size="13" fill="${PAL.dim}">measured by ${esc(run.probe_script || 'ps_probe.ps1')} - probe ${esc(run.probe_id || '')} at ${esc(stamp(run.measured_at))}</text>`;
    body += `<text x="${labelX}" y="${h - 28}" font-family="Segoe UI,sans-serif" font-size="13" fill="${PAL.dim}">targets declared in ${esc(run.targets_file || 'the plan file')} - they are promises, not readings</text>`;
    if (orphans.length) {
        body += `<text x="${labelX}" y="${h - 8}" font-family="Consolas,monospace" font-size="12" fill="${PAL.warn}">not drawn, no row declares them: ${esc(orphans.join(', '))}</text>`;
    }

    return document_(
        `Before / after - ${run.title || 'run'}`,
        `left of each marker is this machine now, at ${stamp(run.measured_at)} on ${run.host || 'this host'}`,
        [{ label: short ? `${short} SHORT` : 'TARGETS MET', color: short ? PAL.warn : PAL.good }],
        body, w, h,
    );
}

/* ---------- 2. work plan ------------------------------------------------ */
function plan() {
    const n = Math.max(steps.length, 1);
    const y = 104;
    const h = y + BOX_H + 96;
    const total = steps.reduce((sum, s) => sum + (s.ms || 0), 0);
    let body = pipeline(y, () => (finished ? 'done' : 'queued'));
    body += `<text x="${PAD_L}" y="${y + BOX_H + 36}" font-family="Segoe UI,sans-serif" font-size="13" fill="${PAL.ink}">total task time ${num(total, 0)}ms - ${finished ? `finished at ${stamp(run.finished_at)}` : 'not finished'}</text>`;
    return document_(
        `Work plan - ${run.run_id || 'run'}`,
        `${run.dag_id || ''} - scheduled ${stamp(run.scheduled_at)} - agent ${run.agent || '?'} / ${run.model || '?'}`,
        [{ label: finished ? 'DONE' : 'IN PROGRESS', color: finished ? PAL.good : PAL.accent }],
        body, pipelineWidth(n), h,
    );
}

/* ---------- 3. timeline frames ------------------------------------------ */
function timeline(frame) {
    const n = Math.max(steps.length, 1);
    const shown = Math.min(frame + 1, n);
    const lastFrame = finished && frame === n - 1;
    const y = 152;
    const h = y + BOX_H + 150;
    const pct = Math.round((shown / n) * 100);
    const elapsed = steps.slice(0, shown).reduce((sum, s) => sum + (s.ms || 0), 0);
    const w = pipelineWidth(n);
    const stateOf = (i) => {
        if (finished || i < shown - 1) return 'done';
        return i === shown - 1 && !lastFrame ? 'running' : 'done';
    };

    let body = '';
    body += `<rect x="${PAD_L}" y="82" width="${w - PAD_L * 2}" height="10" rx="5" fill="${PAL.grid}"/>`;
    body += `<rect x="${PAD_L}" y="82" width="${Math.round(((w - PAD_L * 2) * pct) / 100)}" height="10" rx="5" fill="${lastFrame ? PAL.good : PAL.accent}"/>`;
    body += `<text x="${PAD_L}" y="114" font-family="Consolas,monospace" font-size="13" fill="${PAL.dim}">${pct}%${finished ? ` - run finished ${stamp(run.finished_at)}` : ` - frame ${frame + 1}/${n}`}</text>`;
    body += pipeline(y, stateOf);
    body += `<text x="${PAD_L}" y="${y + BOX_H + 42}" font-family="Segoe UI,sans-serif" font-size="14" fill="${PAL.ink}">elapsed through stage ${shown}: ${num(elapsed, 0)}ms</text>`;
    body += `<text x="${PAD_L}" y="${y + BOX_H + 66}" font-family="Consolas,monospace" font-size="13" fill="${PAL.dim}">ps exit ${esc(run.ps_exit)} - tokens ${esc(run.tokens_total)} - ${esc(run.model)}</text>`;
    if (lastFrame) {
        body += `<rect x="${PAD_L}" y="${y + BOX_H + 84}" width="${w - PAD_L * 2}" height="34" rx="8" fill="${PAL.good}" opacity="0.14" stroke="${PAL.good}"/>`;
        body += `<text x="${w / 2}" y="${y + BOX_H + 106}" text-anchor="middle" font-family="Segoe UI,sans-serif" font-size="14" font-weight="600" fill="${PAL.good}">All ${n} stages done at ${esc(stamp(run.finished_at))}</text>`;
    }
    return document_(
        `Timeline - stage ${shown} of ${n}${lastFrame ? ' - complete' : ''}`,
        `${run.dag_id || ''} - run ${run.run_id || ''} - clock is ${TZ}`,
        [{ label: finished ? 'COMPLETE' : `STAGE ${shown}/${n}`, color: finished ? PAL.good : PAL.accent }],
        body, w, h,
    );
}

/* ---------- render ------------------------------------------------------ */
/* One page per document, viewport sized to the SVG: a fixed viewport leaves
 * dead space under the drawing. */
async function shoot(page, svg, outDir, file) {
    const w = Number(/width="(\d+)"/.exec(svg)[1]);
    const h = Number(/height="(\d+)"/.exec(svg)[1]);
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<body style="margin:0;background:${PAL.bg}">${svg}</body>`);
    const full = path.join(outDir, file);
    await page.screenshot({ path: full });
    return full;
}

function sizeOf(file) {
    const full = path.join(OUTDIR, file);
    return fs.existsSync(full) ? Math.round(fs.statSync(full).size / 1024) : 0;
}

function makeGif(outDir, frames) {
    if (!FFMPEG || !fs.existsSync(FFMPEG)) return null;
    const list = path.join(outDir, 'frames.txt');
    const name = (i) => `frame_${String(i).padStart(2, '0')}.png`;
    fs.writeFileSync(list, frames.map((i) => `file '${name(i)}'\nduration 1.2\n`).join('')
        + `file '${name(frames[frames.length - 1])}'\n`);
    execFileSync(FFMPEG, [
        '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
        '-vf', 'fps=1,scale=980:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
        path.join(outDir, 'timeline.gif'),
    ], { stdio: 'pipe' });
    return 'timeline.gif';
}

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });

    await shoot(page, plan(), OUTDIR, 'plan.png');
    await shoot(page, beforeAfter(), OUTDIR, 'before_after.png');

    const frames = steps.map((_, i) => i);
    const made = ['plan.png', 'before_after.png'];
    for (const i of frames) {
        const file = `frame_${String(i).padStart(2, '0')}.png`;
        made.push(file);
        await shoot(page, timeline(i), OUTDIR, file);
    }
    await browser.close();

    try {
        const gif = makeGif(OUTDIR, frames.length ? frames : [0]);
        if (gif) made.push(gif);
    } catch (e) {
        console.error(`gif failed: ${(e.stderr ? e.stderr.toString() : e.message).slice(0, 300)}`);
    }

    console.log(`VISUALS ${made.length}: ${made.map((f) => `${f}=${sizeOf(f)}KiB`).join(' ')}`);
})().catch((e) => {
    console.error(`FAILED ${e.stack}`);
    process.exit(1);
});