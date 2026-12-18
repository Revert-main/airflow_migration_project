'use strict';

/**
 * botphotal_studio_run — one studio stage, from the command line.
 *
 * The DAG calls this, and so does the page. One implementation of "make a thing" rather
 * than two, because two would drift and the DAG would end up testing something the user
 * never runs.
 *
 *   node data/botphotal_studio_run.cjs --stage brief     --run my-run
 *   node data/botphotal_studio_run.cjs --stage plan      --run my-run --question "..."
 *   node data/botphotal_studio_run.cjs --stage code      --run my-run
 *
 * Stages are chained through the run directory, not through memory: a stage reads what
 * the previous stage wrote to disk. That is what makes a DAG retry correct — the second
 * attempt at `plan` sees the brief the first attempt wrote, without the brief being
 * re-paid for.
 *
 * Results land in `infinity_memory/botphotal_studio/<run>/<stage>.json` and the last line of
 * stdout is a single JSON object, which is what the DAG parses. One line, at the end,
 * parseable without a YAML-in-disguise.
 */

const fs = require('fs');
const path = require('path');
const ts = require('./timesession.cjs');

const PROJECT = path.join(__dirname, '..');
const MOD = path.join(PROJECT, 'chocolate_server', 'whatisthis');
const OUT_ROOT = path.join(PROJECT, 'infinity_memory', 'botphotal_studio');
const INDEX = path.join(PROJECT, 'infinity_memory', 'wt_index');

/* ------------------------------------------------------------------ args */

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
    const i = argv.indexOf(name);
    return (i >= 0 && argv[i + 1] !== undefined) ? argv[i + 1] : dflt;
};
const STAGE = arg('--stage', '');
const RUN = arg('--run', 'adhoc');
const QUESTION = arg('--question', '');

if (!STAGE) {
    console.error('usage: node data/botphotal_studio_run.cjs --stage <id> [--run <id>] [--question "..."]');
    process.exit(2);
}

/* ------------------------------------------------------------------ storage */

const runDir = path.join(OUT_ROOT, RUN.replace(/[:+]/g, '_'));
const stageFile = (s) => path.join(runDir, s + '.json');

function readStage(s) {
    try { return JSON.parse(fs.readFileSync(stageFile(s), 'utf8')); } catch (e) { return null; }
}
function writeStage(s, value) {
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(stageFile(s), JSON.stringify(value, null, 2), 'utf8');
    return stageFile(s);
}

/* The brief a later stage builds on, read from disk rather than from memory, so a retry
   of a single task does not need the earlier tasks to have run in the same process. */
function briefText() {
    const b = readStage('brief');
    if (!b) return '';
    const d = b.data || b;
    return [
        d.summary, 'เป้าหมาย: ' + (d.goal || ''), 'กลุ่มผู้ใช้: ' + (d.audience || ''),
        'ข้อจำกัด: ' + (d.constraints || []).join('; '),
        'เสร็จเมื่อ: ' + (d.done_when || []).join('; ')
    ].filter(Boolean).join('\n');
}

/* ------------------------------------------------------------------ run */

/* Progress goes to stderr and never to stdout. The DAG parses the last line of stdout as
 * JSON, and a progress line printed there would be parsed as a result — the stage would
 * report the model's answer a minute before there was one. stderr is the log stream, and
 * an operator watching a run that takes minutes needs to see it move. */
const started = Date.now();
function progress (what) {
    const s = Math.round((Date.now() - started) / 1000);
    console.error('[' + String(s).padStart(4, ' ') + 's] ' + STAGE + ': ' + what);
}

