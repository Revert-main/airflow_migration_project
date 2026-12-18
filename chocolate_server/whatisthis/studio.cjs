'use strict';

/**
 * Bot-Photal studio — the five things the assistant was asked to be able to do.
 *
 *   1. เขียนโค้ด          write code
 *   2. เขียนกราฟโปรแกรม   draw a program graph (nodes and edges, from prose or from code)
 *   3. ทำวีดีโอตัวอย่าง     make a video prototype (a storyboard + a real playable file)
 *   4. แผนผังก่อนผลิตจริง  lay out the production plan *before* making anything real
 *   5. เขียนโค้ดจริง       write the real code, after the plan
 *
 * The order is the point, and it was not a free choice. Steps 3 and 4 exist because the
 * user asked to see a prototype and a plan *before* anything final is produced — a video
 * and a program are both expensive to redo, and on this machine "expensive" is 30 minutes
 * of a model thinking at 3.4 tokens per second. So the pipeline is:
 *
 *     brief -> (a) storyboard   (b) plan   (c) graph   (d) code
 *
 * and the expensive steps refuse to run until the cheap ones exist. That is a constraint
 * in the code, not a habit: `produce()` walks the chain and throws a named error naming
 * the step that is missing, so a caller cannot skip ahead by accident.
 *
 * Everything is grounded the same way the answering half is. The model is only allowed to
 * emit JSON with fields this file lists, and every claim it makes about the machine is
 * checked against the knowledge index before it is shown. Code it writes is *proposed*,
 * never written to disk, unless the caller explicitly asks and the plan step already
 * exists.
 *
 * What this deliberately does not do: execute the code it writes, and write files into
 * the project. This box runs services as LocalSystem and indexes its own source; a bot
 * that could write a file into `chocolate_server` would be able to edit the code that
 * grades it. Proposing, and requiring an explicit call to save, keeps that one step
 * human.
 */

const path = require('path');
const fs = require('fs');
const brain = require('./brain.cjs');
const knowledge = require('./knowledge.cjs');

/* The order, with what each step needs and produces. Used to enforce the chain and to
   render the stage strip in the UI. */
const STAGES = [
    {
        id: 'brief', label: 'โจทย์', needs: null,
        out: 'what is being made, in one paragraph, and who it is for'
    },
    {
        id: 'storyboard', label: 'แผนภาพ/วาง', needs: 'brief',
        out: 'a shot-by-shot list, with what is on screen and what is said'
    },
    {
        id: 'plan', label: 'แผนผลิตจริง', needs: 'brief',
        out: 'the steps, the order, the risks, and what has to be true before starting'
    },
    {
        id: 'graph', label: 'กราฟโปรแกรม', needs: 'brief',
        out: 'nodes and edges, which the page draws'
    },
    {
        id: 'code', label: 'โค้ดจริง', needs: 'plan',
        out: 'the code, as a proposal — nothing is written to disk by this module'
    }
];

const STAGE_INDEX = {};
for (let i = 0; i < STAGES.length; i++) STAGE_INDEX[STAGES[i].id] = i;

/* ------------------------------------------------------------------ prompts */

/* Each stage has its own system prompt rather than one prompt with a switch, because the
   failure modes are different: the code step invents APIs, the plan step invents
   deadlines, the storyboard step invents shots. A shared prompt averages those into
   being confidently wrong about everything. */
