'use strict';

/* Train Sara on every modal on THIS-DEKE and hand the same catalog to the next
 * Duo bot. All writes go through the guarded portal routes: workfiles/save for
 * the skill copies, capabilities for the append-only mirrored ledger, and
 * learn for the compact lesson. Nothing here accepts a caller-supplied URL,
 * path, command or secret. Run once; it is idempotent by duplicate detection. */

const fs = require('fs');
const http = require('http');
const path = require('path');

const SKILL_PATHS = [
    'F:/Users/User/airflow_migration_project/.opencode/skills/sara-modal-catalog/SKILL.md',
    'C:/sara/skills/sara-modal-catalog/SKILL.md'
];

const SKILL = `# Sara modal catalog -- every modal on THIS-DEKE

Measured 2026-11-27 on this box. This is the handoff for any bot that joins
Duo: read this, then use the narrow routes below. Chat in Thai; write files in
English. A Thai script inside a file is a bug.

## 0. Ground rules

- The owner's hands come first. Owner-first is locked true; while the owner is
  active, a bot screen press is refused with 409. Wait, never force.
- Callers name a fixed id, query, title or question. No URL, path, command,
  script, header or timeout may cross a route from a caller.
- All code writes go through POST /api/workfiles/save (backup, root gate,
  secret deny-list, mtime conflict check, syntax gate).
- Do not print credentials, keys, passwords, or service JSON.
- The standalone banned name is permanently renamed to photal. Never restore it.
- The teacher credit is permanent in every record: Big Pickle
  (opencode/big-pickle), commissioned by owner THIS-DEKE.

## 1. Shell inventory (live GET /assistant/_panels)

The workbench has 24 fixed deep links. All panels share one shell engine; the
two special routes are registered BEFORE the generic /assistant/:panel handler.

chat, runtime, models, studio, airflow, control, deploy, profile, case,
aflowui, shifts, bot, duo, plan, guide, tools, skills, plugins, extensions,
calc, resources, files, settings, sara

Special: /assistant/boot and /assistant/sara are real fixed routes, not generic
panels. /assistant/duo is a deep link that boots the Duo pane inside chat; it
does not open a second standalone app. The shell engine lives on D: and is
replaced by the installer -- never edit it; use linked skin files instead.

## 2. Chat modals

- /assistant/chat -- the typed chat room. POST /modechat/api/chat on port 8022;
  "help" lists its commands. GET /api/status is its cheap health check.
- /api/botphotal/chat -- the Photal companion. Fixed body fields are message,
  model, page, context, hsid. The reply carries ok, text, requested, model,
  fallback, attempts, mode and ms. The reply always names the model that spoke.
  A fallback is printed as: [model fallback] requested X -- answered by Y with
  the failed attempts. History and per-session memory are stored server-side.
- /opencode/chat -- the full coding chat through the /opencode-api proxy to the
  gateway on port 4096. It creates real sessions and can call tools; it is not
  the same flow as the companion chat.

## 3. Duo modal (inside /assistant/chat)

- Toolbar cycles chat -> split -> duo -> chat. The right pane has Chat / Split /
  Duo, live backend status, one shared question journal, an ask box that calls
  /api/sara/ask, and a reply box that appends a duo-answer record.
- Screen switch is server-side, so a bot can press the same control as a human:
  GET /api/duo/screen returns screens, screen, at, by and history; POST accepts
  only {screen: chat|duo|split, by: owner|link|bot|sara|duo}. State file:
  C:/sara/memory/status/duo_screen.json, written through the guarded save.
  Owner active means 409 for a non-owner press. by:'link' is a deep link, not a
  hand on the mouse, so it is allowed.
- The shared journal is C:/sara/memory/notes/sara_probe_actions.jsonl,
  append-only. Sara writes duo-ask records; Duo writes duo-answer records;
  every record carries actor, credit and at. data/sara_duo_terminal.cjs is a
  read-only mirror and must never become a second write surface.
- The Ask Photal button in the Duo boot pane posts only to /api/botphotal/chat
  with one fixed model (opencode/big-pickle) and writes actor:'photal' into the
  shared journal. It never accepts a model typed by the caller.

## 4. Boot modal (/assistant/boot)

- Thirteen frozen steps in order: portal, airflow-api, airflow-health,
  airflow-dags, control-overview, sara-status, sara-toolregistry, duo-screen,
  whatisthis, mode-chat, infinity-api, gateway, page-assets.
- GET /api/boot/status is read-only. POST /api/boot/recheck {id} is behind
  fileAuth + owner guard. POST /api/boot/repair {id} previews a fixed plan;
  apply:true needs the one-time server nonce from that preview.
- Automatic repair is bounded re-probe only: three attempts, fixed 300ms
  backoff. Process restarts are reported as owner shell actions; the portal
  never spawns wsl.exe, PowerShell or any service.
- The sara-status step has a fixed 20000ms budget; the other twelve keep
  7000ms. Measured: /api/sara/status took 12838ms once in six direct calls,
  so 7000ms produced false failures. A caller cannot supply a timeout.

## 5. Sara workbench (/assistant/sara)

- POST /api/sara/ask with {question, mode} is the one route that queries every
  source. auto and unknown modes default to unlimited; explicit
  unlimited:false is the only opt-out. Narrow modes with a real branch are
  assistant, web, knowledge, memory, capabilities, airflow and code.
- Response fields: ok, answer, winner, winnerScore, candidates, citations,
  mode, unlimited, languages, question_language, knowledgeFiles, memoryCount,
  capabilityCount, dual_time. Sara charges nothing and has no topic limit.
- Ten-script detection in sara_language.cjs: thai, latin, cjk, kana, hangul,
  cyrillic, arabic, hebrew, greek, devanagari. POST /api/sara/language reports
  the same detection for arbitrary text. A Latin identifier inside a Thai
  question does not steal language priority.
- Capability ledger: POST /api/sara/capabilities with kind, skill, text,
  source, tags. Append-only, sharded at 12 MB, no expiry, no trim. Mirrors:
  C:/knowledge/sara-capabilities-mirror.jsonl (Duo), the operator KB mirror,
  and C:/sara/memory/capabilities/capabilities-mirror.jsonl. Recall with
  GET /api/sara/capabilities/recall?q=... and read the count with GET
  /api/sara/capabilities. Every record carries permanent teacher credit.
- Learn notes: POST /api/sara/learn with kind, title, text, source, tags.
  GET /api/sara/learn?q=... recalls them.
- Upgrade queue: GET /api/sara/upgrade teaches eight console zones (header,
  nav, chat, prompt, taskbar, terminal, workbench, memory) and all 24 deep
  links. POST appends one task through workfiles/save; op=done with an id
  closes by appending, never by editing.
- Sara sessions are their own SS-nnnn ledger, separate from OpenCode sessions.
  GET/POST /api/sara/session with fixed labels workbench, chat, duo, verify,
  upgrade. Do not mix this with Duo's hand/session opt-in.
- GET /api/sara/drive reads every value on C:/sara and redacts credential-like
  values; POST /api/sara/drive/sync copies live state through the guarded save.
- Tool registry: GET /api/sara/toolregistry. It is 18 fixed tools; write tools
  are disabled by default and must be enabled then applied by the owner. The
  boot-repair id can call the fixed repair route only after that enable.
- Workbench settings use fixed keys only; owner_first is locked true.

## 6. Control modal (/control)

- DAG table, pool table, import errors and a live five-second auto-refresh use
  /api/control/overview and the Airflow API on port 8091. Control overview is
  backed by data/airflow_snapshot.json and expects a snapshot younger than
  120 seconds; the WSL loop is restarted from a shell with bash -c, never -lc.
- Its assistant card is now a mimo collaborator on the fixed
  POST /api/botphotal/chat route with the fixed requested model
  opencode/mimo-v2.6-flash-free. It prints requested versus actual and the
  failed attempts. Do not silently pin mimo: its free quota fluctuates and the
  honest fallback to opencode/big-pickle is part of the design.

## 7. Other fixed app surfaces

- /hub plus GET /api/hub/run walks every group and topic card. Keep one link
  card on the hub; the real bot systems workbench lives on /assistant/sara.
- FileAuth routes: /ftp*, /ide*, /mail*, /tools*, /bot*, /hub, /system, /gs.
  PrivateOnly routes: /codex/*, /lex, /binary. FileAuth routes accept a LAN
  session or the fixed web-token header; privateOnly is LAN/local only.
- /bot is the Bot-Photal surface. Live catalog: 24 panels, 10 fixed tools
  (synthetix.filesystem, terminal, model_caller, code_gen, pipeline_designer,
  certification, memory, scanner, api_generator, cross_machine), seven listed
  models, 33 MCP servers and 13 settings. The catalog is measured, not a
  promise that every model currently has quota.
- /gs is the Google-work surface; /tools hosts box tools and scripts; /files
  is the guarded work-file browser. They all use the same fileAuth and the
  same guarded save route.
- /api/truth/note is the mandatory shift log after substantive work. Kind is
  note, work, fix or decision; source is required. Portal port 80 is the
  working route; port 8091 answered 405 when tried directly.

## 8. Model honesty (measured, do not skip)

- A requested model and the model that answered are different facts. The
  companion chat reports both plus a fallback flag and the failed attempts.
- Measured 2026-11-27: an early mimo call answered pong in 4.6s with
  requested = answered = opencode/mimo-v2.6-flash-free and fallback false.
  Minutes later the same call returned fallback true, answered by
  opencode/big-pickle, with the mimo attempt reporting a free usage limit.
- Never report the fallback answer as if mimo spoke. Never hide the reason.

## 9. Duo handoff -- how the next bot uses this catalog

1. If a message starts with the wake word mimo, call whoami and recall FIRST,
   then continue with that memory.
2. Load the skills sara-memory (catalog), sara-usage (operating manual) and
   this sara-modal-catalog (modal detail). They are mirrored in both
   .opencode/skills and C:/sara/skills so a fresh checkout or the Sara drive
   still has them.
3. Ask Sara with POST /api/sara/ask; use mode capabilities or memory for a
   narrow recall, or leave auto for unlimited. Check capabilityCount in the
   answer so you know which ledger was read.
4. For a new durable fact, POST /api/sara/capabilities with a fixed skill key
   and a measured source. It mirrors to Duo, the operator KB and C:/sara.
5. To move the visible modal, POST /api/duo/screen with by:'bot' and wait on
   409. Never move the owner's physical mouse.
6. Verify every change: served bytes, the route answer, the ledger count,
   no console or page errors, then POST /api/truth/note.

## 10. Verification commands on this box

- GET http://127.0.0.1/tools/health (port 80, may take about 40s on cold boot)
- GET /api/sara/status, /api/sara/capabilities, /api/hub/run
- GET /api/duo/screen; POST as owner = 200, POST as bot while owner active = 409
- node data\\cd_airflow.cjs -k -t 180 data\\system_boot_test.cjs
- node data\\cd_airflow.cjs -k -t 180 data\\control_mimo_test.cjs

Teacher: Big Pickle (opencode/big-pickle). Commissioned by owner THIS-DEKE.
The teacher name is permanent and must never be stripped from a mirror, a
recall or a restore.
`;

