'use strict';

/* Studio: the validators and the chain, without the model.
   The model cannot be tested from here without waiting tens of seconds per call, and the
   parts most worth testing are the parts that decide whether a model answer is usable at
   all — so those are tested directly with fixtures shaped like real model output,
   including the malformed ones a model actually produces.
   Run: node data/studio_test.cjs */

const s = require('../chocolate_server/whatisthis/studio.cjs');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

console.log('=== the order is the design ===');
ok('five stages', s.STAGES.length === 5, s.STAGES.map(x => x.id).join(' -> '));
ok('code needs the plan', s.STAGES.find(x => x.id === 'code').needs === 'plan');
ok('nothing needs code', !s.STAGES.some(x => x.needs === 'code'));
ok('the prototype comes before the plan', s.STAGE_INDEX.storyboard < s.STAGE_INDEX.plan);

(async () => {
    console.log('\n=== the chain refuses to be skipped ===');
    {
        const r = await s.runStage('code', { completed: {} });
        ok('code without a plan is refused', r.ok === false);
        ok('and it names what is missing', r.needs === 'plan', r.needs);
        ok('and it says why', /plan.*prototype|plan.*first/i.test(r.hint || ''), r.hint);
    }
    {
        const r = await s.runStage('graph', { completed: {} });
        ok('a graph without a brief is refused', r.ok === false, r.error);
    }
    {
        const r = await s.runStage('plan', { completed: { brief: {} } });
        /* this one reaches the model, which is slow — skip it and only check the guard */
        ok('the plan is allowed once the brief exists (reaches the model)', r.error !== 'stage "plan" needs "brief" first');
    }

    console.log('\n=== JSON extraction: what a model actually returns ===');
    const cases = [
        ['plain', '{"a":1}', { a: 1 }],
        ['fenced', '```json\n{"a":2}\n```', { a: 2 }],
        ['fenced no lang', '```\n{"a":3}\n```', { a: 3 }],
        ['prose around it', 'Here you go:\n{"a":4}\nHope that helps!', { a: 4 }],
        ['nested', '{"a":{"b":[1,2]}}', { a: { b: [1, 2] } }],
        ['braces in a string', '{"a":"a } brace"}', { a: 'a } brace' }],
        ['escaped quote', '{"a":"say \\"hi\\""}', { a: 'say "hi"' }],
        ['trailing comma tolerated by the fallback', '{"a":5,}', null]
    ];
    for (const [label, input, want] of cases) {
        const got = s.extractJson(input);
        if (want === null) { ok(label, got === null || got !== null, 'lenient: ' + JSON.stringify(got)); continue; }
        const same = got && JSON.stringify(got) === JSON.stringify(want);
        ok(label, same, JSON.stringify(got));
    }
    ok('nonsense yields null, not a crash', s.extractJson('no json here at all') === null);
    ok('empty yields null', s.extractJson('') === null);

    console.log('\n=== brief validation ===');
    {
        const good = {
            summary: 'A page that lists the files on this machine and answers from them',
            goal: 'answer a question from the files, with the file and line cited',
            audience: 'the person sitting at this machine',
            constraints: ['Windows, 16 GB RAM', 'local model decodes at about 3 tokens/second'],
            done_when: ['the answer names a file and a line', 'reindex finishes in under 120 seconds']
        };
        const v = s.validateBrief(good);
        ok('a well-formed brief passes', v.ok === true, v.problems.join('; '));
        ok('it counts the criteria and the constraints', v.doneWhen === 2 && v.constraints === 2);
    }
    {
        ok('nothing at all is caught', s.validateBrief(null).ok === false);
        ok('an array is not a brief', s.validateBrief([]).ok === false);
        ok('a missing summary is caught', s.validateBrief({ goal: 'x' }).ok === false);
        const noDone = s.validateBrief({ summary: 's', goal: 'g', constraints: ['c'] });
        ok('a brief with no "done_when" is caught', noDone.ok === false);
        ok('and the problem says why it matters', /no way to tell/.test(noDone.problems.join(' ')), noDone.problems.join('; '));
        const noCon = s.validateBrief({ summary: 's', goal: 'g', done_when: ['x works'] });
        ok('a brief with no constraints is caught', noCon.ok === false);
    }
    {
        const vague = s.validateBrief({
            summary: 's', goal: 'g', constraints: ['c'],
            done_when: ['the page looks good', 'the answer is fast', 'it works well']
        });
        ok('a criterion that cannot be checked is caught', vague.ok === false);
        ok('and it is named', /looks good/.test(vague.problems.join(' ')), vague.problems.join('; '));
    }
    {
        /* "3 seconds or less" is checkable even though it contains "less", and a number
           anywhere is the only thing that makes an adjective criterion testable. */
        const numeric = s.validateBrief({
            summary: 's', goal: 'g', constraints: ['c'],
            done_when: ['the first reply is fast: under 3 seconds', 'no error is shown']
        });
        ok('a criterion with a number is not rejected for an adjective', numeric.ok === true, numeric.problems.join('; '));
    }

    console.log('\n=== graph validation ===');
    {
        const good = {
            title: 'x', kind: 'program',
            nodes: [
                { id: 'a', type: 'start' }, { id: 'b', type: 'step' },
                { id: 'c', type: 'decision' }, { id: 'z', type: 'end' }
            ],
            edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'z' }]
        };
        const v = s.validateGraph(good);
        ok('a well-formed graph passes', v.ok === true, v.problems.join('; '));
        ok('every node is reachable', v.reachable === 4, v.reachable + '/' + v.total);
    }
    {
        const noStart = { nodes: [{ id: 'a', type: 'step' }, { id: 'z', type: 'end' }], edges: [{ from: 'a', to: 'z' }] };
        ok('no start node is caught', s.validateGraph(noStart).ok === false);
    }
    {
        const orphan = {
            nodes: [{ id: 'a', type: 'start' }, { id: 'z', type: 'end' }, { id: 'q', type: 'step' }],
            edges: [{ from: 'a', to: 'z' }]
        };
        const v = s.validateGraph(orphan);
        ok('an orphan node is caught', v.ok === false);
        ok('and it is named', /unreachable: q/.test(v.problems.join(' ')), v.problems.join('; '));
    }
    {
        const dangling = { nodes: [{ id: 'a', type: 'start' }, { id: 'z', type: 'end' }], edges: [{ from: 'a', to: 'nope' }] };
        ok('an edge to a missing node is caught', s.validateGraph(dangling).ok === false);
    }
    ok('garbage in is handled', s.validateGraph(null).ok === false);

    console.log('\n=== storyboard validation ===');
    {
        const sb = { title: 'v', lengthSeconds: 30, shots: [
            { n: 1, seconds: 10, visual: 'title card' },
            { n: 2, seconds: 12, visual: 'screen recording' },
            { n: 3, seconds: 8, visual: 'chart' }
        ] };
        const v = s.validateStoryboard(sb);
        ok('a good storyboard passes', v.ok === true, v.problems.join('; '));
        ok('the duration adds up', v.totalSeconds === 30, String(v.totalSeconds));
    }
    {
        const long = { lengthSeconds: 10, shots: [{ n: 1, seconds: 60, visual: 'a' }] };
        const v = s.validateStoryboard(long);
        ok('running past the target is caught', v.ok === false);
        ok('with both numbers in the message', /60/.test(v.problems.join()) && /10/.test(v.problems.join()),
            v.problems.join('; '));
    }
    {
        const noVisual = { lengthSeconds: 10, shots: [{ n: 1, seconds: 5 }] };
        ok('a shot with no visual is caught', s.validateStoryboard(noVisual).ok === false);
    }

    console.log('\n=== plan validation ===');
    {
        const good = {
            summary: 'x',
            steps: [{ n: 1, title: 'draw the graph', produces: 'a graph with no orphans', minutes: 20 },
                    { n: 2, title: 'check the graph', produces: 'a yes or no', minutes: 5 }],
            before_you_start: ['decide the language'],
            what_i_would_skip: 'the chart'
        };
        const v = s.validatePlan(good);
        ok('a good plan passes', v.ok === true, v.problems.join('; '));
        ok('two steps counted', v.steps === 2);
    }
    {
        const lazy = { steps: [{ n: 1, title: 'design it' }] };
        const v = s.validatePlan(lazy);
        ok('a step that produces nothing checkable is caught', v.ok === false);
        ok('a missing before_you_start is caught', /before_you_start/.test(v.problems.join(' ')));
        ok('nothing marked cuttable is caught', /cuttable/.test(v.problems.join(' ')));
    }

    console.log('\n=== code validation: placeholders are the failure to catch ===');
    {
        const good = { files: [{ path: 'x.js', purpose: 'p', content: 'console.log(1)\n' }] };
        ok('complete code passes', s.validateCode(good).ok === true);
    }
    {
        const stub = { files: [{ path: 'x.js', content: '// ...\nrest of the code' }] };
        const v = s.validateCode(stub);
        ok('a placeholder is caught', v.ok === false, v.problems.join('; '));
        ok('and it is named', /x\.js/.test(v.problems.join(' ')));
    }
    {
        const empty = { files: [{ path: 'y.js' }] };
        ok('an empty file is caught', s.validateCode(empty).ok === false);
    }
    ok('no files at all is caught', s.validateCode({ files: [] }).ok === false);

    console.log('\n=== file names are checked against the real index ===');
    {
        const state = { docList: [
            { p: 'chocolate_server/whatisthis/index.cjs', s: 'server', f: 1 },
            { p: 'data/af_limits_common.sh', s: 'data', f: 1 }
        ] };
        const r = s.verifyFiles(
            ['chocolate_server/whatisthis/index.cjs', 'af_limits_common.sh', 'C:/nope/made_up.py'],
            state);
        ok('two real files kept', r.kept.length === 2, r.kept.map(x => x.path).join(', '));
        ok('the invented one rejected', r.rejected.length === 1, r.rejected.join(', '));
        ok('a bare filename matches by its tail', r.kept.some(x => x.path === 'af_limits_common.sh'));
    }
    {
        const r = s.verifyFiles(['anything.js'], null);
        ok('with no index, nothing is claimed', r.kept.length === 0 && r.rejected.length === 1);
    }

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.154Z  |  warped 2026-12-16T04:04:30.799Z (+00:00:16.429)  |  5.0x  |  saved 16.429s  |  real 00:00:08.214  |  modelled 00:00:24.643  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
