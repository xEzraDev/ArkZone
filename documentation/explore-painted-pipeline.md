# Original illustrated rice-paper 2.5D exploration pipeline

This candidate starts at ArkZone's approved live web revision
`10bb412970a04d1ac7b5e1bb4f10be782c73ac0b`. It retains the HTML/Canvas/WebGL
game, fixed camera, collision art and gameplay model. No 3D character
renderer, Blender avatar, new game engine, or private source art is published.
The authoring contract applies the official pinned RAEA skill guidance
([revision c8de25e6](https://github.com/shinyobjectz/raea-skills/tree/c8de25e68a00c9efe6855ec771b42228ddf86077/directory/skills/raea)):
frame-pure deterministic animation, named reusable 2D paper layers and
explicit pivots/phase tracks, actual rendered evidence, and bounded measured
runtime costs. ArkZone retains its existing browser renderer; RAEA is
instructional guidance here, not an installed native render engine.

## Author handoff

Use a private source root with one `manifest.json` and original native RGBA
PNG per genuinely authored full-body painted cel. Valid actor names are
`cultivator`, `boar`, `wolf`, `tiger`. Preserve the native masters and
record the true creation method: `direct-illustration` or
`articulated-painted-2d` (original painted materials and 2D articulation,
not individually repainted poses). A union of both legitimately disclosed methods is represented as `mixed-painted-2d` at clip/actor level, retaining literal per-frame author labels in the receipts (including the exact direct-painted-2d synonym). Never misrepresent a mirror as a newly
drawn opposite-facing pose.

Schema `arkzone.painted-poses/1`:

```json
{
  "schema": "arkzone.painted-poses/1",
  "actor": "cultivator",
  "sourceMethod": "articulated-painted-2d",
  "referenceHeightPx": 727,
  "motions": {
    "walk": {
      "directions": {
        "SE": {
          "fps": 7.5,
          "loop": true,
          "nativeToReferenceScale": 1,
          "nativeScaleBasis": "same original source canvas grid",
          "cycleGroundNativePx": 280,
          "frames": [
            {
              "file": "walk/SE/000.png",
              "phase": 0,
              "pivot": [218.5, 394],
              "contacts": [
                {"foot": "L", "marker": "toe", "x": 245, "y": 406, "active": true}
              ],
              "weapon": {"grip": [232, 193], "tip": [109, 221]}
            }
          ]
        }
      }
    }
  }
}
```

The above is schema illustration only, not production metadata or animation.
Coordinates are native untrimmed image-space pixel edge coordinates, including
the physically meaningful planted ground reference. The image's opaque bounds
are not a ground pivot. Optional whole-clip `nativeToReferenceScale` may
describe documented differences in original drawing density; never scale
individual frames or body parts to force a match. If independently painted source plates truly have different original drawing density, register two or more `nativeSourcePlates` groups with documented constant `scaleToClip` per plate (one baseline factor 1, at least two actual native samples per group). Each frame declares only its original `nativeSourcePlate` ID, never an individual scale value. Ground markers, sword endpoints, pivot and cast use the same exact common anatomical world scale; `cycleGroundWorldPx` is preferred across multiple plates. `cycleGroundWorldPx` is
an alternative to `cycleGroundNativePx` when the author measured projected
travel on the logical world grid. Mark actual anatomical left/right
heel/toe, or quadruped LF/RF/LH/RH paw/hoof, as active only while truly
planted. Guessed contacts must be identified as visual estimates.

Required complete six motion families: idle, walk, jog, run, sprint, attack.
Native loop phases use [0,1), no duplicate terminal cel; finite attack starts
at 0 and ends at 1. Minimum six idle, eight per locomotion and ten attack
samples, preferably more if all are genuinely coherent authored poses.
Strictly ordered nonuniform phase samples are supported: the renderer picks
the nearest real painted cel by phase, rather than resampling or
crossfading it. If sampling density changes but the cycle duration is
unchanged, set the nominal `fps` in proportion to the native sample count
(the runtime's nominal speed uses fps/count). For clips combining original
individual drawings and 2D articulated inbetweens, disclose the clip-level
method and retain optional frame-level `sourceMethod` and provenance.
Eight
final view directions are S/SE/E/NE/N/NW/W/SW. For a symmetric animal only,
five actual authored views plus declared aliases are permitted (e.g.
`"SW":{"mirrorOf":"SE","flipX":true}`). Player weapon hand consistency is
best served by eight genuinely authored views. Original ground projection is
a fixed world light; reflected body frames have distinct directionally
generated shadows.

The running sword remains at the waist in the source drawing, not a runtime
limb stretch. When the source painting truly conceals the blade, declare
`weaponVisibility: "occluded"` and `weapon: null`, optionally recording
actual visible grip evidence in `weaponOcclusion`. No invented endpoints,
trans-body sword arc, or effect through the robe. At least one real visible
main attack-phase sword pose remains required in each direction. Optional `runstrike`/`sprintstrike` can add an actual
whole-body moving hit only when paired with the same base gait's exact frame
count, timing, root and lower-body contacts (`baseGait: "run"` or "sprint").

## Build and exact verification

Install the pinned web dependencies plus Pillow, NumPy and OpenCV for the native pixel audit. The component analysis is single-threaded.

```powershell
python tests/explore-painted-import.py
python scripts/explore/import-painted-actors.py --sources <private-final-sources> --paper --paper-cache <private-exact-cache>
python scripts/explore/verify-painted-actors.py --sources <private-final-sources>
python scripts/explore/verify-paper-retina.py --sources <private-final-sources>
npm test
npm run pages
```

Input is not edited. The new paper source is evaluated from actual original
2D authored cut layers, meshes and rigid transforms, physical support
annotations, and stable original painted material. Native cel PNGs are
exact outputs of those frame-pure rigs, not independently generated new
illustrations or 3D renders. Complete private original layer masters and
rig JSONs remain recoverable. Every original native file, canonical root
and source SHA must match the author's ledger. Unsupported isolated
alpha1-3 haze can be conservatively removed only in the runtime tier under
the existing explicitly counted rule. This paper release requires zero
secondary native alpha>=16 threshold components. Any source correction
is authored, verified and explicitly receipted, not hidden runtime erosion.
Material touching the native canvas edge is rejected.

Each body cel is filtered directly from its original native artwork on
a fixed world-aligned premultiplied linear-light pixel-area grid. No
per-pose stretching, upscaling, pose blending or second lossy encode is
used. The near-native base tier covers every source pose. The optional
2.6-texel/world Retina tier is derived from the same native source and
remains lossless VP8L RGBA with two-pixel transparent atlas gutters.
Every high clip retains its complete identical source phases/roots.
Both display profiles start with player and entrance-boar base pages,
retain bounded encoded source bytes and decode visible/anticipated species,
plus active complete high clips on Retina within a shared 80 MiB decoded body pool
including a tiny genuine idle fail-safe. A sharp clip is selected when
every required page is resident; cold high clips continue their exact
original same-phase base pose without a blank or false intermediate.
The ordinary gameplay audit requires zero fail-safe presentations.
Mandatory entry bytes and active retained/reserved encoded base plus one optional high request remain within 20 MiB; the complete optional base catalog may exceed that active cap rather than degrading the art. Optional high pages are not
a city-loading dependency; the complete high catalog is never held
simultaneously decoded.

Compact touch Explore now spends the original framebuffer pixel budget
up to native DPR3 instead of needlessly enlarging a 1x backing. It keeps
the same quality-tier cadence, fixed camera, hardware selection and
memory caps; other scenes' quality policies remain unchanged.

Directional ground cast is based on the cleaned full native painted alpha
silhouette under the fixed upper-left light, with active painted foot/paw
markers for contact darkening. Real paint is not a calibrated 3D mesh, so
this is a pose-matched projected 2D cast, **not** physically reconstructed
3D illumination. Every native pose and direction has an independently
computed exact source-derived cast receipt. Only identical quantized RGBA
and ground roots may share atlas storage, retaining all source references.
One measured global soft-cast sampling density and final exact packing gate
preserve the 20 MiB decoded and 3 MiB encoded cast cap. The existing exact
per-texel walkable-ground clipping remains unchanged.

Animation is indexed by distance actually traveled after collision resolution
and uses author-declared phases. The runtime selects a direction-independent
gait from actual movement speed; native projected stride varies by heading.
Where the author has not supplied stride length, the importer evaluates the
median from consecutive persistent painted planted markers and transparently
records fallback to the old world stride if insufficient evidence.
Verification evaluates actual painted marker slip (same identity and
observed active-phase pairs), root-relative body changes, color/coverage
continuity, every real packed source/alpha/ground cast sample, and genuine
direction identity. This is a visual source/2D footprint quality test, not a
claim of millimetre-certified foot locking or 3D joint ranges.

The blade crescent follows the current actual painted grip/tip and grounded
world pivot only inside the existing paid hit's visual window. An optional
special moving-strike cel is selected only when heading is aligned with the
paid target and the base gait has matching whole-body samples. Otherwise the
hero retains true travel gait for that hit; a planted attack does not slide
across the scene. The tested six-state hero uses its genuine stationary strike and honest moving hit feedback; there is no separate painted moving-strike set in this release. Beast chase likewise retains actual travel movement, then displays the real planted beast strike as soon as its collision-resolved travel settles. Recent player-motion grace cannot hide a settled beast attack.
Damage, targeting, movement, collisions, HP/respawn, arena spawns, and realm
logic are not changed.

## Actual final playtest and recovery

Serve the exact `docs/` build over a private loopback. Run both platforms:

```powershell
python tests/explore-painted-playtest.py --url http://127.0.0.1:PORT/ --platform desktop --out <private-test-desktop>
python tests/explore-painted-playtest.py --url http://127.0.0.1:PORT/ --platform iphone-profile --native-dpr --out <private-test-ios>
python tests/explore-painted-gait-controls.py --url http://127.0.0.1:PORT/ --native-dpr --out <private-gait-test>
python tests/explore-paper-mobile-entry.py --url http://127.0.0.1:PORT/ --out <private-image-fallback-test>
```

These use genuine user-facing cultivation buttons in an isolated anonymous
test session, trusted WASD/touch, three-area travel, real enemy attack and
movement poses, and actual same-frame sword geometry. The videos are
normal-speed recordings of the real rendered Canvas world, with full HUD
screenshots supplied separately. Also run inherited desktop/mobile layout,
pacing, geometry, sprite sampling and WebGL fallback suites. Physical iOS
Safari and guaranteed target hardware FPS cannot be claimed from browser
emulation or forced software WebGL. All three creatures and the player must
be seen in actual motion/combat; do not substitute static thumbnails or a
synthetic animation reel for real gameplay.

Only after visual inspection and exact passed release verification may the
candidate be offered for the user's approval. Stage only tested paths and
run `python scripts/explore/archive-tested-painted-release.py --output
<private-delta.zip>` to reconstruct the exact candidate tree independently,
with its complete Pages manifest. The archive does not commit, push, or
publish. Keep the previous live release and all superseded art candidates
recoverable.

The exact final verification results, actual sampled contact limitations, and build manifest digest are in [explore-painted-qa.json](explore-painted-qa.json). The native original source archive and gameplay recordings are retained privately, not published with the repository.


### A1 Silver Wash visual refinement

The original A paper native master remains byte-identical, all 2,940 unique
poses and 3,936 direction-specific casts remain in their original positions.
The optional approved A1 Silver Wash is a wolf-only, deterministic RGB
post-filter presentation grade (`scripts/explore/regrade-paper-wolf.py`). It
is applied after original exact area sampling, to wolf body and Retina cells
and only the wolf rectangles of the shared emergency page. No alpha, pivot,
resolution, garment/geometry, animation, cast or other actor pixel changes.
The original page SHA and ungraded per-cell hashes remain in the receipts.
The standalone independent `verify-paper-wolf-grade.py` checks the actual
native→original sampled→graded bytes using separate RGB math, plus exact
other-actor pixels and unchanged decoded/active-memory limits. A fresh
native import clears grade provenance; reapply A1 explicitly if desired.

Foreground UI uses RAEA-inspired restrained ink hierarchy: player plus
actual target (or nearby passive focus when no target), each other visible
individual's compact exact health strip, stable placement with priority
collision resolution, smaller paid damage/reward typography. A bounded
small source-alpha compositing scratch outlines only the true inner player
edge covered by later-drawn beast material. Solid scenery retains its natural
depth. No outline through an empty crop rectangle; no readback, blur, new
collision/attack mechanics or runtime tint/filter.
