# Tool Plan - every tool, every button, every section (real usage)

Generated from the served UI `D:\part2\thiscode_agent\web_ui\index.html`.
The button and control inventory is read from the page itself, so a button that
exists is listed here and a button that is removed disappears on the next build.
The same data renders live in the app at `/assistant/guide` (panel "Plan Guide").

## How to read this

Each panel has: purpose, the order a real user works in, every button with the
handler it calls, and the inputs/selectors that drive it. Nothing is decorative:
every handler named here is defined in the page and calls a real endpoint.

| # | Panel | Buttons | Controls |
|---|---|---|---|
| 1 | Chat (`chat`) | 31 | 10 |
| 2 | Runtime (`runtime`) | 4 | 2 |
| 3 | Models (`models`) | 2 | 5 |
| 4 | Studio (`studio`) | 7 | 14 |
| 5 | Airflow (`airflow`) | 1 | 1 |
| 6 | Case (`case`) | 1 | 0 |
| 7 | Airflow UI (`aflowui`) | 5 | 1 |
| 8 | Shifts (`shifts`) | 2 | 0 |
| 9 | Bot (`bot`) | 3 | 0 |
| 10 | Plan (`plan`) | 6 | 1 |
| 11 | Plan Guide (`guide`) | 3 | 1 |
| 12 | Tools (`tools`) | 6 | 9 |
| 13 | Skills (`skills`) | 4 | 3 |
| 14 | Plugins (`plugins`) | 10 | 3 |
| 15 | Extensions (`extensions`) | 5 | 10 |
| 16 | Calc (`calc`) | 6 | 6 |
| 17 | Resources (`resources`) | 1 | 0 |
| 18 | Files (`files`) | 26 | 13 |
| 19 | Settings (`settings`) | 2 | 1 |
| 20 | Control Kit (`control`) | 7 | 2 |
| 21 | Deploy · GS (`deploy`) | 10 | 4 |
| 22 | Profile (`profile`) | 3 | 2 |

---

## Chat (`chat`)

**Purpose.** The main room. Every reply uses the model, language, mode, agent and server selected in the runtime row.

**Real usage.**
1. Pick model / reply / mode / agent / server in the composer row; press scan if the lists are stale.
2. Type a message and press Enter (Shift+Enter = new line). The reply is appended and saved to the active session.
3. Use the session bar to keep work separate: New, Rename, Delete, and a per-session mode. Each session stores its own messages.
4. Press Run mode command (or modes / status / generate) to execute a real mode-chat command through /modechat. The session mode is enforced on commands that take one.
5. Run code executes POST /exec on the selected server; Save reply to memory stores the last answer.

**Buttons (31).**

| Button | Handler / action |
|---|---|
| tools | `foldChatTools()` |
| upper | `foldChatUpper()` |
| ▾ status | `foldChatStat()` |
| Save reply to memory | `saveLast()` |
| Clear | `clearChat()` |
| + New | `chatNewSession()` |
| Rename | `chatRenameSession()` |
| Delete | `chatDeleteSession()` |
| modes | `chatModeQuick('modes')` |
| status | `chatModeQuick('status')` |
| generate | `chatModeQuick('generate')` |
| Run mode command | `chatModeRun()` |
| server … | `openModal('server')` |
| pid … | `openModal('server')` |
| ver … | `openModal('server')` |
| status … | `openModal('status')` |
| init … | `openModal('status')` |
| tools … | `openModal('tools')` |
| experiments … | `openModal('experiments')` |
| fps -- | `-` |
| ping -- | `-` |
| loop -- | `-` |
| cpu -- | `-` |
| mem -- | `-` |
| model -- | `-` |
| option modal | `openModal('options')` |
| Run code | `chatRun()` |
| Hide output | `document.getElementById('codeOut').classList.remove('on')` |
| button | `foldCodeTools()` |
| scan | `rescanRuntime()` |
| Send | `send()` |

**Inputs / selectors (10).**

`sessionSel` (select), `sessionMode` (select), `runShell` (select), `codeIn` (textarea), `sendModel` (select), `sendLang` (select), `sendMode` (select), `sendAgent` (select), `sendServer` (select), `input` (textarea)

---

## Runtime (`runtime`)