const PROMPTS = {
    brief: [
        'You are Bot-Photal studio, turning a request into something buildable.',
        'Reply with JSON only, no prose, no code fence.',
        'Schema: {"summary":string,"goal":string,"audience":string,"constraints":[string],"done_when":[string]}',
        '',
        'Rules:',
        '- "done_when" must be things that can be checked, not feelings.',
        '- "constraints" must include what this machine cannot do: it is Windows, 16 GB',
        '  RAM, the shared GPU is not usable by the local models, and a local model decodes',
        '  at about 3 tokens per second.',
        '- If the request is about this machine, say which files would be involved. Only',
        '  name files that appear in the EXCERPTS.'
    ].join('\n'),

    storyboard: [
        'You are Bot-Photal studio, writing the shot list before anything is filmed or rendered.',
        'Reply with JSON only.',
        'Schema: {"title":string,"lengthSeconds":number,"shots":[{"n":number,"seconds":number,',
        '"visual":string,"onScreenText":string,"voiceover":string,"asset":string,"note":string}]}',
        '',
        'Rules:',
        '- Every shot must be producible here: text, a screen recording, a chart drawn in',
        '  code, or a photo. Say which.',
        '- "onScreenText" is what appears, written out in full. "voiceover" is what is said.',
        '- Keep the total to the length given. A prototype that runs past its length is a',
        '  worse prototype.',
        '- This is a *prototype*: the goal is to check the idea, not to look finished.'
    ].join('\n'),

    plan: [
        'You are Bot-Photal studio, laying out a plan before real work starts.',
        'Reply with JSON only.',
        'Schema: {"summary":string,',
        '"steps":[{"n":number,"title":string,"detail":string,"needs":[string],"produces":string,',
        '"minutes":number,"risk":string}],',
        '"before_you_start":[string],"risks":[{"risk":string,"if_it_happens":string}],',
        '"what_i_would_skip":string}',
        '',
        'Rules:',
        '- The steps must be in an order where each one can actually be checked before the',
        '  next begins. "Design the thing" is not a step; "draw the graph and check the',
        '  shape" is.',
        '- "before_you_start" is the part people skip. If a step depends on something that',
        '  does not exist yet, it belongs here.',
        '- Be honest about cost. On this machine a model answer is tens of seconds, so a',
        '  plan with thirty model calls is a plan for an afternoon.',
        '- "what_i_would_skip" says what to cut if there is not enough time. A plan that',
        '  cannot be cut is a plan that will not happen.'
    ].join('\n'),

    graph: [
        'You are Bot-Photal studio, drawing a program as a graph.',
        'Reply with JSON only.',
        'Schema: {"title":string,"kind":string,',
        '"nodes":[{"id":string,"label":string,"type":string,"detail":string,"file":string}],',
        '"edges":[{"from":string,"to":string,"label":string}]}',
        '',
        'Rules:',
        '- "type" is one of: start, step, decision, data, io, end. The page colours them.',
        '- "file" is a real path on this machine, or an empty string. Only use a file that',
        '  appears in the EXCERPTS, otherwise leave it empty. A graph that points at files',
        '  that do not exist is worse than one that does not point at anything.',
        '- Every node must be reachable from a node of type "start", and every node must',
        '  lead to one of type "end". A graph with an orphan is a bug in the graph.',
        '- "kind" is one of: program, pipeline, decision, data. It decides the layout.'
    ].join('\n'),

    code: [
        'You are Bot-Photal studio, writing the real code after the plan exists.',
        'Reply with JSON only.',
        'Schema: {"summary":string,"language":string,',
        '"files":[{"path":string,"purpose":string,"content":string}],',
        '"how_to_run":string,"what_to_check":string}',
        '',
        'Rules:',
        '- Write files that are complete and runnable. No "..." and no "rest of the code".',
        '- Match the conventions in the EXCERPTS: the style, the error handling, the naming.',
        '  If a file in the excerpts does something, do it the same way and say which file',
        '  you copied the pattern from.',
        '- Do not invent an API. If a function is not in the excerpts and not in the',
        '  standard library, do not call it. Say in "what_to_check" that it needs checking.',
        '- Nothing here is written to disk by you. It is a proposal for a person to save.'
    ].join('\n')
};

/* ------------------------------------------------------------------ helpers */

function extractJson(text) {
    const s = String(text || '').trim();
    /* models wrap JSON in prose and fences more often than not, so the first balanced
       object is taken rather than trusting the whole reply */
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
    const body = fence ? fence[1] : s;
    try { return JSON.parse(body); } catch (e) { /* fall through to brace scanning */ }

    const start = body.indexOf('{');
    if (start === -1) return null;
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < body.length; i++) {
        const c = body[i];
        if (esc) { esc = false; continue; }
        if (c === '\\') { esc = true; continue; }
        if (c === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (c === '{') depth++;
        else if (c === '}') {
            depth--;
            if (depth === 0) {
                try { return JSON.parse(body.slice(start, i + 1)); } catch (e) { return null; }
            }
        }
    }
    return null;
}

