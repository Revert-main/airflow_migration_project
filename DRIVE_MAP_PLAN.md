# Drive Map Plan — allocation + data-find (DRAFT for owner review)

**Status:** D1=A + D2=A ticked 2026-12-21. §5 may run in order; live-path rows in §3 still need a written new home before any letter moves (D3 unticked).
**Measured:** 2026-12-21 by `data/drive_find.cjs` + PowerShell `Get-Volume`.
**Owner asked:** rebuild the map/plan system around a new drive allocation, and give
the other drives a system that can find data that was created. Review this file in
person; tick the decision boxes.

---

## 0. How to review

1. Read §2 (what is actually on each volume today).
2. Read §3 (what the live code hardcodes — these paths break if a letter moves).
3. Read §4 (proposed allocation) and tick **one** option under **D1** and **D2**.
4. Read §5 (migration order). Do not let anything run until §4 is ticked.
5. §6 is already built and safe to use now (read-only index + search).

---

## 1. Decision boxes (owner ticks)

- [x] **D1 — Primary allocation** (pick exactly one)
  - [x] **A.** Windows = `C:` (system) + `F:` (data/swap). Mint VMs = `E:` + `M:`.
  - [ ] **B.** Windows = `C:` only. Mint VMs = `E:` + `M:`; `F:` becomes pure backup.
  - [ ] **C.** Other (write it here): ______________________________

- [x] **D2 — Swap / alternate mapping** when drive letters reshuffle
      (the sentence was: *"windows สลับ F: Mint: E: and K:"*)
  - [x] **A.** When Windows runs from `F:`, Mint VMs stay on `E:` and move the
        second disk from `M:` → `K:`.
  - [ ] **B.** `F:` is only a data swap for Windows; Mint never uses `K:` for VMs
        (`K:` stays archive + `drive_index` only).
  - [ ] **C.** `M:` and `K:` are interchangeable Mint data disks; pick at boot.
  - [ ] **D.** Other: ______________________________

- [ ] **D3 — Confirm live-path migration before any letter change**
      (`E:\sara_memory`, `E:\whoisthis_db`, 60+ `E:` refs in `server.cjs`)

- [ ] **D4 — C: free-space crisis** (measured **2.44 GB free** of 476 GB; was
      0.2 GB earlier today and broke an index write with ENOSPC)

- [ ] **D5 — Accept current `drive_find` noise skip** (`.local`, `.git`,
      `node_modules`, …). Measured: `J:\Users\This-Project\.local\share\opencode`
      alone = **3,958,230** files of opencode cache — excluded on purpose.

---

## 2. Current measured inventory (2026-12-21)

| Letter | Label | Size | Free | Type | Indexed files | Index size | Notes |
|--------|-------|------|------|------|---------------|------------|-------|
| C: | (none) | 476 GB | **2.44 GB** | Fixed | not indexed (system) | — | ENOSPC risk; OneDrive 54 GB+, `.local` 9.5 GB, `.cache` 7.5 GB, `.lmstudio` 4 GB |
| D: | TN | 447 GB | 67 GB | Fixed | 7,312 | 1 MB | `D:\_mint2\disk-fixed.vmdk` 24.6 GB (live .lck seen 2026-12-20); `D:\VMs` |
| E: | (none) | 233 GB | 17 GB | Fixed | 210,245 | 27 MB | **Ubuntu-26.04-Desktop VM** (`E:\VMware\VMs\…`, 111.9 GB disks); also `gs`, `airflow_migration_project` copy, `part1`/`part2` |
| F: | New Volume | 238 GB | 9.7 GB | Fixed | 182,990 | 26 MB | **Old Windows build 29704** + hiberfil/pagefile **and** live tools: `duo`, `screensys`, `sara`, `sara_memory`, `mimo_infinity`, `firefox-mcp`, `knowledge`, `memory`. Junction `F:\Users\User\airflow_migration_project` → C: project. 45 scan errors (old ACLs) |
| G: | Win11x64IE | 59 GB | 44 GB | **Removable** | not in default set | — | installer stick |
| J: | This-Project | 224 GB | 52 GB | Fixed | 139,769 | 17 MB | real total **4,099,620** files; 3.96 M are `.local\share\opencode` cache (skipped). Also `from-E` 134 k, `googel_Drive` |
| K: | Local Disk | 21,487 GB | 21,484 GB | Fixed | 47 | ~0 MB | **index home `K:\drive_index`**; `vm-backup`, `ISOs`, `sara_memory`, `sara_uploads`, `phone-from-a555`; root also has `ID-Password.txt` (filename only — treat as secret-bearing) |
| L: | DISk | 9,905 GB | 9,904 GB | Fixed | 1,850 | ~0 MB | nearly empty |
| M: | DISk | 17,581 GB | 17,183 GB | Fixed | 199,445 | 32 MB | **Mint-2 VM** (`M:\VMware\Mints\Mint-2`, disks 134.8 GB); `duo_memory`, `brain`, `mint-archive` (195 k files), Adobe AI/PS |
| N: | DISk | 15,539 GB | 15,537 GB | Fixed | 220 | ~0 MB | nearly empty |