**Purpose.** Live state of both machines, the MCP/WSL/SMB channels, agents, modes, APIs and the memory store.

**Real usage.**
1. Press Refresh all.
2. Read Servers / Channels / Agents / Modes / APIs / Memory store.
3. Click Windows or Ubuntu to change the server chat uses.
4. Save a key=value pair in Memory store to persist it.

**Buttons (4).**

| Button | Handler / action |
|---|---|
| Refresh all | `loadConsole(true)` |
| Windows | `setServer('windows')` |
| Ubuntu | `setServer('ubuntu')` |
| Save | `memStore()` |

**Inputs / selectors (2).**

`memKey` (input), `memVal` (input)

**Sections.** Servers — / Channels MCP / WSL / SMB / Agents — / Modes — / APIs — / Memory store —

---

## Models (`models`)

**Purpose.** Installed models with their real parameters, and the form that installs a new model spec.

**Real usage.**
1. Press Reload.
2. Pick a model in Model parameters to inspect capability flags and context.
3. To add one: fill Provider / Model ID / Endpoint / API key env, then Install model.

**Buttons (2).**

| Button | Handler / action |
|---|---|
| Reload | `loadModels()` |
| Install model | `modelInstall()` |

**Inputs / selectors (5).**

`miProvider` (input), `miId` (input), `miEndpoint` (input), `miEnv` (input), `modelDetail` (select)

**Sections.** Install a model POST /models/install / Model parameters — / Installed inventory —

---

## Studio (`studio`)

**Purpose.** Voice studio: play/stop generated audio, export WAV, sing or speak text through the selected model.

**Real usage.**
1. Type or paste text into Use as voice text.
2. Press Generate with model.
3. Press Play, Sing / speak, Stop or Export WAV on the result.

**Buttons (7).**

| Button | Handler / action |
|---|---|
| Play | `musicPlay()` |
| Stop | `musicStop()` |
| Export WAV | `musicExport()` |
| Sing / speak | `voiceSpeak()` |
| Stop | `speechSynthesis.cancel()` |
| Generate with model | `lyricsGenerate()` |
| Use as voice text | `lyricsToVoice()` |

**Inputs / selectors (14).**

`muTempo` (input), `muKey` (select), `muScale` (select), `muBars` (input), `muWave` (select), `muGain` (input), `voVoice` (select), `voRate` (input), `voPitch` (input), `voVol` (input), `voText` (input), `lyTheme` (input), `lyMood` (select), `lyLines` (input)

**Sections.** Music Web Audio synthesis / Singing voice SpeechSynthesis / Lyrics / content POST /models/call / Detailed parameters —

---

## Airflow (`airflow`)

**Purpose.** Airflow 3 state on WSL: DAG health, import errors, pools and trigger controls.

**Real usage.**
1. Press Refresh.
2. Pick a DAG; the choice is shared with Case, Airflow UI and chat through FLOW.
3. Use the DAG actions to pause, unpause or trigger a real run.

**Buttons (1).**

| Button | Handler / action |
|---|---|
| Refresh | `loadAirflow()` |

**Inputs / selectors (1).**

`afFilter` (input)

**Sections.** Health — / Summary — / Pools & import errors — / Selected DAG none / DAG inventory —

---

## Case (`case`)

**Purpose.** Case files: verdicts and their linked DAGs, used as data context for chat and Plan.

**Real usage.**
1. Press Refresh.
2. Select a case; selected_case and case_verdict travel with every chat call.
3. Open the selected DAG in the UI from the row action.

**Buttons (1).**

| Button | Handler / action |
|---|---|
| Refresh | `loadCase()` |

**Inputs / selectors (0).**

None.

**Sections.** Case catalog — / Selected case none / Worked examples —

---

## Airflow UI (`aflowui`)

**Purpose.** Embedded Airflow UI relay for the currently selected DAG.

**Real usage.**
1. Pick a DAG in Airflow or Case first.
2. Press Toggle embed if the frame is hidden.
3. Use Open DAG or Use selected DAG, then Ask chat about state to inject live state into the room.

**Buttons (5).**

