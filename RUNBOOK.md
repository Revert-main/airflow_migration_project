# Airflow + Infinity System — Runbook

อัปเดต: 2026-09-29 · ผู้ใช้: sarah_ai · เครื่อง: This-Pc (i9-14900K, 32 cores, 15.8 GB RAM)

---

## 1. URL สาธารณะ

| บริการ | URL | ผู้ดูแล |
|---|---|---|
| Chocolate server (:80) | `https://debating-device-satirical.ngrok-free.dev` | ngrok + `ngrok_tunnel.py` |
| Airflow UI | ดูด้วย `.\my_urls.ps1` (เปลี่ยนทุก restart) | cloudflared quick tunnel |

ดู URL ปัจจุบันทั้งหมด (พร้อมเช็คว่าตอบไหม):

```powershell
.\my_urls.ps1 -Check
```

> **อย่า revoke ngrok authtoken** — URL ของ chocolate server ผูกกับ session ของ account
> นี้ ถ้าเปลี่ยน token URL จะเปลี่ยนทันที (เกิดแล้วครั้งหนึ่งเมื่อ 2026-09-28)

---

## 2. สถาปัตยกรรม — อ่านส่วนนี้ก่อนแก้อะไร

ระบบรันอยู่ใน **WSL2** ไม่ใช่บน Windows

| ชั้น | ตำแหน่ง |
|---|---|
| Airflow home | `/home/this-project/airflow` |
| venv | `/home/this-project/.venvs/airflow-migration-331` |
| metadata DB | **PostgreSQL 16** · `127.0.0.1:5433` · db/user `airflow` |
| Postgres binaries | `~/pgsrv/pgserver/pginstall/bin` (ของ `pgserver` — ไม่ใช้ sudo) |
| Postgres data | `~/pgdata` |
| SQLite เก่า | `~/airflow/airflow.db` — ยังอยู่ ใช้ rollback ได้ |
| DAGs | `/mnt/c/Users/User/airflow_migration_project/dags` |
| config ที่ใช้งานจริง | `/home/this-project/airflow/airflow.cfg` |
| broker | Redis `localhost:6379` (CeleryExecutor) |

> ⚠️ **`C:\...\airflow_migration_project\airflow.cfg` เป็นไฟล์เก่าที่ใช้ไม่ได้**
> มันตั้ง LocalExecutor และ path ผิด ห้ามชี้ tooling ไปที่มัน

> **Airflow 3.3.1 รันบน Windows ไม่ได้** — ต้องการ `os.fork()` และ `signal.setitimer()`
> `start_airflow.ps1` ถูกปิดไว้แล้ว (exit 1 พร้อมข้อความ) อย่าเอาออก

### service ทั้ง 6 (systemd)

```
airflow-api-server    :8091     systemctl
airflow-scheduler              systemctl
airflow-triggerer              systemctl
airflow-celery-worker          systemctl
airflow-dag-processor          systemctl --user   ← ขาดไปตอนแรก ทำให้ DAG ไม่ถูก parse
airflow-tunnel                 systemctl --user   ← cloudflared
postgres                      systemctl --user   ← PostgreSQL 16 พอร์ต 5433 (metadata DB)
```

> **ลำดับสำคัญ:** `postgres` ต้องขึ้นก่อน Airflow ถ้า postgres ไม่ทำงาน Airflow จะ error
> `restart_airflow.sh` ไม่ได้ start postgres ให้ — ถ้าเจอปัญหาให้รัน `pg_start.sh` ก่อน

`Linger=yes` จึง auto-start โดยไม่ต้อง login

---

## 3. DAG ทั้งหมด (10)

| DAG | ตาราง | หมายเหตุ |
|---|---|---|
| `airflow_migration_automation` | @daily | |
| `mep_prototype_maintenance_v1` | @weekly | |
| `expert_random_pipeline_v3` | @hourly | fail จริง ~10% โดยตั้งใจ (ทดสอบ retry) |
| `celery_smoke_test` | — | พิสูจน์ว่า Celery path ทำงาน |
| `infinity_system_health` | @daily | **paused** |
| `infinity_code_quality_gate` | @daily | **paused** |
| `infinity_sync` | @daily | **paused** |
| `infinity_file_inventory` | @weekly | **paused** |
| `infinity_gcs_deploy` | — | **paused ถาวร** จนกว่า GCS billing เปิด |
| `infinity_chat_bridge` | — | **paused** รันคำสั่ง shell ต้อง trigger เอง |

DAG ใหม่ 6 ตัว pause ไว้ทั้งหมดเพื่อไม่ให้กิน resource — trigger เองเมื่อต้องการ

> **DAG ที่ pause จะไม่ถูก schedule แม้ run ถูกสร้างแล้ว** — ต้อง unpause ก่อน
> (เคยเจอ run ค้าง `queued` เพราะเรื่องนี้)

### หลักการที่ใช้เขียน DAG ใหม่

1. **ห้ามรายงาน success ลวง** — ทุก task ต้องเช็ค `returncode` แล้ว `raise`
2. Path ต้อง derive จาก `__file__` (DAG รันใน WSL ส่วนสคริปต์เป็น Windows)
3. PowerShell ผ่าน interop: ห้ามใช้ `shutil.which("powershell.exe")` เพราะ systemd
   ตั้ง PATH จำกัด ใช้ absolute path `/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe`
