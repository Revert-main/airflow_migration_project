# Tool Plan - every tool, every button, every section (real usage)

Generated from the live DOM of the served UI (the copy the portal reads).
The button and control inventory is read from the page itself: a button that
exists is listed here, a button that is removed disappears on the next build.
The same data renders live in the app at `/assistant/guide` (Plan Guide).

Verified against the served page on 2026-11-27 after the handler/action audit.

## How to read this

Each panel has: purpose, the order a real user works in, every button with the
handler it calls, and the inputs/selectors that drive it. Nothing is decorative.

Inventory rules used by this build:

- Buttons with `data-wt-ok` are excluded. The boot layer injects one hidden
  accept button into every panel; it is not a tool.
- A stat chip (`fps`, `ping`, `loop`, `cpu`, `mem`, `model`) is read from its
  `.k` key span, never from `textContent`, so live values cannot leak into a
  label. Its handler column is `-` because it is a readout, not a command.
- A button wired in JavaScript reports its real action: an inline `onclick`,
  a `data-action` declared where the listener is bound, or the assigned
  `element.onclick` source. Listener-bound buttons are no longer shown as `-`.
- Session-scoped handlers are normalised to `<session id>`.
- Buttons are named by their stable key span when one exists; do not read a
  live status value as the button name.

| # | Panel | Buttons | Controls |
|---|---|---|---|
| 1 | Chat (`chat`) | 38 | 10 |
| 2 | Duo (`duo`) | 5 | 0 |
| 3 | Runtime (`runtime`) | 4 | 2 |
| 4 | Models (`models`) | 2 | 5 |
| 5 | Studio (`studio`) | 7 | 14 |
| 6 | Airflow (`airflow`) | 1 | 1 |
| 7 | Control Kit (`control`) | 7 | 2 |
| 8 | Profile (`profile`) | 2 | 13 |
| 9 | Deploy · GS (`deploy`) | 8 | 0 |
| 10 | Case (`case`) | 1 | 0 |
| 11 | Airflow UI (`aflowui`) | 5 | 1 |
| 12 | Shifts (`shifts`) | 2 | 0 |
| 13 | Bot (`bot`) | 3 | 0 |
| 14 | Plan (`plan`) | 6 | 1 |
| 15 | Plan Guide (`guide`) | 3 | 1 |
| 16 | Tools (`tools`) | 6 | 9 |
| 17 | Skills (`skills`) | 4 | 3 |
| 18 | Plugins (`plugins`) | 10 | 3 |
| 19 | Extensions (`extensions`) | 5 | 10 |
| 20 | Calc (`calc`) | 14 | 27 |
| 21 | Resources (`resources`) | 1 | 0 |
| 22 | Files (`files`) | 4 | 2 |
| 23 | Settings (`settings`) | 11 | 14 |

---

## Chat (`chat`)

**Purpose.** The main room. Every reply uses the model, language, mode, agent and server selected in the runtime row.

**Real usage.**
1. Pick model / reply / mode / agent / server in the composer-setup row; press scan if the lists are stale.
2. Type a message and press Enter (Shift+Enter = new line). The reply is appended and saved to localStorage.
3. Use a chat session from the session strip to keep work separate; each session remembers its own mode and messages.
4. Press Run mode command to execute a real mode-chat command (modes, generate, start, status, logs) through /modechat.
5. Use Run code for POST /wtagent/exec against the selected server, and Save reply to memory to store the last answer.

**Buttons (38).**

| Button | Handler / action |
|---|---|
| tools | `foldChatTools()` |
| upper | `foldChatUpper()` |
| ▾ status | `foldChatStat()` |
| Save reply to memory | `saveLast()` |
| Clear | `clearChat()` |
| Duo mode: chat | `toggleDuoScreen()` |
| + New | `chatNewSession()` |
| Rename | `chatRenameSession()` |
| Delete | `chatDeleteSession()` |
| modes | `chatModeQuick('modes')` |
| status | `chatModeQuick('status')` |
| generate | `chatModeQuick('generate')` |
| Run mode command | `chatModeRun()` |
| Session 1 | `chatSessionSwitch('<session id>')` |
| server | `openModal('server')` |
| pid | `openModal('server')` |
| ver | `openModal('server')` |
| status | `openModal('status')` |
| init | `openModal('status')` |
| tools | `openModal('tools')` |
| experiments | `openModal('experiments')` |
| fps | `-` |
| ping | `-` |
| loop | `-` |
| cpu | `-` |
| mem | `-` |
| model | `-` |
| user | `ownerOpen()` |
| context | `contextManualReset()` |
| option modal | `openModal('options')` |
| Run code | `chatRun()` |
| Hide output | `document.getElementById('codeOut').classList.remove('on')` |
| Fold or unfold the code runner | `foldCodeTools()` |
| scan | `rescanRuntime()` |
| New chat | `chatClear()` |
| Recall memory | `chatRecall()` |
| Command panel | `cmdToggle()` |
| Send | `send()` |