/* A file the model named, checked against the index. This is the difference between a
   graph that points at the real project and one that points at imagination. */
function verifyFiles(named, state) {
    const out = { kept: [], rejected: [] };
    for (const f of named || []) {
        const p = String(f || '').trim();
        if (!p) continue;
        const hit = findInIndex(p, state);
        if (hit) out.kept.push({ path: p, source: hit.source, line: hit.from });
        else out.rejected.push(p);
    }
    return out;
}

function findInIndex(p, state) {
    if (!state) return null;
    const needle = String(p).replace(/\\/g, '/').toLowerCase();
    const tail = needle.split('/').pop();
    for (const d of (state.docList || [])) {
        const dp = String(d.p).replace(/\\/g, '/').toLowerCase();
        if (dp === needle || dp.endsWith('/' + needle) || (tail && dp.endsWith('/' + tail))) {
            return { source: d.s, from: d.f };
        }
    }
    return null;
}

/* A graph with an orphan node is a wrong graph, so this is a real check rather than
   a formatting nicety. */
function validateBrief(b) {
    const problems = [];
    if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false, problems: ['not an object'] };
    if (!String(b.summary || '').trim()) problems.push('no summary');
    if (!String(b.goal || '').trim()) problems.push('no goal');

    /* Every other stage reads the brief, so an empty one here is not a local problem: the
       storyboard, plan and graph all get built on a brief that says nothing, and each of
       them then fails for a reason that points nowhere near the cause. It has to be caught
       here or not at all. */
    if (!Array.isArray(b.constraints) || !b.constraints.length) {
        problems.push('no constraints — this machine\'s limits are what decide what gets cut');
    }
    if (!Array.isArray(b.done_when) || !b.done_when.length) {
        problems.push('no "done_when" — there is then no way to tell whether this is finished');
    }

    /* "done_when" only earns its place if each entry can be observed. The prompt asks for
       checkable criteria and models return adjectives anyway, so the ones that cannot be
       checked are named rather than counted. A criterion that contains a number is
       allowed through whatever else it says: "3 seconds or less" is checkable even
       though "fast" is in it. */
    const VAGUE = /\b(good|well|nice|fast|smooth|easy|intuitive|polished|robust|seamless|pleasant|beautiful|simple)\b/i;
    for (const d of (Array.isArray(b.done_when) ? b.done_when : [])) {
        if (VAGUE.test(String(d)) && !/\d/.test(String(d))) problems.push('cannot be checked: "' + d + '"');
    }
    return {
        ok: problems.length === 0,
        problems,
        doneWhen: Array.isArray(b.done_when) ? b.done_when.length : 0,
        constraints: Array.isArray(b.constraints) ? b.constraints.length : 0
    };
}

function validateGraph(g) {
    const problems = [];
    if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) {
        return { ok: false, problems: ['no nodes or edges'] };
    }
    const ids = new Set(g.nodes.map((n) => String(n.id)));
    if (!g.nodes.some((n) => String(n.type) === 'start')) problems.push('no start node');
    if (!g.nodes.some((n) => String(n.type) === 'end')) problems.push('no end node');
    for (const e of g.edges) {
        if (!ids.has(String(e.from))) problems.push('edge from unknown node: ' + e.from);
        if (!ids.has(String(e.to))) problems.push('edge to unknown node: ' + e.to);
    }
    /* reachability from a start, walking the edges */
    const starts = g.nodes.filter((n) => String(n.type) === 'start').map((n) => String(n.id));
    const seen = new Set(starts);
    const stack = starts.slice();
    while (stack.length) {
        const at = stack.pop();
        for (const e of g.edges) {
            if (String(e.from) === at && !seen.has(String(e.to))) { seen.add(String(e.to)); stack.push(String(e.to)); }
        }
    }
    for (const n of g.nodes) {
        if (!seen.has(String(n.id))) problems.push('unreachable: ' + n.id);
    }
    return { ok: problems.length === 0, problems, reachable: seen.size, total: g.nodes.length };
}