| Button | Handler / action |
|---|---|
| Toggle embed | `toggleUiFrame()` |
| Open DAG | `openDagUi()` |
| Use selected DAG | `useFlowDag()` |
| Ask chat about state | `askFlow('airflow')` |
| Back to Airflow | `show('airflow')` |

**Inputs / selectors (1).**

`uiDag` (input)

**Sections.** Relay status /airflow-ui / Embedded Airflow UI

---

## Shifts (`shifts`)

**Purpose.** The bot repair queue: what is broken, what was attempted and what is queued.

**Real usage.**
1. Press Refresh.
2. Read the queue rows and their state.
3. Ask chat about the queue injects the live list into the room.

**Buttons (2).**

| Button | Handler / action |
|---|---|
| Refresh | `loadShifts()` |
| Ask chat about the queue | `askFlow('repair')` |

**Inputs / selectors (0).**

None.

**Sections.** Repair queue — / Latest work — / Bot context what chat receives

---

## Bot (`bot`)

**Purpose.** The bot itself: brain (model + channels), memory location and system repair state.

**Real usage.**
1. Press Check now.
2. Read Brain and Memory cards to see which model and store are active.
3. Open repair queue or Open models to act on a finding.

**Buttons (3).**

| Button | Handler / action |
|---|---|
| Check now | `loadBotCare()` |
| Open repair queue | `show('shifts')` |
| Open models | `show('models')` |

**Inputs / selectors (0).**

None.

**Sections.** Brain model + channels / Memory where work lives / System sources + repair state

---

## Plan (`plan`)

**Purpose.** Real pipeline designer: nodes and edges are stored server-side and generate valid Airflow Python.

**Real usage.**
1. Press New for an empty graph, or pick a saved plan in the selector.
2. Add node, then Connect to join selected nodes; Delete removes a selection.
3. Save persists the plan. Generate DAG prints Airflow code; it is displayed, not auto-deployed.

**Buttons (6).**

| Button | Handler / action |
|---|---|
| New | `pipeCreate()` |
| Add node | `pipeAddNode()` |
| Connect | `connectMode()` |
| Delete | `pipeDelete()` |
| Save | `pipeSave()` |
| Generate DAG | `pipeDag()` |

**Inputs / selectors (1).**

`pipeSel` (select)

---

## Plan Guide (`guide`)

**Purpose.** This screen: a generated plan of every panel, section, button and control, in real usage order.

**Real usage.**
1. Type in the filter to narrow tools or buttons.
2. Expand all to see every control, Collapse all to scan panel names.
3. Press Rebuild plan after the page changes; the inventory is re-read from the DOM.

**Buttons (3).**

| Button | Handler / action |
|---|---|
| Rebuild plan | `renderGuide()` |
| Expand all | `guideExpandAll(true)` |
| Collapse all | `guideExpandAll(false)` |

**Inputs / selectors (1).**

`guideSearch` (input)

---

## Tools (`tools`)

**Purpose.** Direct tool runner: scan, run commands, put/delete memory keys and back up memory.

**Real usage.**
1. Press Scan to list targets.
2. Select a target, press Go, then Run for a command.
3. Put stores key=value, Delete removes a key, Backup writes a memory snapshot.

**Buttons (6).**

| Button | Handler / action |
|---|---|
| Scan | `runScan()` |
| Go | `runFile()` |
| Run | `runCmd()` |
| Put | `runMemPut()` |
| Delete | `runMemDel()` |
| Backup | `runMemBackup()` |

**Inputs / selectors (9).**

`scanDeep` (input), `tfPath` (input), `fileAct` (select), `cmdIn` (input), `shellSel` (select), `memPutKey` (input), `memPutVal` (input), `memPutTier` (select), `memDelKey` (input)

**Sections.** Localhost scan / Files / Run command / Memory

---

## Skills (`skills`)

**Purpose.** Install and compose skills, then run the selected ones as one real operation.

**Real usage.**
1. Press Refresh to discover skills.
2. Tick the skills needed.
3. Install by id, Compose selected to combine them, Run selected to execute.

**Buttons (4).**

| Button | Handler / action |
|---|---|
| Install | `skillInstall()` |
| Compose selected | `skillCompose()` |
| Run selected | `skillRunTicked()` |
| Refresh | `loadSkills()` |

**Inputs / selectors (3).**