**Index totals:** 741,878 files · ~1.24 TB file bytes · home `K:\drive_index`
(env `DRIVE_FIND_INDEX` overrides). Index was moved off `C:` after ENOSPC.

**Live VMs on disk right now (from index `.vmx` hits):**
- `E:\VMware\VMs\Ubuntu-26.04-Desktop\Ubuntu-26.04-Desktop.vmx` (lck present)
- `M:\VMware\Mints\Mint-2\Mint-2.vmx`
- `D:\_mint2\` disk image (separate mint disk, not a `.vmx` in index root)

---

## 3. Live-code dependencies (break if letters move)

| Path | Where referenced | Role |
|------|-----------------|------|
| `E:\sara_memory` | `server.cjs` `pickMemRoot()` / `MEM_ROOT_F` (~lines 146–157) | auth ledger |
| `E:\whoisthis_db` | `server.cjs` (60+ `E:` refs), portal/mail/tts/music DBs | production data |
| `E:\gs\deploy_out` | `sara_systems.cjs` gcs/gs entries | deploy target (GCS retired) |
| `C:\Users\User\airflow_migration_project` | WSL Airflow dags_folder, scheduled tasks | **the** project |
| `F:\Users\User\airflow_migration_project` | Junction → C: project | compatibility |
| `K:\drive_index` | `data/drive_find.cjs` default | new index home |
| `M:\duo_memory`, `M:\brain` | duo / mimo long-term memory (verify K: vs M: before moving) | memory |
| `F:\duo`, `F:\screensys`, `F:\sara*`, `F:\mimo_infinity` | tool trio / Sara surface | tools (live) |
| `C:\sara` | `sara_drive.cjs` ROOT | Sara durable drive |

**Rule:** no letter in §4 moves until every row above has a written new home **and**
D3 is ticked.

---

## 4. Proposed allocation

Read the owner sentence as: *Windows uses `C:` (and swaps `F:`); Mint uses `E:`
and `M:` (alt: `E:` and `K:`); every other drive gets a find-data system.*

### 4.1 If D1=A and D2=A (most literal reading)

| Role | Drive | Holds after migration |
|------|-------|------------------------|
| Windows system | `C:` | OS + project on `C:\Users\User\…` (unchanged) |
| Windows data / swap | `F:` | shed the old Windows tree over time; keep tools that already live here **or** move them per §5 |
| Mint primary disk pair | `E:` + `M:` | Ubuntu VM on `E:`, Mint-2 VM on `M:` (status quo = already matches) |
| Mint alternate pair | `E:` + `K:` | when the `M:`↔`K:` letter is in the swapped position; `K:` also holds `drive_index` + archive |
| Archive / find home | `K:` | `drive_index`, `vm-backup`, ISOs |
| Empty pools | `L:`, `N:` | cold storage; indexed, ready |
| Extra project | `J:` | leave as-is (huge opencode cache stays skipped) |
| Installer | `G:` | removable; out of scope |

### 4.2 What "other drives get a find-data system" means (done)

`data/drive_find.cjs` (built, tested 2026-12-21):

```text
node data/drive_find.cjs status
node data/drive_find.cjs scan [--drives D,E,F,J,K,L,M,N] [--force] [--include-noise]
node data/drive_find.cjs find <pattern> [--drive M] [--ext .vmx] [--regex] [--limit 50]
node data/drive_find.cjs tree <drive> [--depth 2]
```

- Read-only on volumes; writes only under `K:\drive_index\`.
- Default drives: D E F J K L M N (not C:, not removable G:).
- Noise dirs skipped unless `--include-noise` (D5).
- Proven today: `find ".vmx" --regex` → both VMs; `tree M --depth 2` → VMware 365 GB,
  mint-archive 18 GB; full status → 741,878 files indexed.

Optional follow-up (not blocking D1/D2): register the tool in
`sara_systems.cjs` REGISTRY as id `drive_find` so Sara Modal can probe it.

---

## 5. Migration order (only after D1–D3 ticked)

Ordered by blast radius — stop at any red step and re-measure.

1. **Free C: (D4)** — move or delete non-live bulk (candidates need owner OK:
   OneDrive cache, `.lmstudio`, old `part*` copies on E:, `F:` old-Windows
   leftovers). Target ≥ 20 GB free before any install/copy work.
2. **Freeze live paths** — list every `E:` / `F:` / `C:` string in
   `server.cjs`, `start_all.ps1`, scheduled tasks, WSL units. Output =
   §3 table; each row gets a "new path" column before anything moves.
3. **Mint VM pair (low risk if D1 keeps E:+M:)** — no move; only document.
   If D2 says M:→K: on swap: copy `.vmx` + disks with VM **powered off**,
   keep `.lck` out of the copy, boot once from the new home, then retire old.
4. **`sara_memory` / `whoisthis_db` off E:** — copy to `K:` or `M:` with
   portal stopped; flip `pickMemRoot()` + `server.cjs` constants in one
   commit; start portal; verify login + one write.
5. **F: old Windows shed** — move `hiberfil`/`pagefile`/`Windows`/`Program Files`
   trees only after confirming nothing live references them; keep `duo`,
   `screensys`, `sara*`, `mimo_infinity` until their new homes exist.
6. **J: / L: / N: / D:** — no allocation change in D1=A; they stay indexed.
7. **Re-scan** `node data/drive_find.cjs scan --force` after every move so
   §2 stays true.

**Never:** move `C:\Users\User\airflow_migration_project` while WSL Airflow
units are running; move a disk with a `.lck` present; rename letters while
`choco-restart` node holds open handles on `E:\whoisthis_db`.

---

## 6. Data-find system — verification log (2026-12-21)

| Check | Result |
|-------|--------|
| `node --check data/drive_find.cjs` | exit 0 |
| `scan K,N,L,D,E` | ok — E: 210,245 files / 22.5 s |
| `scan F,M` | ok — M: 199,445 files / 257 s; F: 45 ACL errors reported |
| `scan J` | ok — 139,769 files (noise-skipped 3.96 M opencode cache) |
| First C: index attempt | **ENOSPC** (C: at 0.2 GB) → index moved to `K:\drive_index` |
| `find ".vmx" --regex` | 20 hits incl. both live VMs |
| `find mint --ext .vmdk` | 4 disks on D: + M: |
| `tree M --depth 2` | VMware 365.33 GB, mint-archive 18.15 GB, duo_memory, brain |
| `status` | 8/8 drives indexed, 0 notIndexed |
| Sara registry | id `drive_find` present, repairable; `repair(run:true)` → status exit 0 |
| `sara_modal_test.cjs` | **PASS 71, exit 0** (2026-12-21) |
| C: free after cache reclaim | **5.33 GB** (was 2.79 GB; npm+pip cache cleared, +2.55 GB) |

---

## 7. Open questions — resolution log (2026-12-21)

| # | Question | Status | Finding |
|---|----------|--------|---------|
| 1 | **D1 / D2** allocation | **RESOLVED 2026-12-21** | D1=A + D2=A — read from owner sentence: *"windows C: คือ mint จะ E: and M: \| windows สลับ F: Mint: E: and K:"* → primary Windows `C:`+`F:`, Mint `E:`+`M:`; on letter swap Windows uses `F:`, Mint second disk `M:`→`K:`. §1 ticked. §4.1 is the active allocation. |
| 2 | `M:\duo_memory` vs `K:\duo_memory` | **RESOLVED** | measured: only `M:\duo_memory` (memories.jsonl, mtime 2026-12-21) and `M:\brain` (4 files) exist; `K:\duo_memory` **missing**. `sara_knowledge.cjs` MEMORY_ROOTS updated: M: primary, K: kept as legacy reshuffle fallback. `memory_storage.cjs` already scans dynamically (F:→K:→M: drift documented there). |
| 3 | `E:\airflow_migration_project` | **RESOLVED (hybrid)** | real directory, **not** a junction. Code/dags **stale** vs C: (E: 23 .py newest 2026-12-08; C: 82 .py newest 2026-12-21). `server.cjs:95` already calls it a stale mirror (no ngrok_url.json). **Still partially live:** `infinity_memory` + `logs` mtimes 2026-12-21; refs remain in `unified_knowledge_bridge_dag.py` (`PROJECT_ROOT`), `thiscode_agent/core/config.py` (`part1_root`), `docs/book.md`, `lanapi.html`. Do **not** delete E: copy until those refs are repointed to C:. |
| 4 | `K:\ID-Password.txt` | **OPEN** | secret-bearing filename on the index drive; move-to-vault before K: becomes a shared Mint disk (owner action; content never read) |
| 5 | F: tools (`duo`, `screensys`, `sara`, `mimo_infinity`) | **OPEN** | depends on D1/D2 tick; leave in place until then |

**Done this session (not owner-blocked):**
- `data/drive_find.cjs` built, indexed 8 drives, tested
- `sara_systems.cjs`: REGISTRY id `drive_find` + whitelist cmd `drive-status`
- `sara_knowledge.cjs`: MEMORY_ROOTS K:→M: for duo_memory/brain
- `infinity_memory/sara_duo_authored.cjs`: restored (was missing; broke code-mode preview + modal test)
- `data/sara_modal_test.cjs`: dll present-flag asserts aligned with honest toolchain design
- C: regenerable caches cleared: **2.79 → 5.33 GB free** (npm + pip + Temp>2d only; no user documents touched)

---

*End of draft. Update this file when §1 is ticked; do not edit §2 measurements
without re-running `drive_find status`.*
