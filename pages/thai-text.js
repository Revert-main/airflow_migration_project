'use strict';

/* Marks the elements whose own text contains Thai, so the stylesheet can stop treating
 * Thai as if it were Latin.
 *
 * Why this exists. The pages here are set in sci-fi faces with heavy tracking —
 * letter-spacing 1.5px to 2.2px and text-transform:uppercase on headings and labels —
 * and they carry thousands of Thai characters. Neither of those is a neutral choice for
 * Thai:
 *
 *   - letter-spacing moves each glyph along the line, and Thai vowel and tone marks are
 *     positioned relative to the consonant they follow. Space between them pulls the
 *     marks off their base, so "เปิด" renders as letters with commas floating above.
 *   - text-transform:uppercase does nothing at all to Thai (there is no case), while
 *     forcing the Latin words sitting in the same label to full caps — so a line reads
 *     "NO ADS · NO HIDDEN COSTS ·" beside Thai set in mixed case, for no reason.
 *
 * Measured on the home page: 79 elements with tracking above 0.4px carrying Thai, and
 * 73 with a text-transform set.
 *
 * Why a script and not a stylesheet: CSS cannot select on script. `:lang(th)` needs
 * lang attributes, and these pages do not carry them on the elements in question. Adding
 * a lang attribute to the right element in a 240 KB page, on every page, is the change
 * that would rot first.
 *
 * Only the element's OWN text is looked at. An element that merely contains a child with
 * Thai is left alone, because the child is what needs fixing and fixing the parent too
 * would flatten tracking on things that are purely Latin.
 */
(function () {
    'use strict';

    var THAI = /[\u0E00-\u0E7F]/;
    var MARK = 'has-thai';

    function mark() {
        var added = 0;
        var nodes = document.querySelectorAll('body *');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (el.classList.contains(MARK)) continue;
            /* Elements whose text comes from a pseudo-element cannot be read here, and
               an element with no element children has no stray whitespace text worth
               checking beyond its own. */
            var own = '';
            for (var j = 0; j < el.childNodes.length; j++) {
                var n = el.childNodes[j];
                if (n.nodeType === 3) own += n.nodeValue;
            }
            if (!THAI.test(own)) continue;
            el.classList.add(MARK);
            added++;
        }
        return added;
    }

    function run() {
        try {
            var n = mark();
            document.documentElement.setAttribute('data-thai-fixed', String(n));
        } catch (e) { /* a page that throws here is a page that is still readable */ }
    }

    /* Set the marker the moment this script executes, not at DOMContentLoaded:
       the red "did not run" banner in thai-text.css keys off this attribute, and
       between first paint and DOMContentLoaded it would claim the script never
       ran -- which is exactly the slow-load window (low RAM, a stalled
       /thai-text.js fetch) where a reader sees it. run() then replaces 'boot'
       with the real marked-element count. */
    try { document.documentElement.setAttribute('data-thai-fixed', 'boot'); } catch (e) {}

    /* Run now and again once, because most of these pages fill parts of the DOM after
       load — a registry, a file list, a DAG table. Marking only what was there at first
       paint leaves the dynamically added rows broken, which is exactly the part a reader
       is looking at when they notice. */
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { run(); setTimeout(run, 900); });
    } else {
        run();
        setTimeout(run, 900);
    }
})();
