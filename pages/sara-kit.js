/* SARA Kit — triple TZ · slides · popup · scroll-wheel · extra tools · no FX */
(function () {
  if (window.__saraKit) return;
  // Allow page to opt-out via <meta name="sara-kit" content="off">
  if (document.querySelector('meta[name="sara-kit"][content="off"]')) return;
  window.__saraKit = true;

  const CSS = `
/* ---- FX heading themes only (ambient removed by request) ---- */
.card,.miniCard,.panel,#saraModal .panel,.stat,table tbody tr{
  transition:border-color .2s,box-shadow .2s,transform .15s;
}
.card,.miniCard{position:relative}
.card:hover,.miniCard:hover{
  border-color:rgba(108,158,255,.35);
  box-shadow:0 0 0 1px rgba(108,158,255,.12),0 8px 28px rgba(0,0,0,.22);
}
.card::after,.miniCard::after{
  content:'';position:absolute;left:0;right:0;top:0;height:1px;pointer-events:none;
  background:linear-gradient(90deg,transparent,rgba(94,234,212,.0),transparent);
  opacity:0;transition:opacity .25s;
}
.card:hover::after,.miniCard:hover::after{
  opacity:1;
  background:linear-gradient(90deg,transparent,rgba(94,234,212,.45),rgba(108,158,255,.4),transparent);
}
:focus-visible{outline:1px solid rgba(108,158,255,.55);outline-offset:2px}
::selection{background:rgba(108,158,255,.35);color:#fff}
.btn,.btn:active,button:not(.no-fx):active{filter:brightness(1.06)}

/* ---- Calm headings (soft revision) ------------------------------------------------
   Removed: mirror reflection, gloss bevel, hue rotation, moving shine, theme cycling.
   Kept: one muted gradient per theme, high legibility, no motion, reduced-motion safe. */
/* themes: fx-chrome (default) · fx-gold · fx-rose · fx-emerald · fx-amethyst · fx-aurora · fx-platinum · fx-adobe */
:root{
  --fx-tint:rgba(255,255,255,.34);
}
h1,h2,h3,h4,.card h2,.card h3,#toolbar .title,.auth h1,.read h2,.composer h2,
.gate h2,#gate h2,#side h3,.sectionHead h2,.miniCard h3,.aiCard h3,.login h2,
.statusBox h3,#modal h3,.brand,.sara-flash-title{font-style:normal}

h1:not(.no-flash),h2:not(.no-flash),h3:not(.no-flash),
.card h2,.card h3,#toolbar .title,.auth h1,.read h2,.composer h2,
#gate h2,.gate h2,#side h3,.sectionHead h2,.miniCard h3,.aiCard h3,
.login h2,.statusBox h3,#modal h3,#toolbar .title span,.sara-flash-title{
  color:#dce6f5 !important;
  text-shadow:none;filter:none;
  letter-spacing:.3px;
}
h1:not(.no-flash){display:block;letter-spacing:.8px;font-weight:700}
h2:not(.no-flax),h2:not(.no-flash){display:block;position:relative}
#toolbar .title{position:relative}

/* each theme only tints the top of the text very slightly — stays readable */
:root.fx-chrome h1:not(.no-flash),
:root.fx-chrome h2:not(.no-flash),
:root.fx-chrome h3:not(.no-flash),
:root.fx-chrome .card h2,
:root.fx-chrome .card h3,
:root.fx-chrome #toolbar .title{color:#e2e9f5 !important}

:root.fx-gold h1:not(.no-flash),
:root.fx-gold h2:not(.no-flash),
:root.fx-gold h3:not(.no-flash),
:root.fx-gold .card h2,
:root.fx-gold .card h3,
:root.fx-gold #toolbar .title{color:#efe3c4 !important}

:root.fx-rose h1:not(.no-flash),
:root.fx-rose h2:not(.no-flash),
:root.fx-rose h3:not(.no-flash),
:root.fx-rose .card h2,
:root.fx-rose .card h3,
:root.fx-rose #toolbar .title{color:#f2dee6 !important}

:root.fx-emerald h1:not(.no-flash),
:root.fx-emerald h2:not(.no-flash),
:root.fx-emerald h3:not(.no-flash),
:root.fx-emerald .card h2,
:root.fx-emerald .card h3,
:root.fx-emerald #toolbar .title{color:#dcf0e8 !important}

:root.fx-amethyst h1:not(.no-flash),
:root.fx-amethyst h2:not(.no-flash),
:root.fx-amethyst h3:not(.no-flash),
:root.fx-amethyst .card h2,
:root.fx-amethyst .card h3,
:root.fx-amethyst #toolbar .title{color:#e6dff5 !important}

:root.fx-aurora h1:not(.no-flash),
:root.fx-aurora h2:not(.no-flash),
:root.fx-aurora h3:not(.no-flash),
:root.fx-aurora .card h2,
:root.fx-aurora .card h3,
:root.fx-aurora #toolbar .title{color:#dde8f2 !important}

:root.fx-platinum h1:not(.no-flash),
:root.fx-platinum h2:not(.no-flash),
:root.fx-platinum h3:not(.no-flash),
:root.fx-platinum .card h2,
:root.fx-platinum .card h3,
:root.fx-platinum #toolbar .title{color:#e6eaf1 !important}

:root.fx-adobe h1:not(.no-flash),
:root.fx-adobe h2:not(.no-flash),
:root.fx-adobe h3:not(.no-flash),
:root.fx-adobe .card h2,
:root.fx-adobe .card h3,
:root.fx-adobe #toolbar .title{color:#f6ded9 !important}

/* optional: a very light wash behind the heading, no animation */
h1:not(.no-flash),h2:not(.no-flash){
  background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,0) 60%);
  -webkit-background-clip:border-box;background-clip:border-box;
  padding-bottom:1px;
}

/* ---- neon pulse flash FX (headings, ~3s per cycle) -----------------------
   No theme glows red: the pulse is decoration behind text, and a red halo read
   as an error state (and as "the flash is broken"). fx-rose therefore leans
   magenta-violet, and the inner halo stays a pale tint. fx-adobe is the
   owner's named exception (2026-11-14): Adobe red, same strength as the
   others, and only its headings carry the sweep below. */
:root{--fxGlow:rgba(108,158,255,.45);--fxGlow2:rgba(94,234,212,.18)}
:root.fx-gold{--fxGlow:rgba(233,196,106,.45);--fxGlow2:rgba(255,214,140,.18)}
:root.fx-rose{--fxGlow:rgba(214,124,255,.42);--fxGlow2:rgba(255,186,240,.16)}
:root.fx-emerald{--fxGlow:rgba(52,211,153,.40);--fxGlow2:rgba(94,234,212,.16)}
:root.fx-amethyst{--fxGlow:rgba(167,139,250,.45);--fxGlow2:rgba(108,158,255,.18)}
:root.fx-aurora{--fxGlow:rgba(62,201,226,.45);--fxGlow2:rgba(94,234,212,.18)}
:root.fx-platinum{--fxGlow:rgba(203,213,225,.40);--fxGlow2:rgba(148,163,184,.16)}
:root.fx-adobe{--fxGlow:rgba(250,15,0,.45);--fxGlow2:rgba(255,122,89,.18)}
@keyframes saraNeonH1{
  0%,100%{text-shadow:0 0 0 rgba(255,255,255,0),0 0 0 var(--fxGlow2),0 0 0 var(--fxGlow)}
  50%{text-shadow:0 0 7px rgba(255,255,255,.30),0 0 15px var(--fxGlow2),0 0 24px var(--fxGlow)}
}
@keyframes saraNeon{
  0%,100%{text-shadow:0 0 0 var(--fxGlow2),0 0 0 var(--fxGlow)}
  50%{text-shadow:0 0 4px var(--fxGlow2),0 0 12px var(--fxGlow)}
}
@keyframes saraNeonSoft{
  0%,100%{text-shadow:0 0 0 var(--fxGlow2),0 0 0 var(--fxGlow)}
  50%{text-shadow:0 0 3px var(--fxGlow2),0 0 8px var(--fxGlow)}
}
h1:not(.no-flash){animation:saraNeonH1 3s ease-in-out infinite}
h2:not(.no-flash),.card h2,.auth h1,.read h2,.composer h2,#gate h2,.gate h2,
.sectionHead h2,.login h2,#modal h3,#toolbar .title,.sara-flash-title{animation:saraNeon 3.2s ease-in-out infinite}
h3:not(.no-flash),.card h3,#side h3,.miniCard h3,.aiCard h3,.statusBox h3,
#toolbar .title span{animation:saraNeonSoft 3.6s ease-in-out infinite}
html.no-pulse h1,html.no-pulse h2,html.no-pulse h3,html.no-pulse .card h2,html.no-pulse .card h3,
html.no-pulse #toolbar .title,html.no-pulse #toolbar .title span,html.no-pulse .sara-flash-title,
html.no-pulse .auth h1,html.no-pulse .read h2,html.no-pulse #gate h2,html.no-pulse #side h3{
  animation:none !important;text-shadow:none !important;
}

/* ---- fx-adobe: the "adobe flash" -----------------------------------------
   A conic sweep clipped to the glyphs, its angle turning backwards like a
   clock hand -- the same motion the report set gives h1.no-flash
   (pages/whatisthis/style.css, wtClockBack). It replaces the neon pulse on
   h1/h2/h3: the glow lives in the sweep itself, so red never washes through
   the transparent fill. The ink is var(--ink), which every palette defines,
   so the heading stays readable on a light theme and a dark one. The
   declaration is deliberately not !important: html.no-pulse ("fx off") and
   prefers-reduced-motion both beat it and stop the turn, leaving a static
   gradient. */
@property --fxAdobeAngle { syntax: "<angle>"; initial-value: 0deg; inherits: false; }
:root.fx-adobe h1:not(.no-flash),
:root.fx-adobe h2:not(.no-flash),
:root.fx-adobe h3:not(.no-flash) {
  background-image: conic-gradient(from var(--fxAdobeAngle, 0deg),
    var(--ink, #dce6f5) 0deg 250deg,
    var(--fxGlow2, rgba(255,122,89,.18)) 300deg,
    var(--fxGlow, rgba(250,15,0,.45)) 345deg,
    var(--ink, #dce6f5) 360deg);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  text-shadow: none;
  animation: fxAdobeBack 9s linear infinite;
}
/* Anticlockwise: the angle goes negative, the way a clock hand runs backwards. */
@keyframes fxAdobeBack {
  from { --fxAdobeAngle: 0deg; }
  to   { --fxAdobeAngle: -360deg; }
}

@media (prefers-reduced-motion:reduce){
  h1,h2,h3,.card h2,.card h3,#toolbar .title,.auth h1,.read h2,.composer h2,
  #gate h2,.gate h2,#side h3,.sectionHead h2,.miniCard h3,.aiCard h3,
  .login h2,.statusBox h3,#modal h3,.sara-flash-title{animation:none !important;transition:none !important}
}
.sara-fx-layer{position:fixed;inset:0;pointer-events:none;z-index:9990;overflow:hidden}
.sara-fx-layer .spark{position:absolute;width:4px;height:4px;border-radius:50%;background:#5eead4;opacity:0;animation:sparkFly 1.4s ease-out forwards}
@keyframes sparkFly{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.2)}}
@keyframes flashPop{0%{box-shadow:0 0 0 rgba(108,158,255,0);filter:brightness(1)}40%{box-shadow:0 0 10px rgba(108,158,255,.22);filter:brightness(1.04)}100%{box-shadow:0 0 0 rgba(108,158,255,0);filter:brightness(1)}}
.sara-flash{animation:flashPop .4s ease}
@keyframes slideSwipe{from{opacity:0;transform:translateX(36px) skewX(-4deg)}to{opacity:1;transform:none}}
.sara-slide{animation:slideSwipe .45s cubic-bezier(.2,.8,.2,1) both}
#saraDock{
  /* Lifted above the quality badge (bottom:64) because Bot-Photal owns the corner now.
     Right edge from the floor up: Bot-Photal tab, quality badge, this dock. */
  position:fixed;right:14px;bottom:110px;z-index:9991;display:flex;flex-direction:column;gap:8px;align-items:flex-end;
  font-family:'JetBrains Mono','Kanit','Noto Sans Thai','Segoe UI','Leelawadee UI',Tahoma,monospace;
}
#saraDock .fab{
  width:46px;height:46px;border-radius:50%;border:1px solid rgba(108,158,255,.55);
  background:linear-gradient(145deg,#121722,#0e131c);color:#6c9eff;font-size:18px;cursor:pointer;
  box-shadow:0 8px 24px rgba(0,0,0,.4);transition:transform .15s,box-shadow .15s;display:flex;align-items:center;justify-content:center;
}
#saraDock .fab:hover{transform:translateY(-3px) scale(1.05);box-shadow:0 12px 28px rgba(108,158,255,.35)}
#saraClock{
  position:fixed;left:14px;bottom:14px;z-index:9991;
  background:rgba(14,19,28,.92);border:1px solid #1e2636;border-radius:12px;
  padding:8px 12px;font:11px/1.55 Consolas,'Kanit',monospace;color:#7a8499;
  box-shadow:0 8px 24px rgba(0,0,0,.35);backdrop-filter:blur(8px);
}
#saraClock b{color:#5eead4;font-weight:600}
#saraClock .z4{color:#ffd166}
/* Deliberately quiet: this is an address, not an announcement. */
#saraLan{margin-left:8px;padding:2px 7px;border:1px solid #1e2636;border-radius:999px;
  color:#7a8499;text-decoration:none;font-size:10px;white-space:nowrap}
#saraLan:hover{color:#6c9eff;border-color:#6c9eff}
#saraModal{
  position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;
  background:rgba(0,0,0,.62);backdrop-filter:blur(4px);padding:20px;
}
#saraModal.open,#saraModal.on{display:flex}
#saraModal .panel{
  width:min(720px,94vw);max-height:86vh;overflow:auto;
  background:linear-gradient(160deg,#121722,#0e131c);border:1px solid #1e2636;border-radius:16px;
  box-shadow:0 24px 64px rgba(0,0,0,.55);animation:slideSwipe .35s ease both;position:relative;
}
#saraModal .panel::before{
  content:'';position:absolute;left:0;right:0;top:0;height:2px;
  background:linear-gradient(90deg,#6c9eff,#a78bfa,#5eead4);background-size:200% 100%;animation:gradSlide 3s linear infinite;
}
@keyframes gradSlide{to{background-position:200% 0}}
#saraModal .ph{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid #1e2636}
#saraModal .ph h3{flex:1;font-size:14px;color:#d6deeb;margin:0;font-weight:600}
#saraModal .ph button{
  background:transparent;border:1px solid #1e2636;color:#7a8499;border-radius:8px;
  padding:6px 12px;cursor:pointer;font-size:12px;font-family:inherit;
}
#saraModal .ph button:hover{color:#ff6b7a;border-color:#ff6b7a}
#saraModal .pb{padding:18px;font-size:13px;line-height:1.6;color:#aab4c8}
#saraModal .pb a{color:#6c9eff}
#saraModal .pb .gridTools{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-top:8px}
#saraModal .pb .tool{
  border:1px solid #1e2636;border-radius:10px;padding:10px;cursor:pointer;background:rgba(255,255,255,.02);
  transition:border-color .15s,transform .12s;text-decoration:none;color:#d6deeb;display:block;
}
#saraModal .pb .tool:hover{border-color:#6c9eff;transform:translateY(-2px);background:rgba(108,158,255,.08)}
#saraModal .pb .tool .t{font-weight:600;font-size:12px;margin-bottom:4px}
#saraModal .pb .tool .d{font-size:11px;color:#7a8499}
#saraCar{
  position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:9992;
  display:flex;gap:6px;align-items:center;background:rgba(14,19,28,.9);border:1px solid #1e2636;
  border-radius:999px;padding:6px 10px;box-shadow:0 8px 24px rgba(0,0,0,.35);
  font:11px 'Segoe UI','Kanit',sans-serif;color:#7a8499;max-width:92vw;overflow:hidden;
  transition:filter .35s,box-shadow .35s,opacity .3s;
}
#saraCar.f-blur{filter:blur(1.5px)}
#saraCar.f-sepia{filter:sepia(.85) saturate(1.2)}
#saraCar.f-saturate{filter:saturate(2.4) contrast(1.1)}
#saraCar.f-hue{filter:hue-rotate(180deg)}
#saraCar.f-contrast{filter:contrast(1.7) brightness(1.1)}
#saraCar.f-invert{filter:invert(1)}
#saraCar.f-gray{filter:grayscale(1)}
#saraCar.f-glow{box-shadow:0 0 28px rgba(167,139,250,.55);border-color:#a78bfa}
#saraCar.f-dim{opacity:.45}
#saraCar .dot{width:8px;height:8px;border-radius:50%;background:#1e2636;border:1px solid #2a3448;cursor:pointer;transition:all .2s}
#saraCar .dot.on{background:#6c9eff;border-color:#6c9eff;box-shadow:0 0 8px #6c9eff}
#saraCar .lbl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:36vw;padding:0 6px}
#saraCar .nav{background:transparent;border:none;color:#7a8499;cursor:pointer;font-size:14px;padding:0 4px}
#saraCar .nav:hover{color:#6c9eff}
#saraCar .cat{background:rgba(255,255,255,.04);border:1px solid #1e2636;color:#7a8499;border-radius:999px;font:10px 'Segoe UI','Kanit',sans-serif;padding:2px 7px;cursor:pointer;transition:all .15s}
#saraCar .cat:hover{color:#6c9eff;border-color:#6c9eff}
#saraCar .cat.on{color:#0b0e14;background:#6c9eff;border-color:#6c9eff;font-weight:600}
#saraCar .pause{background:transparent;border:1px solid #1e2636;color:#ffd166;border-radius:6px;font-size:11px;cursor:pointer;padding:1px 5px}
#saraCar .pause.on{background:rgba(255,209,102,.15);border-color:#ffd166}
#saraCarTools{position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);display:none;gap:4px;background:rgba(14,19,28,.95);border:1px solid #1e2636;border-radius:12px;padding:6px 8px;box-shadow:0 8px 20px rgba(0,0,0,.4);white-space:nowrap}
#saraCar.open #saraCarTools{display:flex}
#saraCar .fxBtn{background:rgba(255,255,255,.04);border:1px solid #1e2636;color:#7a8499;border-radius:8px;font:10px 'Segoe UI','Kanit',sans-serif;padding:3px 7px;cursor:pointer}
#saraCar .fxBtn:hover,#saraCar .fxBtn.on{color:#a78bfa;border-color:#a78bfa;background:rgba(167,139,250,.12)}
#saraCar.wrap{border-radius:16px;flex-wrap:wrap;max-width:min(640px,94vw);justify-content:center}
#saraCar.hideCar{display:none!important}
/* keyframes timelineGlow{0%,100%{opacity:.35}50%{opacity:1}}
.sara-tl{display:flex;gap:6px;align-items:center;margin:10px 0;flex-wrap:wrap}
.sara-tl .node{
  font:10px Consolas,'Kanit',monospace;padding:4px 8px;border-radius:6px;border:1px solid #1e2636;color:#7a8499;
  animation:timelineGlow 2s ease infinite;
}
.sara-tl .node:nth-child(2){animation-delay:.3s;color:#6c9eff}
.sara-tl .node:nth-child(3){animation-delay:.6s;color:#a78bfa}
.sara-tl .node:nth-child(4){animation-delay:.9s;color:#5eead4}
#saraRuffle{width:100%;min-height:180px;border:1px dashed #1e2636;border-radius:8px;margin-top:10px;background:#0b0e14}

/* ---- Universal tools bar (every page · compact top-right) ---- */
#saraToolsBar{
  position:fixed;top:6px;right:8px;z-index:9000;
  display:flex;gap:4px;align-items:center;
  background:rgba(24,26,32,.92);border:1px solid #2a3142;border-radius:8px;
  padding:4px 6px;box-shadow:0 6px 20px rgba(0,0,0,.35);
  font:11px/1 Consolas,'Kanit',monospace;backdrop-filter:blur(6px);
}
#saraToolsBar a,#saraToolsBar button{
  display:inline-flex;align-items:center;gap:3px;
  background:transparent;color:#9aa6bf;border:1px solid transparent;
  padding:4px 7px;border-radius:5px;font:inherit;cursor:pointer;
  text-decoration:none;transition:color .12s,border-color .12s,background .12s;
  white-space:nowrap;
}
#saraToolsBar a:hover,#saraToolsBar button:hover{
  color:#e8eeff;border-color:#3d4a66;background:rgba(255,255,255,.05);
}
#saraToolsBar a.home:hover{color:#5eead4;border-color:rgba(94,234,212,.45)}
#saraToolsBar a.tools:hover{color:#6c9eff;border-color:rgba(108,158,255,.45)}
#saraToolsBar .sep{width:1px;height:14px;background:#2a3142;margin:0 2px}
#saraToolsBar .lbl{color:#5a6478;font-size:10px;letter-spacing:.4px;max-width:120px;overflow:hidden;text-overflow:ellipsis}
@media(max-width:720px){
  #saraToolsBar .lbl{display:none}
  #saraToolsBar a,#saraToolsBar button{padding:4px 5px}
}
/* toast helper for tools bar */
#saraToolsToast{
  position:fixed;top:44px;right:8px;z-index:9001;
  background:#1a1e28;border:1px solid #3d4a66;color:#c8d4f0;
  font:11px Consolas,'Kanit',monospace;padding:7px 10px;border-radius:6px;
  box-shadow:0 6px 16px rgba(0,0,0,.35);opacity:0;transform:translateY(-4px);
  transition:opacity .18s,transform .18s;pointer-events:none;max-width:280px;
}
#saraToolsToast.show{opacity:1;transform:none}
#saraToolsToast.ok{border-color:rgba(94,234,212,.5);color:#5eead4}
#saraToolsToast.err{border-color:rgba(244,135,113,.5);color:#f48771}

/* =====================================================================
   SARA Kit popup rework (per request 2026-12-01)
   - text on the SIDE, at the frame, never covering the image
   - condensed "all properties" + usage inside, scrollable if it does not fit
   - NO fx (no flash FX / ambient FX / Ruffle / animated gradients / blur)
   - scroll WHEEL knob for easy bot control + window.saraScroll API
   - darker surfaces everywhere else, pretty dark theme
   ===================================================================== */
.sara-fx-layer{display:none!important}
#saraModal .panel::before{content:none!important;background:none!important;animation:none!important}
#saraDock .fab#fabFlash{display:none!important}
#saraCar .nav#carFxTog{display:none!important}
#saraCar #saraCarTools{display:none!important}
/* kill motion on the popup itself (not the image) */
#saraModal,#saraModal .panel,#saraModal .pb,#saraModal .tool,#saraModal .ph{animation:none!important;transition:none!important}
@media (prefers-reduced-motion: no-preference){ #saraModal *{animation-duration:.001s!important} }

/* popup -> right side panel at the frame; image stays visible */
#saraModal{
  background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;
  padding:0!important;justify-content:flex-end!important;align-items:stretch!important;
}
#saraModal .panel{
  width:min(430px,92vw)!important;max-width:430px;height:100dvh!important;max-height:100dvh!important;
  margin:0!important;border-radius:0!important;
  border-left:1px solid #161d2b!important;border-right:0!important;border-top:0!important;border-bottom:0!important;
  background:linear-gradient(180deg,#070a11 0%,#05070c 100%)!important;
  box-shadow:-20px 0 56px rgba(0,0,0,.65)!important;
  display:flex;flex-direction:column;overflow:hidden!important;
}
#saraModal .ph{
  flex:0 0 auto;background:#060810!important;border-bottom:1px solid #161d2b!important;
  padding:12px 14px!important;gap:8px!important;
}
#saraModal .ph h3{font-size:13px!important;letter-spacing:.3px}
#saraModal .ph button{padding:5px 10px!important;font-size:11px!important;border-radius:7px!important}
#saraModal .pb{
  flex:1 1 auto;min-height:0;overflow-y:auto!important;overscroll-behavior:contain;
  scrollbar-gutter:stable;padding:14px!important;font-size:12.5px!important;line-height:1.55!important;
  color:#aeb8c9!important;position:relative;
}
/* pretty dark scrollbar */
#saraModal .pb::-webkit-scrollbar{width:11px}
#saraModal .pb::-webkit-scrollbar-track{background:#05070c}
#saraModal .pb::-webkit-scrollbar-thumb{background:#1c2535;border-radius:8px;border:2px solid #05070c}
#saraModal .pb::-webkit-scrollbar-thumb:hover{background:#28344a}

/* condensed properties list */
#saraModal .pb .gridTools{grid-template-columns:1fr!important;gap:6px!important;margin-top:8px!important}
#saraModal .pb .tool{padding:8px 10px!important;border-radius:9px!important;background:#0a0e16!important;border-color:#161d2b!important}
#saraModal .pb .tool:hover{border-color:#2a3a55!important;background:#0e1420!important;transform:none!important}
#saraModal .pb .tool .t{font-size:12px!important;margin-bottom:2px!important}
#saraModal .pb .tool .d{font-size:11px!important;color:#8a96ab!important}

/* usage block */
#saraModal .pb .sara-usage{
  border:1px solid #161d2b;border-radius:9px;background:#080b12;padding:9px 11px;margin:0 0 10px;
  font-size:11.5px;line-height:1.5;color:#8a96ab;
}
#saraModal .pb .sara-usage b{color:#cdd6e6;font-weight:600}
#saraModal .pb .sara-usage .k{color:#7fb4ff}
#saraModal .pb .sara-props-title{font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:#6b7689;margin:4px 0 2px}

/* scroll wheel knob */
.sara-wheel{
  flex:0 0 auto;position:relative;height:26px;margin:6px 12px 10px;border-radius:999px;
  background:#060810;border:1px solid #161d2b;box-shadow:inset 0 1px 3px rgba(0,0,0,.6);overflow:hidden;
}
.sara-wheel .track{position:absolute;inset:3px;border-radius:999px;background:#0a0e16}
.sara-wheel .thumb{
  position:absolute;top:3px;left:3px;height:calc(100% - 6px);min-width:34px;border-radius:999px;
  background:linear-gradient(180deg,#2a3a55,#1c2535);border:1px solid #34465f;box-shadow:0 1px 4px rgba(0,0,0,.5);
  transition:transform .06s linear;will-change:transform;cursor:grab;
}
.sara-wheel .thumb:active{cursor:grabbing}
.sara-wheel .hint{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  font:10px/1 'Kanit','Noto Sans Thai',sans-serif;color:#5b6678;pointer-events:none;letter-spacing:.4px}

/* darker surfaces elsewhere (not the popup itself) */
#saraDock .fab{background:linear-gradient(145deg,#0a0e16,#060810)!important;border-color:#1c2535!important;color:#7fb4ff!important}
#saraDock .fab:hover{box-shadow:0 10px 26px rgba(0,0,0,.55)!important;transform:translateY(-2px)!important}
#saraClock{background:#060810!important;border-color:#161d2b!important;backdrop-filter:none!important}
#saraCar{background:#060810!important;border-color:#161d2b!important}
#saraToolsBar{background:#060810!important;border-color:#161d2b!important}
#saraToolsToast{background:#060810!important}
`;

  const TOOLS = [
    { t: 'Hub', d: 'All pages index', h: '/hub' },
    { t: 'Tools', d: 'Health · ports · logs', h: '/tools' },
    { t: 'Mode Chat', d: 'Ops command chat', h: '/mode-chat' },
    { t: 'Bot AI', d: 'SARA chat + memory', h: '/bot' },
    { t: 'IDE', d: 'Code editor', h: '/ide' },
    { t: 'Files', d: 'Search index', h: '/files' },
    { t: 'FTP', d: 'File manager', h: '/ftp' },
    { t: 'Memory', d: 'Bot key-value', h: '/memory' },
    { t: 'Mail', d: 'Local mail', h: '/mail' },
    { t: 'GS', d: 'Deploy pipeline', h: '/gs' },
    { t: 'PS1', d: 'PowerShell server', h: '/ps1' },
    { t: 'GS Server', d: 'Pipeline highlights', h: '/gs-server' },
    { t: 'MS', d: 'Mode Chat :8022', h: '/ms' },
    { t: 'Timestamp', d: 'Daily 23:30 jobs', h: '/timestamp' },
    { t: 'TodoData', d: '+1%/day progress', h: '/tododata' },
    { t: 'System', d: 'Dashboard', h: '/system' },
    { t: 'Gallery', d: 'Code snippets', h: '/codegallery' },
    { t: 'WhoisThis', d: 'Token-free AI', h: '/whoisthis' },
    { t: 'Botflow', d: 'Message flow', h: '/botflow' },
    { t: 'Photobooth', d: 'FX camera', h: '/photo' },
    { t: 'Home', d: 'whatisthis', h: '/' },
    { t: 'Time', d: 'Triple TZ clocks', h: '/time' },
    { t: 'E-Store', d: 'Sales records', h: '/estore' },
    { t: 'WhatIsThis', d: 'Home portal', h: '/whatisthis' },
    { t: 'Create Token', d: 'API tokens', h: '/create-token' },
    { t: 'Lex', d: 'Legal notes', h: '/lex' },
    { t: 'Binary', d: 'Binary tools', h: '/binary' },
    { t: 'Codex', d: 'Codex notes', h: '/codex' },
    { t: 'Dev', d: 'Dev board', h: '/dev' },
    { t: 'Chat', d: 'Chat playground', h: '/chat' },
    { t: 'ID Chat', d: 'Search ID · DM · cam/voice', h: '/idchat' },
    { t: 'HTML Check', d: 'AI scan · fix history DB', h: '/htmlcheck' },
    { t: 'HTML History', d: 'Fix + scan run history', h: '/htmlcheck/history' },
    { t: 'API DB', d: 'Browse .db files · tables · rows', h: '/apidb' },
    { t: 'Visit Page', d: 'Entry notice before home', h: '/visit' },
    { t: 'Airflow', d: 'UI · board · toolkit · control · showcase (tab เดียว)', h: '/airflow' },
    { t: 'Airflow UI', d: 'Native Airflow web UI', h: '/airflow-ui/' },
  ];

  const SLIDES = [
    { t: '∞ SARA Infinity — triple TZ UTC-5 / UTC-4 / UTC+7', c: 'all', h: '/time' },
    { t: '⚡ Flash FX + slides live on every page', c: 'fx', h: '' },
    { t: '🧰 Tool dock: open any tool from any page', c: 'tools', h: '/hub' },
    { t: '🛠 Mode Code Chat backend auto-revives on :8022', c: 'sys', h: '/ms' },
    { t: '🎨 Ruffle Flash runtime ready for SWF tools', c: 'fx', h: '' },
    { t: '📦 Token gateway — LAN free · internet needs x-web-token', c: 'sys', h: '/create-token' },
    { t: '📅 Daily Timestamp 23:30 UTC+7 — 6 jobs armed', c: 'sys', h: '/timestamp' },
    { t: '📈 TodoData +1%/day progress tracker', c: 'tools', h: '/tododata' },
    { t: '🤖 5 bots live: unlimited · devops · blueprint · pxled · sara', c: 'tools', h: '/memory' },
    { t: '🏥 Tools page — health · ports · logs · one-click', c: 'tools', h: '/tools' },
    { t: '🎨 7 FX themes · click slide filter to restyle', c: 'fx', h: '' },
    { t: '💾 Memory backup every run — keys preserved', c: 'sys', h: '/memory' },
    { t: '🔎 Filter slides: ALL · FX · TOOLS · SYS', c: 'fx', h: '' },
    { t: '⏸ Pause · ◫ filter · ⌘ open · keyboard ←/→', c: 'fx', h: '' },
    { t: '∞ infinity.svg favicon on every page', c: 'sys', h: '/hub' },
    { t: '📤 E-store · files · FTP · mail from Tool Dock', c: 'tools', h: '/estore' },
    { t: '🧠 Bot memory key-value + chat history', c: 'tools', h: '/memory' },
    { t: '⚙️ Server auto-restart keeps PID=1 · port 80', c: 'sys', h: '/system' },
    { t: '🧪 PS1 · GS · GS Server deploy pipeline ready', c: 'tools', h: '/gs' },
    { t: '🎨 Aurora slide filter · hue · glow · invert', c: 'fx', h: '' },
  ];
  const CATS = [
    { k: 'all', l: 'ALL' },
    { k: 'fx', l: 'FX' },
    { k: 'tools', l: 'TOOLS' },
    { k: 'sys', l: 'SYS' },
  ];
  const VIS_FX = [
    { k: '', l: '·' },
    { k: 'f-glow', l: 'Glow' },
    { k: 'f-saturate', l: 'Sat' },
    { k: 'f-hue', l: 'Hue' },
    { k: 'f-contrast', l: 'Ctr' },
    { k: 'f-blur', l: 'Blur' },
    { k: 'f-sepia', l: 'Sep' },
    { k: 'f-invert', l: 'Inv' },
    { k: 'f-gray', l: 'Gray' },
    { k: 'f-dim', l: 'Dim' },
  ];

  const style = document.createElement('style');
  style.id = 'sara-kit-css';
  style.textContent = CSS;
  document.head.appendChild(style);

  const layer = document.createElement('div');
  layer.className = 'sara-fx-layer';
  layer.id = 'saraFx';
  document.body.appendChild(layer);

  const dock = document.createElement('div');
  dock.id = 'saraDock';
  dock.innerHTML = `
    <button class="fab" id="fabTools" title="Tools" aria-label="tools">⚒</button>
    <button class="fab" id="fabSlide" title="Slides" aria-label="slides">▶</button>
    <button class="fab" id="fabFlash" title="Flash FX" aria-label="flash">⚡</button>`;
  document.body.appendChild(dock);

  const clock = document.createElement('div');
  clock.id = 'saraClock';
  document.body.appendChild(clock);

  /* The address this portal answers on, next to the clock.
     The portal binds every interface, so it is reachable from a phone or another machine
     at the LAN address — but nothing on screen said so, and "can I open this from my
     phone" is the obvious question when the only URL anyone has is localhost. Shown once,
     quietly, and only when the page is not already being served from that address. */
  (async function showLanAddress() {
    try {
      const r = await fetch('/api/lan-address', { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok || !j || !j.url) return;
      const here = String(location.hostname || '');
      if (here && j.host === here) return;          /* already using it */
      const a = document.createElement('a');
      a.id = 'saraLan';
      a.href = j.url;
      a.textContent = j.host;
      a.title = 'เปิดพอร์ตัลจากเครื่องอื่นในเครือข่ายเดียวกัน';
      clock.appendChild(a);
    } catch (e) { /* not reachable, or offline: no chip */ }
  })();

  const car = document.createElement('div');
  car.id = 'saraCar';
  car.innerHTML = `<button class="nav" id="carPrev">‹</button><button class="pause" id="carPause" title="pause/resume">❚❚</button><span class="lbl" id="carLbl"></span><span id="carDots"></span>` +
    CATS.map(c => `<button class="cat${c.k === 'all' ? ' on' : ''}" data-cat="${c.k}">${c.l}</button>`).join('') +
    `<button class="nav" id="carNext">›</button><button class="nav" id="carFxTog" title="slide filters">ƒx</button>` +
    `<div id="saraCarTools">${VIS_FX.map(v => `<button class="fxBtn${v.k === '' ? ' on' : ''}" data-fx="${v.k}">${v.l}</button>`).join('')}</div>`;
  document.body.appendChild(car);

  /* The carousel is a fixed overlay pinned 18px from the top of the viewport, so any page
     whose content spans the full width runs underneath it. Its height is not a constant —
     it wraps to a second and third line as the window narrows — so publishing a measured
     value keeps pages from having to guess one. A page that needs the room reserves it with
     calc(var(--saraCarH, 50px) + Npx) and stays correct at every width. */
  function publishCarH() {
    const h = car.getBoundingClientRect().height;
    if (h > 0) document.documentElement.style.setProperty('--saraCarH', h + 'px');
  }
  publishCarH();
  if (window.ResizeObserver) { new ResizeObserver(publishCarH).observe(car); }
  window.addEventListener('resize', publishCarH);

  /* The toolkit used to announce itself in its own fixed pill under the carousel. It was
     the one element on the portal that could not avoid landing on something: every page
     has its own content at the top, and a fixed overlay 76px down simply covered it —
     on mode-chat it sat straight on top of the message list. So the message moved into
     the carousel's own label, which is already the place that says what this is. One less
     fixed overlay, and there is no longer a coordinate at which it can collide. */
  (async function syncCarStatus() {
    const lbl = document.getElementById('carLbl');
    if (!lbl) return;
    try {
      const r = await fetch('/api/tododata', { cache: 'no-store' });
      const d = await r.json();
      if (r.ok && d) lbl.textContent = (lbl.textContent || '').replace(/\s*·\s*ready.*$/, '') + ' · ready · synced';
    } catch (e) { /* the label already says what the toolkit is */ }
  })();

  const modal = document.createElement('div');
  modal.id = 'saraModal';
  modal.innerHTML = `<div class="panel"><div class="ph"><h3 id="saraModalTitle">SARA</h3><button id="saraModalClose">Close</button></div><div class="pb" id="saraModalBody"></div></div>`;
  document.body.appendChild(modal);

  function flash(el) {
    if (!el) return;
    el.classList.remove('sara-flash');
    void el.offsetWidth;
    el.classList.add('sara-flash');
  }
  function openModal(title, html) {
    document.getElementById('saraModalTitle').textContent = title;
    document.getElementById('saraModalBody').innerHTML = html;
    /* standard layer when wtUI is on the page (shared backdrop, Escape closes
       the top layer only, scroll lock, focus return); own overlay otherwise. */
    if (window.wtUI && window.wtUI.layer) window.wtUI.layer(modal, 'custom');
    else modal.classList.add('open');
    flash(modal.querySelector('.panel'));
  }
  function closeModal() {
    if (window.wtUI && window.wtUI.closeLayer) {
      if (window.wtUI.closeLayer(modal)) modal.classList.remove('open');
      return;
    }
    modal.classList.remove('open');
  }
  document.getElementById('saraModalClose').onclick = closeModal;
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  /* fallback only: with wtUI loaded its capture handler owns Escape */
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !window.wtUI) closeModal(); });

  function toolsHtml() {
    return `
      <div class="sara-usage"><b>Usage</b><br>
        Press <span class="k">\u2692</span> to open · scroll with <span class="k">mouse wheel</span> / scrollbar / wheel knob below<br>
        Bot control: <span class="k">window.saraScroll.to(y)</span> · <span class="k">.by(dy)</span> · <span class="k">.top()</span> · <span class="k">.bottom()</span> · read <span class="k">#saraModalBody</span><br>
        Click outside or press <span class="k">Esc</span> to close · text sits on the side, never covers the image</div>
      <div class="sara-tl"><span class="node">load</span><span class="node">parse</span><span class="node">route</span><span class="node">ready</span></div>
      <div class="sara-props-title">All properties (condensed)</div>
      <div class="gridTools">${TOOLS.map(t =>
        `<a class="tool" href="${t.h}"><div class="t">${t.t}</div><div class="d">${t.d}</div></a>`).join('')}</div>
    `;
  }

  document.getElementById('fabTools').onclick = () => { openModal('Tool Dock · เครื่องมือทุกหน้า', toolsHtml()); loadRuffle(); };
  document.getElementById('fabSlide').onclick = () => { nextSlide(); flash(car); };
  document.getElementById('fabFlash').onclick = () => burst();

  // ---- Universal tools bar (home · refresh · copy · export · hub · tools) ----
  function toolsToast(msg, kind) {
    /* one toast stack per page: wtUI's when it is loaded, the legacy one else */
    if (window.wtUI && window.wtUI.toast) {
      window.wtUI.toast(msg, kind === 'ok' ? 'ok' : kind === 'err' ? 'bad' : '');
      return;
    }
    let t = document.getElementById('saraToolsToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'saraToolsToast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.className = 'show' + (kind ? ' ' + kind : '');
    clearTimeout(t._h);
    t._h = setTimeout(() => { t.className = ''; }, 2600);
  }
  function pageReload() {
    // prefer page-specific loaders if present
    const fns = ['loadAll', 'reloadData', 'refresh', 'reloadPage', 'loadData', 'init'];
    for (const n of fns) {
      try {
        if (typeof window[n] === 'function') { window[n](); toolsToast('reload · ' + n + '()', 'ok'); return; }
      } catch (e) { /* next */ }
    }
    location.reload();
  }
  function pageCopy() {
    const title = document.title || location.pathname;
    const text = location.href;
    const payload = title + '\n' + text;
    const done = () => toolsToast('copied URL + title', 'ok');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).then(done).catch(() => toolsToast('copy failed', 'err'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = payload; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toolsToast('copy failed', 'err'); }
      ta.remove();
    }
  }
  function pageExport() {
    try {
      // prefer page-provided export
      if (typeof window.exportReport === 'function') { window.exportReport(); toolsToast('exportReport()', 'ok'); return; }
      if (typeof window.exportData === 'function') { window.exportData(); toolsToast('exportData()', 'ok'); return; }
      const data = {
        title: document.title,
        url: location.href,
        path: location.pathname,
        savedAt: new Date().toISOString(),
        text: (document.body && document.body.innerText || '').slice(0, 200000)
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'page_' + (location.pathname.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '') || 'export') +
        '_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toolsToast('exported page JSON', 'ok');
    } catch (e) { toolsToast('export failed: ' + e.message, 'err'); }
  }

  if (!document.getElementById('saraToolsBar')) {
    const bar = document.createElement('div');
    bar.id = 'saraToolsBar';
    bar.setAttribute('aria-label', 'page tools');
    bar.innerHTML =
      '<span class="lbl">' + (document.title || location.pathname) + '</span>' +
      '<span class="sep"></span>' +
      '<a class="home" href="/" title="Home">⌂ home</a>' +
      '<button id="saraTbReload" title="Refresh page data">↻ refresh</button>' +
      '<button id="saraTbCopy" title="Copy URL + title">⧉ copy</button>' +
      '<button id="saraTbExport" title="Export page JSON">⤓ export</button>' +
      '<button id="saraTbPulse" title="Toggle heading flash FX (neon pulse)">fx on</button>' +
      '<span class="sep"></span>' +
      '<a href="/hub" title="All pages">hub</a>' +
      '<a class="tools" href="/tools" title="Ops tools">tools</a>' +
      '<a href="/apidb" title="API DB">db</a>';
    document.body.appendChild(bar);
    const rb = document.getElementById('saraTbReload');
    const cb = document.getElementById('saraTbCopy');
    const eb = document.getElementById('saraTbExport');
    if (rb) rb.onclick = pageReload;
    if (cb) cb.onclick = pageCopy;
    if (eb) eb.onclick = pageExport;
  }

  if (!document.getElementById('fabStatus')) {
    const sb = document.createElement('button');
    sb.className = 'fab'; sb.id = 'fabStatus'; sb.title = 'Status'; sb.textContent = '☰';
    dock.appendChild(sb);
    sb.onclick = async () => {
      openModal('Status · live', statusHtml());
      const el = document.getElementById('kitProg');
      if (el) {
        try {
          const j = await fetch('/api/tododata').then(r => r.json());
          el.textContent = (j && (j.pct != null ? j.pct + '%' : (j.progress != null ? j.progress : JSON.stringify(j).slice(0, 60)))) || 'n/a';
        } catch (e) { el.textContent = 'n/a'; }
      }
    };
  }

  function burst() { return; /* FX removed per request */
    const fx = document.getElementById('saraFx');
    for (let i = 0; i < 18; i++) {
      const s = document.createElement('div');
      s.className = 'spark';
      s.style.left = (10 + Math.random() * 80) + 'vw';
      s.style.top = (10 + Math.random() * 80) + 'vh';
      s.style.setProperty('--dx', ((Math.random() - 0.5) * 160) + 'px');
      s.style.setProperty('--dy', ((Math.random() - 0.5) * 160) + 'px');
      s.style.background = ['#6c9eff', '#a78bfa', '#5eead4', '#ffd166'][i % 4];
      fx.appendChild(s);
      setTimeout(() => s.remove(), 1500);
    }
    document.querySelectorAll('.card,.clock,.tool,main,footer,.wrap,.login,.aiCard').forEach((el, i) => {
      if (i > 12) return;
      el.classList.remove('sara-flash');
      void el.offsetWidth;
      el.classList.add('sara-flash');
    });
  }

  let slideI = 0, slideCat = 'all', slidePaused = false, visFx = '';
  let filtered = SLIDES.slice();
  const dots = document.getElementById('carDots');
  function applyCat(cat) {
    slideCat = cat;
    filtered = cat === 'all' ? SLIDES.slice() : SLIDES.filter(s => s.c === cat);
    if (!filtered.length) filtered = SLIDES.slice();
    slideI = 0;
    [...car.querySelectorAll('.cat')].forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
    rebuildDots();
    renderSlide();
  }
  function rebuildDots() {
    dots.innerHTML = '';
    filtered.forEach((_, i) => {
      const d = document.createElement('span');
      d.className = 'dot' + (i === slideI ? ' on' : '');
      d.onclick = () => { slideI = i; renderSlide(); };
      dots.appendChild(d);
    });
  }
  function renderSlide() {
    const s = filtered[slideI] || SLIDES[0];
    const lbl = document.getElementById('carLbl');
    lbl.textContent = s.t;
    lbl.classList.remove('sara-slide');
    void lbl.offsetWidth;
    lbl.classList.add('sara-slide');
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === slideI));
    car.dataset.href = s.h || '';
  }
  function nextSlide() { slideI = (slideI + 1) % filtered.length; renderSlide(); }
  function prevSlide() { slideI = (slideI - 1 + filtered.length) % filtered.length; renderSlide(); }
  document.getElementById('carNext').onclick = e => { e.stopPropagation(); nextSlide(); };
  document.getElementById('carPrev').onclick = e => { e.stopPropagation(); prevSlide(); };
  car.querySelectorAll('.cat').forEach(b => { b.onclick = e => { e.stopPropagation(); applyCat(b.dataset.cat); }; });
  const pauseBtn = document.getElementById('carPause');
  pauseBtn.onclick = e => {
    e.stopPropagation();
    slidePaused = !slidePaused;
    pauseBtn.textContent = slidePaused ? '▶' : '❚❚';
    pauseBtn.classList.toggle('on', slidePaused);
  };
  document.getElementById('carFxTog').onclick = e => { e.stopPropagation(); car.classList.toggle('open'); };
  car.querySelectorAll('.fxBtn').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      VIS_FX.forEach(v => car.classList.remove(v.k));
      visFx = b.dataset.fx;
      if (visFx) car.classList.add(visFx);
      car.querySelectorAll('.fxBtn').forEach(x => x.classList.toggle('on', x === b));
      try { localStorage.setItem('saraSlideFx', visFx); } catch (err) {}
    };
  });
  try {
    visFx = localStorage.getItem('saraSlideFx') || '';
    if (visFx) {
      VIS_FX.forEach(v => car.classList.remove(v.k));
      car.classList.add(visFx);
      car.querySelectorAll('.fxBtn').forEach(x => x.classList.toggle('on', x.dataset.fx === visFx));
    }
  } catch (e) {}
  car.addEventListener('mouseenter', () => { if (!slidePaused) slidePaused = true; pauseBtn.textContent = '▶'; pauseBtn.classList.add('on'); });
  car.addEventListener('mouseleave', () => { if (pauseBtn.classList.contains('on') && pauseBtn.textContent === '▶') { slidePaused = false; pauseBtn.textContent = '❚❚'; pauseBtn.classList.remove('on'); } });
  car.addEventListener('click', e => {
    if (e.target.closest('button') || e.target.closest('.dot')) return;
    const h = car.dataset.href;
    if (h) location.href = h;
  });
  document.addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
    if (e.key === 'ArrowRight') nextSlide();
    else if (e.key === 'ArrowLeft') prevSlide();
    else if (e.key === 'p' || e.key === 'P') { pauseBtn.click(); }
    else if (e.key === 'f' || e.key === 'F') car.classList.toggle('open');
    else if (e.key === 'h' || e.key === 'H') car.classList.toggle('hideCar');
    else if (e.key === '1') applyCat('all');
    else if (e.key === '2') applyCat('fx');
    else if (e.key === '3') applyCat('tools');
    else if (e.key === '4') applyCat('sys');
  });
  rebuildDots();
  renderSlide();
  setInterval(() => { if (!slidePaused && filtered.length) nextSlide(); }, 5000);

  function pad(n) { return String(n).padStart(2, '0'); }
  function partsIn(tz) {
    const p = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(new Date());
    const o = {};
    p.forEach(x => o[x.type] = x.value);
    return o;
  }
  function tickClock() {
    try {
      const a = partsIn('Etc/GMT+5');
      const b = partsIn('Etc/GMT+4');
      const c = partsIn('Asia/Bangkok');
      clock.innerHTML =
        `<b>UTC-5</b> ${a.hour}:${a.minute}:${a.second}<br>` +
        `<span class="z4"><b>UTC-4</b> ${b.hour}:${b.minute}:${b.second}</span><br>` +
        `<b>UTC+7</b> ${c.hour}:${c.minute}:${c.second}`;
    } catch (e) { /* ignore */ }
  }
  tickClock();
  setInterval(tickClock, 1000);

  function loadRuffle() { return; /* Flash/Ruffle removed per request */
    /* guard: a page may pre-define window.RufflePlayer = {config:...} before this file
       runs — that stub has no newest(), so keep loading in that case */
    if (window.RufflePlayer && typeof window.RufflePlayer.newest === 'function') return;
    if (loadRuffle.pending) return;
    loadRuffle.pending = true;
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/@ruffle-rs/ruffle';
    s.async = true;
    s.onload = () => {
      loadRuffle.pending = false;
      const box = document.getElementById('saraRuffle');
      if (box) box.innerHTML = '<div style="padding:14px;font-size:12px;color:#5eead4">Ruffle loaded · วาง .swf ได้ที่นี่ / drop SWF ready</div>';
    };
    s.onerror = () => {
      loadRuffle.pending = false;
      const box = document.getElementById('saraRuffle');
      if (box) box.innerHTML = '<div style="padding:14px;font-size:12px;color:#ffd166">Ruffle CDN offline — FX animations still active</div>';
    };
    document.head.appendChild(s);
  }

  document.addEventListener('click', e => {
    const t = e.target;
    if (t && t.closest && t.closest('a,button,.chip,.btn')) {
      t.classList.remove('sara-flash');
      void t.offsetWidth;
      t.classList.add('sara-flash');
    }
  }, true);

  const FX_THEMES = ['fx-chrome','fx-gold','fx-rose','fx-emerald','fx-amethyst','fx-aurora','fx-platinum','fx-adobe'];
  const FX_BY_PATH = {
    '/':'fx-aurora','/hub':'fx-chrome','/whoisthis':'fx-amethyst','/bot':'fx-rose',
    '/ide':'fx-platinum','/mail':'fx-emerald','/tools':'fx-chrome','/system':'fx-gold',
    '/dev':'fx-amethyst','/gs':'fx-emerald','/memory':'fx-gold','/files':'fx-platinum',
    '/ftp':'fx-chrome','/chat':'fx-rose','/botflow':'fx-aurora','/codegallery':'fx-gold',
    '/idchat':'fx-emerald','/chat-id':'fx-emerald',
    '/photobooth':'fx-rose','/photo':'fx-rose','/mode-chat':'fx-amethyst','/lex':'fx-platinum',
    '/binary':'fx-chrome','/codex':'fx-platinum','/create-token':'fx-gold',
    '/ps1':'fx-platinum','/gs-server':'fx-emerald','/ms':'fx-amethyst',
    '/timestamp':'fx-gold','/tododata':'fx-aurora','/time':'fx-aurora',
    '/estore':'fx-rose','/whatisthis':'fx-chrome','/create-token':'fx-gold',
    '/htmlcheck':'fx-emerald','/html-check':'fx-emerald','/visit':'fx-aurora',
    '/htmlcheck/history':'fx-emerald','/html-check/history':'fx-emerald',
    '/apidb':'fx-chrome','/api-db':'fx-chrome',
    '/creative/photoshop':'fx-adobe','/creative/studio':'fx-adobe'
  };
  function setFx(name){
    const cls = FX_THEMES.includes(name) ? name : 'fx-chrome';
    FX_THEMES.forEach(t => document.documentElement.classList.remove(t));
    document.documentElement.classList.add(cls);
    try{ localStorage.setItem('saraFx', cls); }catch(e){}
    return cls;
  }
  function cycleFx(){
    const cur = FX_THEMES.find(t => document.documentElement.classList.contains(t)) || 'fx-chrome';
    const i = FX_THEMES.indexOf(cur);
    return setFx(FX_THEMES[(i + 1) % FX_THEMES.length]);
  }
  let savedFx = '';
  try{ savedFx = localStorage.getItem('saraFx') || ''; }catch(e){}
  const pathFx = FX_BY_PATH[location.pathname.replace(/\/$/,'') || '/'] || '';
  setFx(savedFx || pathFx || FX_THEMES[Math.floor(Math.random() * FX_THEMES.length)]);
  if (!savedFx && !pathFx && Math.random() < 0.35) document.body && document.body.classList.add('fx-cycle');

  // ---- heading flash FX (neon pulse) toggle ----
  let pulseOn = true;
  try{ pulseOn = localStorage.getItem('saraPulse') !== '0'; }catch(e){}
  function setPulse(on) {
    pulseOn = !!on;
    document.documentElement.classList.toggle('no-pulse', !pulseOn);
    try{ localStorage.setItem('saraPulse', pulseOn ? '1' : '0'); }catch(e){}
    const b = document.getElementById('saraTbPulse');
    if (b) b.textContent = pulseOn ? 'fx on' : 'fx off';
    return pulseOn;
  }
  setPulse(pulseOn);
  const pulseBtn = document.getElementById('saraTbPulse');
  if (pulseBtn) pulseBtn.onclick = () => setPulse(!pulseOn);

  async function liveStatus() {
    try {
      const r = await fetch('/api/tododata');
      const j = await r.json();
      return j;
    } catch (e) { return null; }
  }
  function statusHtml() {
    return `<p>Live status · ดึงจาก server</p>
      <div class="gridTools" id="kitStatus">
        <div class="tool"><div class="t">Progress</div><div class="d" id="kitProg">…</div></div>
        <div class="tool"><div class="t">Path</div><div class="d">${location.pathname}</div></div>
        <div class="tool"><div class="t">Slides</div><div class="d">${filtered.length}/${SLIDES.length} · ${slideCat}</div></div>
        <div class="tool"><div class="t">FX</div><div class="d">${visFx || 'none'}</div></div>
      </div>`;
  }
  window.SARA_KIT = {
    openModal, closeModal, burst, nextSlide, prevSlide, flash,
    tools: TOOLS, slides: SLIDES, cats: CATS, visFxs: VIS_FX,
    setFx, cycleFx, themes: FX_THEMES, setPulse, isPulse: () => pulseOn,
    applyCat, setSlideFx: k => {
      visFx = k || '';
      VIS_FX.forEach(v => car.classList.remove(v.k));
      if (visFx) car.classList.add(visFx);
      try { localStorage.setItem('saraSlideFx', visFx); } catch (e) {}
      return visFx;
    },
    pauseSlides: () => {
      slidePaused = !slidePaused;
      pauseBtn.textContent = slidePaused ? '▶' : '❚❚';
      pauseBtn.classList.toggle('on', slidePaused);
      return slidePaused;
    },
    hideSlides: on => { car.classList.toggle('hideCar', !!on); return !car.classList.contains('hideCar'); },
    getStatus: liveStatus, statusHtml
  };

  /* ---- scroll WHEEL knob + bot-friendly scroll API (no FX) ---- */
  (function saraWheel() {
    const modal = document.getElementById('saraModal');
    const sc = document.getElementById('saraModalBody');
    if (!modal || !sc) return;

    const wheel = document.createElement('div');
    wheel.className = 'sara-wheel';
    wheel.id = 'saraScrollWheel';
    wheel.setAttribute('role', 'scrollbar');
    wheel.setAttribute('aria-label', 'scroll wheel');
    wheel.setAttribute('tabindex', '0');
    wheel.innerHTML = '<div class="track"></div><div class="thumb"></div><div class="hint">\u21f3 \u00b7 scroll</div>';
    const panel = modal.querySelector('.panel');
    if (panel) panel.appendChild(wheel);
    const thumb = wheel.querySelector('.thumb');

    function state() {
      const max = Math.max(0, sc.scrollHeight - sc.clientHeight);
      const top = sc.scrollTop;
      return { top, height: sc.clientHeight, scrollHeight: sc.scrollHeight, max, ratio: max ? top / max : 0 };
    }
    function emit() {
      const s = state();
      sc.dispatchEvent(new CustomEvent('sara:scroll', { detail: s }));
      document.dispatchEvent(new CustomEvent('sara:scroll', { detail: s }));
      return s;
    }
    function update() {
      const s = state();
      const trackW = wheel.clientWidth - 6;
      const thumbW = Math.max(34, Math.round(trackW * (s.max ? s.height / s.scrollHeight : 1)));
      const x = Math.round(3 + (trackW - thumbW) * s.ratio);
      thumb.style.width = thumbW + 'px';
      thumb.style.transform = 'translateX(' + x + 'px)';
      wheel.setAttribute('aria-valuenow', String(Math.round(s.ratio * 100)));
    }
    function to(y) { sc.scrollTop = y; update(); emit(); return state(); }
    function by(dy) { return to(sc.scrollTop + dy); }

    // mouse wheel on knob scrolls the body; never let it bubble/scroll the page underneath
    wheel.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); by(e.deltaY); }, { passive: false });
    wheel.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); by(sc.clientHeight * 0.9); }
      if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); by(-sc.clientHeight * 0.9); }
      if (e.key === 'Home') { e.preventDefault(); to(0); }
      if (e.key === 'End') { e.preventDefault(); to(sc.scrollHeight); }
    });
    // click-to-jump on the track
    wheel.addEventListener('click', (e) => {
      const r = wheel.getBoundingClientRect(); const s = state();
      const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      to(frac * s.max);
    });
    // keep knob in sync when scrolling by wheel / drag / keyboard / API
    sc.addEventListener('scroll', () => { update(); emit(); }, { passive: true });
    modal.addEventListener('wheel', (e) => { /* body scrolls; stop page underneath */ e.stopPropagation(); }, { passive: true });
    new MutationObserver(update).observe(sc, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', update);
    if (typeof ResizeObserver !== 'undefined') { try { new ResizeObserver(update).observe(sc); } catch (_) {} }

    // simple bot-friendly API
    window.saraScroll = {
      el: sc, wheel,
      get state() { return state(); },
      to, by,
      top() { return to(0); },
      bottom() { return to(sc.scrollHeight); },
      page(dir) { return by((dir || 1) * sc.clientHeight * 0.9); },
      update,
      isScrollable() { return sc.scrollHeight > sc.clientHeight + 1; },
    };
    update();
  })();

})();

// time: real 2026-10-26T15:11:22.456Z  |  warped 2026-10-26T15:13:12.616Z (+00:01:50.161)  |  5.0x  |  saved 110.161s  |  real 00:00:55.080  |  modelled 00:02:45.241  |  timesession: saved by the session that wrote it
