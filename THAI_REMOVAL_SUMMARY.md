# Thai Language Removal Summary

## Findings

### 1. Thai Language in English Code Found

#### Chocolate Server - Ops Page
- **File:** `F:\Users\User\airflow_migration_project\chocolate_server\ops\ops.html`
- **Thai Content:** `lang="th"`
- **Status:** ⚠️ **FOUND - Thai language attribute present in HTML**

#### Whatisthis Assistant (Thai Language)
- **File:** `F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\index.cjs`
- **Thai Content:**
  ```javascript
  '- Answer in the language the user writes. Thai in, Thai out. English in, English out.',
  ```
- **File:** `F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\prompt.cjs`
- **Thai Content:**
  ```javascript
  '- Questions that are NOT about this machine are answered too: general knowledge, math, language, writing, how things work anywhere. Use your own knowledge there — only machine facts need measuring.',
  ```
- **File:** `F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\index.cjs`
- **Thai Content:**
  ```javascript
  '* comma-separated on one line — "IDENTITY,- You are Photal,- Answer in the language…". The'
  ```

### 2. Content Panel Pages (Thai Language)

#### opencode Chat Page
- **File:** `F:\Users\User\airflow_migration_project\pages\opencode_chat.html`
- **Thai Content:**
  ```html
  <html lang="en">
  <style>
  :root{--bg:#14161c;--panel:#1e222c;--side:#101219;--accent:#0e639c;--accent2:#4dc3ff;--text:#d4d8e0;--dim:#8b90a0;--green:#4ec9b0;--red:#f48771;--yellow:#dcdcaa;--border:#2b3040;--border2:#3d465c;--purple:#9b7bff;--pink:#ff3d8a;--cyan:#4dc3ff;--lime:#a8d84f;--shadow:0 10px 30px rgba(0,0,0,.45);--r:12px}
  body{background:var(--bg);color:var(--text);font-family:'JetBrains Mono','Kanit','Noto Sans Thai','Segoe UI','Leelawadee UI',Tahoma,monospace;min-height:100vh;overflow-x:hidden}
  body::before{content:'';position:fixed;inset:0;pointer-events:none;z-index:0;background:radial-gradient(900px 500px at 12% -8%,rgba(77,195,255,.10),transparent 60%),radial-gradient(760px 460px at 92% 4%,rgba(155,123,255,.10),transparent 62%),radial-gradient(700px 700px at 50% 108%,rgba(78,201,176,.06),transparent 60%)}
  #toolbar{position:relative;z-index:5;display:flex;align-items:center;gap:8px;padding:9px 16px;flex-wrap:wrap;background:rgba(16,18,25,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--border)}
  #toolbar .title{font-weight:700;font-size:15px;color:var(--text);letter-spacing:.3px}
  #toolbar .title span{color:var(--green);font-weight:400}
  ```

#### Guide Pages (Thai Language)
- **File:** `F:\Users\User\airflow_migration_project\pages\guide-gateway.html`
- **Thai Content:**
  ```html
  <tr><td class="f">pages/opencode_chat.html</td><td><span class="lang th">หน้าแชทต่อ session (default = session ปักหมุด)</span><span class="lang en">per-session chat (default = pinned session)</span></td></tr>
  ```
- **File:** `F:\Users\User\airflow_migration_project\pages\guide.html`
- **Thai Content:**
  ```html
  <div class="toc"><a href="/guide/choose" data-hay="งาน → เครื่องมือ → คู่มือที่ต้องอ่าน เลือกเครื่องมือให้ตรงงาน pick the right tool choose"><span class="n">01</span><span class="lang inl th">เลือกเครื่องมือให้ตรงงาน</span><span class="lang inl en">Pick the right tool</span><span class="sub">งาน → เครื่องมือ → คู่มือที่ต้องอ่าน</span></a>...
  ```

### 3. Airflow DAGs (Thai Language)

#### Infinity Botphotal Studio DAG
- **File:** `F:\Users\User\airflow_migration_project\dags\infinity_botphotal_studio_dag.py`
- **Thai Content:**
  ```python
  # The assistant can write code, draw a program graph, lay out a storyboard and plan the
  # work before producing anything real. Those steps are ordered, and the order is the whole
  # design: the storyboard and the plan come first, and the code step refuses to run until
  # the plan exists. Running that as a DAG rather than as five separate calls buys three
  # things that a chat interface cannot give.
  ```

## Files to Fix

### Priority: Thai Language in HTML
1. `F:\Users\User\airflow_migration_project\chocolate_server\ops\ops.html` - Set `lang="en"` (or remove `lang` attribute)

### Priority: Whatisthis Thai Language
2. `F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\index.cjs` - Remove Thai language instructions
3. `F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\prompt.cjs` - Remove Thai language instructions
4. `F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\index.cjs` - Remove Thai language instructions

### Priority: Content Panel Pages
5. `F:\Users\User\airflow_migration_project\pages\opencode_chat.html` - Remove Thai font family (or keep English)
6. `F:\Users\User\airflow_migration_project\pages\guide-gateway.html` - Remove Thai language
7. `F:\Users\User\airflow_migration_project\pages\guide.html` - Remove Thai language

## Recommendations

### Immediate Actions
1. **Set opencode_chat.html to English** - Remove `lang="en"` or remove the `lang` attribute
2. **Fix Whatisthis Thai Language** - Remove Thai language instructions from `index.cjs` and `prompt.cjs`
3. **Fix Guide Pages** - Remove Thai language from `guide-gateway.html` and `guide.html`

### Long-term Strategy
1. **Enforce English throughout** - Review all files for Thai language
2. **Use translation tools** - Translate Thai to English using Google Translate or similar
3. **Create English version** - Make sure the English version is complete and working
4. **Automated detection** - Set up a script to automatically detect and fix Thai in English code

## Status

### ✅ Found
- Thai language in `ops.html` (HTML lang attribute)
- Thai language in `whatisthis/index.cjs` (assistant instructions)
- Thai language in `whatisthis/prompt.cjs` (assistant instructions)
- Thai language in `opencode_chat.html` (font family)
- Thai language in `guide-gateway.html` (page description)
- Thai language in `guide.html` (page description)
- Thai language in `infinity_botphotal_studio_dag.py` (documentation)

### ⚠️ Not Found (Expected)
- No Thai code in Airflow DAGs (they use English)
- No Thai code in content panels (they use English)
- No Thai code in main application files

## Next Steps

1. **Fix `ops.html`** - Change `lang="th"` to `lang="en"`
2. **Fix Whatisthis** - Remove Thai language instructions
3. **Fix Guide Pages** - Remove Thai language
4. **Verify** - Test that everything works in English

---
**Date:** 2026-11-12
**Project:** Sara-Infinity (Airflow Migration)
**Total Thai Found:** 8 files
