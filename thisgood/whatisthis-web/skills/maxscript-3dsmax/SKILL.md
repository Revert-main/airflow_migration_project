---
name: maxscript-3dsmax
description: Write and run MAXScript for 3ds Max 2026 on this machine: scene building, materials, keyframe animation, controllers, constraints, character rigs, and rendering animation. Covers how scripts are actually executed here (maxtool over the portal), the measured gotchas of this exact Max build, and detailed animation recipes. Load this whenever the task involves 3ds Max, MAXScript, or animation.
---

# MAXScript on 3ds Max 2026 (this machine)

Target: 3ds Max 2026, version 28.0.0.4098, on the Windows host. 3ds Max 2026
highlights worth knowing (from Autodesk's own 2026 docs
https://help.autodesk.com/view/3DSMAX/2026/ENU and
https://www.autodesk.com/products/3ds-max/features):

- Default material is now **OpenPBR** (not Physical, not Standard).
- Animation updates: faster viewport playback via multithreading, improved
  CAT workflows, improved Biped rigging; Bone tool suggests starting weights
  from bone proximity; constraint playback performance fixed on large rigs.
- USD import/export round-trips with material hierarchies preserved.
- Arnold plugin tracks Arnold 7.x (volumetrics, light linking).
- Modernised animation controllers, motion-path preview in the viewport.

## 1. How a script actually runs here (read this first)

There is no interactive Max on this box. Scripts run headless through
`3dsmaxbatch.exe` on the Windows host, driven by `~/whatisthis/maxtool.py`
(`run()` = save script to the workspace, execute over the portal exec gate,
split the log back out) and the `/maxtool` page (textarea + Run, presets,
render viewer, license pill). From an agent session the equivalent path is
the `win-exec` / `win-code` tooling; from the page it is `/maxtool/run`.

Measured facts about THIS build (all earned the hard way, 2026-10-09..11;
full log in `~/whatisthis-knowledge/knowledge/3dsmax-batch-output.md`):

- The MAXScript listener is a dead end in batch: bare `format` / `print`
  output never reaches stdout. Aim every diagnostic at a file
  (`format "..." to:logFile`). `maxtool.run()` rewrites bare statements
  automatically (`redirect()`) and warns about the ones it cannot place
  (`scan()`) — but a script run any other way must do this by hand.
- Quote every path (`"C:\\out\\frame.png"`). Verbatim `@"..."` strings fail.
- The runner reports exit codes unsigned: Max error `-130` arrives as
  `4294967166`. A cold batch start takes ~25-30 s (over 100 s while
  interactive Max is open), so allow minutes, not seconds.
- There is no `.max` file anywhere in the project and batch starts empty:
  **build every scene procedurally**. A render of nothing is a black frame
  that still reports success — always verify pixels (count non-black), not
  just file existence.
- `render outputFile:` renders the **active viewport**, so call
  `viewport.setCamera <cam>` before rendering or the framing is wrong.
- License: 30-day trial from 2026-10-11 (~ends 2026-11-10). Arnold renders
  **watermarked** under it (`rendering with watermarks because of failed
  authorization`, `[rlm]` unset) — fine for previews; use scanline for
  clean finals. Renderer instances come from `rendererClass.classes`
  (assigning a class name directly fails); pick `Default_Scanline_Renderer`
  or `Arnold` from that list and assign an *instance*.
- Constructor traps: `Camera()` is not constructible — use `FreeCamera()`
  (and `TargetCamera()`); `cam.target` wants a node, not a point; a free
  directional light aims with its rotation (no `.direction`); brightness is
  `.multiplier`, not `.intensity`; `render()` takes keyword args
  (`render outputFile:"..." vfb:off`); `format` uses `%` as the placeholder
  (`%s` prints a literal `s`); `==` for string compare
  (`doesStringMatch` is unavailable here).

## 2. MAXScript language essentials

```maxscript
-- comments. $ picks scene nodes: $Box001, $'my node', $boxes/* wildcard
b = box length:20 width:20 height:10 pos:[0,0,0] name:"hero"
b.pos = [10, 0, 5]                 -- point3 value
b.rotation = eulerAngles 0 0 45    -- or (quat 45 [0,0,1])
b.scale = [1, 1, 2]
b.wirecolor = orange
delete $Box002
select #(b, $Sphere001)            -- arrays use #( )
for o in selection do o.pos.z += 10
if b.pos.x > 0 then format "right %" b.name to:logFile
fn twice v = (v * 2)               -- functions; last expr is the return
try ( risky() ) catch ( format "caught: %" (getCurrentException()) to:logFile )
undo "my step" on ( b.pos = [0,0,0] )   -- groups undo in interactive use
```

Useful globals: `objects` (all nodes), `geometry`, `lights`, `cameras`,
`selection`, `sliderTime` / `currentTime` (frames), `animationRange`
(an `interval`), `frameRate`, `ticksPerFrame` (160), `at time t (...)`,
`at level`, `with animate on (...)`, `with redraw off (...)` (wrap batch
scene builds for speed), `gc()` to collect.

## 3. Building scenes

```maxscript
with redraw off (
    ground = plane length:400 width:400 pos:[0,0,-5] name:"ground"
    hero = teapot radius:15 pos:[0,0,15] segs:4 name:"hero"
    sun = DirectionalLight pos:[-60,-80,120] name:"sun"
    sun.multiplier = 1.2
    -- aim a free directional light by rotating it toward the origin
    sun.rotation = eulerAngles -50 0 -35
    cam = FreeCamera fov:45 nearclip:1 farclip:2000 pos:[-90,-110,60] name:"cam1"
    tgt = dummy pos:[0,0,20] name:"look"
    cam.target = tgt
    viewport.setCamera cam
)
addModifier hero (Bend angle:25 axis:2)
addModifier hero (Noise scale:30 strength:[4,4,4] seed:7)
hero.material = StandardMaterial diffuse:red specularLevel:40 glossiness:30
-- 2026 default for new interactive materials is OpenPBR; in script either is
-- fine: mat = OpenPBRMaterial base_color:blue metallic:0.1 roughness:0.4
showTextureMap hero.material true
```

Layers, groups, pivot, collapse:

```maxscript
lay = LayerManager.newLayerFromName "chars"
lay.addNode hero
group #(hero, $Sphere001) name:"cast"
hero.pivot = [0,0,0]            -- or CenterPivot hero / ResetPivot hero
convertToPoly hero              -- collapse the stack to Editable Poly
```

## 4. Animation core: time, keys, tangents

```maxscript
frameRate = 30
animationRange = interval 0 100   -- frames 0..100
sliderTime = 0
with animate on (
    at time 0   hero.pos = [0,0,15]
    at time 50  hero.pos = [0,0,60]
    at time 100 hero.pos = [40,0,15]
)
-- key API on any animatable controller c:
n = numKeys c                     -- key count (1-based indexing)
t = getKeyTime c 1
v = getKeyValue c 1               -- or getKey c 1 -> MAXKey object
k = getKey c 2
k.inTangentType = #smooth         -- #smooth #linear #step #fast #slow #custom #auto
k.outTangentType = #linear
k.tension = 25.0; k.continuity = 0.0; k.bias = 0.0   -- TCB shaping
addNewKey c 75                    -- blank key at frame 75
deleteKey c 1
selectKeys c                      -- for the interactive editors
deselectKeys c
```

Out-of-range behaviour (what happens past the first/last key — the loop
switch): `setBeforeORT c #loop`, `setAfterORT c #pingpong`. Types:
`#constant #cycle #loop #pingpong #linear #relativeRepeat`. A turntable is
two rotation keys plus `#linear` tangents plus `#loop` after-ORT.

Easing without touching the curve editor: TCB controller
(`hero.position.controller = TCB_position()`), then per-key
tension/continuity/bias; or `#slow` in / `#fast` out tangents on bezier
keys for ease-in / ease-out.

## 5. Controllers (assign, layer, list)

```maxscript
hero.position.controller = Bezier_Position()     -- default anyway
hero.rotation.controller = TCB_Rotation()
hero.scale.controller = Bezier_Scale()
-- layered control: list controllers blend several motions by weight
lc = position_list()
lc.available.controller = Bezier_Position()      -- slot 1
lc.count = 2
lc[2].controller = Noise_Position()
lc[2].weight = 25.0
hero.position.controller = lc
lc.setActive 1
w = lc.getWeight 2
-- read back what drives a node:
classOf hero.position.controller                 -- e.g. Bezier_Position
```

Noise for handheld shake, idle drift, flicker:

```maxscript
nz = Noise_Position seed:3 scale:12.0
nz.strength = [6, 6, 2]           -- amplitude per axis
nz.fractal = true
hero.position.controller = nz
```

Euler vs quaternion: rotation defaults to Euler XYZ; quaternion avoids flip
on long spins (`hero.rotation.controller = Rotation_Qaternion()` or the
`rotationVUE`/`quaternion` variants). Biped exposes an Euler/Quaternion
rollout choice for the same reason (Curve Editor friendly).

## 6. Constraints (no manual keyframing needed)

```maxscript
-- camera flies along a spline, banking into turns:
fly = path_constraint()
fly.path = $FlightPath
fly.follow = true
fly.bank = true
fly.bankAmount = 0.6
fly.followBank = true
cam.position.controller = fly
fly.percent.controller = Bezier_Float()   -- animate percent 0..100 over range
with animate on ( at time 0 fly.percent = 0; at time 100 fly.percent = 100 )
-- camera keeps looking at the hero while it flies:
look = LookAt_Constraint()
look.appendTarget hero 100.0
cam.rotation.controller = look           -- (position stays on the path)
-- a prop glued to a moving hand with weight blending:
pc = Position_Constraint()
pc.appendTarget $Hand_R 100.0
prop.position.controller = pc
oc = Orientation_Constraint()
oc.appendTarget $Hand_R 100.0
prop.rotation.controller = oc
-- parenting that switches mid-shot (pick up / put down):
lk = Link_Constraint()
lk.addTarget hero 0                      -- parent, start frame
lk.addTarget $Table 40                   -- re-parent at frame 40
prop.position.controller = lk
prop.rotation.controller = copy lk       -- link controls both
-- stick to a deforming surface:
att = Attachment()
att.setNode $Balloon 1                   -- face index 1 of the balloon
flag.position.controller = att
```

Surface_Constraint, Position_XYZ (per-axis sub-controllers), and
Link_Constraint with `addTarget node frame` are the workhorses for
mechanical rigs; animate the *weights* (`constraint.weight.controller`)
for smooth handoffs.

## 7. Driven animation without keys: wire parameters, reactions, morphs

```maxscript
-- opening the lid exactly as far as the hero jumps (one line, no keys):
paramWire.connect hero[#transform, #position, #position_Z] lid[#transform, #rotation, #rotation_X] "posZ * 1.5"
-- reaction manager pattern: fat = f(hunger). In script, prefer a Script_Float:
sf = Script_Float()
sf.addTarget "hunger" $Bowl[#transform, #position, #position_Z]
sf.setExpression "hunger / 10.0"
lid.rotation.controller = sf             -- drives rotation.x by default wiring
-- morph a face from neutral to smile between frames 10 and 40:
addModifier face (Morpher())
with animate on (
    at time 10 face.morpher[1] = 0.0     -- channel 1 = "smile" target
    at time 40 face.morpher[1] = 100.0
)
-- skin a limb, then check weights in the log:
addModifier limb (Skin())
skinOps.addBone limb.skin $UpperArm 1
skinOps.addBone limb.skin $ForeArm 1
skinOps.setWeight limb.skin 37 2 0.75    -- vertex 37, bone 2, weight
```

`when` / `on` handlers and time callbacks (batch-safe patterns — they run
during playback/scrub, and inside `at time` evaluation):

```maxscript
when transforms hero changes do ( format "hero at %\n" hero.pos to:logFile )
fn tick = ( format "frame %\n" currentTime to:logFile; true )
registerTimeCallback tick
-- ...later:
unRegisterTimeCallback tick
```

## 8. Character animation: Biped, CAT, crowds

- **Biped** (footstep-driven): script entry is `biped.createNewBiped`,
  footsteps via `biped.addNewFootstep`, playback mode
  `biped.setPlayback ...`, layers for additive passes. Biped keys live on
  limbs like any controller — bake them to read/edit numerically.
- **CAT** (2026: stability + workflow updates): rigs are interactive-first;
  from script, address the CATRig node and its animation layers, and use
  motion-path / constraint tooling around it rather than rebuilding the rig
  in code. For render-farm style output, collapse to the hub object motion
  (`catRig` transform) or bake to bones.
- **Motion Mixer / Crowd**: mixer flows and crowd assignments are
  interactive constructs; the scriptable unit underneath is still keys on
  controllers — build the motion on one rig in code, then clone/share.
- Rule of thumb for batch: characters are verified by rendering, not by
  scrubbing. Dump `numKeys` / key times to the log, render a contact sheet
  (every Nth frame), count non-black pixels per frame.

## 9. Rendering animation (sequences, not stills)

```maxscript
renderers.current = (rendererClass.classes[1]())  -- scanline instance; find by name, not index
rendTimeType = 3            -- 1 single, 2 active segment, 3 range, 4 frames/pickup
rendStart = 0; rendEnd = 100
rendNThFrame = 1
rendOutputFilename = "C:\\out\\shot_"
rendSaveFile = true
rendFileNumberBase = 0      -- frame padding/offset
renderWidth = 640; renderHeight = 360
rendShowVFB = false
viewport.setCamera cam      -- active viewport is what renders
render outputFile:"C:\\out\\shot_0000.png" vfb:off   -- single probe frame first
-- then the run (writes shot_0000..shot_0100):
for f = rendStart to rendEnd do at time f (
    render outputFile:("C:\\out\\shot_" + formattedPrint f format:".4d" + ".png") vfb:off
)
```

Prefer per-frame `render outputFile:` in a loop over one range call in
batch: each frame lands on disk immediately, a crash keeps everything up to
it, and the log line per frame is the progress bar. AVI (`rendOutputFilename
= "...avi"`) is one fragile file — PNG sequences survive.

## 10. Five recipes that cover most jobs

**Bounce** (position keys + tangent shaping):
```maxscript
with animate on ( at time 0 ball.pos=[0,0,50]; at time 15 ball.pos=[0,0,5]
    at time 30 ball.pos=[0,0,40]; at time 45 ball.pos=[0,0,5]; at time 60 ball.pos=[0,0,30] )
c = ball.position.controller
for i = 1 to numKeys c do ( (getKey c i).inTangentType = #fast; (getKey c i).outTangentType = #fast )
```

**Orbit turntable** (rotation + loop out-of-range):
```maxscript
with animate on ( at time 0 prod.rotation = eulerAngles 0 0 0; at time 120 prod.rotation = eulerAngles 0 0 360 )
for i = 1 to numKeys prod.rotation.controller do ( (getKey prod.rotation.controller i).inTangentType = #linear; (getKey prod.rotation.controller i).outTangentType = #linear )
setAfterORT prod.rotation.controller #loop
```

**Camera flythrough**: spline path + `path_constraint` (follow+bank) on
position, `LookAt_Constraint` on rotation, animate `percent` 0→100.

**Walk-in-place loop**: rotation keys on thigh/shin per side, offset half a
cycle, `#loop` after-ORT, root bobs on position Z with `#pingpong`.

**Face morph line**: Morpher channels keyed 0→100 staggered 5 frames apart
per phoneme; render every 4th frame as contact sheet to check timing.

## 11. Verify like a batch job (no viewport to eyeball)

1. Log key stats: `format "keys=% range=%..%\n" (numKeys c) ... to:logFile`.
2. Render a contact sheet first (every 10th frame at 320x200), count
   non-black pixels per frame in the log.
3. Then the full sequence. A 0-byte file or an all-black frame is a failure
   even at exit 0 — this build's favourite lie (Arnold-unlicensed era).
4. Bridge out: `exportFile "C:\\path\\out.obj"` — OBJ export to the workspace
   is proven (plain quoted path, never verbatim `@"..."`, which fails here)
   + base64 back + Blender import on the Mint side.

Reference: MAXScript reference inside the 2026 help —
https://help.autodesk.com/view/3DSMAX/2026/ENU (Reference > MAXScript),
feature tour https://www.autodesk.com/products/3ds-max/features.
Machine-specific execution facts live in
`~/whatisthis-knowledge/knowledge/3dsmax-batch-output.md` — re-check them
before contradicting this file; measured beats remembered.