4. งานต่อเนื่องต้องส่งผลลัพธ์เป็น argument เพื่อสร้าง dependency — **`a() >> b()` ไม่ส่ง XCom**
5. ใหม่ใช้ SDK: `airflow.sdk.dag`, `airflow.providers.standard.operators.python`

---

## 4. ข้อจำกัดที่เจอจริง

### RAM คือคอขวด ไม่ใช่ CPU

Windows เหลือ RAM ว่าง ~1 GB จาก 15.8 GB ทำให้เกิด
`0x8007000E (E_OUTOFMEMORY)` — PowerShell สตาร์ทไม่ขึ้น

แก้แล้ว: `.wslconfig` จำกัด WSL ไว้

```ini
[wsl2]
memory=4GB
swap=2GB
processors=8
```

`celery_worker_concurrency` ลดจาก **16 → 4** — 16 คือตัวที่ทำให้ OOM
(แก้ใน `airflow.cfg` หัดข้อ `worker_concurrency` ใน section `[celery]` แล้ว restart worker)

> ถ้าจะได้ "ไม่จำกัดจำนวน" จริง ต้องเพิ่ม RAM ของเครื่อง แก้ config ไม่ช่วย

### ข้อจำกัดอื่น

- DAGs อยู่บน `/mnt/c` (9p) — ช้ากว่า ext4
- bundle `refresh_interval` = 60s (เดิม 300s, DAG ใหม่จะไม่โผล่ 5 นาที)
- **Postgres เป็น user unit** — ถ้า WSL ตายต้องรัน `pg_start.sh` ก่อน Airflow
- SQLite → Postgres แก้ข้อจำกัด single-writer แล้ว แต่ RAM ยังเป็นเพดานจริง

---

## 5. งานที่ยังค้าง

### ✅ PostgreSQL migration — เสร็จแล้ว (2026-09-28)

ย้ายจาก SQLite เป็น **PostgreSQL 16** โดยไม่ใช้ sudo ใช้ binary จาก `pgserver`
(ดาวน์โหลด wheel แล้วรัน `initdb`/`postgres` เป็น user ธรรมดา พอร์ต 5433)

**ผลจริง:** ทดสอบ `infinity_system_health` + `infinity_code_quality_gate` บน Postgres
ผ่านทั้งคู่ · dag 10 · dag_run 4 · task_instance 12

> ⚠️ **ประวัติ dag_run เดิม 95 รายการไม่ถูกย้าย** — Postgres เริ่มว่าง
> SQLite เก่ายังอยู่ครบ (`~/airflow/airflow.db`) ถ้าต้องการย้ายกลับ:
>
> ```bash
> bash ~/pg_rollback_local.sh   # ย้อนกลับ SQLite
> ```

#### ✅ กู้ประวัติกลับแล้ว (2026-09-29)

ประวัติที่หายไป 95 runs ถูกกู้จาก SQLite เข้า Postgres แล้ว — **dag_run + task_instance เท่านั้น**
(xcom / log / job / asset ยังไม่กู้ ถ้าต้องการต้องทำแยกอีกชุด)

| | ก่อน | หลัง |
|---|---|---|
| dag_run | 15 | **106** |
| task_instance | 100 | **758** |
| มองเห็นใน UI | 15 | **97** (อีก 9 เป็นของ DAG ที่ถูกย้ายไป `dags_archive/`) |

```bash
# สำรองก่อนเสมอ
bash wsl_units/pg_backup.sh pre-history-restore

wsl -d Ubuntu-26.04 -e ~/.venvs/airflow-migration-331/bin/python \
  /mnt/c/Users/User/airflow_migration_project/wsl_units/history_restore.py            # dry-run
wsl -d Ubuntu-26.04 -e ~/.venvs/airflow-migration-331/bin/python \
  /mnt/c/Users/User/airflow_migration_project/wsl_units/history_restore.py --apply    # เขียนจริง
```

> schema ของสองฝั่ง**ตรงกันหมด** (SQLite เป็น Airflow 3.3.1 อยู่แล้ว) จึงเป็นการ copy ที่ column เหมือนกัน
> ข้อที่ต้องระวัง:
> 1. `dag_run.id` ให้ **sequence ของ Postgres ต่อใหม่** ไม่ใช้ id จาก SQLite (max เดิมชนกัน)
> 2. run ที่ `(dag_id, run_id)` ซ้ำกับของที่มีอยู่แล้ว 4 รายการ → ข้าม ไม่เขียนทับ
> 3. FK ที่ชี้ไปตารางนอก scope (`backfill_id` `created_dag_version_id` `log_template_id`
>    `dag_version_id` `trigger_id` `*_job_id`) → NULL ไม่ให้ insert พัง
> 4. `task_instance.id` เป็น hex32 ใน SQLite แต่ Postgres เป็น `uuid` → เติม `-` ให้
> 5. **run ที่ค้างสถานะ `running` ต้องถูกบังคับเป็น `failed`** — scheduler ที่ยังรันอยู่จะ
>    queue TI ที่เป็น `up_for_retry` จริงๆ ถ้าปล่อยไว้ (เคยมี 1 run + 3 TI)
>
> เช็คผลหลังกู้: `history_verify.py` → orphaned TI = 0 · duplicate = 0 · non-terminal run = 0