**Inputs / selectors (10).**

`sessionSel` (select), `sessionMode` (select), `runShell` (select), `codeIn` (textarea), `sendModel` (select), `sendLang` (select), `sendMode` (select), `sendAgent` (select), `sendServer` (select), `input` (textarea)

**Endpoints.** `POST /wtagent/models/call`, `POST /modechat/api/chat`, `POST /wtagent/exec`, `/wtagent/status`, `/wtagent/models/route`

---

## Duo (`duo`)

**Purpose.** The bot-duo screen assistant front: screensys on 127.0.0.1:8097 carries the eyes/hands transport, plus the duo identity/memory roots behind it.

**Real usage.**
1. Press Check now.
2. Read the backend-8097 card for ok / storage / ffmpeg / doors state.
3. Use Whoami and Recall to read the duo identity and memory without leaving the panel.

**Buttons (5).**

| Button | Handler / action |
|---|---|
| Check now | `loadDuo()` |
| Open chat | `show('chat')` |
| Refresh status | `loadDuo()` |
| Whoami | `duoWhoami()` |
| Recall | `duoRecall()` |

**Inputs / selectors (0).**

None.

**Sections.** Duo backend 8097 / Identity / memory whoami + recall

**Endpoints.** `/api/wt/duo/status`, `/api/wt/duo/whoami`, `GET /status on 127.0.0.1:8097 (screensys)`

---

## Runtime (`runtime`)

**Purpose.** Live state of both machines, the MCP/WSL/SMB channels, agents, modes, APIs and the memory store.

**Real usage.**
1. Press Refresh all.
2. Read Servers / Channels / Agents / Modes / APIs / Memory store cards.
3. Click Windows or Ubuntu to change the server used by chat.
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

**Sections.** Servers 2 machines / Channels MCP / WSL / SMB / Agents 11 agents / Modes 6 modes / APIs 60 operations (openapi.json) / Memory store 2 entries returned

**Endpoints.** `/wtagent/resources`, `/api/info`, `/airflow-api/version`, `/api/mcp-status`, `/winfiles.json`, `POST /wtagent/memory/search`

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

**Sections.** Install a model POST /models/install / Model parameters 17 fields / Installed inventory 18 models

**Endpoints.** `/wtagent/models`, `POST /wtagent/models/install`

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

**Endpoints.** `POST /wtagent/models/call`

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

**Sections.** Health healthy / 4 components / Summary 66 DAGs / Pools & import errors 4 pools / Selected DAG none / DAG inventory 66 / 66

**Endpoints.** `/airflow-api/*`

---

## Control Kit (`control`)

**Purpose.** The online Control Kit: live Airflow/VM state from this portal and safe public config from the Mint front door on :8080 — the online counterpart of the offline box on /airflow.html.

**Real usage.**
1. Press Refresh all to read portal, Airflow, bridge and agent state.
2. Use version / scan / dagbag to run a real Airflow check through POST /api/airflow/run.
3. Type a command and dispatch it to both, windows or mint through POST /api/vmmint/job.
4. Read the safe :8080 config keys; tokens and provider keys are deliberately not shown.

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

**Endpoints.** `/api/whoisthis/status`, `/airflow-api/*`, `/api/airflow/portal_bridge`, `/wtagent/health`, `/api/airflow/run`, `/api/vmmint/job`, `/api/config`

---

## Profile (`profile`)

**Purpose.** Mint profile joined to work files: host identity, live localhost listeners, page settings and the tree/blob viewer with real blob values.

**Real usage.**
1. Press a root chip to list its trees and blobs.
2. Click a blob row to read its value from /tree.
3. Open /workfiles to use the same profile block beside the file list.

**Buttons (2).**

| Button | Handler / action |
|---|---|
| save profile | `saveProfile()` |
| reset | `resetProfile()` |

**Inputs / selectors (13).**

`pfName` (input), `pfHandle` (input), `pfRole` (input), `pfAvatar` (input), `pfAccent` (select), `pfDensity` (select), `pfFont` (select), `pfRefresh` (select), `pfBio` (textarea), `identity` (input), `glance` (input), `ports` (input), `cfg` (input)

**Sections.** your profile · this browser (all profile.* settings) / owner account · whatisthis@sara.com / identity of this host / this machine, just now / every localhost live from /localhost.json / settings on the server, from /profile.json / blob tree · mint workfiles

