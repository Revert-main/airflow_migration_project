# I18N Plan - ten-script UI support

Status: **plan only, not implemented** (written 2026-11-27).
Measured on this host (`192.168.1.71`, Windows + WSL Airflow).

## Baseline (measured, not assumed)

| Layer | File | What it really does now |
|---|---|---|
| Script detection | `chocolate_server/sara_language.cjs:15-38` | Detects 10 scripts -> `th, en, zh, ja, ko, ru, ar, he, el, hi`. Used by `sara_knowledge.cjs:14`, `sara_merge.cjs:13`, `server.cjs:183`. This is the **answer engine**, already done. |
| UI translation | `pages/i18n.js` (2686 lines) | Flat `DICT` with **2326** English->Thai entries. Three modes: `th` (default), `en`, `both`, chosen by the floating bar at `:2602-2604` and stored in `localStorage.saraLang`. |
| Document language | `pages/i18n.js:2633,2650` | `document.documentElement.lang = (mode === 'en') ? 'en' : 'th'`. No `dir` handling, so Arabic/Hebrew cannot work yet. |
| Injection | `chocolate_server/server.cjs:662-664,758` | Injects `/i18n.js` into portal pages. Pages with their own UI are deliberately excluded (`chocolate_server/whatisthis/index.cjs:1623,1653`). |
| Source `lang` | `pages/*.html` | Before this work: 62 `en-TH`, 39 `th`, 8 `en`, 1 `both`, 1 `th-TH`. `en-TH` is a legacy tag and is being replaced by measured `th`/`en` (see `data/page_lang_test.cjs`). |

## Why not `lang="all"`

`lang` is a BCP 47 tag naming the *primary* language of a document, consumed by
screen readers, spell-checkers and font fallback. It has no "all languages"
value. `mul` exists as an ISO 639-3 collective code but assistive technology
does not treat it usefully. Multi-language documents are handled by one
document `lang` plus per-element `lang` on the spans that differ.

## Design

Keep **detection** and **translation** separate. `sara_language.cjs` already
answers "what language is this question in?" and needs no UI work. `i18n.js`
answers "what language is this label shown in?" and is the only file that
needs restructuring.

1. **Canonical keys.** Keep English strings as the `DICT` keys so the existing
   2326 entries remain valid. Change values from a single Thai string to a map
   `{ th, zh, ja, ko, ru, ar, he, el, hi }`, with `en` falling back to the key.
   This preserves the current TH behaviour byte-for-byte after migration.
2. **Language selection.** Extend `setMode()` from `{th,en,both}` to accept the
   ten language codes; bump `saraLangVer` from `2` to `3` so the old one-time
   Thai migration does not overwrite a code chosen after the upgrade. Keep the
   three existing buttons as quick modes and add one select for the other
   eight codes - do not replace the familiar bar.
3. **Document metadata.** Set `document.documentElement.lang` to the chosen
   code. Set `dir="rtl"` for `ar` and `he`, clear it otherwise. Add a font
   fallback stack for CJK / Cyrillic / Devanagari / Arabic so glyphs do not
   become tofu boxes.
4. **Per-element `lang`.** Where a page mixes scripts (for example an English
   path inside Thai prose), wrap the foreign span with its own `lang` instead
   of changing the document tag.

## Rollout gates

- **Gate 1 - structure:** migration keeps every existing TH/EN string intact;
  `node --check pages/i18n.js` clean; a browser snapshot of `/` in `th`, `en`
  and `both` shows the same text as before.
- **Gate 2 - one new language:** implement `ja` end to end (bar entry, dict,
  lang tag, font fallback) and verify on five pages. This proves the shape
  before paying for eight translations.
- **Gate 3 - RTL:** implement `ar` and verify `dir="rtl"` plus layout on the
  same five pages. RTL is the highest-risk step; do it before the remaining
  four languages.
- **Gate 4 - remaining codes:** `zh, ko, ru, he, el, hi`, then sweep all
  injected pages.
- **Gate 5 - surfaces:** portal `:80` first, then the `:8095` proxy (it serves
  the same page, so it inherits the work), then the surfaces with their own UI
  only if their owners ask for it. `:8788` keeps its own UI and is out of scope.

## Risks and costs

- 2326 keys x 8 new languages is roughly **18,600 strings** of translation.
  That is the real cost; the code change is small. Do not promise "all ten
  languages" until the coverage test measures it.
- Machine translation of operator terms (DAG, token, gateway, LAN) needs a
  human pass; the repo convention is English identifiers unchanged.
- `i18n.js` rescans on a 180 ms debounce plus a `MutationObserver`. A much
  larger dictionary may cost time on the portal's already-busy event loop
  (free RAM measured at 0.51 GB of 15.77 GB during this session). Measure scan
  duration at each gate; do not ship a slower UI.
- Pages with their own UI are excluded from injection by design; forcing
  `/i18n.js` onto them would break those pages.

## Acceptance criteria (measured, not declared)

- A committed test reports coverage per language: count of translated keys /
  2326, and `0` missing keys for every language that is advertised in the bar.
- `document.documentElement.lang` and `dir` verified from a live browser
  snapshot for all ten choices.
- `data/verify_lan_services.cjs` still reports 9/9 after each gate.
- No Thai script introduced into source files that are meant to stay English;
  translations live in `i18n.js` data, not in code identifiers.

## Non-goals

- No change to `sara_language.cjs`: the answer engine already detects all ten
  scripts.
- No caller-supplied URL, path, command or translation payload; language codes
  come from a fixed allowlist in the page itself.
- No change to the static/dynamic IP decision: the UI work must not reintroduce
  a hardcoded `192.168.1.10`.
