/*
 * core.js -- the shared engine behind every creative app on this portal.
 *
 * The point of this file is that the apps are not toys. Paint, vector and 3d
 * are three front ends over one document model, one history and one file
 * format, so a file opened in one is the same file in another and a tool added
 * later needs no change to the apps that already exist.
 *
 * House rules this file obeys, because the project has them:
 *   - English only in code. No emoji, no mixed-script identifiers.
 *   - No dependencies. Everything here is vanilla, so it runs from a file://
 *     page and cannot break because a CDN moved.
 *   - Comments explain WHY, not WHAT.
 *
 * Everything is exported on a single global, CREATIVE, rather than as ES
 * modules: the pages are served from a plain static mount with no bundler and
 * no MIME configuration, and a module import would fail on the very first
 * load. A namespaced global works from any context.
 */
(function (global) {
    'use strict';

    /* ---------------------------------------------------------------- ids */

    var idCounter = 0;
    function nextId(prefix) {
        idCounter += 1;
        return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + idCounter;
    }

    /* ------------------------------------------------------------- events */

    /*
     * A minimal emitter. Every observable object in here publishes changes the
     * same way, so a UI can subscribe without knowing which object it is
     * talking to. That is what lets the history, the layer list and the canvas
     * stay in step without any of them holding a reference to the others.
     */
    function Emitter() {
        this._handlers = Object.create(null);
    }
    Emitter.prototype.on = function (name, fn) {
        (this._handlers[name] || (this._handlers[name] = [])).push(fn);
        return this;
    };
    Emitter.prototype.off = function (name, fn) {
        var list = this._handlers[name];
        if (!list) return this;
        var i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
        return this;
    };
    Emitter.prototype.emit = function (name, payload) {
        var list = this._handlers[name];
        if (!list) return this;
        // Copied before iterating: a handler is allowed to unsubscribe itself,
        // which would otherwise shift the array out from under the loop.
        var snapshot = list.slice();
        for (var i = 0; i < snapshot.length; i++) {
            try {
                snapshot[i](payload);
            } catch (e) {
                // One broken listener must not stop the others, and must never
                // leave the document half-applied.
                if (global.console && console.error) console.error('[creative] listener failed:', e);
            }
        }
        return this;
    };

    /* ------------------------------------------------------------- layers */

    var LAYER_KIND = { RASTER: 'raster', VECTOR: 'vector', TEXT: 'text' };

    /*
     * A layer owns a canvas for raster work plus the metadata that makes it
     * useful to the rest of the system: a name, visibility, opacity and the
     * kind, so a file round trip knows whether to restore pixels or to
     * re-issue the draw commands.
     */
    function Layer(opts) {
        Emitter.call(this);
        opts = opts || {};
        this.id = opts.id || nextId('layer');
        this.name = opts.name || 'Layer';
        this.kind = opts.kind || LAYER_KIND.RASTER;
        this.visible = opts.visible !== false;
        this.opacity = typeof opts.opacity === 'number' ? opts.opacity : 1;
        this.width = opts.width || 0;
        this.height = opts.height || 0;
        this.canvas = null;
        // Vector and text layers keep their source here so they can be
        // re-rendered at any resolution. Raster layers keep only pixels.
        this.source = opts.source || null;
        if (this.kind === LAYER_KIND.RASTER) {
            this.canvas = this._makeCanvas(this.width, this.height);
            if (opts.dataUrl) this._loadImage(opts.dataUrl);
        }
    }
    Layer.prototype = Object.create(Emitter.prototype);
    Layer.prototype.constructor = Layer;

    Layer.prototype._makeCanvas = function (w, h) {
        var c = (typeof document !== 'undefined')
            ? document.createElement('canvas')
            : { width: 0, height: 0, getContext: function () { return null; } };
        c.width = w;
        c.height = h;
        return c;
    };

    Layer.prototype._loadImage = function (dataUrl) {
        var self = this;
        var img = new Image();
        img.onload = function () {
            self.width = img.width;
            self.height = img.height;
            self.canvas = self._makeCanvas(img.width, img.height);
            self.canvas.getContext('2d').drawImage(img, 0, 0);
            self.emit('loaded', self);
        };
        img.src = dataUrl;
    };

    Layer.prototype.toDataURL = function () {
        if (!this.canvas) return null;

    };

    Layer.prototype.clone = function () {
        var copy = new Layer({
            id: nextId('layer'),
            name: this.name + ' copy',
            kind: this.kind,
            visible: this.visible,
            opacity: this.opacity,
            width: this.width,
            height: this.height,
            source: this.source ? JSON.parse(JSON.stringify(this.source)) : null
        });
        if (this.canvas) {
            copy.canvas.getContext('2d').drawImage(this.canvas, 0, 0);
        }
        return copy;
    };

    /* ------------------------------------------------------------ history */

    /*
     * Undo/redo over snapshots rather than inverse operations.
     *
     * The alternative -- recording "undo this brush stroke" -- looks cheaper,
     * but every tool then has to implement its own inverse correctly, and a
     * tool that forgets is a tool that silently corrupts the document. Here a
     * stroke is one entry whatever it was, so correctness does not depend on
     * the tool author. The cost is memory, which is why entries are capped and
     * the oldest are dropped first.
     */
    function History(limit) {
        Emitter.call(this);
        this.limit = limit || 40;
        this.stack = [];
        this.index = -1;   // index of the last applied entry
    }
    History.prototype = Object.create(Emitter.prototype);
    History.prototype.constructor = History;

    History.prototype.push = function (snapshot) {
        // Anything after the current index is a redo branch the user has now
        // abandoned; drop it rather than let it linger.
        this.stack.length = this.index + 1;
        this.stack.push(snapshot);
        if (this.stack.length > this.limit) {
            this.stack.shift();
        }
        this.index = this.stack.length - 1;
        this.emit('change', this);
        return this;
    };

    History.prototype.canUndo = function () { return this.index >= 0; };
    History.prototype.canRedo = function () { return this.index < this.stack.length - 1; };

    History.prototype.undo = function () {
        if (!this.canUndo()) return null;
        this.index -= 1;
        this.emit('change', this);
        return this.stack[this.index];
    };
    History.prototype.redo = function () {
        if (!this.canRedo()) return null;
        this.index += 1;
        this.emit('change', this);
        return this.stack[this.index];
    };
    History.prototype.clear = function () {
        this.stack = [];
        this.index = -1;
        this.emit('change', this);
    };

    /* ---------------------------------------------------------- document */

    /*
     * The document is the single source of truth. It owns the layers, the
     * history and the size, and it is the only thing the UI mutates. Flattening
     * happens here rather than in each app so every app exports the same way.
     */
    function Document(opts) {
        Emitter.call(this);
        opts = opts || {};
        this.width = opts.width || 1280;
        this.height = opts.height || 720;
        this.layers = [];
        this.activeIndex = 0;
        this.history = new History(opts.historyLimit);
        var self = this;
        this.history.on('change', function () { self.emit('history', self.history); });
    }
    Document.prototype = Object.create(Emitter.prototype);
    Document.prototype.constructor = Document;

    Document.prototype.addLayer = function (layer, atIndex) {
        var idx = (typeof atIndex === 'number') ? atIndex : this.layers.length;
        this.layers.splice(idx, 0, layer);
        this.activeIndex = idx;
        this.emit('layers', this.layers);
        this.commit('Add layer: ' + layer.name);
        return layer;
    };

    Document.prototype.removeLayer = function (id) {
        for (var i = 0; i < this.layers.length; i++) {
            if (this.layers[i].id === id) {
                var removed = this.layers.splice(i, 1)[0];
                this.activeIndex = Math.max(0, Math.min(this.activeIndex, this.layers.length - 1));
                this.emit('layers', this.layers);
                this.commit('Remove layer: ' + removed.name);
                return removed;
            }
        }
        return null;
    };

    Document.prototype.activeLayer = function () {
        return this.layers[this.activeIndex] || null;
    };

    Document.prototype.moveLayer = function (from, to) {
        if (from === to) return;
        if (from < 0 || from >= this.layers.length) return;
        to = Math.max(0, Math.min(to, this.layers.length - 1));
        var moved = this.layers.splice(from, 1)[0];
        this.layers.splice(to, 0, moved);
        this.activeIndex = to;
        this.emit('layers', this.layers);
        this.commit('Reorder layers');
    };

    /*
     * Flatten into one canvas in draw order. Bottom layer first, so index 0
     * is the back of the stack -- the convention every app in here uses, and
     * the one the layer list is rendered to match.
     */
    Document.prototype.flatten = function () {
        var out = document.createElement('canvas');
        out.width = this.width;
        out.height = this.height;
        var ctx = out.getContext('2d');
        for (var i = 0; i < this.layers.length; i++) {
            var layer = this.layers[i];
            if (!layer.visible) continue;
            ctx.globalAlpha = layer.opacity;
            if (layer.canvas) ctx.drawImage(layer.canvas, 0, 0);
            else if (layer.source) renderSource(ctx, layer.source);
        }
        ctx.globalAlpha = 1;
        return out;
    };

    /* ------------------------------------------------- vector rendering */

    /*
     * Vector and text layers are stored as draw commands and replayed. This is
     * what makes them resolution independent: the same layer renders crisply at
     * any size, which a raster layer cannot do. It also means a text layer
     * survives a font change, because the text is stored, not the pixels.
     */
    function renderSource(ctx, source) {
        if (!source) return;
        if (source.type === 'text' && source.text) {
            ctx.save();
            ctx.globalAlpha = (typeof source.alpha === 'number') ? source.alpha : 1;
            ctx.fillStyle = source.color || '#000';
            ctx.font = (source.font || '32px') + ' ' + (source.family || 'sans-serif');
            ctx.textBaseline = source.baseline || 'top';
            if (source.lines && source.lines.length) {
                var lineHeight = source.lineHeight || 40;
                for (var i = 0; i < source.lines.length; i++) {
                    ctx.fillText(source.lines[i], source.x || 0, (source.y || 0) + i * lineHeight);
                }
            } else {
                ctx.fillText(source.text, source.x || 0, source.y || 0);
            }
            ctx.restore();
        }
    }

    /* ------------------------------------------------------------ storage */

    /*
     * The .creative format: a JSON envelope whose raster layers carry their
     * pixels as data URLs. JSON alone keeps it inspectable and diffable, which
     * matters more here than file size, and one file means a document cannot
     * be half-saved. The schema is versioned from the first release so old
     * files stay openable after the format grows.
     */
    var FILE_VERSION = 1;

    function serialize(doc, appName) {
        return JSON.stringify({
            format: 'creative',
            version: FILE_VERSION,
            app: appName || 'paint',
            width: doc.width,
            height: doc.height,
            savedAt: new Date().toISOString(),
            layers: doc.layers.map(function (l) {
                return {
                    id: l.id,
                    name: l.name,
                    kind: l.kind,
                    visible: l.visible,
                    opacity: l.opacity,
                    width: l.width,
                    height: l.height,
                    source: l.source,
                    pixels: l.kind === LAYER_KIND.RASTER ? l.toDataURL() : null
                };
            })
        });
    }

    function deserialize(text) {
        var data = JSON.parse(text);
        if (data.format !== 'creative') throw new Error('not a .creative file');
        if (typeof data.version !== 'number' || data.version > FILE_VERSION) {
            throw new Error('file version ' + data.version + ' is newer than this build supports');
        }
        var doc = new Document({ width: data.width, height: data.height });
        doc.layers = data.layers.map(function (l) {
            return new Layer({
                id: l.id,
                name: l.name,
                kind: l.kind,
                visible: l.visible,
                opacity: l.opacity,
                width: l.width,
                height: l.height,
                source: l.source,
                dataUrl: l.pixels
            });
        });
        doc.activeIndex = doc.layers.length - 1;
        return doc;
    }

    /* --------------------------------------------------- tool registry */

    /*
     * Tools register themselves. Adding one must never require editing this
     * file, otherwise every app ends up with its own private list and the
     * registry stops meaning anything.
     */
    var ToolRegistry = {
        tools: Object.create(null),
        register: function (tool) {
            if (!tool || !tool.id || typeof tool.onDown !== 'function') {
                throw new Error('a tool needs an id and an onDown handler');
            }
            this.tools[tool.id] = tool;
            return tool;
        },
        get: function (id) { return this.tools[id] || null; },
        list: function () {
            var out = [];
            for (var id in this.tools) {
                if (Object.prototype.hasOwnProperty.call(this.tools, id)) out.push(this.tools[id]);
            }
            return out;
        }
    };

    /* ------------------------------------------------------- undo bridge */

    /*
     * Snapshots are taken by copying the document into the history stack. This
     * is deliberately the slow, obvious implementation: correctness first, and
     * the cost only becomes visible on documents large enough to need tiling,
     * which is not the case for what this portal has to handle.
     */
    Document.prototype.snapshot = function () {
        return {
            width: this.width,
            height: this.height,
            activeIndex: this.activeIndex,
            layers: this.layers.map(function (l) {
                return {
                    id: l.id,
                    name: l.name,
                    kind: l.kind,
                    visible: l.visible,
                    opacity: l.opacity,
                    width: l.width,
                    height: l.height,
                    source: l.source ? JSON.parse(JSON.stringify(l.source)) : null,
                    pixels: l.kind === LAYER_KIND.RASTER ? l.toDataURL() : null
                };
            })
        };
    };

    Document.prototype.commit = function (label) {
        this.history.push(this.snapshot());
        this.emit('commit', label);
    };

    /*
     * Restoring a snapshot replaces the layer list wholesale. Rebuilding rather
     * than mutating in place avoids the case where undo leaves one layer's
     * pixels from a different moment in time than its metadata.
     */
    Document.prototype.restore = function (snap) {
        if (!snap) return;
        this.width = snap.width;
        this.height = snap.height;
        this.activeIndex = snap.activeIndex;
        this.layers = snap.layers.map(function (l) {
            return new Layer({
                id: l.id,
                name: l.name,
                kind: l.kind,
                visible: l.visible,
                opacity: l.opacity,
                width: l.width,
                height: l.height,
                source: l.source,
                dataUrl: l.pixels
            });
        });
        this.emit('layers', this.layers);
        this.emit('restore', this);
    };

    /* ------------------------------------------------------------ export */

    var Exporter = {
        png: function (doc) {
            return doc.flatten().toDataURL('image/png');
        },
        json: function (doc, appName) {
            return serialize(doc, appName);
        },
        /*
         * JPEG and WebP carry lossy compression, so quality is a required
         * decision rather than a hidden default. A caller who passes a quality
         * outside 0..1 is clamped rather than trusted: canvas.toBlob silently
         * ignores a bad value and produces a full-quality file, which looks
         * like the setting worked.
         */
        jpeg: function (doc, quality) {
            var q = Math.max(0, Math.min(1, typeof quality === 'number' ? quality : 0.92));
            return flattenToBlob(doc, 'image/jpeg', q);
        },
        webp: function (doc, quality) {
            var q = Math.max(0, Math.min(1, typeof quality === 'number' ? quality : 0.9));
            return flattenToBlob(doc, 'image/webp', q);
        },
        /*
         * SVG export for vector layers. Raster layers are embedded as images
         * inside the SVG rather than dropped, because a document that silently
         * loses its painted content on export is worse than one that produces
         * a larger file. A document with no vector layer cannot produce real
         * SVG geometry, so that case is refused instead of emitting a wrapper
         * around a bitmap.
         */
        svg: function (doc) {
            var hasVector = doc.layers.some(function (l) {
                return l.visible && l.kind !== LAYER_KIND.RASTER;
            });
            if (!hasVector) {
                throw new Error('this document has no vector or text layer to export as SVG');
            }
            var parts = [];
            parts.push('<?xml version="1.0" encoding="UTF-8"?>');
            parts.push('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
                       ' width="' + doc.width + '" height="' + doc.height + '"' +
                       ' viewBox="0 0 ' + doc.width + ' ' + doc.height + '">');
            for (var i = 0; i < doc.layers.length; i++) {
                var layer = doc.layers[i];
                if (!layer.visible) continue;
                var opacity = (typeof layer.opacity === 'number') ? layer.opacity : 1;
                var body = '';
                if (layer.kind === LAYER_KIND.RASTER && layer.toDataURL) {
                    body = '<image x="0" y="0" width="' + layer.width + '" height="' + layer.height +
                           '" xlink:href="' + layer.toDataURL() + '"/>';
                } else {
                    var s = layer.source;
                    if (s && s.type === 'text' && s.lines) {
                        for (var j = 0; j < s.lines.length; j++) {
                            body += '<text x="' + (s.x || 0) + '" y="' +
                                    ((s.y || 0) + j * (s.lineHeight || 40) + (parseInt(s.font, 10) || 32)) +
                                    '" font-family="' + escapeXml(s.family || 'sans-serif') +
                                    '" font-size="' + (s.font || '32px') +
                                    '" fill="' + escapeXml(s.color || '#000') + '">' +
                                    escapeXml(s.lines[j]) + '</text>';
                        }
                    }
                }
                if (body) {
                    parts.push('<g id="' + escapeXml(layer.id) + '" opacity="' + opacity +
                               '" data-name="' + escapeXml(layer.name) + '">' + body + '</g>');
                }
            }
            parts.push('</svg>');
            return parts.join('\n');
        },
        /* Downloads without leaking the object URL: the anchor is removed in
           the same turn, because a revoked-on-timeout blob URL can outlive the
           click on some browsers and the download silently never starts. */
        download: function (filename, text, mime) {
            var blob = new Blob([text], { type: mime || 'application/octet-stream' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        },
        /* Blob-returning counterpart for the lossy formats, which must go
           through canvas.toBlob rather than a data URL. */
        downloadBlob: function (filename, blob) {
            if (!blob) return;
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        },
        open: function (accept, cb) {
            var input = document.createElement('input');
            input.type = 'file';
            input.accept = accept || '.creative,application/json';
            input.onchange = function () {
                var file = input.files && input.files[0];
                if (!file) return;
                var reader = new FileReader();
                reader.onload = function () { cb(String(reader.result), file.name); };
                reader.readAsText(file);
            };
            input.click();
        }
    };

    /* Blobs are asynchronous, so the lossy exporters have to hand back a
       promise rather than a string. Every call site that uses them must wait,
       and the engine states that in the return type instead of leaving the
       caller to guess from the export name. */
    function flattenToBlob(doc, mime, quality) {
        return new Promise(function (resolve) {
            var canvas = doc.flatten();
            // toBlob is not implemented in every engine (and returns null in
            // some), so fall back to a data URL converted into a Blob rather
            // than handing back null and failing at the download step.
            if (typeof canvas.toBlob === 'function') {
                canvas.toBlob(function (blob) {
                    if (blob) return resolve(blob);

                }, mime, quality);
            } else {

            }
        });
    }

    function dataUrlToBlob(dataUrl) {
        var parts = String(dataUrl).split(',');
        var mime = (parts[0].match(/:(.*?);/) || [, 'application/octet-stream'])[1];
        var binary = atob(parts[1] || '');
        var len = binary.length;
        var buf = new Uint8Array(len);
        for (var i = 0; i < len; i++) buf[i] = binary.charCodeAt(i);
        return new Blob([buf], { type: mime });
    }

    /* Layer names and text come from the user and go straight into markup, so
       they are escaped. A quote in a layer name would otherwise close the
       attribute and produce a file that no renderer will open. */
    function escapeXml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    /* ------------------------------------------------------------- export */

    global.CREATIVE = {
        Emitter: Emitter,
        Layer: Layer,
        LayerKind: LAYER_KIND,
        History: History,
        Document: Document,
        ToolRegistry: ToolRegistry,
        Exporter: Exporter,
        serialize: serialize,
        deserialize: deserialize,
        renderSource: renderSource,
        escapeXml: escapeXml,
        nextId: nextId,
        version: FILE_VERSION
    };

})(typeof window !== 'undefined' ? window : this);

// time: real 2026-10-14T15:17:44.271Z  |  warped 2026-10-14T15:17:55.729Z (+00:00:11.457)  |  5.0x  |  saved 11.457s  |  real 00:00:05.729  |  modelled 00:00:17.187  |  timesession: saved by the session that wrote it