(async () => {
    const session = ts.start();
    let payload = { stage: STAGE, ok: false };

    try {
        progress('loading the knowledge index');
        const studio = require(path.join(MOD, 'studio.cjs'));
        const knowledge = require(path.join(MOD, 'knowledge.cjs'));
        const loaded = knowledge.load(INDEX);
        const state = loaded ? loaded.state : null;

        if (!state) {
            payload.error = 'no knowledge index at ' + INDEX;
            console.log(JSON.stringify(payload));
            return;
        }
        // The document count lives in docList/docs. It read 0 before because the guess
        // looked for `documents`, a field that exists in the health payload and not in
        // the loaded state — a progress line that reports zero while the stage is
        // demonstrably retrieving from thousands of documents is worse than no line.
        const docCount = (state.docList && state.docList.length) ||
                         (state.docs ? Object.keys(state.docs).length : 0);
        progress('index has ' + docCount + ' documents');

        /* Retrieval grounds the stage in the real machine, which is what stops the model
           naming files that do not exist. `code` gets more of them because it is the one
           that has to match the conventions. */
        progress('retrieving excerpts');
        const query = QUESTION || briefText().slice(0, 300) || STAGE;
        const found = knowledge.search(state, query, STAGE === 'code' ? 6 : 4);
        progress('got ' + (found.hits || []).length + ' excerpts');

        const prior = readStage('plan') || readStage('storyboard');
        const priorText = prior
            ? JSON.stringify(prior.data || prior).slice(0, 2000)
            : '';

        /* The model call is the slow part by a wide margin — this box decodes at a few
           tokens per second — so it is the point at which silence is expected, and the
           one an operator watching the log needs to be told about. */
        progress('calling the model (this is the slow part)');
        const result = await studio.runStage(STAGE, {
            question: QUESTION,
            brief: briefText(),
            prior: STAGE === 'code' ? priorText : '',
            hits: (found.hits || []).slice(0, STAGE === 'code' ? 6 : 4),
            state,
            completed: {
                brief: STAGE === 'brief' || !!readStage('brief'),
                storyboard: !!readStage('storyboard'),
                plan: !!readStage('plan'),
                graph: !!readStage('graph')
            },
            maxTokens: STAGE === 'brief' ? 700 : (STAGE === 'code' ? 2200 : 1000),
            preferModel: process.env.BOTPHOTAL_PREFER_MODEL
                || 'opencode/crouton-alpha-free',
            /* timesession warps this process's clock (5x), so a timer of N ms
               fires at N/factor real milliseconds -- a plain 120000 left the
               model 24 real seconds to answer. The DAG passes the budget in
               real ms; multiplying by the running factor restores it. */
            totalMs: Math.round(
                (Number(process.env.BOTPHOTAL_MODEL_REAL_MS) > 0
                    ? Number(process.env.BOTPHOTAL_MODEL_REAL_MS) : 120000)
                * ((session && Number(session.running)) || 1))
        });

        if (!result.ok) {
            progress('the stage did not validate: ' + (result.error || 'stage failed'));
            payload.error = result.error || 'stage failed';
            payload.modelError = result.modelError;
            payload.raw = result.raw;
            payload.validation = result.validation;
            /* written even on failure: a refusal is a result, and losing it means the same
               failure is paid for again on the next run with no memory of why */
            payload.path = writeStage(STAGE, payload);
            console.log(JSON.stringify(payload));
            process.exitCode = 1;
            return;
        }

        const d = result.data || {};
        const summary = {
            stage: STAGE,
            ok: true,
            run: RUN,
            at: new Date().toISOString(),
            ms: result.ms,
            model: result.model,
            backend: result.backend
        };
        if (STAGE === 'brief') { summary.summary = d.summary; summary.goals = d.done_when || []; }
        if (STAGE === 'storyboard') { summary.title = d.title; summary.shots = (d.shots || []).length; summary.seconds = d.lengthSeconds; }
        if (STAGE === 'plan') { summary.steps = (d.steps || []).length; summary.before = (d.before_you_start || []).length; }
        if (STAGE === 'graph') { summary.nodes = (d.nodes || []).length; summary.edges = (d.edges || []).length; }
        if (STAGE === 'code') { summary.files = (d.files || []).map((f) => f.path); summary.language = d.language; }
        if (result.files) {
            summary.verifiedFiles = result.files.kept.length;
            summary.rejectedFiles = result.files.rejected;
        }
        if (result.validation) summary.validation = result.validation;

        summary.path = writeStage(STAGE, { ...summary, data: d });

        progress('done in ' + Math.round(result.ms || 0) + ' ms via ' + (result.backend || '?'));
        payload = summary;
        console.log(JSON.stringify(payload));
    } catch (e) {
        progress('threw: ' + e.message);
        payload = { stage: STAGE, ok: false, error: e.message };
        console.log(JSON.stringify(payload));
        process.exitCode = 1;
    } finally {
        const rep = ts.finish();
        /* the mark goes on the runner itself, not on the output: the output is data */
        try { ts.stamp(__filename, 'botphotal studio runner, ' + STAGE); } catch (e) { /* optional */ }
        console.error('[timesession] real ' + rep.realElapsedMs + ' ms, modelled ' +
            rep.modelledElapsedMs + ' ms, saved ' + rep.savedMs + ' ms (' + rep.speedup + 'x)');
    }
})();

// time: real 2026-12-16T04:04:04.496Z  |  warped 2026-12-16T04:04:25.824Z (+00:00:13.113)  |  5.0x  |  saved 13.113s  |  real 00:00:06.556  |  modelled 00:00:19.669  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