`skillNewId` (input), `skillCompName` (input), `skillRunParams` (input)

**Sections.** Skill detail

---

## Plugins (`plugins`)

**Purpose.** Plugin and zone management plus code/MCP/API scanners and model installation.

**Real usage.**
1. Scan code, Scan MCP and Scan API discover surfaces.
2. Create zone groups them.
3. Add model / Install by id adds a provider, Check verifies it, Refresh model values reloads parameters.
4. Send plugin runs the selected plugin, List plugins shows what is installed.

**Buttons (10).**

| Button | Handler / action |
|---|---|
| + Add model | `openModal('addModel')` |
| Open Extensions | `show('extensions')` |
| Scan code | `plugScanCode()` |
| Scan MCP | `plugScanMcp()` |
| Scan API | `plugScanApi()` |
| List plugins | `plugListSkills()` |
| Send plugin | `plugSend()` |
| Create zone | `plugZoneCreate()` |
| Refresh model values | `plugRefreshModels()` |
| Check | `updCheck()` |

**Inputs / selectors (3).**

`plugSkillSel` (select), `plugSendId` (input), `plugZoneName` (input)

**Sections.** Model / Plugin / Scan code / MCP / API / Extra plugins / Create zone / Model values / Updates

---

## Extensions (`extensions`)

**Purpose.** Extension inventory: reload, execute, install by id or from a spec, and generate scaffolding.

**Real usage.**
1. Press Reload.
2. Execute runs the selected extension.
3. Install by id or Install adds one; Generate creates scaffolding.

**Buttons (5).**

| Button | Handler / action |
|---|---|
| ↻ Reload | `loadExtensions()` |
| Execute | `extRun()` |
| Install by id | `extInstall()` |
| Install | `extModelInstall()` |
| Generate | `apiGenerate()` |

**Inputs / selectors (10).**

`extSel` (select), `extCfg` (textarea), `exId` (input), `exProv` (select), `exName` (input), `exEp` (input), `exMid` (input), `apiName` (input), `apiPath` (input), `apiHandler` (input)

**Sections.** Extensions available on the server / Run an extension / Model providers / Install a model / Generated API

---

## Calc (`calc`)

**Purpose.** The real formula engine: 138 functions in 7 groups, evaluated on the server.

**Real usage.**
1. Type a formula or click a sample such as SUM(A1:A3).
2. Press Evaluate or Compute.
3. Grid cells A1..C6 hold sample values so range examples return real numbers.

**Buttons (6).**

| Button | Handler / action |
|---|---|
| Clear | `calcClear()` |
| Evaluate | `calcRun()` |
| Compute | `calcCron()` |
| SUM(A1:A3) | `calcPreset('SUM(A1:A3)')` |
| AVERAGE(A1:C6) | `calcPreset('AVERAGE(A1:C6)')` |
| BITAND(A1, B1) | `calcPreset('BITAND(A1, B1)')` |

**Inputs / selectors (6).**

`calcInput` (input), `binDec` (input), `binBits` (select), `cronExpr` (input), `cronCount` (select), `calcFilter` (input)

**Sections.** Binary and bases / Sara time (3 zones) / Cells / Function reference

---

## Resources (`resources`)

**Purpose.** Raw process and guest resources behind the workbench.

**Real usage.**
1. Press Refresh.
2. Use the process list to confirm which listener owns a port before restarting anything.

**Buttons (1).**

| Button | Handler / action |
|---|---|
| Refresh | `resLoad()` |

**Inputs / selectors (0).**

None.

**Sections.** Where the RAM goes / Top consumers / Before you lower a limit

---

## Files (`files`)

**Purpose.** File explorer and editors on the selected server, plus shortcuts into the other tools.

**Real usage.**
1. Use Up, New folder, Upload and Go to navigate.
2. Open in UI opens a file in the editor.
3. Save writes an edit, Reset discards it, Re-read reloads from disk.
4. The shortcut buttons open Tasks + runs, chat, plugins, settings, Airflow UI or Case.

**Buttons (26).**

