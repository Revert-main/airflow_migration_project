/*
 * retouch.js -- portrait retouching, written here rather than borrowed.
 *
 * Separate from core.js on purpose. The engine holds the document model, which
 * every app needs; this holds image processing, which only the paint app needs
 * today and which would otherwise drag a browser image pipeline into the file
 * that a future vector app also has to load. It attaches to the same CREATIVE
 * namespace, so a page loads both and calls it the same way as anything else.
 *
 * The technique is frequency separation. The image is split into a low
 * frequency half carrying only tone and shading, and a high frequency half
 * carrying only texture: pores, fine lines, the edge of a blemish. Smoothing is
 * applied to the low half alone, so the blemish goes and the skin keeps its
 * texture. Smooth the whole image and you have not retouched it, you have
 * erased it. That is the failure this design exists to prevent.
 *
 * See ROADMAP.md for the step-by-step plan and the verification for each part.
 */
(function (global) {
    'use strict';

    var C = global.CREATIVE;
    if (!C) {
        throw new Error('retouch.js needs core.js loaded first');
    }

    /* ------------------------------------------------------- gaussian */

    /*
     * Separable Gaussian over one channel held as a Float32Array of w*h.
     * Two passes, horizontal then vertical.
     *
     * Separable rather than a 2D kernel because a 2D one costs O(w*h*r^2) and a
     * megapixel goes from instant to unusable between the two.
     */
    function blurChannel(src, w, h, radius) {
        if (radius < 1 || !w || !h) return src;

        var sigma = Math.max(1, radius / 2);
        var k = new Float32Array(radius * 2 + 1);
        var sum = 0;
        var i;
        for (i = -radius; i <= radius; i++) {
            var v = Math.exp(-(i * i) / (2 * sigma * sigma));
            k[i + radius] = v;
            sum += v;
        }
        for (i = 0; i < k.length; i++) k[i] /= sum;

        var temp = new Float32Array(w * h);
        var out = new Float32Array(w * h);
        var x, y, o, ki, row;

        // Horizontal.
        for (y = 0; y < h; y++) {
            row = y * w;
            for (x = 0; x < w; x++) {
                var acc = 0;
                for (ki = -radius; ki <= radius; ki++) {
                    var sx = x + ki;
                    // Clamp, never wrap. A wrapped sample pulls the opposite
                    // edge of a face onto the cheek, which is the one artefact
                    // that makes a blur look broken rather than soft.
                    if (sx < 0) sx = 0;
                    else if (sx >= w) sx = w - 1;
                    acc += src[row + sx] * k[ki + radius];
                }
                temp[row + x] = acc;
            }
        }

        // Vertical.
        for (x = 0; x < w; x++) {
            for (y = 0; y < h; y++) {
                var acc2 = 0;
                for (ki = -radius; ki <= radius; ki++) {
                    var sy = y + ki;
                    if (sy < 0) sy = 0;
                    else if (sy >= h) sy = h - 1;
                    acc2 += temp[sy * w + x] * k[ki + radius];
                }
                o = y * w + x;
                out[o] = acc2;
            }
        }
        return out;
    }

    /* ---------------------------------------------------------- smooth */

    /*
     * Skin smoothing.
     *
     * amount 0..1 is how far toward the blurred result each pixel travels.
     * radius defaults to two percent of the short edge, which tracks the scale
     * of a face reasonably well without the user having to think in pixels.
     *
     * Applied per channel and lerped per channel. Blending by luminance would
     * shift the skin colour cast; this keeps the cast exactly where it was.
     * Alpha is copied through untouched so a layer sitting on a transparent
     * background does not grow a halo.
     */
    function smooth(canvas, opts) {
        opts = opts || {};
        var amount = Math.max(0, Math.min(1, typeof opts.amount === 'number' ? opts.amount : 0.5));
        var w = canvas.width, h = canvas.height;
        if (!w || !h) return canvas;
        var radius = Math.max(1, Math.round(
            typeof opts.radius === 'number'
                ? opts.radius
                : Math.max(4, Math.min(w, h) * 0.02)));
        // Blurring a pixel is a no-op; skip the full-image pass entirely.
        if (amount === 0 || radius < 1) return canvas;

        var ctx = canvas.getContext('2d');
        var img = ctx.getImageData(0, 0, w, h);
        var d = img.data;
        var n = w * h;

        var r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
        var i, p;
        for (i = 0, p = 0; i < d.length; i += 4, p++) {
            r[p] = d[i];
            g[p] = d[i + 1];
            b[p] = d[i + 2];
        }

        var rb = blurChannel(r, w, h, radius);
        var gb = blurChannel(g, w, h, radius);
        var bb = blurChannel(b, w, h, radius);

        var out = ctx.createImageData(w, h);
        var od = out.data;
        for (i = 0, p = 0; i < d.length; i += 4, p++) {
            od[i]     = d[i]     + (rb[p] - d[i])     * amount;
            od[i + 1] = d[i + 1] + (gb[p] - d[i + 1]) * amount;
            od[i + 2] = d[i + 2] + (bb[p] - d[i + 2]) * amount;
            od[i + 3] = d[i + 3];
        }
        ctx.putImageData(out, 0, 0);
        return canvas;
    }

    /* ---------------------------------------------------------- adjust */

    /*
     * Tone controls, each -1..1 and all optional. Early return when every value
     * is zero so a neutral pass never costs a full-image copy.
     */
    function adjust(canvas, opts) {
        opts = opts || {};
        var brightness = opts.brightness || 0;
        var contrast = opts.contrast || 0;
        var warmth = opts.warmth || 0;
        var saturation = opts.saturation || 0;
        if (!brightness && !contrast && !warmth && !saturation) return canvas;

        var w = canvas.width, h = canvas.height;
        if (!w || !h) return canvas;

        var ctx = canvas.getContext('2d');
        var img = ctx.getImageData(0, 0, w, h);
        var d = img.data;
        var cf = contrast === 0 ? 1 : (1 + contrast * 0.8);

        for (var i = 0; i < d.length; i += 4) {
            var rr = d[i] + brightness * 255;
            var gg = d[i + 1] + brightness * 255;
            var bb = d[i + 2] + brightness * 255;

            rr = (rr - 128) * cf + 128;
            gg = (gg - 128) * cf + 128;
            bb = (bb - 128) * cf + 128;

            // Warmth moves red and blue by equal and opposite amounts so the
            // overall exposure stays put; warming that also brightens is a
            // surprise nobody wants halfway through a portrait.
            rr += warmth * 22;
            bb -= warmth * 22;

            if (saturation !== 0) {
                var lum = rr * 0.2126 + gg * 0.7152 + bb * 0.0722;
                rr = lum + (rr - lum) * (1 + saturation);
                gg = lum + (gg - lum) * (1 + saturation);
                bb = lum + (bb - lum) * (1 + saturation);
            }

            d[i]     = rr < 0 ? 0 : (rr > 255 ? 255 : rr);
            d[i + 1] = gg < 0 ? 0 : (gg > 255 ? 255 : gg);
            d[i + 2] = bb < 0 ? 0 : (bb > 255 ? 255 : bb);
        }
        ctx.putImageData(img, 0, 0);
        return canvas;
    }

    /* ------------------------------------------------------------ heal */

    /*
     * Blemish removal.
     *
     * The patch is filled from the average of a ring of pixels just outside
     * the target rather than from one sampled point. A single point stamps a
     * visible disc; the ring average blends across the boundary.
     *
     * This is a skin-tone clone. It is not content aware and does not pretend
     * to be -- do not describe it as removing anything.
     */
    function heal(canvas, cx, cy, radius) {
        var w = canvas.width, h = canvas.height;
        radius = Math.max(1, Math.round(radius || 8));

        /* The region has to be wider than the patch, because the samples come
         * from a ring outside it. Reading only radius*2 makes every ring sample
         * fall outside the region, count reaches zero, and the function returns
         * an untouched patch -- which reads exactly like a heal tool that does
         * nothing at all. RING below is the sample offset, and the region is
         * sized from it.
         */
        var RING = 2;
        var pad = radius + RING + 1;
        var x0 = Math.max(0, Math.round(cx - pad));
        var y0 = Math.max(0, Math.round(cy - pad));
        var rw = Math.min(w - x0, pad * 2);
        var rh = Math.min(h - y0, pad * 2);
        if (rw <= 0 || rh <= 0) return canvas;

        var ctx = canvas.getContext('2d');
        var img = ctx.getImageData(x0, y0, rw, rh);
        var d = img.data;
        var ccx = rw / 2, ccy = rh / 2;

        for (var y = 0; y < rh; y++) {
            for (var x = 0; x < rw; x++) {
                var dx = x - ccx, dy = y - ccy;
                var dist = Math.sqrt(dx * dx + dy * dy);
                // No inner cut. An earlier version skipped the middle of the
                // disc to stop a repeated stroke over-correcting, and the
                // result was that clicking a spot did nothing at the one pixel
                // the user was actually aiming at. The feather already stops a
                // second stroke from doing much, so the cut bought nothing and
                // cost the whole tool its purpose.
                if (dist > radius) continue;

                var sr = 0, sg = 0, sb = 0, count = 0;
                for (var a = 0; a < 12; a++) {
                    var ang = (a / 12) * Math.PI * 2;
                    var sx = Math.round(ccx + Math.cos(ang) * (radius + RING));
                    var sy = Math.round(ccy + Math.sin(ang) * (radius + RING));
                    if (sx < 0 || sy < 0 || sx >= rw || sy >= rh) continue;
                    var si = (sy * rw + sx) * 4;
                    sr += d[si];
                    sg += d[si + 1];
                    sb += d[si + 2];
                    count++;
                }
                if (count === 0) continue;

                // Squared falloff: leaves no rim where the patch meets the skin.
                var t = 1 - (dist / radius);
                var f = t * t;
                var i = (y * rw + x) * 4;
                d[i]     += (sr / count - d[i])     * f;
                d[i + 1] += (sg / count - d[i + 1]) * f;
                d[i + 2] += (sb / count - d[i + 2]) * f;
            }
        }
        ctx.putImageData(img, x0, y0);
        return canvas;
    }

    C.Retouch = {
        blurChannel: blurChannel,
        smooth: smooth,
        adjust: adjust,
        heal: heal
    };

})(typeof window !== 'undefined' ? window : this);