### Airflow offline แล้วกลับมาเอง — เกิดจากอะไร

WSL ถูกปิด/รีสตาร์ท (`journalctl` มี `-- Boot <uuid> --`) systemd autostart ใหม่ให้ครบ 6 ยูนิต
**ไม่ใช่** Airflow พังเอง ถ้า `localhost:8091` เข้าไม่ได้ให้เช็ค WSL ก่อน ไม่ใช่ Airflow

> `/health` ตอบ 404 เสมอใน Airflow 3 — path ที่ถูกคือ `/api/v2/monitor/health`

### system `api` (port 5000) ไม่ได้รันเอง — "โหมด api หายไป"

`/tools/health` รายงาน `{"port":5000,"service":"api","listening":false}`
คนละตัวกับ Airflow — `api` เป็น **system** ใน mode-chat ไม่ใช่ mode (`dev/test/prod/build/staging`)

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8022/api/chat `
  -Body (@{ message = "start api dev" } | ConvertTo-Json)   # แก้ message เป็น dev/test/prod/build/staging
```

> `api` จะไม่สตาร์ทอัตโนมัติหลัง reboot เหมือน Airflow — ต้องสั่งเองทุกครั้ง

### assets = 0 — ไม่ใช่บั๊ก

`asset` ใน Airflow 3 เป็นชื่อที่ **DAG ประกาศเองเท่านั้น** (`@asset` / `Asset` / `AssetAny` / outlet)
Airflow ไม่สร้างให้เองจากการรัน

| ตรวจแล้ว | ผล |
|---|---|
| `dags/*.py` ประกาศ asset | **0 ไฟล์** — ทุกตัวใช้แค่ `schedule=` |
| ตาราง `asset` / `asset_event` / `asset_alias` | 0 ทั้งหมด |
| `asset_manager_class` ใน cfg | ปล่อยว่าง (ค่าเริ่มต้น = ปกติ) |
| SQLite เก่า | มี 35 asset แต่เป็นของ DAG ตัวอย่าง (`s3://bucket/...`, `example_asset`) |

**สรุป: assets = 0 ถูกต้องสำหรับชุด DAG ปัจจุบัน** — ไม่ใช่ของหาย
ถ้าอยากมี assets จริง ต้องเพิ่ม DAG ที่ประกาศเอง:

```python
from airflow.sdk import Asset
DAILY_REPORT = Asset("s3://airflow-migration/daily-report")

@task(outlets=[DAILY_REPORT])
def build(): ...
```

> `/api/v2/config` ตอบ **403** — `simple_auth_manager` ต้อง login ก่อน ไม่ใช่ config เสีย
> ดูค่าจริง: `wsl -d Ubuntu-26.04 -e bash -lc "airflow config get-value core dags_folder"`

### `plugins_folder` ชี้ที่ไม่มีอยู่จริง (แก้แล้ว 2026-09-29)

`airflow.cfg` เขียนว่า `/home/this-project/airflow/plugins` ซึ่ง **ไม่มีโฟลเดอร์**
2 ยูนิต systemd ทับด้วย env var ทำให้ service ยังทำงานปกติ แต่ `airflow plugins` ที่รันมือ
โหลดได้ **0 ตัว** แก้ชี้ไปโฟลเดอร์จริงแล้ว (มี backup ก่อนแก้ทุกครั้ง)

```bash
wsl -d Ubuntu-26.04 -e ~/.venvs/airflow-migration-331/bin/python \
  /mnt/c/Users/User/airflow_migration_project/wsl_units/airflow_cfg_fix.py
wsl -d Ubuntu-26.04 -e bash -lc "airflow plugins"   # ต้องเห็น sara_hello / sara_url_demo
```

### เพลง YouTube บนหน้า /assistant เล่นไม่ได้ (แก้แล้ว 2026-09-29)

**สาเหตุจริง 3 ชั้น — ไม่ใช่ token และไม่ใช่การกรองภาษา**

1. หน้า `/assistant` **ไม่มีโค้ด YouTube เลย** — ไม่มี `iframe` ไม่มี player
   ตัวที่เล่นได้จริงอยู่ที่ `chocolate_server/server.cjs` (port 80) **คนละโปรแกรมกัน**
2. เส้นทาง intent เขียน `เปิดเพลง|ฟังเพลง` **ไม่มีภาษาอังกฤษเลย**
   → ถามไทยได้ลิงก์ · ถามอังกฤษได้ย่อหน้า · นี่คือเหตุผลที่ "eng ไม่ได้"
3. แม้แต่ทางที่ผ่าน ก็ตอบเป็นรายชื่อการ์ดของ portal ไม่ใช่วิดีโอที่เล่นได้

`websearch.cjs` ยัง hardcode `accept-language: th,en;q=0.9` → ผลลัพธ์เอนไทยเสมอ

> ไม่เกี่ยวกับ token ที่เอาออก — ไม่เคยมี YouTube key ในระบบนี้ตั้งแต่แรก
> (`websearch.cjs` ระบุไว้ว่า "No API key, and that is a deliberate constraint")

**แก้แล้ว**