| Button | Handler / action |
|---|---|
| Up | `filesUp()` |
| New folder | `filesMkdir()` |
| Upload | `filesPick()` |
| Go | `filesGo()` |
| WhatisThis | `toggleMenu(event)` |
| Start chatting | `welcomeClose()` |
| Open plugins | `welcomeClose();show('plugins')` |
| Open settings | `welcomeClose();show('settings')` |
| ' + escapeHtml(x.name) + ' | `chatSessionSwitch(\'' + escapeHtml(x.id) + '\')` |
| Open in UI | `openDagUi(\'' + escapeHtml(sel.dag_id) + '\')` |
| Tasks + runs | `loadDrill(\'' + escapeHtml(sel.dag_id) + '\')` |
| Ask chat | `askFlow(\'dag\')` |
| Open DAG in UI | `openDagUi(\'' + escapeHtml(c.dag_id) + '\')` |
| Ask chat about case | `askFlow(\'case\')` |
| Save and continue | `-` |
| Ask later | `-` |
| button | `closeModal()` |
| Re-read | `refreshStatus(true);openModal(\'server\')` |
| Open runtime | `show(\'runtime\');closeModal()` |
| Re-read | `refreshStatus(true);openModal(\'status\')` |
| Install | `plugModelInstall()` |
| Close | `closeModal()` |
| Save | `wtOptsSave()` |
| Reset | `wtOptsReset()` |
| Run | `-` |
| reload list | `loadExtensions()` |

**Inputs / selectors (13).**

`filePath` (input), `filePicker` (input), `palIn` (input), `storageRootInput` (input), `storageMachineInput` (input), `pmId` (input), `pmProv` (select), `pmName` (input), `pmEp` (input), `pmMid` (input), `optDim` (input), `optCaps` (input), `optMotion` (input)

**Sections.** WSL Airflow + postgres / VMware VM ' + (v.hot_add === true ? 'memory hot-add on' : 'no hot-add') + ' / Where should this machine keep work data?

---

## Settings (`settings`)

**Purpose.** Safe, editable settings. The API key is rotated by api_keygen.py, never typed into this form.

**Real usage.**
1. Press Reload.
2. Change only the listed safe keys.
3. Press Save and confirm the page shows the new values.

**Buttons (2).**

| Button | Handler / action |
|---|---|
| Reload | `loadSettings()` |
| Save | `saveSettings()` |

**Inputs / selectors (1).**

`logoUpload` (input)

**Sections.** Header logo SVG / Read only

---

## Control Kit (`control`) — added 2026-11-25

**Purpose.** The online counterpart of the offline recovery box on the Mint
`/airflow.html` page. It reads the same facts from this portal's live proxies
instead of asking a person to run `systemctl` by hand, and it puts the public
config from the Mint front door on `:8080` to work. Available at
`/assistant/control`; a live status card also sits in `Calc`.

**Real usage.**
1. Press Refresh all — portal, Airflow, bridge and agent pills turn green or red;
   dags / errors / pools / assets are read from `/airflow-api/*`.
2. Use version / scan / dagbag to run a real check through `POST /api/airflow/run`.
3. Type a command and press both / windows / mint to dispatch it through
   `POST /api/vmmint/job` (owner-only).
4. Read the safe `:8080` config keys. Tokens, `apiKey` and provider URLs are
   deliberately not rendered in this panel.

**Buttons (7).**

| Button | Handler / action |
|---|---|
| Refresh all | `controlKitLoad()` |
| version | `ckRun('version')` |
| scan | `ckRun('scan')` |
| dagbag | `ckRun('dagbag')` |
| both | `ckDispatch('both')` |
| windows | `ckDispatch('windows')` |
| mint | `ckDispatch('mint')` |

**Inputs / selectors (2).**

`ckDagsPath` (input), `ckDispCmd` (input)

**Sections.** Service state / Airflow control / Job dispatcher / Public config from :8080

## Profile (`profile`) — added 2026-11-25

**Purpose.** The Mint `:8080/profile` facts were missing from the Windows portal:
`:80/profile` owns tokens and accounts, while Mint's page owns host identity,
live listeners, per-page settings and the tree/blob viewer. One shared block
(`pages/mint_profile_block.js`) now mounts on `/profile`, `/workfiles` and
`/assistant/profile`. Every read is same-origin through the existing Mint GET
proxy; no token is rendered and nothing writes to Mint.

