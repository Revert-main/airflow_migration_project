/* whatisthis launcher.
 *
 * Replaces the floating assistant orb that used to be injected into every page. It is
 * deliberately a launcher and not a second chat widget: the assistant has its own page
 * (/assistant) with the index, the layers and the citation viewer, and a half-hidden
 * copy of it in the corner of forty pages would be the same clutter the old one caused
 * — just with a new colour.
 *
 * One button, bottom-right, out of the way, and it never covers the side rail. */

(function () {
    'use strict';
    if (window.__wtLauncher) return;
    window.__wtLauncher = true;

    if (document.querySelector('meta[name="Bot-Photal"]') &&
        document.querySelector('meta[name="Bot-Photal"]').getAttribute('content') === 'off') return;

    function mount() {
        if (document.getElementById('wt-launch')) return;

        var style = document.createElement('style');
        style.textContent =
            '#wt-launch{position:fixed;right:18px;bottom:18px;z-index:2147483000;' +
            'display:flex;align-items:center;gap:9px;padding:11px 16px;border-radius:999px;' +
            'background:linear-gradient(135deg,#12303a,#1a2340);border:1px solid #2f5d63;' +
            'color:#7fe3d6;font:600 12px/1 "Segoe UI",system-ui,sans-serif;letter-spacing:.14em;' +
            'text-transform:uppercase;text-decoration:none;cursor:pointer;' +
            'box-shadow:0 10px 30px rgba(0,0,0,.45);transition:transform .15s,border-color .15s}' +
            '#wt-launch:hover{transform:translateY(-2px);border-color:#4fd6c8;color:#fff}' +
            '#wt-launch i{width:7px;height:7px;border-radius:50%;background:#4fd6c8;' +
            'box-shadow:0 0 0 3px rgba(79,214,200,.16);display:block}';
        document.head.appendChild(style);

        var a = document.createElement('a');
        a.id = 'wt-launch';
        a.href = '/assistant';
        a.title = 'whatisthis — ถามเกี่ยวกับเครื่องนี้';
        a.innerHTML = '<i></i>whatisthis';
        document.body.appendChild(a);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
})();

// time: real 2026-12-16T04:04:03.251Z  |  warped 2026-12-16T04:04:22.088Z (+00:00:10.621)  |  5.0x  |  saved 10.621s  |  real 00:00:05.311  |  modelled 00:00:15.933  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