| ไฟล์ | อะไรที่เพิ่ม |
|---|---|
| `websearch.cjs` | `youtube()` · `ytOembedOk()` · `looksLikeMusic()` · `detectLang()` · `accept-language` เลือกตามภาษาคำถาม |
| `answer.cjs` | `musicQuery()` ตัดคำสั่งออก · `resolveMusic()` + cache 5 นาที · route `kind:'music'` · ไม่ให้ model เดาเพลง |
| `index.cjs` | ส่ง `media` + `musicQuery` ทั้ง stream/non-stream · `SETUP_LABELS_EN` · `SETUP_ZONES` · `ZONES` |
| `root.cjs` | `musicEnabled` (bool) · `uiLang` (enum both/th/en) · ทุก key มี `zone` |
| `whatisthis.js` | **`mediaHtml()` + `wireMedia()` = player จริง** · chip บอกที่มา (`เพลงจาก YouTube` / `การเล่นเพลงปิดอยู่`) |
| `setup.js` | i18n สองภาษา · 6 โซน · select control |
| `pages/wt-assistant.html` | CSS ของ player (`.media` `.trk` `.player iframe`) |
| `pages/wt-setup.html` | CSS ของ select + `.zone-head` |

> **หน้าเว็บต้องมี player ด้วย** — รอบแรกแก้ฝั่ง server อย่างเดียว ได้ `media` กลับมา
> แต่หน้า `/assistant` ไม่มีโค้ด YouTube เลย พิมพ์แต่ลิงก์ → ถามได้แต่ไม่มีอะไรเล่น
> ต้องแก้ `whatisthis.js` + `wt-assistant.html` ด้วย ไม่งั้นฝั่ง server ดีแค่ไหว

> ทุก video id ผ่าน **oEmbed ก่อนเสนอ** — ไม่ผ่าน oEmbed คือ embed แล้วขึ้น
> "Video unavailable" ซึ่งอาการเดียวกับ "สั่งเพลงแล้วไม่มีอะไรเล่น" พอดี

> **ข้อจำกัดที่ยังแก้ไม่ได้:** oEmbed ยืนยันว่าวิดีโอ **มีอยู่และเป็นสาธารณะ** แต่ยืนยันไม่ได้ว่า
> **เจ้าของอนุญาตให้ฝังหรือไม่** และเช็คแบบไม่ใช้ key ทำไม่ได้ เพราะ YouTube ดึง state ของ player
> ฝั่ง client — หน้า embed เองไม่มีข้อมูล (ลองแล้ว: `probe_embeddable.cjs`)
> วิดีโอที่ปิดฝังจะขึ้น "Video unavailable" → หน้าเว็บจึงมีลูกศร **↗ เปิดใน YouTube** เป็นทางออก

### จัดอันดับผลลัพธ์เพลง

`rank()` ใน `websearch.cjs` — เรียง **official > live > lyric > megamix**
ก่อนมีอันดับนี้ `play shape of you` ได้ Official + **Lyrics อีก 3 อัน** = "สั่งเพลงแล้วได้คาราโอเกะ"
กรองหลายภาษา เพราะอัปโหลด lyric ชื่อตามภาษาที่ค้น (`lyrics` / `lirik` / `วิดีโอเพลง` / `karaoke`)

**6 โซนของหน้าตั้งค่า** — ภาษา · การตอบคำถาม · เสียงและสื่อ · ความจำ · ดัชนีไฟล์ · ระบบ
ลำดับนี้มาจาก `root.cjs` (`ZONES`) ไม่ได้เขียนในหน้าเว็บ เพิ่ม key ใหม่แล้วเข้าโซนถูกเอง

ทดสอบ:
```powershell
node chocolate_server\whatisthis\test_music_intent.cjs    # 23 ข้อ
node chocolate_server\whatisthis\test_setup_lang.cjs      # 30 ข้อ
node chocolate_server\whatisthis\root.cjs                 # 40 ข้อ
```

> **สำคัญ: ต้อง copy ไป `F:\Program Files\whatisthis\app\whatisthis\` แล้ว restart task**
> ตัวที่รันจริงคือโฟลเดอร์นั้น **ไม่ใช่** โฟลเดอร์โปรเจกต์ — แก้ฝั่งโปรเจกต์อย่างเดียวไม่มีผล
>
> ```powershell
> $s = "chocolate_server\whatisthis"
> Copy-Item "$s\*.cjs" "F:\Program Files\whatisthis\app\whatisthis\" -Force
> Copy-Item "$s\*.js" "F:\Program Files\whatisthis\app\whatisthis\" -Force
> Copy-Item "$s\pages\*.html" "F:\Program Files\whatisthis\app\whatisthis\pages\" -Force
> Stop-ScheduledTask whatisthis; Start-Sleep 3; Start-ScheduledTask whatisthis
> ```

### เช็คทุกอย่างในคำสั่งเดียว

```powershell
.\.venv\Scripts\python.exe wsl_units\whatisthis_status.py
```

เช็ค HTTP 10 endpoint · systemd 7 unit · port 6 ตัว (แยก WSL / Windows ถูกข้าง)
ตอนนี้ผ่านหมด


คำสั่งจัดการ:

```bash
pg_start.sh              # สตาร์ท postgres (ถ้ายังไม่ขึ้น)
restart_airflow.sh       # restart Airflow โดยไม่ใช้ sudo (ฆ่า process ให้ systemd ยิงใหม่)
pg_rollback_local.sh     # ย้อนกลับไปใช้ SQLite
bash wsl_units/pg_backup.sh <label>   # pg_dump → ~/pgbackup/  (ใช้ก่อนแก้ metadata DB ทุกครั้ง)
```

> `pg_counts.sh` / `pg_diagnose.sh` **ไม่มีอยู่จริง** แม้ RUNBOOK เคยบอกว่ามี
> ใช้ `wsl_units/history_verify.py` แทน (นับ row + เช็ค integrity ในคำสั่งเดียว)

### GCS — ยังใช้ไม่ได้

`deploy_out\FORCE_LOCAL.txt` ทำให้ทุกอย่างเป็น local · billing ไม่ active
`infinity_gcs_deploy` จะ **refuse ที่ preflight** จนกว่าจะแก้สองอย่างนี้

---

## 6. กู้คืนถ้าพัง

```powershell
# Airflow ตาย
wsl -d Ubuntu-26.04 -e bash -lc "systemctl restart airflow-{api-server,scheduler,triggerer,celery-worker}; systemctl --user restart airflow-{dag-processor,tunnel}"

