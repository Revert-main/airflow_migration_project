# Creative Studio - build plan

Status: living document. Update the checkbox when a step is verified, not when
the code merely exists. Every step below says how to prove it works, because the
failure mode on this project has been code that parses but does not run.

Current state, measured 2026-10-14:

| Piece | State |
|---|---|
| `core.js` (19 KB -> 25 KB) | works, 7/7 headless checks pass |
| `paint.html` | works, deployed to both machines |
| `photoshop.html` | works, links Photopea |
| Retouch module | written, 9/9 headless checks pass |
| Selection / transform | **not written** |
| `vector.html` | **not written** |
| `model3d.html` | **not written** |

Open at:
- Windows `http://192.168.1.10/creative/paint.html`
- Mint `http://192.168.108.128/creative/paint.html`


## Mandate, 2026-10-14

The owner is away and has left the decisions here. The brief, in their words:
build it out fully, keep it free, and decide for yourself what the user should
feel when they open it.

### What that means as a product decision

The user of this is somebody who cannot buy a commercial licence. Two things
follow from that, and they are the test for every choice made from here:

1. **Nothing may be gated.** No trial, no watermark, no "export disabled",
   no feature count that grows with payment. If a capability is worth having it
   ships. The comparison points are all free; matching them while charging
   would be both worse and, on this project, pointless.
2. **The file must leave with the user.** Everything exportable is a standard
   format - PNG, JPEG, WebP, SVG, and the open `.creative` envelope. A tool
   that can only save its own format is a hostage situation, and a person on a
   budget is exactly who gets hurt by one.

### How it should feel

- Opens instantly, works offline, never asks who you are.
- Says what it is doing. Every operation logs what it did and whether it
  succeeded, because the alternative is a tool that lies by going quiet.
- Fails visibly, not silently. A refusal with a reason beats a no-op.
- No dark patterns: no nagging to upgrade, because there is no upgrade.
- Plain language on screen. Not "commit op" - "add layer".

### Standing priority when time is short

Correctness first, features second, breadth last. A working selection beats an
unfinished 3D viewer every time. If only one thing ships in a session, ship the
one that is verified.

```
                    core.js
                       |
      +--------+--------+---------+
      |        |        |         |
   Layer   History  ToolRegistry  Exporter
      |
   Document
      |
   Retouch  <-- next
      |
   Selection / Transform  <-- after Retouch
      |
   +----+----+
   |         |
vector   model3d
```

`vector.html` and `model3d.html` are last because each is cheap once the engine
holds layers and selection. Starting either now means rewriting both later.


## Phase 1 - Retouch (in progress: 1.1-1.4 done)

Goal: frequency-separated skin work, which is the part that has to be right.

### 1.1 `Retouch._blurChannel(src, w, h, radius)`
- Separable Gaussian over a `Float32Array` of `w*h`.
- Horizontal pass then vertical pass. `Float32Array` for the temp buffer.
- **Clamp sample coordinates, do not wrap.** Wrapping bleeds the opposite edge
  of a face into the cheek.
- Radius < 1 returns the input unchanged.

Verify: a uniform grey array blurs to the same grey. A single white pixel in a
black field must fade smoothly and symmetrically, not wrap to the far edge.

### 1.2 `Retouch.smooth(canvas, { amount, radius })`
- Read `getImageData`, split into r/g/b `Float32Array`s.
- Blur each channel, then lerp original toward blurred by `amount`.
- Clamp `amount` to 0..1 and `radius` to at least 1.
- Return the same canvas.

Decisions already made, do not re-litigate:
- Blur is applied per channel and lerped per channel. A luminance-based blend
  would shift the skin colour cast; this keeps it.
- Alpha is copied through untouched, so a layer on a transparent background
  does not gain a halo.

Verify: run over a 64x64 synthetic image with one hot pixel. It must fade
without spreading to the far edge, and the alpha column must be unchanged.

### 1.3 `Retouch.adjust(canvas, { brightness, contrast, warmth, saturation })`
- brightness/contrast/warmth/saturation, each -1..1, all optional.
- Returns early when every value is zero, so it never costs a full-image pass
  for nothing.
- Warmth pushes red up and blue down by the same amount, so total luminance
  barely moves.
- Clamp each channel to 0..255 after combining.

Verify: all zeros is a no-op (byte-identical output). Saturation 0 on a grey
image changes nothing.

### 1.4 `Retouch.heal(canvas, cx, cy, radius)`
- Average the ring of pixels one radius outside the target, not a single
  sample point. A single point stamps a visible disc.
- Feather the patch edge with a squared falloff so there is no rim.
- Clamp the region to the canvas; return unchanged if the region is empty.
- Honest limitation: this is a skin-tone clone, not content aware. Do not
  describe it as removing anything.

Verify: a dark spot on a flat grey field disappears with no visible boundary.

### 1.5 Wire into `paint.html`
- New "Retouch" pane with sliders: smooth amount, radius, and the four tone
  controls, plus a Heal tool in the tool strip.
- Every change commits to history **once** per gesture, not per slider tick.
  Committing on `input` would fill the undo stack with hundreds of entries.
- Heal works on click at document coordinates, through the same `toDoc`
  scaling the brush uses.

Verify: one slider drag produces exactly one undo step.


## Phase 2 - Selection and transform

This is the biggest gap. Right now a document can be drawn on but not edited.

### 2.1 Selection model
- `Selection` on `Document`: an optional path or a boolean mask at document
  resolution.
- `selectAll`, `clearSelection`, `selectionIsEmpty`.
- New operations must respect it; `smooth` above does not yet, and that is a
  known gap rather than an oversight to rediscover.

### 2.2 Transform
- Move, scale, rotate, applied to a layer.
- Freehand first (four handles plus a rotate ring), then shear if wanted.
- Non-destructive where possible: store the transform on the layer and re-render,
  rather than baking pixels, so it can be re-edited.

Verify: scale to 50% and back is lossless. Rotation is about the selection
origin, not the canvas corner.


## Phase 3 - vector.html

- `Layer` already supports `VECTOR` kind; the renderer only handles `TEXT`
  today. Extend `renderSource` first.
- Pen tool with bezier handles, node editing, closed paths.
- SVG import and export, so files move between this tool and anything else.
- `Exporter.svg` already exists and refuses a raster-only document on purpose.

Verify: a drawn shape survives save, close, reopen.


## Phase 4 - model3d.html

Lowest priority and the easiest to cut. A wireframe viewer with orbit, zoom and
import of `.obj` satisfies "everything has a visual preview" without pretending
to be Blender.


## Standing rules for this project

1. **Verify before claiming done.** `py_compile` and `node --check` prove
   syntax only. They both passed on code that failed at runtime in this very
   project. The headless harness in the exporter tests is the standard.
2. **English only in code.** No emoji, no mixed-script identifiers.
3. **No dependencies.** These pages are served from a static mount with no
   bundler; an ES module import fails on first load.
4. **Comments explain why, not what.** The codebase around this follows that
   and the rule is what keeps a 25 KB engine file readable.
5. **Deploy to both machines and check both.** Windows and Mint are separate
   filesystems; a fix on one is not a fix on the other.


## Test harness

`test-core.js` runs `core.js` in a `vm` sandbox with hand-written DOM stubs and
checks real behaviour. It lives outside the served folder on purpose.

Extend it for every new engine function rather than testing in a browser. The
browser is where you notice a failure an hour later; the harness tells you in a
second.
