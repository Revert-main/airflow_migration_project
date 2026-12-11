/* Dark pin for the report pages (was: a full dark/light theme toggle).
 *
 * History: this file used to read wt-theme from localStorage, flip the
 * attribute, and inject a toggle button into the shared crumb bar. All of that
 * was removed 2026-12-11 when the owner asked for the theme system to go
 * ("เอาธีมออก") -- one flat look, no choice to make.
 *
 * What remains is the one thing that must not go: pinning data-theme="dark"
 * on <html> before first paint. pages/style.css carries a light palette behind
 * `:root:not([data-theme])` inside a prefers-color-scheme:light media query
 * (style.css:65), so without this attribute a light-preference browser paints
 * these report pages white while the rest of the portal stays dark -- that is
 * the exact mismatch this file was rewritten to prevent, and it is why the
 * script stays synchronous in <head>.
 *
 * If style.css ever drops its light block, this file can go with it. */
(function () {
    document.documentElement.setAttribute('data-theme', 'dark');
})();