# เน็ต WSL ตาย (อาการ: localhost:8091 เข้าไม่ได้)
wsl --shutdown

# tunnel ตาย
Restart-ScheduledTask SaraInfinity-Ngrok

# ดู log
wsl -d Ubuntu-26.04 -e bash -lc "journalctl -u airflow-scheduler -n 50 --no-pager"
wsl -d Ubuntu-26.04 -e bash -lc "journalctl --user -u airflow-dag-processor -n 50 --no-pager"
Get-Content .\debug.log -Tail 40
```

---

## 7. ไฟล์สำคัญที่ถูกแก้

**DAG (ใหม่)**
`dags/infinity_{system_health,code_quality_gate,sync,file_inventory,gcs_deploy,chat_bridge}_dag.py`

**โค้ดระบบ**
- `nexus_core.py` — whoiswho.json เคยเป็น JSON ผิด + key ผิด ทำให้ class สร้างไม่ได้เลย
- `mep_logic_engine.py` (ทั้ง root และ `dags/`) — schema path + `cp874` emoji
- `run_our_chat.ps1` — timeout เคยตาย (ReadToEnd บล็อก) + deadlock 2 pipe
- `post_restart_sync.ps1` — exit code / CWD / venv / encoding / `$PSHOME`
- `auto_evolve.ps1` — parse ROOT_MAP ตาม brace depth
- `infinity_watcher.ps1` — เพิ่ม deadline + เช็ค exit code
- `gs_pipeline.ps1` — PID hardcode, state JSON ฝังตัวเอง, preflight ไม่เช็ค billing
- `gcs_activate.ps1` / `gcs_sa_probe.ps1` — ชื่อ bucket ให้ตรงกัน
- `set_runonce.ps1` / `deploy_to_gs.ps1` / `gs_warning_check.ps1` / `gs_inventory.ps1` / `windows_optimizer.ps1`
- `ngrok_tunnel.py` — ตัด hardcode domain, อ่านจาก `infinity_memory/ngrok_domain.txt` (ถ้ามี)
- `pages/guide-access.html` — ดึง URL สดจาก `/tools/health` แทน hardcode

**ช่วยเหลือ**
- `my_urls.ps1` — ดู URL ทั้งหมด
- `airflow_url.ps1` — ดู URL Airflow
- `wsl_units/` — systemd user units + สคริปต์ติดตั้ง

**หน้าควบคุม Airflow**
- `chocolate_server/control/index.cjs` — module ใหม่ (`registerControl`), ต่อไปยิง Airflow ผ่าน `af()`
- `pages/control.html` — หน้า `/control`
- `data/af_limits_common.sh` — `worker_concurrency` 10000 → 4
- `data/af_infinity.sh` — ย้าย archive ไป `dags_archive/` และเลิก archive `example_dag.py`
- `pages/whatisthis.html` / `pages/sara-side.js` / `pages/sara-kit.js` / `pages/airflow-nav.js` — ลิงก์ `/control`

---

## 8. whatisthis (ผู้ช่วยของเครื่องนี้) + ไฟล์ ISO

หน้าใช้งาน  **http://127.0.0.1:8788/assistant**   (หรือ `/assistant` ใน portal)
ไฟล์ติดตั้ง  **F:\Users\User\Desktop\whatisthis.iso**  (89 MB, เมานต์ได้จริง)

### มันคืออะไร
อ่านไฟล์จริงทั้งหมดบนเครื่อง (เซิร์ฟเวอร์, หน้าเว็บ, DAG, PowerShell/GS/MS, เอกสาร, โปรเจกต์อื่น)
มาเก็บเป็นดัชนี แล้วตอบจากของจริง พร้อมอ้างอิงชื่อไฟล์และบรรทัด
**ไม่ต้องใช้ token** — เข้าใช้ได้เลย และข้อมูลไม่ออกนอกเครื่อง

> ถ้าไม่มีโมเดล AI โหลดอยู่ ระบบ**ยังตอบได้** โดยยกข้อความจริงจากไฟล์มาพร้อมชี้บรรทัด
> หน้าเว็บจะเขียนกำกับว่า "ตอบจากดัชนี" ไม่ใช่จากโมเดล — ตั้งใจให้ตอบได้เสมอ

### ติดตั้ง (ครั้งเดียว)
```powershell
# ดับเบิลคลิกที่ไฟล์ ISO แล้วรัน install.cmd
# หรือบรรทัดนี้:
Mount-DiskImage F:\Users\User\Desktop\whatisthis.iso
powershell -ExecutionPolicy Bypass -File (Get-Volume -DriveLetter I).DriveLetter:\install.ps1
```
ติดตั้งไปที่
- โปรแกรม  `F:\Program Files\whatisthis`  (รวม node ไปด้วย ไม่ต้องติดตั้งอะไรเพิ่ม)
- ข้อมูล    `F:\ProgramData\whatisthis`  (ดัชนี + log)
- เริ่มอัตโนมัติ เป็น **Windows service** ชื่อ `Bot-Photal` (หรือ scheduled task ถ้านโยบายความปลอดภัยบล็อกไฟล์ exe ที่คอมไพล์ใหม่ — ตัวติดตั้งตรวจแล้วสลับให้เอง)

### ใช้งานและดูแล
```powershell
sc.exe query whatisthis                 # ดูสถานะ service (จะได้ 1060 ถ้าใช้ scheduled task)
Get-ScheduledTask whatisthis            # ดูสถานะถ้าเป็น scheduled task
Get-ScheduledTask whatisthis | Stop-ScheduledTask
Start-ScheduledTask whatisthis
Get-Content F:\ProgramData\whatisthis\logs\service.log -Tail 40
& 'F:\Program Files\whatisthis\app\node.exe' `
    'F:\Program Files\whatisthis\app\whatisthis\build_index.cjs' 'F:\ProgramData\whatisthis\wt_index'   # สร้างดัชนีใหม่
```

