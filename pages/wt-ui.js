/* wtUI - the standard popup layers, shared by every page that loads this file.
 *
 * One shared backdrop, one modal box, one right slide-over drawer and one
 * toast stack. Escape closes the TOP layer only, focus moves into the layer
 * and returns to the opener, body scroll locks while a layer is open.
 *
 * Extracted from assistant_shell_boot.html, where the /assistant shell owns
 * the same system. This copy is standalone: it injects its own CSS when the
 * shell is not on the page, and it keeps the same ids so both systems can
 * share one look. Load it on pages that do not run the assistant shell
 * (/sara and its merged pages).
 *
 * API (same names as the shell):
 *   wtUI.openModal(title, html)
 *   wtUI.openDrawer(title, html)
 *   wtUI.toast(text, kind)          kind: 'ok' | 'bad' | anything (plain)
 *   wtUI.closeTop()
 *   wtUI.closeAll()
 * Plus, for page-owned elements that already exist in the markup:
 *   wtUI.layer(el, kind)            join the stack (backdrop, Escape, focus)
 *   wtUI.closeLayer(el)             close it only when it is the top layer
 *
 * z-index: the shell's scale (990..1030) when the shell CSS is present,
 * otherwise a local scale above the page's legacy overlays (sara-kit is
 * 9990..10001 on /sara), so the standard layers always win.
 * All strings are ASCII.
 */