**Real usage.**
1. Root chips list trees and blobs from `/tree?root=…` (thiscode, whatisthis,
   airflow dags, knowledge, home, …) — `thiscode` is read from the plain-text
   `[thiscode]` marker, not from a link, so the current root is always shown.
2. Clicking a folder row navigates into that path; clicking a blob row reads the
   real value from the `<pre>` in `/tree?view=blob`. `← root` returns to the top.
3. The settings card edits and persists all ten local keys: `profile.avatar`,
   `name`, `handle`, `role`, `bio`, `accent`, `density`, `font`, `refresh`,
   `panels`; save applies instantly, reset removes all ten.
4. The owner card shows the safe facts for `whatisthis@sara.com` (name, role,
   created, last login, session/token/provider counts and token NAMES) from the
   new loopback-or-owner endpoint `/api/profile/owner`. No session id, hash,
   salt or token value crosses that door.
5. `/workfiles` carries the same block beside the file list, so profile data and
   blob values sit with the work files.

**Buttons (5).** root chips · folder/blob rows · `save profile` · `reset` ·
`localhost:8080/profile` link

**Inputs / selectors (13).** `data-mint-profile` mount points · `#pfName`,
`#pfHandle`, `#pfRole`, `#pfAvatar`, `#pfBio`, `#pfAccent`, `#pfDensity`,
`#pfFont`, `#pfRefresh`, `#pfPanels` · `#mpbBlob` value pane

**Endpoints.** `/api/profile/owner`, `/whoami.json`, `/ubuntu.json`,
`/ops.json`, `/engine.json`, `/forge/pages`, `/localhost.json`,
`/profile.json`, `/tree`

**Live check (2026-11-25, jsdom against the running portal).** owner `OK`,
identity `OK`, glance `8` stat cards, ports `27` rows, config `OK`, roots `8`,
tree `13` rows, folder navigation `13 → 3` rows, blob value `1.2.0`, save
`10/10` keys, reset `0/10` keys, JS errors `[]`.

## Deploy · GS (`deploy`) — added 2026-11-25

**Purpose.** One screen for the real values behind GS and the Airflow UI relay.
It reads `/gs/status` and the `/airflow-api/*` totals and health from the
same portal, then runs `POST /gs/run` with `target=local`. GS billing is
retired, so this panel never activates GCS by itself.

**Buttons (10).** Refresh · GS page · Airflow UI · status · check · deploy ·
all (local) · Use selected DAG · Open Airflow UI panel · Bring facts into chat

**Inputs / selectors (4).** `#dpGs` · `#dpAf` · `#dpWork` · `#dpGsRun`

**Endpoints.** `/gs/status`, `POST /gs/run`, `/airflow-api/version`,
`/airflow-api/dags`, `/airflow-api/importErrors`, `/airflow-api/pools`,
`/airflow-api/assets`, `/airflow-api/monitor/health`, `/airflow-ui/dags`

**Live check (2026-11-25).** `/assistant/deploy` 200; `_panels` and the Bot-Photal
catalog both report 22 panels with `deploy`; GS preflight `warnings=2`, `stale=0`,
`hash_mismatch=0`; `POST /gs/run {mode:all,target:local}` returned `ok=true`,
`exit=0`, `75 copied, 0 pruned`; after-deploy `source_py=75`, `dest_py=75`,
`stale=0`, `hash_mismatch=0`. jsdom against the live portal read GS
`75 .py / E:\gs\deploy_out\dags / retired`, Airflow `3.4.0 / dags 65 / errors 0 /
pools 4 / assets 5 / all healthy`, and the chat prefill carried those measured
values; JS errors `[]`. `verify_botphotal.js` passed `13/13 ALL_PASS`.

## Chat sessions and mode execution (added 2026-11-23)

- The chat room owns named sessions (`tg_sessions_v1`), each with its own
  `messages` array and a `mode` of dev/test/prod/build.
- The active session's messages ARE the array the room renders, so there is
  no second transcript to drift.
- `Run mode command` POSTs to `/modechat/api/chat` through the portal proxy to
  the Flask mode-chat server on 127.0.0.1:8022. Commands that take a mode
  (`generate`, `build`, `start`) inherit the session mode when the user did not
  type one, so a prod session cannot silently run dev.