> **service หรือ scheduled task?** ดูจากบรรทัด `วิธีเริ่ม` ตอนติดตั้งเสร็จ
> ปกติจะได้ **Windows service** และเครื่องนี้ก็ใช้ service จริง
> ถ้าได้ scheduled task แปลว่า service เริ่มไม่ขึ้น ตัวติดตั้งจะพิมพ์เหตุผลจริงไว้ข้างบน
> (อ่านจาก Code Integrity event ก่อน แล้วค่อยดู log ของ SCM) เพราะสาเหตุคนละแบบต้องแก้คนละทาง:
> - นโยบาย Application Control บล็อกไฟล์ exe ที่คอมไพล์ใหม่ → ต้องให้ผู้ดูแลระบบอนุญาต
> - พอร์ต 8788 ถูกจอง → ปิดโปรแกรมที่ใช้พอร์ตนั้น
> - เริ่มช้ากว่าที่รอ → เพิ่มเวลารอ (ตอนนี้รอสูงสุด 60 วินาทีแล้ว)
>
> ถ้าอยากดูเองว่าทำไม ดูตรงนี้:
> ```powershell
> Get-WinEvent -FilterHashtable @{LogName='Application'; Id=2688} -MaxEvents 5 |
>   Where-Object Message -like '*whatisthis-service*' | Select-Object -First 1
> Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Service Control Manager'} -MaxEvents 5 |
>   Where-Object Message -like '*whatisthis*' | Select-Object -First 1
> ```
>
> **อย่าสรุปว่าโดนบล็อกจากการเรียก exe เองใน shell** — มันคนละ execution context กับ service
> เคยโดนบล็อกตอนเรียกเอง แต่ service ที่ลงทะเบียนไว้ก็เริ่มปกติดี

### ชื่อไฟล์ 8.3 — ถ้าเห็น `KNOWLEDG.CJS` แปลว่ายังไม่ได้คืนชื่อ
Windows เมานต์ ISO นี้เป็นชื่อแบบ **8.3** เสมอ ไม่ใช่ชื่อจริง เพราะ El Torito catalog ต้องอยู่ที่ LBA 16–17
และ byte แรกของ descriptor ที่ LBA 17 เป็น `0x01` ซึ่ง**ตรงกับค่าของ Joliet descriptor** พอดี
โปรแกรมอ่านจึงหยุดที่ LBA 17 แล้วไม่ไปถึงต้นไม้ Joliet ที่มีชื่อเต็ม — ย้าย catalog ไม่ได้ถ้าจะเสียการบูตจาก BIOS
ตัวติดตั้งจึงคืนชื่อให้หลังคัดลอก โดยใช้ `install\fix_names.ps1` กับแผนที่ `payload.json`

```powershell
Get-ChildItem 'F:\Program Files\whatisthis\app\whatisthis' -Name   # ต้องเห็น knowledge.cjs ไม่ใช่ KNOWLEDG.CJS
```
ถ้าเห็นชื่อยาว: รัน install.cmd ใหม่ได้เลย ตัวสคริปต์ตรวจว่าคืนชื่อแล้ว แล้วจะไม่แตะต้นไม้เดิม
(เวอร์ชันก่อนหน้าทำงานผิด: รอบสองหาไฟล์สั้นไม่เจอเลยแล้วสลับต้นไม้ว่างเข้าไป **ลบของที่ใช้ได้ทิ้ง**)

