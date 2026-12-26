# City and Abode interior (current playtest)

## Owner's direction
The default screen uses an optimized runtime derivative of the approved owner-supplied upscaled floating-city painting. It offers world swiping and the Abode interaction, not an extra menu. The fixed top status strip and bottom ornament remain. The corrected bottom frame overlays the real painting with its own alpha only; the scene continues behind it and the cultivation controls remain above its reserved safe area. No floating cultivation drawer, visible "Swipe to explore" prompt, Retreat / Hunt / Workshop / Satchel buttons, or other gameplay panels are exposed in the city.

Tap the **ABODE** plaque/cave in world space to enter the dwelling. The interior is a separate game scene with the owner-supplied portrait cave artwork on phones, the matching landscape painting on desktop, and a cultivator meditating on a dais. The long, thin Qi frame sits directly beneath the cultivator on the platform. The centered stack shows the current/required Qi above the masked bar, the per-second gain below it, and the one-time Cultivate or conditional Breakthrough action. The empty cavity has a subdued ink-jade backing; the outer frame remains truly transparent. See [Qi bar art and VFX](QI-BAR-VFX.md). The generated Back icon sits independently below the top rail on the left; there is no visible Abode title. Back returns to the city without resetting its camera or interrupting cultivation.

## One-time action, no player saves
- Fresh page session starts in the city with zero Qi and no cultivation running.
- On the first entry to the cave, a new player can press **Cultivate** once. It starts idle Qi accumulation; the action is not repeated on re-entering the cave in that session.
- The Qi bar and per-second rate remain visible inside the cave. Breakthrough appears only when the current realm's required Qi is reached after cultivation starts. It spends the exact required Qi, carries excess, and advances exactly one stage or realm; it remains available only when the new threshold is also met. Minor paid transitions use a jade pulse and major paid transitions a stronger golden particle seal. The temporary TEST ×10,000 gain is labelled next to the actual gain; thresholds are unchanged. At Mahayana Realm X the gauge reports MAX REALM, cultivation continues, and neither a breakthrough button nor a city readiness marker appears. Other game features remain unexposed.
- Player state is held only in memory. There is no player save, restore, localStorage or sessionStorage access, offline reward claim, or automatic progression across reloads. A refresh is a new player. Core economy/combat/mastery/save modules may remain tested for later development, but are not exposed or called by the session-only playtest.

## Standing ArkZone art direction
**All future generated assets must use the actual uploaded city Background Art Style and Textures as the visual reference:** restrained original Chinese ink-and-mineral-pigment painting, simple irregular charcoal outlines, muted limestone gray, slate-blue and subdued jade colors, smooth washes and paper texture. Avoid glossy 3D, noisy synthetic detail or neon/modern SaaS graphics. Keep additions distinct from and consistent with the supplied city painting. Use generated raster art for game panels and button icons, not emoji or SVG replacements.

## Technical boundaries
The original logical city coordinate system, matching cave exterior, parented world plaque and pan geometry are retained under the upscaled runtime derivatives. The interior's art and character render on separate layers; the presentation has no control over the simulation clock. Desktop landscape and iOS portrait use responsive framing. Local testing can emulate iPhone dimensions and gestures, but physical iPhone Safari is a separate acceptance step.

## First-open character proportions and renderer handoff

The seated character always preserves its 530×580 source proportions. Its subtle breathing is uniform scaling around the same painted hem in both rendering paths. The paint path stays visible during startup and sizing until a correctly sized GPU frame can replace only the foreground; the cave illustration remains on its own permanent layer. The transparent GPU foreground canvas now covers only the measured character-and-shadow bounds, not the full cave viewport. Its camera uses the same registered artwork coordinates and adaptive drawing-buffer scale, so it cannot independently stretch with CSS. A window resize immediately hides the old crop before the next frame; paint remains visible until the new correctly sized GPU frame is ready.

Run `python tests/interior-first-open-browser.py` to exercise desktop WebGL, phone WebGL with delayed art decoding and first draw, compact painted/reduced-motion mode, and an orientation change immediately after entering the Abode. The test uses actual game-entry controls and an in-memory Vite production build, checks the character and canvas dimensions frame by frame, compares rendered screenshot pixels to the source artwork, and verifies Qi gauge and compact action clearance. All four Chromium cases passed on the development computer; physical iPhone Safari is not yet verified by this test.

## Interior artwork

The portrait cave was directly supplied by the owner on December 25 and is used as the original, byte-exact JPEG, without recoloring or redrawing. The earlier generated portrait is superseded. Other assets were generated with the actual city background as the visual reference. Wide and portrait backgrounds depict a limestone grotto, lantern, pine-framed opening and meditation dais. The transparent meditator preserves its seated ground anchor. The back arrow is generated raster UI art; the earlier panel was superseded by a transparent Qi frame. The Back icon was alpha-cleaned.

| Asset | Size | SHA-256 |
| --- | --- | --- |
| `back.webp` | 144×144 RGBA | `083d4f3987d83a11b358a5b38a5231875321c99ca56c15ac04a1a78a78906b48` |
| `cave-portrait.jpg` | 864×1536 RGB | `f0b22a9c2c546034ddc3dc3bc11142dd25aa9e53411de4781c4e8e41950b52c7` |
| `cave.webp` | 1672×941 RGB | `53bb2750c91ab7a667847493a454bbdb7f595eb96987e013716d5b66414a14c5` |
| `meditator.webp` | 530×580 RGBA | `b570eea30c11ae306e5d45ecbdc964f8a86bb1c360abd38756b79277d7bc3f7e` |
| `qi-frame.webp` | 720×90 RGBA | `6622d2bc17aa91323626ccc3b298cc2f690ad90e0479b8ee603b9bce73e6b38d` |

## Adaptive foreground rendering

The cave painting stays on its independent permanent layer. A suitable hardware WebGL context handles the cropped character foreground; otherwise the equivalent CSS-composited paint remains visible. The shared [render budget](ABODE-LOBBY.md#gpu-first-city-rendering-and-adaptive-performance) caps buffer size and avoids forcing software GL. The normal foreground target is at most 24 Hz (15 Hz on constrained devices), with timer-paced frame requests instead of a skipped 60 Hz loop. Sprite bounds, breathing and shadow geometry are cached; resize and density observers remeasure only when necessary. The cropped overlay preserves the existing ink artwork, native proportions and seated anchor. Reduced motion uses a static frame.

Inactive foreground buffers shrink to 1x1; unused GPU resources retire after four seconds on constrained devices or twelve seconds otherwise, and are recreated when needed. The same lifecycle applies to the Qi effect. Timing and earning remain engine-owned. `tests/interior-geometry.test.mjs`, `tests/interior-first-open-browser.py`, and `tests/abode-performance-browser.py` check crop containment, first-frame/orientation artwork pixels, renderer handoff and inactive resource release. All four first-open Chromium cases passed with the cropped overlay, including delayed decoding and rotation. The tests use explicit `gpuQA=1` where a headless software context is necessary; players need no special launch flags.