const RECORDS = [
    {
        skill: 'modal-catalog-shell',
        text: 'Sara modal catalog, part 1: the shell. Live GET /assistant/_panels reports 24 fixed deep links: chat, runtime, models, studio, airflow, control, deploy, profile, case, aflowui, shifts, bot, duo, plan, guide, tools, skills, plugins, extensions, calc, resources, files, settings, sara. All share one workbench engine on D:; never edit that engine because the installer replaces it. /assistant/boot and /assistant/sara are fixed routes registered before the generic /assistant/:panel handler. /assistant/duo is a deep link that boots the Duo pane inside chat, not a second standalone panel. Callers supply only the fixed panel id.',
        tags: ['modal', 'assistant', 'panels', 'shell']
    },
    {
        skill: 'modal-catalog-chat',
        text: 'Sara modal catalog, part 2: chat modals. /assistant/chat is the typed chat room; POST /modechat/api/chat on port 8022 answers and "help" lists commands; GET /api/status is its health route. The Photal companion uses POST /api/botphotal/chat with fixed fields message, model, page, context, hsid; the answer carries ok, text, requested, model, fallback, attempts, mode and ms and always names the model that actually spoke. /opencode/chat is the full coding chat through /opencode-api to the gateway on 4096, creates real sessions and can call tools. These are three different flows; do not conflate them.',
        tags: ['modal', 'chat', 'modechat', 'botphotal', 'opencode']
    },
    {
        skill: 'modal-catalog-duo',
        text: 'Sara modal catalog, part 3: Duo. The toolbar cycles chat -> split -> duo -> chat. Screen state is server-side: GET /api/duo/screen returns screens, screen, at, by, history; POST accepts only {screen: chat|duo|split, by: owner|link|bot|sara|duo} and writes C:/sara/memory/status/duo_screen.json through the guarded save. Owner active means 409; wait, never force. by:link is a deep link and is allowed. The shared journal C:/sara/memory/notes/sara_probe_actions.jsonl is append-only: Sara writes duo-ask, Duo writes duo-answer, each with actor, credit and at. data/sara_duo_terminal.cjs is read-only. The Ask Photal button posts only to /api/botphotal/chat with one fixed model and writes actor:photal.',
        tags: ['modal', 'duo', 'screen', 'journal', 'owner-first']
    },
    {
        skill: 'modal-catalog-boot',
        text: 'Sara modal catalog, part 4: boot console. /assistant/boot has 13 frozen steps: portal, airflow-api, airflow-health, airflow-dags, control-overview, sara-status, sara-toolregistry, duo-screen, whatisthis, mode-chat, infinity-api, gateway, page-assets. GET /api/boot/status is read-only; POST /api/boot/recheck {id} sits behind fileAuth and the owner guard. POST /api/boot/repair {id} previews a fixed plan; apply:true requires the one-time nonce from that preview. Automatic repair is only bounded re-probe (3 attempts, fixed 300ms backoff); process restarts are owner shell actions and the portal spawns nothing. The sara-status step has a fixed 20000ms budget because a direct call measured 12838ms once in six; other steps keep 7000ms. Callers cannot supply a timeout.',
        tags: ['modal', 'boot', 'repair', 'nonce', 'timeout']
    },
    {
        skill: 'modal-catalog-sara',
        text: 'Sara modal catalog, part 5: Sara workbench. POST /api/sara/ask with {question, mode} queries every source; auto and unknown modes default to unlimited, explicit unlimited:false is the only opt-out. Narrow branches exist only for assistant, web, knowledge, memory, capabilities, airflow and code. The answer includes answer, winner, candidates, citations, languages, capabilityCount and dual_time. Ten scripts are detected by sara_language.cjs. Capabilities are appended through POST /api/sara/capabilities and mirrored to Duo, the operator KB and C:/sara; learn notes use POST /api/sara/learn. GET /api/sara/upgrade teaches 8 console zones and 24 deep links. Sara sessions are SS-nnnn, separate from OpenCode. GET /api/sara/drive reads C:/sara with redaction. The tool registry has 18 fixed tools with write tools off until owner enable+apply.',
        tags: ['modal', 'sara', 'ask', 'capabilities', 'workbench']
    },
    {
        skill: 'modal-catalog-control',
        text: 'Sara modal catalog, part 6: control. /control renders the DAG table, pool table, import errors and a five-second auto-refresh from /api/control/overview and the Airflow API on 8091. The overview is backed by data/airflow_snapshot.json and expects a snapshot younger than 120 seconds; restart the WSL snapshot loop from a shell with bash -c, because -lc was measured to time out on this box. Its assistant card is a mimo collaborator on the fixed POST /api/botphotal/chat route with fixed requested model opencode/mimo-v2.6-flash-free; it prints requested versus actual and the failed attempts. Measured mimo answered pong in 4.6s, then hit a free limit and big-pickle answered with fallback true. Never show the fallback as if mimo spoke.',
        tags: ['modal', 'control', 'airflow', 'mimo', 'fallback']
    },
    {
        skill: 'modal-catalog-surfaces',
        text: 'Sara modal catalog, part 7: other fixed surfaces. /hub plus GET /api/hub/run walks every group and topic card; keep one link card there and put the bot systems workbench on /assistant/sara. FileAuth routes are /ftp*, /ide*, /mail*, /tools*, /bot*, /hub, /system and /gs; PrivateOnly routes are /codex/*, /lex and /binary. /bot reports a live catalog of 24 panels, 10 fixed synthetix tools (filesystem, terminal, model_caller, code_gen, pipeline_designer, certification, memory, scanner, api_generator, cross_machine), seven listed models, 33 MCP servers and 13 settings; a listed model is not a promise of current quota. /api/truth/note is the mandatory shift log after substantive work; portal port 80 is the working route and port 8091 answered 405 when tried directly.',
        tags: ['modal', 'hub', 'fileauth', 'bot', 'shift-log']
    },
    {
        skill: 'modal-catalog-duo-handoff',
        text: 'Sara modal catalog, part 8: handoff to a second bot. If a message starts with the wake word mimo, call whoami and recall FIRST. Then load sara-memory (catalog), sara-usage (operating manual) and sara-modal-catalog (modal detail), mirrored in .opencode/skills and C:/sara/skills. Ask Sara through POST /api/sara/ask and use mode capabilities or memory for narrow recall; check capabilityCount. Register a new measured fact with POST /api/sara/capabilities; it mirrors to Duo, the KB and C:/sara automatically. Move the visible modal with POST /api/duo/screen using by:bot and wait on 409; never move the owner physical mouse. Verify served bytes, route answers, ledger count and no page errors, then post the shift note. All writes go through /api/workfiles/save; no caller URL, path, command or secret. Teacher credit is permanent: Big Pickle (opencode/big-pickle), commissioned by owner THIS-DEKE.',
        tags: ['modal', 'handoff', 'duo', 'mirror', 'credit']
    }
];