### ตั้งค่าให้อ่านโฟลเดอร์อื่น
แก้ `F:\ProgramData\whatisthis\wt_index\whatisthis.config.json` แล้วกดปุ่ม **reindex** ในหน้า /assistant
> ตอนติดตั้ง ระบบจะตรวจหาโฟลเดอร์ที่มีอยู่จริงบนเครื่องแล้วเขียนเป็น 13 ชั้นให้เอง
> (เซิร์ฟเวอร์, หน้าเว็บ, DAG, สคริปต์, เอกสาร, PowerShell, **และทุกโปรเจกต์อื่นในเครื่อง** — ai_studio, build, airflow ฯลฯ)
> ไฟล์ตั้งค่าเพี้ยน = โปรแกรมจะ**หยุดพร้อมแจ้งข้อผิดพลาด** ไม่ใช่เงียบ ๆ แล้วอ่านผิดที่

### ถอนการติดตั้ง
```powershell
# ดับเบิลคลิก uninstall.cmd  (หรือ -KeepData เพื่อเก็บดัชนีไว้)
```

### สร้าง ISO ใหม่เอง
```powershell
# แผ่นต้องถูกถอดออกจากเครื่องก่อนเขียนทับ — build_iso.ps1 ถอดให้เอง
node data\release.cjs                  # ครบกว่า: stamp → สร้าง ISO → รันทุกชุดทดสอบ
node data\verify_whatisthis_ui.cjs      # ทดสอบหน้าใช้งานผ่านเบราว์เซอร์จริง
node data\wt_index_build.cjs            # สร้างดัชนีจากคอมมอนด์ไลน์ + รายงานว่าข้ามอะไรบ้าง
```

> **อย่าเชื่อคำว่า "สำเร็จ" ของ build จนกว่าจะดูไฟล์จริง**
> เขียนทับ ISO ที่ยัง mount อยู่จะได้ `EBUSY` จาก `writeFileSync` — แต่สคริปต์เดิมไม่เช็ค exit code
> ก็เลยรันต่อไปตรวจ **ไฟล์เก่า** ด้วย `iso_inspect.cjs` ผ่าน 25/25 แล้วรายงานว่าสำเร็จ
> ผลคือหลายรอบที่ "สำเร็จ" **ไม่ได้เขียนอะไรลงแผ่นเลย** และไฟล์เท่ากับเดิมทุกไบต์
> ตอนนี้ `build_iso.ps1` ถอดแผ่นให้ก่อน และ fail ถ้าเขียนไม่สำเร็จ — ตรวจด้วย:
> ```powershell
> node -e "const b=require('fs').readFileSync('E:/whatisthis.iso');console.log(b.length)"
> ```

> `data\iso9660.cjs` คือตัวเขียนไฟล์ ISO 9660 + Joliet ที่เขียนเองใน Node
> เครื่องนี้ไม่มี `oscdimg` และ WSL ไม่มี sudo ที่จะลง `mkisofs`
>
> `data\wt_recover_file.cjs` ใช้กู้ไฟล์ใด ๆ กลับจากดัชนีได้ (ต่อชิ้นที่ถูกตัดกลับเข้าที่ตำแหน่งบรรทัดเดิม)
> มีไว้เพราะเคยเขียนทับ `pages\whatisthis.html` ซึ่ง**คือหน้าแรกของเว็บ** — กู้คืนได้ครบ 2037 บรรทัด
> **ชื่อไฟล์นั้นถูกจองแล้ว ห้ามใช้ชื่อซ้ำ**


`/control` + `/api/control/*` — โมดูลของเราเอง ไม่พึ่ง UI ของ Airflow เลย
- ไฟล์: `chocolate_server/control/index.cjs` (ลงทะเบียนใน `server.cjs` หลัง `registerRunner`) + `pages/control.html`
- ใช้ได้: trigger · pause/unpause · bulk · ดู runs → task instances → log · แก้ pool slots · import error · ดู source

### `worker_concurrency` = 4 (ห้ามตั้ง 10000)

ตั้ง `celery.worker_concurrency` = 10000 แล้ว **worker crash-loop** ด้วย `OSError(24) 'Too many open files'`
เพราะ celery.prefork fork process จริง 10000 ตัวตอน start (ยูนิตมี `LimitNOFILESoft=1024`)
อาการที่เห็น: task ค้างที่ `queued` ทุกตัว เพราะไม่มี worker มาดึง — เช็คด้วย
`systemctl status airflow-celery-worker` เห็น `activating (auto-restart)`
เครื่องนี้ RAM จริง ~3.9 GB (`.wslconfig` `memory=4GB`) และ 16 ก็ OOM มาแล้ว จึงใช้ **4**

"ไม่จำกัด" ที่มีผลจริงคือฝั่ง scheduler: `parallelism` / `max_active_tasks_per_dag` / `max_active_runs_per_dag` = 10000
และ `default_pool` slots = -1 (คงอยู่ใน DB จึงรอด restart) — worker pool เป็น OS process จริง จำกัดได้แค่นั้น
แก้ที่ `data/af_limits_common.sh` (`af_unlimited`) เป็นตัวเดียว ไม่งั้นสคริปต์อื่นจะเขียนทับกลับเป็น 10000

### `read ECONNRESET` + api-server 500 (Windows ↔ WSL)

