# Design System kit (portable)

Component gallery and token set measured from `/assistant` on this machine
(2026-12-16). One folder, no build step, no dependencies — it runs unchanged on
**Windows** and **Ubuntu** in any browser, and drops straight into Electron,
Tauri, or a plain `file://` open.

## Files

| File | What it is |
|---|---|
| `tokens.css` | The single source of truth: colours, sizes, radii, z-scale, type, motion. |
| `tokens.json` | Machine-readable mirror (generators, docs, non-CSS targets). |
| `components.html` | Live gallery: top bar, popup menu, functions strip, filter + view, window, help popover, options drawer, object list, open/close controls, bottom sheet, toasts. |
| `README.md` | This file. |

## Use it in a new program

1. Copy this folder next to your program.
2. Link the stylesheet: `<link rel="stylesheet" href="design-system/tokens.css">`.
3. Build components with `var(--wt-*)` only — no literal colours or px values
   outside tokens. That is what keeps two operating systems looking identical.
4. Open `components.html` to see every component with its selector name.

```css
.my-button {
  min-height: var(--wt-hit);
  border: 1px solid var(--wt-line);
  border-radius: var(--wt-radius-sm);
  background: transparent;
  color: var(--wt-txt);
}
.my-button:hover { border-color: var(--wt-blue); box-shadow: var(--wt-btn-shadow-hover); }
```

## z-index law

Never invent a layer. Pick from the scale in `tokens.css`:

```
header 200 < scrim 290 < sidebar 300 < drawer-bd 990 < drawer 1000
< modal-bd 1010 < modal 1020 < toast 1030 < palette 9600* < popup 12000
```
(*palette/welcome sit inside the modal band on /assistant: 9600/10000 are the
portal-chrome values; the shell normalises them to 1020.)

One backdrop, one stack: open layers through a single `openLayer(el, opener)`
like the gallery does, close the top one on Escape, return focus to the opener.

## Mapping to the live /assistant page

The page itself uses legacy variable names (defined in
`D:\part2\thiscode_agent\web_ui\index.html` `:root` and the pro layer of
`pages/assistant-skin.css`); this kit prefixes everything with `--wt-`:

| Token here | On the page |
|---|---|
| `--wt-bg` | `--bg` / `--pro-bg` |
| `--wt-txt` / `--wt-ink` | `--txt` / `--pro-ink` |
| `--wt-dim` | `--pro-dim` (page's `--dim` aliases `--txt`) |
| `--wt-line` / `--wt-line-soft` | `--line` / `--pro-line` |
| `--wt-blue` / `--wt-accent` | `--blue` / `--pro-accent` |
| `--wt-green` / `--wt-red` | `--status-ok` / `--status-bad` |
| `--wt-sb-w`, `--wt-bar-h`, `--wt-drawer-w`, `--wt-radius`, `--wt-z-*` | same names, `assistant_shell_boot.html` |

## Windows / Ubuntu notes

- Font stack ends in `ui-monospace, Consolas, monospace` — Ubuntu falls back to
  its mono automatically; no bundled font files, nothing to install.
- All sizes are px or `min(...)` with vw — no `-webkit-` only features except
  `backdrop-filter`, which degrades to the flat colour behind it.
- DPI: nothing is sized in physical units, so 125%/150% scaling on Windows and
  fractional scaling on Linux behave the same.
- Serve over http(s) or open from disk; relative links only.

## Served by the portal

On this machine the kit is reachable at:

- `http://127.0.0.1:80/pages/design-system/components.html` (portal)
- `http://127.0.0.1:8788/pages/design-system/components.html` (standalone
  whatisthis — proxied through `PORTAL_ASSETS` in `standalone.cjs`)

Keep those proxy entries in sync when files are added here.