**Endpoints.** `/whoami.json`, `/ubuntu.json`, `/ops.json`, `/engine.json`, `/localhost.json`, `/profile.json`, `/tree`

---

## Deploy · GS (`deploy`)

**Purpose.** GS pipeline and Airflow UI real work values on one screen, with a local deploy action. GS billing is retired; the live target is E:/gs/deploy_out/dags.

**Real usage.**
1. Press Refresh to read /gs/status and the /airflow-api totals.
2. Press status, check, deploy or all (local) to call POST /gs/run with target local.
3. Bring facts into chat sends the measured GS and Airflow values to the composer.
4. Open Airflow UI to jump into the relayed React UI and use a selected DAG.

**Buttons (8).**

| Button | Handler / action |
|---|---|
| Refresh | `deployLoad()` |
| status | `deployRun('status')` |
| check | `deployRun('check')` |
| deploy | `deployRun('deploy')` |
| all (local) | `deployRun('all')` |
| Use selected DAG | `useFlowDag()` |
| Open Airflow UI panel | `show('aflowui')` |
| Bring facts into chat | `deployIntoChat()` |

**Inputs / selectors (0).**

None.

**Sections.** GS pipeline /gs/status / Airflow UI /airflow-api / Deployed work

**Endpoints.** `/gs/status`, `POST /gs/run`, `/airflow-api/version`, `/airflow-api/dags`, `/airflow-api/importErrors`, `/airflow-api/pools`, `/airflow-api/assets`, `/airflow-api/monitor/health`, `/airflow-ui/dags`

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

**Sections.** Case catalog 9 / schema 1.2 / Selected case none / Worked examples —

**Endpoints.** `/pages/showcase/catalog.json`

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

**Endpoints.** `/airflow-api/*`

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

**Endpoints.** `/wtmint/api/assistant-care`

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

**Endpoints.** `/wtmint/api/assistant-care`

---

## Plan (`plan`)

**Purpose.** Real pipeline designer: nodes and edges are stored server-side and generate valid Airflow Python.

**Real usage.**
1. Press New for an empty graph, or pick a saved plan in the selector.
2. Add node, then Connect to join selected nodes; Delete removes a selection.
3. Save persists the plan. Generate DAG prints Airflow code in the output pane; it is displayed, not auto-deployed.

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

**Endpoints.** `/wtagent/pipelines`, `POST /wtagent/pipeline/create`, `POST /wtagent/pipeline/save`, `POST /wtagent/pipeline/generate-dag`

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

**Endpoints.** `none - local DOM inventory`

---

## Tools (`tools`)

**Purpose.** Direct tool runner: scan, run commands, put/delete memory keys and back up memory.

**Real usage.**
1. Press Scan to list targets.
2. Select a target, press Go, then Run for a command.
3. Put stores a key=value, Delete removes a key, Backup writes a memory snapshot.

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

**Endpoints.** `/tools/*`, `POST /memory/*`

---

## Skills (`skills`)

**Purpose.** Install and compose skills, then run the selected ones as one real operation.

**Real usage.**
1. Press Refresh to discover skills.
2. Tick the skills needed.
3. Install a new skill by id, Compose selected to combine them, Run selected to execute.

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

**Endpoints.** `/skills/*`

---

## Plugins (`plugins`)

**Purpose.** Plugin and zone management plus code/MCP/API scanners and model installation.

**Real usage.**
1. Use Scan code, Scan MCP and Scan API to discover surfaces.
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

**Endpoints.** `/wtagent/skills`, `/wtagent/tools`, `/wtagent/models/install`, `/api/mcp-status`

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

**Endpoints.** `/wtagent/skills`, `POST /wtagent/skills/execute`

---

## Calc (`calc`)

**Purpose.** The real formula engine: 138 functions in 7 groups, evaluated on the server.

**Real usage.**
1. Type a formula or click a sample such as SUM(A1:A3).
2. Press Evaluate or Compute.
3. Grid cells A1..C6 are filled with sample values so range examples return real numbers.

**Buttons (14).**