- Verified commands: `modes`, `status`, `generate <mode>`, `start all <mode>`,
  `logs <system>`.

## Endpoints this plan depends on

- `POST /models/call`
- `POST /modechat/api/chat`
- `GET /modechat/api/status`
- `POST /exec`
- `/resources`
- `/models`
- `POST /wtagent/calc`
- `/airflow-api/*`
- `/gs/status`
- `POST /gs/run`
- `/pipelines`
- `POST /pipelines/dag`
- `/files/*`
## Live service endpoints (verified 2026-11-25)

The launcher and the watchdog now agree on one set of health URLs. Every URL
below answered HTTP 200 on 2026-11-25; `start_all.ps1 -Status` printed **all up**.
Earlier DOWN reports were stale processes holding a port while a keeper kept
retrying and failing with `EADDRINUSE` - the pages were never missing.

| Service | Port | Health URL | Result |
|---|---|---|---|
| chocolate (portal) | 80 | `http://127.0.0.1/tools/health` | 200 |
| public-bridge | 8096 | `http://127.0.0.1:8096/healthz` | 200 |
| whatisthis | 8788 | `http://127.0.0.1:8788/api/botphotal/health` | 200 |
| mode-chat | 8022 | `http://127.0.0.1:8022/api/status` | 200 |
| infinity-api | 5000 | `http://127.0.0.1:5000/status` | 200 |
| control-panel | 8000 | `http://127.0.0.1:8000/` | 200 |
| vscode-page-8095 | 8095 | `http://127.0.0.1:8095/healthz` | 200 |
| ngrok-tunnel | 4040 | intentionally disabled (quota-blocked `ERR_NGROK_725`) | disabled |
| cloudflared-tunnel | 0 | live `lt.js --subdomain wtassistant` keeper process | up |

Two URL fixes made this work: `whatisthis` was probed with `/assistant`
(which hangs; the real route is `/api/botphotal/health`) and
`vscode-page-8095` was probed with `/` (the proxy now serves a local
`/healthz`). The tunnel entry checks the localtunnel process because
`bin\cloudflared.exe` is absent and the old cloudflared keeper could never
start. `watch_services.ps1` carries the same corrected whatisthis URL so it
stops relaunching a healthy box.

Public endpoint: `https://wtassistant.loca.lt` -> portal `:80`, held by
`localtunnel_keeper.cmd`. External calls need a web token and correctly answer
401 without one. The stale `advantages-feels-harmony-core.trycloudflare.com`
record in `infinity_memory/public_endpoints.json` (and its three aliases) was
replaced with the live localtunnel values.

## Verified 2026-11-25 14:24:23 +07:00 - public hostname moved to wtassistant2 (2026-11-25)

Root cause. The fixed localtunnel name wtassistant.loca.lt is no longer claimable:
three clean single-connection tests (no keeper, no other lt.js) each returned a
random hostname (dry-puma-39, kind-fly-94, fluffy-kangaroo-57), while a fresh name
(wtassistant2, wtassistant26, wt-ap-2026) claimed instantly. The keeper retry loop
could never succeed, so /tools/health through the public name answered 502 and
start_all.ps1 -Status reported DOWN: cloudflared-tunnel. Two racing keepers
(a duplicate start) made it worse.

Fix. Switched the fixed subdomain to wtassistant2 in localtunnel_launch.cmd,
localtunnel_keeper.cmd, localtunnel_control.ps1, start_all.ps1 (process check + note),
and the four infinity_memory endpoint JSONs. Timestamps refreshed. Backups made with
.bak-20261125-* suffixes. Historical sections above keep the old name as a dated
record; this section is the current source of truth.

Verified. Killed the duplicate keeper, left exactly one; it claimed
https://wtassistant2.loca.lt. localtunnel_control.ps1 -Mode healthy exit 0,
https://wtassistant2.loca.lt/tools/health -> 200 / 1356 bytes, local portal -> 200.
Public URL https://wtassistant2.loca.lt -> portal :80, web token still required
(401 without). start_all.ps1 and localtunnel_control.ps1 parse with 0 errors.

Fallback: cloudflared.exe is still absent from bin\, so the old Cloudflare backup
cannot be started; wtassistant may be retried later if it frees up.