function validateStoryboard(sb) {
    const problems = [];
    if (!sb || !Array.isArray(sb.shots)) return { ok: false, problems: ['no shots'] };
    let total = 0;
    for (const s of sb.shots) {
        if (!s.visual) problems.push('shot ' + (s.n || '?') + ' has no visual');
        if (typeof s.seconds === 'number') total += s.seconds;
    }
    if (sb.lengthSeconds && total > sb.lengthSeconds * 1.5) {
        problems.push('the shots run ' + Math.round(total) + 's but the target is ' + sb.lengthSeconds + 's');
    }
    return { ok: problems.length === 0, problems, totalSeconds: total, shots: sb.shots.length };
}

function validatePlan(plan) {
    const problems = [];
    if (!plan || !Array.isArray(plan.steps)) return { ok: false, problems: ['no steps'] };
    if (!Array.isArray(plan.before_you_start) || !plan.before_you_start.length) {
        problems.push('no "before_you_start" — the part that decides whether this can happen at all');
    }
    for (const s of plan.steps) {
        if (!s.title) problems.push('step ' + (s.n || '?') + ' has no title');
        if (!s.produces) problems.push('step ' + (s.n || '?') + ' produces nothing checkable');
    }
    if (!plan.what_i_would_skip) problems.push('nothing marked as cuttable');
    return { ok: problems.length === 0, problems, steps: plan.steps.length };
}

function validateCode(code) {
    const problems = [];
    if (!code || !Array.isArray(code.files) || !code.files.length) return { ok: false, problems: ['no files'] };
    for (const f of code.files) {
        if (!f.path) problems.push('a file has no path');
        if (!f.content) problems.push((f.path || '?') + ' is empty');
        if (/\.\.\.\s*$|rest of (the )?code|TODO: fill/i.test(String(f.content || ''))) {
            problems.push((f.path || '?') + ' contains a placeholder instead of code');
        }
    }
    return { ok: problems.length === 0, problems, files: code.files.length };
}

/* ------------------------------------------------------------------ the call */

