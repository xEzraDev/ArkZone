# Original painted 2.5D exploration sprite pipeline

This candidate starts at ArkZone's approved live web revision
`735df4cf998acf84fe7d906e011fc72ee0d6e57e`. It retains the HTML/Canvas/WebGL
game, fixed camera, collision art and gameplay model. No 3D character
renderer, Blender avatar, new game engine, or private source art is published.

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
  "sourceMethod": "direct-illustration",
  "referenceHeightPx": 431,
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
python scripts/explore/import-painted-actors.py --sources <private-final-sources>
python scripts/explore/verify-painted-actors.py --sources <private-final-sources>
npm test
npm run pages
```

Input is not edited. Unsupported alpha1–3 haze more than three native pixels
from material support is transparently removed only in the runtime tier,
with exact removed-pixel counts and native hashes retained. Any actual
alpha>=4 material touching the canvas edge is rejected pending an artist
revision with source padding; never shrink/erase original contours to fake
margin. Every native source material connectivity and distant-alpha report
is retained; visible disconnected beast parts or gross matte contamination
must be fixed before release. Raw alpha-threshold component labels are always reported. A faint label separated at alpha16 but connected by retained nonzero antialiasing, with maximum alpha below32 and every labeled texel local to strong support, is a real attached contour, not a detached material island. Genuine disconnected/opaque/remote labels retain the same rejection gate. A genuine tight below-canvas airborne ground root receives only transparent support rows within the original 16-logical-pixel ground-gap bound; original native canvas bytes are never altered. A complete body cel is uniformly filtered once
on the fixed actor world grid with premultiplied linear-light footprints,
not individually stretched. Atlas payloads are VP8L lossless RGBA and
verified byte-for-byte, including separate two-pixel transparent gutters.
The largest common runtime density fitting the unchanged 80MiB decoded
body / 20MiB shadow caps is selected with no native upscaling. Encoded limits
20MiB body / 3MiB cast are also mandatory. If the actual lossless body encoding exceeds either cap, retry a strictly smaller common uniform runtime grid directly from the original native masters (never from a previously filtered tier). Record every exact memory/transfer attempt. No quality/alpha/ground threshold is loosened, no native file changed, and an explicit density override cannot silently bypass the cap. Failures abort intake before final assets are installed.

Directional ground cast is based on the cleaned full native painted alpha
silhouette under the fixed upper-left light, with active painted foot/paw
markers for contact darkening. Real paint is not a calibrated 3D mesh, so
this is a pose-matched projected 2D cast, **not** physically reconstructed
3D illumination. Existing exact per-texel walkable-ground clipping remains
unchanged.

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
python tests/explore-painted-playtest.py --url http://127.0.0.1:PORT/ --platform iphone-profile --out <private-test-ios>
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
