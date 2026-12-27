---
name: flash-css
description: Write Flash CSS animations and effects for this machine's portals. Covers keyframe animations, transitions, transforms, and portal-specific CSS patterns. Load when working with UI animations, Flash effects, or CSS on this machine's portals.
---

# Flash CSS on this machine

## Target Environment

- **Mint portal** (http://127.0.0.1:8080) - whatisthis-web served via whatisthis_web.py
- **Windows portal** (http://192.168.196.1:80) - chocolate_server via portal_proxy.py
- **OpenCode Web UI** (http://127.0.0.1:49374) - opencode's built-in UI

All three share `/fonts/thai.css` which imports:
- `jbmono.css` — JetBrains Mono (monospace)
- `font-guard.css` — Kanit for Thai (unicode-range U+0E00-0E7F)
- `thai-text.css` — Thai text fixes (letter-spacing, text-transform, line-height)

## Flash CSS Patterns

### 1. Portal Standard Animations

```css
/* Portal uses these base animations */
@keyframes flash-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

@keyframes flash-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@keyframes flash-slide-in {
  from { transform: translateX(-100%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}

@keyframes flash-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.flash-pulse { animation: flash-pulse 1s infinite; }
.flash-spin { animation: flash-spin 1s linear infinite; }
.flash-slide-in { animation: flash-slide-in 0.3s ease-out; }
.flash-fade-in { animation: flash-fade-in 0.2s ease-out; }
```

### 2. Portal Button States

```css
/* Portal button standard */
.portal-btn {
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 10px 12px;
  background: #0e1119;
  font-size: 12px;
  line-height: 1.3;
  color: var(--fg);
  cursor: pointer;
  transition: border-color 0.2s;
}
.portal-btn:hover { border-color: var(--acc); }
.portal-btn:active { background: var(--acc); color: #0b0d10; }

/* Status pills */
.pill { font-size: 11px; padding: 2px 8px; border-radius: 99px; border: 1px solid var(--line); color: var(--dim); }
.pill.on { color: var(--acc); border-color: var(--acc); }
.pill.off { color: var(--warn); border-color: var(--warn); }
```

### 3. Status Indicators

```css
/* MCP status buttons (from w.html) */
.status-btn { padding: 4px 10px; border-radius: 4px; border: 1px solid var(--line); font-size: 11px; cursor: pointer; font-weight: 600; transition: all 0.2s; }
.status-online { background: var(--ok); color: #0b0d10; border-color: var(--ok); }
.status-online:hover { opacity: 0.9; }
.status-offline { background: var(--bad); color: #fff; border-color: var(--bad); }
.status-offline:hover { opacity: 0.9; }
```

### 4. Portal Card/Table Styles

```css
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; overflow-x: auto; }
.k { color: var(--dim); }
.v { color: var(--fg); }
.ok { color: var(--ok); }
.bad { color: var(--err); }
.warn { color: var(--warn); }

table { border-collapse: collapse; width: 100%; }
td, th { text-align: left; padding: 5px 10px 5px 0; border-bottom: 1px solid var(--line); vertical-align: top; overflow-wrap: anywhere; word-break: break-word }
th { color: var(--dim); font-weight: 600; font-size: 11px; letter-spacing: .5px }
```

### 5. Flash-Specific Animations

```css
/* Flash logo pulse */
.flash-logo { animation: flash-pulse 2s infinite; }

/* Loading spinner */
.flash-spinner { animation: flash-spin 1s linear infinite; }

/* Notification toast */
.flash-toast { animation: flash-slide-in 0.3s ease-out; }

/* Card hover glow */
.card:hover { border-color: var(--acc); box-shadow: 0 0 8px var(--acc); }
```

### 5. Thai Text Support

```css
/* Thai text fixes (from font-guard.css + thai-text.css) */
.has-thai { letter-spacing: 0.02em !important; text-transform: none !important; line-height: 1.62; }

/* Font stack (from font-guard.css) */
font-family: 'JetBrains Mono', 'Segoe UI', 'Kanit', 'Leelawadee UI', 'Noto Sans Thai', Tahoma, sans-serif !important;
```

### 6. Portal-Specific CSS Files

| Portal | CSS Files | Path |
|--------|-----------|------|
| Mint (8080) | thai.css, thai-text.css | /fonts/ |
| Windows (80) | jbmono.css, font-guard.css, thai-text.css, thai-text.js | /fonts/ |
| OpenCode (49374) | Built-in (oc-2 theme) | N/A |

### 7. Adding Custom Flash CSS

```css
/* Add to page via t_forge or page generator */
<link rel="stylesheet" href="/fonts/custom-flash.css">

/* Or inline in page() generator */
'<style>@keyframes my-flash { ... } .my-flash { animation: my-flash 1s; }</style>'
```

## Testing Flash CSS

```bash
# Test on Mint portal
curl -s http://127.0.0.1:8080/ | grep -c "flash-"

# Test on Windows portal
curl -s http://192.168.196.1:80/ | grep -c "flash-"

# Test CSS file
curl -s http://127.0.0.1:8080/fonts/thai.css | head -20
```