| Button | Handler / action |
|---|---|
| Clear | `calcClear()` |
| Evaluate | `calcRun()` |
| Refresh status | `controlKitLoad()` |
| Open Control Kit | `show('control')` |
| Compute | `calcCron()` |
| SUM(A1:A3) | `calcPreset('SUM(A1:A3)')` |
| AVERAGE(A1:C6) | `calcPreset('AVERAGE(A1:C6)')` |
| BITAND(A1, B1) | `calcPreset('BITAND(A1, B1)')` |
| Optimize cells | `calcOptimize()` |
| SUM(A1:A3) = 60 | `calcPreset(SUM(A1:A3))` |
| AVERAGE(A1:C6) = 20 | `calcPreset(AVERAGE(A1:C6))` |
| BITAND(12,10) = 8 | `calcPreset(BITAND(12,10))` |
| BIN(255) = 11111111 | `calcPreset(BIN(255))` |
| IF nested = high | `calcPreset(IF(SUM(A1:A3)>50,"high","low"))` |

**Inputs / selectors (27).**

`calcInput` (input), `binDec` (input), `binBits` (select), `cronExpr` (input), `cronCount` (select), `A1` (input), `B1` (input), `C1` (input), `A2` (input), `B2` (input), `C2` (input), `A3` (input), `B3` (input), `C3` (input), `A4` (input), `B4` (input), `C4` (input), `A5` (input), `B5` (input), `C5` (input), `A6` (input), `B6` (input), `C6` (input), `optMin` (input), `optMax` (input), `optGoal` (select), `calcFilter` (input)

**Sections.** Control Kit — live toolbox / Binary and bases / Sara time (3 zones) / Cells / Function reference / Ready formulas measured

**Endpoints.** `POST /wtagent/calc`, `GET /wtagent/calc/functions`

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

**Endpoints.** `/wtagent/resources`

---

## Files (`files`)

**Purpose.** File explorer on the selected server: list, upload, download and delete through the same port and key as the rest of the workbench.

**Real usage.**
1. Type a path in the path box and press Enter or Go; Up steps one directory.
2. Click a directory name to enter it; click Upload and pick a local file to add it here.
3. Use Download on a file row to save it, or Delete on a row to remove it (deletion asks twice).
4. New folder creates a directory under the current path; the result appears in the output box.

**Buttons (4).**

| Button | Handler / action |
|---|---|
| Up | `filesUp()` |
| New folder | `filesMkdir()` |
| Upload | `filesPick()` |
| Go | `filesGo()` |

**Inputs / selectors (2).**

`filePath` (input), `filePicker` (input)

**Endpoints.** `/files/*`, `/wtagent/files/*`

---

## Settings (`settings`)

**Purpose.** Safe, editable settings. The API key is rotated by api_keygen.py, never typed into this form.

**Real usage.**
1. Press Reload.
2. Change only the listed safe keys.
3. Press Save and confirm the page shows the new values.
4. Use the linked-system buttons to probe WSL, SMB, Airflow, PowerShell, the Ubuntu host and Mint.

**Buttons (11).**

| Button | Handler / action |
|---|---|
| Reload | `loadSettings()` |
| Save | `saveSettings()` |
| refresh links | `refreshLinks()` |
| Sara learns this work | `learnAllWork(false)` |
| WSL Ubuntu-26.04 (Airflow health) | `probeSystem(wsl)` |
| SMB / Windows files | `probeSystem(smb)` |
| Airflow (WSL API) | `probeSystem(airflow)` |
| PowerShell Windows | `probeSystem(ps)` |
| Ubuntu host services | `probeSystem(ubuntu)` |
| Ubuntu Mint VM (VMware state) | `probeSystem(mint)` |
| Run all + let Sara learn | `runAllSystems()` |

**Inputs / selectors (14).**

`api.enabled` (input), `api.rate_limit` (input), `bootstrap.auto_update` (input), `bootstrap.memory_tier` (input), `bootstrap.update_channel` (input), `cross_machine.sync_enabled` (input), `cross_machine.sync_interval` (input), `scanner.deep_scan` (input), `scanner.include_hidden` (input), `scanner.scan_interval` (input), `security.api_key_required` (input), `security.hidden_access_enabled` (input), `security.safe_mode_enabled` (input), `logoUpload` (input)

**Sections.** Header logo SVG / Read only / Linked systems live / Full-system bridge fixed probes

**Endpoints.** `/wtagent/settings`, `PUT /wtagent/settings`, `/winfiles.json`, `/airflow-api/monitor/health`, `/api/vmmint/status`, `POST /api/exec`

---

## Standalone surfaces (not PANELS tabs)

These are served as their own pages by `chocolate_server/whatisthis/index.cjs` and
advertised by `/assistant/_panels`, but they are not sections inside `/assistant/chat`,
so the live guide inventory has no panel row for them. Open them by URL.

| Surface | URL |
|---|---|
| Sara engineer workbench | `/assistant/sara` |
| Sara and Duo paired modal | `/assistant/sara/dual` |
| Sara isolated code page | `/assistant/sara/copycode` |

---