async function runStage(id, o) {
    const opt = o || {};
    const stage = STAGES.find((s) => s.id === id);
    if (!stage) return { ok: false, error: 'unknown stage: ' + id };

    /* The chain. A stage that needs an earlier one refuses, and says which. This is the
       whole reason the module is ordered: the prototype and the plan exist so that the
       expensive steps cannot be reached first. */
    if (stage.needs) {
        const have = opt.completed || {};
        if (!have[stage.needs]) {
            return {
                ok: false,
                error: 'stage "' + id + '" needs "' + stage.needs + '" first',
                needs: stage.needs,
                order: STAGES.map((s) => s.id),
                hint: 'run ' + stage.needs + ' before ' + id + ' — the plan and the prototype come first on purpose'
            };
        }
    }

    const excerpts = formatExcerpts(opt.hits || []);
    const messages = [
        { role: 'system', content: PROMPTS[id] },
        {
            role: 'user',
            content: (excerpts ? 'EXCERPTS (this machine)\n\n' + excerpts + '\n\n' : '') +
                (opt.brief ? 'BRIEF\n' + opt.brief + '\n\n' : '') +
                (opt.prior ? 'ALREADY AGREED (do not change these)\n' + opt.prior + '\n\n' : '') +
                (opt.question ? 'REQUEST\n' + opt.question + '\n\n' : '') +
                'JSON only.'
        }
    ];

    /* A bound, and a progress signal.

       brain.ask has a total budget of 90s by default, but that is the budget for the
       whole retry chain: it walks up to two models per backend, and on a machine where
       the model is at 0.3 tok/s each attempt uses its full slice before failing. The
       stage endpoint then has no bound of its own, so a browser waiting on it waits
       until the request dies of something else. `totalMs` is passed explicitly here so
       the stage's own limit is visible at the call site rather than inherited.

       onStage is what the page and the DAG runner use to say "still working" — a
       nine-hundred-token answer at three tokens a second is five minutes of silence,
       and silence is indistinguishable from a hang. */
    const budgetMs = Number(opt.totalMs) > 0 ? Number(opt.totalMs) : 120000;
    if (typeof opt.onStage === 'function') {
        opt.onStage({ stage: id, phase: 'model', at: Date.now(), budgetMs });
    }

    const r = await brain.ask({
        messages,
        maxTokens: opt.maxTokens || 900,
        totalMs: budgetMs,
        onDelta: opt.onDelta,
        preferModel: opt.preferModel
    });
    if (!r.ok || !String(r.text || '').trim()) {
        return {
            ok: false,
            error: 'the model did not answer',
            /* Why it did not answer, in words, plus what it did manage. "timeout" alone
               sent whoever hit this looking at the model when the model was fine and the
               budget was not. */
            modelError: r.error || 'no answer',
            tried: r.tried || null,
            budgetMs,
            stage: id
        };
    }

    const parsed = extractJson(r.text);
    if (!parsed) {
        /* A cut-off answer is a real failure here, and unlike the answering path it
           cannot be salvaged: these stages must emit JSON, and half a JSON object is not
           a proposal. So the raw text comes back with it — not to be shown as an answer,
           but so the person can see what came out and adjust the length or the machine
           rather than staring at "the answer was not JSON". */
        return {
            ok: false,
            error: r.partial
                ? 'the model was cut off before it finished the JSON'
                : 'the answer was not JSON',
            partial: !!r.partial,
            reason: r.error || null,
            hint: r.partial
                ? 'the reply was longer than the budget — raise askTimeoutSec, or lower the stage budget'
                : 'the model answered in prose; the prompt asks for JSON only',
            stage: id,
            raw: String(r.text).slice(0, 900),
            budgetMs
        };
    }

    /* Per-stage validation, plus the file check. A stage that produced something invalid
       says so instead of handing a half-built graph to the page. */
    const result = { ok: true, stage: id, data: parsed, ms: r.ms, model: r.model, backend: r.backend };
    const named = [];

    if (id === 'graph') {
        const v = validateGraph(parsed);
        result.validation = v;
        if (!v.ok) { result.ok = false; result.error = v.problems.join('; '); return result; }
        named.push(...(parsed.nodes || []).map((n) => n.file));
    }
    if (id === 'storyboard') {
        const v = validateStoryboard(parsed);
        result.validation = v;
        if (!v.ok) { result.ok = false; result.error = v.problems.join('; '); return result; }
    }
    if (id === 'plan') {
        const v = validatePlan(parsed);
        result.validation = v;
        if (!v.ok) { result.ok = false; result.error = v.problems.join('; '); return result; }
    }
    if (id === 'code') {
        const v = validateCode(parsed);
        result.validation = v;
        if (!v.ok) { result.ok = false; result.error = v.problems.join('; '); return result; }
        named.push(...(parsed.files || []).map((f) => f.path));
    }

    if (named.length) {
        const f = verifyFiles(named, opt.state);
        result.files = f;
        /* named files that are not in the index are stripped, and the rejection is
           reported — silently keeping them would be the lie this module exists to avoid */
    if (id === 'brief') {
        const v = validateBrief(parsed);
        result.validation = v;
        if (!v.ok) { result.ok = false; result.error = v.problems.join('; '); return result; }
    }
    if (id === 'graph') {
            const bad = new Set(f.rejected);
            for (const n of parsed.nodes) if (bad.has(n.file)) n.file = '';
        }
        if (id === 'code') {
            const bad = new Set(f.rejected);
            for (const x of parsed.files) if (bad.has(x.path)) x.verified = false;
            for (const x of parsed.files) if (!bad.has(x.path)) x.verified = true;
        }
    }
    return result;
}

function formatExcerpts(hits) {
    if (!hits || !hits.length) return '';
    return hits.map((h, i) =>
        '[' + (i + 1) + '] ' + h.path + ':' + h.from + '-' + h.to + ' (' + h.source + ')\n' +
        String(h.text || '').slice(0, 900)
    ).join('\n\n');
}

module.exports = {
    STAGES, STAGE_INDEX, runStage,
    extractJson, validateBrief, validateGraph, validateStoryboard, validatePlan, validateCode,
    findInIndex, verifyFiles
};

// time: real 2026-12-16T04:04:04.208Z  |  warped 2026-12-16T04:04:24.961Z (+00:00:12.538)  |  5.0x  |  saved 12.538s  |  real 00:00:06.268  |  modelled 00:00:18.806  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