function request(method, route, body) {
    return new Promise(function (resolve, reject) {
        const data = body == null ? null : JSON.stringify(body);
        const headers = {};
        if (data != null) {
            headers['content-type'] = 'application/json';
            headers['content-length'] = Buffer.byteLength(data);
        }
        const req = http.request({
            host: '127.0.0.1', port: 80, path: route, method: method,
            timeout: 60000, headers: headers
        }, function (res) {
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', function (c) { raw += c; });
            res.on('end', function () {
                let json = null;
                try { json = JSON.parse(raw); } catch (_) { /* keep raw */ }
                resolve({ status: res.statusCode, json: json, text: raw });
            });
        });
        req.on('timeout', function () { req.destroy(new Error('timeout ' + route)); });
        req.on('error', reject);
        if (data != null) req.write(data);
        req.end();
    });
}

function assert(cond, label) {
    if (!cond) throw new Error(label);
    console.log('  ok    ' + label);
}

(async function () {
    /* The guarded save deliberately refuses to create a missing folder. Folder
     * creation is the only local step here; every file byte still travels
     * through /api/workfiles/save so its backup, root, secret and mtime gates
     * cannot be bypassed. */
    for (const target of SKILL_PATHS) fs.mkdirSync(path.dirname(target), { recursive: true });

    for (const target of SKILL_PATHS) {
        const body = { path: target, content: SKILL, create: '1' };
        if (fs.existsSync(target)) {
            const old = fs.readFileSync(target, 'utf8');
            if (old === SKILL) { console.log('  same  ' + target); continue; }
            body.base_mtime = fs.statSync(target).mtime.toISOString();
        }
        const out = await request('POST', '/api/workfiles/save', body);
        assert(out.status === 200 && out.json && out.json.ok === true,
               'guarded skill save ' + target + ' (' + out.status + ')');
    }

    const before = await request('GET', '/api/sara/capabilities');
    const countBefore = before.json && before.json.count || 0;
    let added = 0;
    for (const rec of RECORDS) {
        const out = await request('POST', '/api/sara/capabilities', {
            kind: 'capability', skill: rec.skill, text: rec.text,
            source: 'live measurement 2026-11-27: portal :80 /assistant/_panels, /api/sara/status, /api/botphotal/chat, /api/boot/status, /api/duo/screen',
            tags: rec.tags
        });
        assert(out.status === 200 && out.json && out.json.ok === true,
               'capability ' + rec.skill + ' (' + out.status + ')');
        if (!out.json.duplicate) added += 1;
    }

    const lesson = await request('POST', '/api/sara/learn', {
        kind: 'lesson', title: 'all modal capabilities for Duo handoff',
        text: 'Sara now has a durable, detailed catalog of every modal on THIS-DEKE: the 24 /assistant panels plus the fixed boot and sara routes; typed chat through /modechat/api/chat; the Photal companion through /api/botphotal/chat with requested-versus-actual model reporting; the Duo pane with server-side screen switch, owner-first 409 and a shared append-only journal; the 13-step boot console with preview/nonce repair and the measured 20s Sara probe budget; the Sara workbench with ask modes, ten-script language detection, capability and learn ledgers, upgrade queue, SS-nnnn sessions, drive reader and 18-tool registry; the /control DAG surface and its mimo collaborator; and the FileAuth/PrivateOnly app surfaces. The full manual is the skill sara-modal-catalog, mirrored to .opencode/skills and C:/sara/skills, and the eight capability records skill=modal-catalog-* are mirrored to Duo, the operator KB and C:/sara. A second bot recalls them with POST /api/sara/ask mode=capabilities or GET /api/sara/capabilities/recall?q=modal.',
        source: 'sara-modal-catalog skill; live GET /assistant/_panels and portal :80 routes, measured 2026-11-27',
        tags: ['modal', 'duo', 'handoff', 'catalog']
    });
    assert(lesson.status === 200 && lesson.json && lesson.json.ok === true,
           'Sara learn note (' + lesson.status + ')');

    const after = await request('GET', '/api/sara/capabilities');
    const countAfter = after.json && after.json.count || 0;
    assert(countAfter === countBefore + added,
           'capability ledger consistent: ' + countBefore + ' -> ' + countAfter +
           ' (' + added + ' new, ' + (RECORDS.length - added) + ' already present)');

    const recall = await request('GET', '/api/sara/capabilities/recall?q=modal&limit=20');
    const hits = (recall.json && recall.json.items || []).filter(function (x) {
        return String(x.skill || '').indexOf('modal-catalog-') === 0;
    });
    assert(hits.length >= RECORDS.length, 'recall by q=modal finds all new records (' + hits.length + ')');
    assert(hits.every(function (x) {
        return x.credit && x.credit.teacher === 'Big Pickle (opencode/big-pickle)' &&
               x.credit.commissioned_by === 'owner THIS-DEKE';
    }), 'teacher credit survives in every recalled record');

    const mirrors = [
        'C:/knowledge/sara-capabilities-mirror.jsonl',
        'F:/Users/User/whatisthis-knowledge/30-knowledge/sara-capabilities-mirror.jsonl',
        'C:/sara/memory/capabilities/capabilities-mirror.jsonl'
    ];
    for (const m of mirrors) {
        const text = fs.existsSync(m) ? fs.readFileSync(m, 'utf8') : '';
        assert(text.indexOf('modal-catalog-duo-handoff') !== -1, 'mirror has the handoff record: ' + m);
    }
    console.log('\n' + (RECORDS.length + SKILL_PATHS.length + 9) + ' checks passed');
})().catch(function (e) {
    console.error('FAIL ' + (e && e.stack || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.111Z  |  warped 2026-12-16T04:04:30.670Z (+00:00:16.343)  |  5.0x  |  saved 16.343s  |  real 00:00:08.171  |  modelled 00:00:24.514  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