**ต้นเหตุจริงอยู่ที่ TCP loopback ไม่ใช่แค่ relay ของ Airflow** — วัดได้ด้วย `node data\probe_relay.cjs`
ยิงตรง `127.0.0.1:5433` 20 ครั้ง **สำเร็จ 7 ล้ม 13** แต่ผ่าน Unix socket **สำเร็จ 10/10**
แปลว่า Postgres ไม่ได้พัง — ทาง TCP ที่ WSL relay ส่งผ่านมาพัง และ Airflow เดิมยิง DB ผ่านทางนั้น
อาการที่เห็นคือ api-server ตอบ 500 ด้วย `_handle_dbapi_exception_noconnection` (ดู `journalctl -u airflow-api-server`)

แก้ที่ `data/af_limits_common.sh` (`af_db_pool` ซึ่ง `af_unlimited` เรียกใช้) — ค่าเดียวคุมทั้งระบบ:
- `sql_alchemy_conn` → `postgresql+psycopg2://airflow:airflow@/airflow?host=/tmp&port=5433` (Unix socket)
  **ต้องมี `port=5433`** ไม่งั้น psycopg2 ไปหา `.s.PGSQL.5432` แล้ว api-server crash-loop
- `sql_alchemy_pool_size=5` / `sql_alchemy_max_overflow=5` — 5 ตัวบริการเคยขอได้ 90+ ต่อตัว
  ท่วม `max_connections=100` ของ Postgres
- `pool_pre_ping=True` + `pool_recycle=1800`
- `api.max_page_limit` = **1000** ไม่ใช่ `-1` — ค่า `-1` ทำให้ api-server กิน RAM **1 GB** (ตอนนี้ 263 MB)

ผลวัดจริงหลังแก้: latency กลาง **41ms → 12ms** · 500/DB error **0** · โหลด 500 request ไม่มี error เลย

> `af_set` ใน `af_limits_common.sh` ต้อง escape `&` ในค่าก่อนแทนด้วย sed
> ไม่งั้น `&port=5433` จะถูก sed แปลงเป็น "ข้อความทั้งหมดที่ match" แล้ว conn string พังเงียบ ๆ

### retry ที่ชั้นเรา (ยังต้องมี เพราะ relay ยังทิ้ง TCP จริง)

วัดตรง api-server 100 ครั้ง ทีละ 1 วิ
1. **socket ใหม่ทุกครั้ง (`Connection: close`) reset 28%** · **pooled keep-alive reset 8%** · **pooled + retry = ~0%**
   → ใช้ **keep-alive agent** ที่ pool ไว้ ห้ามใช้ `agent: false` (แก้ผิดทาง ทำให้ reset แย่กว่าเดิม 3 เท่า)
   agent อยู่ที่ `AF_AGENT` ใน `chocolate_server/control/index.cjs` และ `AIRFLOW_AGENT` ใน `server.cjs`
2. retry + exponential backoff 5 ครั้ง — เขียนซ้ำได้เพราะทุก write idempotent
   - pause / pool slots / run state / task state = PATCH ที่กำหนดค่าสมบูรณ์
   - delete ถือว่า 404 = สำเร็จ (ถูกลบไปแล้ว)
   - trigger กำหนด `dag_run_id` เอง → retry แล้ว Airflow ไม่สร้าง run ซ้ำ แล้ว `reconcileTrigger()` อ่าน run นั้นกลับมาเป็นคำตอบ
3. 5xx/429 ก็ retry สั้น ๆ 2 ครั้ง (เคยเป็นอาการ DB หลุด) แต่ **4xx ไม่ retry** เพราะเป็นคำตอบจริงจาก Airflow
4. `/api/control/overview` ใช้ `GET /dags/~/dagRuns` (all-DAG form) ครั้งเดียวแทนการวนทีละ DAG → 6 upstream calls แทน 26

> `wsl_units/restart_airflow.sh` ฆ่าด้วย SIGTERM แล้วถ้ายังไม่ตายให้ SIGKILL ต่อ
> เพราะ api-server เคยกลืน SIGTERM แล้วยังวิ่งด้วย config เก่า ดูเหมือน "แก้แล้วไม่มีผล"

### เช็คงาน

```powershell
node data\verify_control_page.cjs      # ต้องจบ OK
node data\verify_control_tools.cjs     # ต้องจบ all 10 steps ok
node data\verify_pages_clean.cjs       # ไม่มี console error / 4xx / ลิงก์ตาย
node data\probe_relay.cjs              # วัดอัตรา ECONNRESET ของ relay เอง
wsl -d Ubuntu-26.04 -e journalctl -u airflow-api-server --since "-5 min" --no-pager | grep -c OperationalError   # ต้องเป็น 0
```

## 9. Airflow Control (หน้าควบคุมของเราเอง)

`/control` + `/api/control/*` — โมดูลของเราเอง ไม่พึ่ง UI ของ Airflow เลย
- ไฟล์: `chocolate_server/control/index.cjs` (ลงทะเบียนใน `server.cjs` หลัง `registerRunner`) + `pages/control.html`
- ใช้ได้: trigger · pause/unpause · bulk · ดู runs → task instances → log · แก้ pool slots · import error · ดู source

<!-- time: real 2026-10-26T15:11:22.703Z  |  warped 2026-10-26T15:13:13.357Z (+00:01:50.655)  |  5.0x  |  saved 110.655s  |  real 00:00:55.327  |  modelled 00:02:45.982  |  timesession: saved by the session that wrote it -->