(function () {
  'use strict';
  if (window.__wtUiKit) return;
  window.__wtUiKit = true;

  var shell = !!document.getElementById('wtShellCss');
  var Z = shell
    ? { drawerBd: 'var(--wt-z-drawer-bd)', drawer: 'var(--wt-z-drawer)',
        modalBd: 'var(--wt-z-modal-bd)', modal: 'var(--wt-z-modal)',
        toast: 'var(--wt-z-toast)' }
    : { drawerBd: 20090, drawer: 20100, modalBd: 20110, modal: 20120, toast: 20130 };

  var layers = [];   /* stack of {kind, el, opener} */
  var lockCount = 0;

  function css() {
    if (shell || document.getElementById('wtUiKitCss')) return;
    var st = document.createElement('style');
    st.id = 'wtUiKitCss';
    st.textContent = [
      'body>#wtBackdrop{position:fixed;inset:0;background:rgba(2,6,15,.58);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);opacity:0;pointer-events:none;transition:opacity .18s ease}',
      'body>#wtBackdrop.on{opacity:1;pointer-events:auto}',
      'body>#wtModal{position:fixed;inset:0;display:none;align-items:center;justify-content:center;padding:18px;pointer-events:none}',
      'body>#wtModal.on{display:flex}',
      '#wtModalBox{pointer-events:auto;width:min(560px,94vw);max-height:86vh;display:flex;flex-direction:column;background:var(--panel,#0b1120);border:1px solid var(--line,#243044);border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.5);overflow:hidden}',
      '.wt-dialog-body{overflow-y:auto;overscroll-behavior:contain;padding:14px 16px;min-height:0;scrollbar-width:thin}',
      '.wt-dialog-head{display:flex;align-items:center;gap:10px;padding:11px 16px;border-bottom:1px solid var(--line,#243044);flex:0 0 auto}',
      '.wt-dialog-head h3{margin:0;font-size:14px;flex:1;min-width:0}',
      '.wt-dialog-x{border:1px solid var(--line,#243044);background:transparent;color:var(--dim,#9fb0c4);border-radius:6px;padding:2px 9px;font-size:13px;cursor:pointer;font-family:inherit;flex:0 0 auto}',
      '.wt-dialog-x:hover{color:var(--txt,#e6edf3);border-color:var(--accent,#35a8ff)}',
      'body>#wtDrawer{position:fixed;top:0;right:0;bottom:0;width:min(440px,92vw);background:var(--panel,#0b1120);border-left:1px solid var(--line,#243044);box-shadow:-14px 0 40px rgba(0,0,0,.45);transform:translateX(103%);transition:transform .22s ease;display:flex;flex-direction:column}',
      'body>#wtDrawer.on{transform:translateX(0)}',
      '#wtDrawerBody{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px 16px;scrollbar-width:thin}',
      '/* opt-in wide drawer for full embedded pages (opts.cls = wt-drawer-wide) */',
      '#wtDrawer.wt-drawer-wide{width:min(94vw,1080px)}',
      '#wtDrawer.wt-drawer-wide #wtDrawerBody{display:flex;flex-direction:column;padding:10px 12px}',
      '#wtDrawer.wt-drawer-wide #wtDrawerBody iframe{flex:1;width:100%;min-height:0;border:0;background:#fff;border-radius:8px}',
      '#wtModalBox.wt-modal-wide{width:min(94vw,1080px);max-width:min(94vw,1080px)}',
      'body>#wtToasts{position:fixed;top:84px;right:14px;display:flex;flex-direction:column;gap:8px;max-width:min(340px,90vw);pointer-events:none}',
      '.wt-toast{pointer-events:auto;display:flex;align-items:flex-start;gap:8px;background:var(--panel,#0b1120);border:1px solid var(--line,#243044);border-left:3px solid var(--accent,#35a8ff);border-radius:8px;padding:9px 12px;font-size:12.5px;box-shadow:0 10px 28px rgba(0,0,0,.4)}',
      '.wt-toast.ok{border-left-color:var(--ok,#3ff5a7)}',
      '.wt-toast.bad{border-left-color:var(--bad,#ff5f6d)}',
      '.wt-toast .wt-toast-x{margin-left:auto;border:0;background:transparent;color:var(--dim,#9fb0c4);cursor:pointer;font-size:14px;line-height:1;padding:0 2px;font-family:inherit}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function lockScroll(on) {
    lockCount = Math.max(0, lockCount + (on ? 1 : -1));
    document.body.style.overflow = lockCount > 0 ? 'hidden' : '';
  }

  function ensureLayers() {
    css();
    if (document.getElementById('wtModal')) return;
    var bd = document.createElement('div');
    bd.id = 'wtBackdrop';
    document.body.appendChild(bd);
    bd.addEventListener('click', function () { closeTop(); });

    var modal = document.createElement('div');
    modal.id = 'wtModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.zIndex = Z.modal;
    modal.innerHTML =
      '<div id="wtModalBox">' +
        '<div class="wt-dialog-head"><h3 id="wtModalTitle"></h3>' +
        '<button class="wt-dialog-x" id="wtModalX" type="button" aria-label="Close">&times;</button></div>' +
        '<div class="wt-dialog-body" id="wtModalBody"></div>' +
      '</div>';
    document.body.appendChild(modal);
    modal.querySelector('#wtModalX').addEventListener('click', closeTop);

    var drawer = document.createElement('div');
    drawer.id = 'wtDrawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.style.zIndex = Z.drawer;
    drawer.innerHTML =
      '<div class="wt-dialog-head"><h3 id="wtDrawerTitle"></h3>' +
      '<button class="wt-dialog-x" id="wtDrawerX" type="button" aria-label="Close">&times;</button></div>' +
      '<div id="wtDrawerBody" class="wt-scroll"></div>';
    document.body.appendChild(drawer);
    drawer.querySelector('#wtDrawerX').addEventListener('click', closeTop);

    var toasts = document.createElement('div');
    toasts.id = 'wtToasts';
    toasts.setAttribute('aria-live', 'polite');
    toasts.style.zIndex = Z.toast;
    document.body.appendChild(toasts);
  }

  function focusables(box) {
    return Array.prototype.filter.call(
      box.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])'),
      function (el) { return !el.disabled && el.offsetParent !== null; });
  }

  function syncBackdrop() {
    var bd = document.getElementById('wtBackdrop');
    if (!bd) return;
    if (!layers.length) { bd.className = ''; return; }
    var kind = layers[layers.length - 1].kind;
    bd.className = 'on z-' + kind;
    bd.style.zIndex = kind === 'drawer' ? Z.drawerBd : Z.modalBd;
  }

  function pushLayer(kind, el) {
    var opener = document.activeElement;
    var prevZ = el.style.zIndex;
    layers.push({ kind: kind, el: el, opener: opener && opener !== document.body ? opener : null, prevZ: prevZ });
    /* A page-owned layer keeps its own stylesheet z-index, which can sit UNDER
       the shared backdrop (measured on /sara: palette 10001 vs backdrop
       20110). Promote it above the backdrop while it is open, restore on close -
       the same repair the shell does for #pal. */
    if (kind === 'custom') el.style.zIndex = Z.modal;
    lockScroll(true);
    syncBackdrop();
    var box = kind === 'modal' ? document.getElementById('wtModalBox') : el;
    var f = focusables(box);
    if (f.length) { try { f[0].focus(); } catch (e) { /* still laying out */ } }
  }

  function closeTop() {
    var top = layers.pop();
    if (!top) return false;
    top.el.classList.remove('on');
    if (top.kind === 'custom') top.el.style.zIndex = top.prevZ;
    lockScroll(false);
    syncBackdrop();
    if (top.opener && top.opener.focus) { try { top.opener.focus(); } catch (e) { /* opener gone */ } }
    return true;
  }

  /* Escape closes only the top layer; capture phase so a page handler never
     closes a second thing at the same time. */
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape' || !layers.length) return;
    ev.stopPropagation();
    closeTop();
  }, true);

  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Tab' || !layers.length) return;
    var top = layers[layers.length - 1];
    var box = top.kind === 'modal' ? document.getElementById('wtModalBox') : top.el;
    var f = focusables(box);
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); try { last.focus(); } catch (e) {} }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); try { first.focus(); } catch (e) {} }
  }, true);

  /* opts is optional: {cls:'wt-modal-wide'} / {cls:'wt-drawer-wide'} for
     embedded full pages. Same contract as the /assistant shell. */
  function openModal(title, html, opts) {
    ensureLayers();
    document.getElementById('wtModalTitle').textContent = title || '';
    document.getElementById('wtModalBody').innerHTML = html || '';
    document.getElementById('wtModalBox').className = (opts && opts.cls) || '';
    var m = document.getElementById('wtModal');
    m.classList.add('on');
    pushLayer('modal', m);
  }

  function openDrawer(title, html, opts) {
    ensureLayers();
    document.getElementById('wtDrawerTitle').textContent = title || '';
    document.getElementById('wtDrawerBody').innerHTML = html || '';
    var d = document.getElementById('wtDrawer');
    d.className = 'on' + (opts && opts.cls ? ' ' + opts.cls : '');
    pushLayer('drawer', d);
  }

  function toast(text, kind) {
    ensureLayers();
    var box = document.getElementById('wtToasts');
    var t = document.createElement('div');
    t.className = 'wt-toast' + (kind ? ' ' + kind : '');
    var span = document.createElement('span');
    span.textContent = String(text == null ? '' : text);
    var x = document.createElement('button');
    x.className = 'wt-toast-x';
    x.type = 'button';
    x.setAttribute('aria-label', 'Dismiss');
    x.innerHTML = '&times;';
    var gone = false;
    function dismiss() {
      if (gone) return;
      gone = true;
      if (t.parentNode) t.parentNode.removeChild(t);
    }
    x.addEventListener('click', dismiss);
    t.appendChild(span);
    t.appendChild(x);
    box.appendChild(t);
    setTimeout(dismiss, 3500);
  }

  /* A page-owned element joins the same stack. It must toggle with class
     "on": closeTop removes that class, exactly like the shell's own layers. */
  function layer(el, kind) {
    if (!el) return false;
    ensureLayers();
    for (var i = 0; i < layers.length; i++) if (layers[i].el === el) return true;
    el.classList.add('on');
    pushLayer(kind || 'custom', el);
    return true;
  }

  function closeLayer(el) {
    if (!el || !layers.length) return false;
    if (layers[layers.length - 1].el !== el) return false;
    return closeTop();
  }

  window.wtUI = {
    openModal: openModal,
    openDrawer: openDrawer,
    toast: toast,
    closeTop: closeTop,
    closeAll: function () { while (layers.length) closeTop(); },
    layer: layer,
    closeLayer: closeLayer
  };
}());
