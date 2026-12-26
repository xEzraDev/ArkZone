# Abode lobby — layered panorama

> Historical v0.3 rig and generated city milestone. The current city painting is the owner’s approved upscaled runtime derivative; see [City source and registration](CITY-SOURCE.md) and [City visual QA](CITY-QA.md). The previous generated painting is not the active city texture.
The game opens directly into the cultivation lobby (no landing page). A wide hand-painted Chinese mountain panorama can be explored left and right with touch on mobile, a mouse on desktop, or keyboard navigation. Portrait iOS remains the primary layout, with a landscape desktop layout.

## Art and scene direction
- Restrained shan-shui / ink-and-color wash: smooth mineral-pigment gradients, soft mist, coherent mountain scale, trees and paths that belong to the terrain. No pixel art, copied franchise artwork, advertising, or baked UI text.
- Separate depth groups: far sky/mountains, main painted mountains, organic rock/cave structures, nearer environmental foliage, atmospheric and celestial effects.
- The **ABODE** plaque is vertically typeset on a painted frame and attached to the cave structure's coordinate system. It is not a screen HUD label. The plaque, cave and every original terrain cut share the same camera transform through swipes and viewport resizes.
- Sun/moon and color grading are visual simulation only. They must not change the game clock, HP, rewards, or cultivation speed.
- Persistent top player rail and bottom action dock use generated game art rather than SVG or emoji buttons. Existing cultivation, hunt, workshop, and satchel functionality remains reachable.

## Rig acceptance
1. A real horizontal swipe changes the camera and the actual landscape sampling; clamp camera at both limits without showing an empty strip.
2. Keep every source mountain, shrine, tree, platform and foreground cut in its original position relative to the others; only the camera pans the assembled painting as one. The sun and moon must pass behind the actual terrain silhouettes, not over the artwork.
3. Test both day and night, reduced motion and WebGL fallback. Keep render loop separate from the gameplay engine.
4. Validate portrait iPhone-style dimensions and desktop landscape; bars fit safe areas, only panels with longer game content scroll.
5. Test the old hunt/retreat/defeat/crafting/reload journey; no visual changes may modify the saved engine state.

### Owner's art-reference refinement
The owner specified that this is a floating cultivation city, not a sect. The owner subsequently supplied a specific visual reference: floating limestone/rock islands separated by white mist, waterfalls cascading from suspended cliffs, a multi-tiered blue-gray-roofed city complex on a central mountain, small pavilions on outer peaks, and restrained grey-jade ink outlines and shading. The generated painting direction was refined to emphasize suspended islands and mist gaps rather than a grounded alpine valley. This describes the v0.3 generated pass. The owner subsequently directed the project to use their exact city artwork in v0.4; it is documented separately.

## Original generated art assets

All seven textures were generated using built-in ImageGen, visually inspected, and encoded to WebP. The gray-blue mineral palette and floating districts follow the owner’s art direction; this table documents the previous generated asset pass, before the owner requested direct inclusion of the city painting.

| Asset | Dimensions | SHA-256 |
| --- | --- | --- |
| `public/art/abode/cave.webp` | 1536×1024 RGBA | `eb450be572c60e1c139d9647e8b1b2498139c430007a663bd1fcddfa1593394f` |
| `public/art/abode/far.webp` | 2172×724 RGB | `91b83a08894d3002ba8b050cf9a2eb69c931d5481fd84527fd29d45c526aa7f6` |
| `public/art/abode/fore.webp` | 2172×724 RGBA | `54ac922a6fffb70b9774ba212bfd4f8e6824692c4f97b03eac5b60d973c02387` |
| `public/art/abode/panorama.webp` | 2172×724 RGBA | `fcf60d9c2ccb47a237302064e6f3f91d8edaf6bbbee44a3d74a149c43acf51da` |
| `public/art/abode/plaque.webp` | 415×1750 RGBA | `f04dc96040819e75794f938106674713f1cb5afce41699880c08b05650f4c2a2` |
| `public/art/hud/bar.webp` | 960×320 RGB | `1bcb82b7af37df4cc19be2aa6b07042b8063e4d2fe4896e78fbfc092f5f1e81f` |
| `public/art/hud/icons.webp` | 640×160 RGBA | `b32418f5f70633c79becd4f059302e4878cc4088e46e22731435686da9a7b9a1` |

The former generated city layer had transparent mist and skyline gaps; the Abode structure, foreground, and plaque each have native alpha. The top and bottom bars use the painted frame strip, while the four dock buttons use equal quarters of the circular medallion raster sheet. No SVG or emoji dock icons.

## Current native registered depth rig

The current city uses the owner's exact original approved flattened JPEG as its artwork basis, not a replacement painting. The original source and matched sky source remain unchanged in `public/art/abode/city.jpg` and `far-match.webp`; the former opaque runtime JPEG and previous shared near texture are retired from preloading and the Pages release. `scripts/prepare-city-layers.py` is an optional local Pillow/NumPy/OpenCV/SciPy authoring pipeline. It uses hand-traced **exclusive source ownership**, source-aware pigment mattes and reconstructed paper; it never spreads a source pixel across two moving texture alphas. Each original mountain, tree, bridge, roof, floating island, flag and deck contour is assigned intact. Fully transparent RGB edge extension aids GPU filtering without introducing any additional visible pixel. All six derivative WebPs are **lossless, native 2x logical-source resolution**, cropped with exact registration rather than rescaled. The central logical source and clean opaque backing are full-size; separate western/eastern crops share the same near translation and reduce texture memory.

The owner clarified that cutouts exist only to occlude moving celestial bodies, not to shift scenery. From back to front: original open paper and reconstructed mist backing; solar sky, sun and moon; intact detached shrines, central city/cliffs, western/eastern mountains, interactive deck, cave and native plaque, with the existing atmospheric mist and foreground wash. All original artwork is registered at **exactly 1x camera displacement** with no independent motion or animated drift: no relative gap, double contour or moving scenery. The sun and moon follow a continuous time-derived east-to-west orbit in the original panorama coordinate system; camera movement translates their positions with the painting without changing their source coordinates. Actual terrain alpha covers them naturally, with genuine sky openings revealing the discs and soft edges partially obscuring them. The responsive neutral sky corridor is selected from the original artwork rather than chasing openings during scrolling. The platform, flag, rim, cave, label, red breakthrough marker and hit targets retain exact original placement. Both WebGL and DOM painted fallback use the same art, transforms and celestial occlusion. Five-minute solar halves, reduced-motion, account/session rules and all HUD and interior artwork remain unchanged.

The open-fog fades under the high cliffs and central city foundation use continuous fractional matte alpha and reconstructed backing, retaining complete source contours. A narrow upper-eastern paper crevice is diffused on the exposed backing so it does not remain a vertical seam when the cliffs move. The coherent night grade is mostly shared across sky and terrain, with a smaller additional sky-only indigo tint; the celestial discs, stars and natural highlights remain visible. Independent viewport review confirmed the prior jagged dusk/night mist and portrait upper-sky line blend smoothly without stronger overlapping source ink.

The open-fog fades under the high cliffs and central city foundation use continuous fractional matte alpha and reconstructed backing, retaining complete source contours. A narrow upper-eastern paper crevice is diffused on the exposed backing so it does not remain a vertical seam when the cliffs move. The coherent night grade is mostly shared across sky and terrain, with a smaller additional sky-only indigo tint; the celestial discs, stars and natural highlights remain visible. Independent viewport review confirmed the prior jagged dusk/night mist and portrait upper-sky line blend smoothly without stronger overlapping source ink.

The open-fog fades under the high cliffs and central city foundation use continuous fractional matte alpha and reconstructed backing, retaining complete source contours. A narrow upper-eastern paper crevice is diffused on the exposed backing so it does not remain a vertical seam when the cliffs move. The coherent night grade is mostly shared across sky and terrain, with a smaller additional sky-only indigo tint; the celestial discs, stars and natural highlights remain visible. Independent viewport review confirmed the prior jagged dusk/night mist and portrait upper-sky line blend smoothly without stronger overlapping source ink.

The open-fog fades under the high cliffs and central city foundation use continuous fractional matte alpha and reconstructed backing, retaining complete source contours. A narrow upper-eastern paper crevice is diffused on the exposed backing so it does not remain a vertical seam when the cliffs move. The coherent night grade is mostly shared across sky and terrain, with a smaller additional sky-only indigo tint; the celestial discs, stars and natural highlights remain visible. Independent viewport review confirmed the prior jagged dusk/night mist and portrait upper-sky line blend smoothly without stronger overlapping source ink.

The open-fog fades under the high cliffs and central city foundation use continuous fractional matte alpha and reconstructed backing, retaining complete source contours. A narrow upper-eastern paper crevice is diffused on the exposed backing so it does not remain a vertical seam when the cliffs move. The coherent night grade is mostly shared across sky and terrain, with a smaller additional sky-only indigo tint; the celestial discs, stars and natural highlights remain visible. Independent viewport review confirmed the prior jagged dusk/night mist and portrait upper-sky line blend smoothly without stronger overlapping source ink.

The open-fog fades under the high cliffs and central city foundation use continuous fractional matte alpha and reconstructed backing, retaining complete source contours. A narrow upper-eastern paper crevice is diffused on the exposed backing so it does not remain a vertical seam when the cliffs move. The coherent night grade is mostly shared across sky and terrain, with a smaller additional sky-only indigo tint; the celestial discs, stars and natural highlights remain visible. Independent viewport review confirmed the prior jagged dusk/night mist and portrait upper-sky line blend smoothly without stronger overlapping source ink.

### Independent native-pixel acceptance

An independently authored checker (`tests/city-rig-pixels.py`) reads the actual runtime crop registration and decoded assets, not the generator's masks. The final comparison covers all 4,042,752 original native source coordinates and 287 representative camera spans and responsive aspect ratios, with all six runtime crop registrations checked at every position (1,722 exact registrations). It found **zero overlapping moving-layer source pixels, zero projected duplicate strokes, zero genuine/gross missing source strokes, all observed platform/branch/pine/ridge probe ownership correct and 287/287 opaque coverage**. The detached upper shrine's synthetic-dark exterior paper halo was reduced from 1,116 pixels to zero. Native neutral reconstruction is 99.23476% source-exact (4,011,815 pixels), MAE 0.018769/255, structural similarity 0.999696, and PSNR 56.505 dB. Only 7,500 pixels (0.1855%) exceeded a three-channel rounding difference; every one met the independently predeclared bright original-paper exterior criterion near a true solid contour, with no changed dark pigment or real white waterfall/terrace highlights. Outside qualifying paper cleanup, exact/rounding criteria passed. This narrowly removes pre-existing paper fringe where carrying the old flat JPEG rim over the night sky would duplicate the silhouette; the source file itself is unmodified.

| Runtime derivative | Source crop (logical x0,y0,x1,y1) | Native dimensions | Bytes | SHA-256 |
| --- | --- | --- | ---: | --- |
| `city-sky.webp` | `(0, 0, 1536, 658)` | 3072 x 1316 | 675,770 | `8fdbde977950d6e4d0b3c7b10348f6b1080573cf9cdd9dbea51c2a1e83fb0bf1` |
| `city-distant.webp` | `(345, 0, 585, 300)` | 480 x 600 | 88,202 | `3137f7b8a4e70a08e6014cc161d6122c9bbcf4fb327b9d55c45a574cccdf0881` |
| `city-middle.webp` | `(0, 0, 1536, 658)` | 3072 x 1316 | 883,690 | `bbff98ad8075b72a7a21efbd525327d9a8a050be45f4805d07edb5c6230bab00` |
| `city-near-west.webp` | `(0, 0, 490, 658)` | 980 x 1316 | 876,860 | `750bfc9db7e49c967d524a540264b65c004693951f6f5959e443f4634a037436` |
| `city-near-east.webp` | `(810, 0, 1536, 658)` | 1452 x 1316 | 1,176,998 | `e3a65fe8fae66062b9c03f57f75cc295036a757e2f877dec787a8ef276be9d8e` |
| `city-deck.webp` | `(965, 250, 1151, 392)` | 372 x 284 | 55,614 | `7831b635e34a14a3a048e2fd12c9c7d3f3aaf94320a5ef210c2fdd2040bca0e0` |

Run `npm test`, `python tests/city-rig-pixels.py --out-dir /path/to/pixel-evidence`, and `python tests/city-parallax-browser.py --dist dist --out-dir /path/to/browser-evidence` for repeatable native-pixel, actual swipe/mouse pan, same-source pixel alignment, scroll stop, hitbox and shared-renderer validation. `tests/solar-cycle-browser.py` checks real elapsed celestial motion and sky visibility; `tests/city-occlusion-browser.py` compares actual rendered sun/moon pixels in open sky, behind terrain and across silhouette edges. Art production and QA output remain under ignored `art/test/`; only public approved source and optimized derivative files are eligible for packaging.

## Visual clock and input

The landscape starts at dawn when the play session opens. The sun's daytime half lasts five real minutes (300,000 ms); dusk begins the moon's five-minute nighttime half, and the complete orbit repeats every ten minutes (600,000 ms). Existing smooth dawn/dusk crossfades and color grading remain in both WebGL and painted terrain. The orbit follows elapsed session time even while the city is paused in the Abode or a background tab; returning to the city, resizing, and rotating do not restart it. Refreshing the game intentionally starts a new session at dawn. For visual QA, append `?scenePhase=0.5` for noon, `?scenePhase=0` for midnight, `?sceneCycle=180` for a three-minute complete orbit (starting at dawn unless `scenePhase` also specifies the start), or `?sceneRenderer=paint` to test the same rig without WebGL. These options only affect scenery. Drag/swipe, keyboard arrows and Home pan or recenter; Enter or tapping the cave/sign opens cultivation when the Abode is visible.

## New jade Abode entrance tablet

The new original, lettering-free jade/antique-gold plaque is a native transparent raster, generated specifically for ArkZone's floating mountain city. Its full 846 x 1859 RGBA canvas (SHA-256: `7c6fce09ac8c27184d330b28d3ba49cad4bfac4ca90a72375e83529ee8da2e79`) is preserved as private review art; its uniformly downsampled 400 x 879 lossless WebP runtime derivative is `public/art/abode/plaque-jade.webp` (273,684 bytes; SHA-256: `888d708b3a898ade0d302f2a39bf522546eb61aaff9fb799662a9b257d6d2e20`). There are no baked letters. The former plaque remains as historical source art but is not preloaded or shipped by the new build.

The live tablet uses the same exact cave-roof mount, unit pan factor, and natural raster aspect across paint/WebGL and viewport changes. Its desired footprint is 76-126 CSS pixels high, capped by available vertical mount space, with a broader face and at least a 44-pixel touch target. A native five-row ABODE label uses the locally installed ComicNeueSansID body face when present (the existing public fallback chain otherwise), remains centered in the clear dark panel, and does not intercept the cave's existing pointer and keyboard navigation. The world paint is unchanged.

## GPU-first city rendering and adaptive performance

The game requests a low-power hardware WebGL context with `failIfMajorPerformanceCaveat` enabled. It does not force a software implementation or install a GPU component. If the browser cannot supply suitable WebGL, reports a known software renderer, or loses its context, the exact registered DOM paint fallback remains playable. Diagnostic `gpuQA=1` (or the existing explicit renderer QA selection) permits a headless software-WebGL fixture only; it is not required or recommended for players. Device-memory/core hints are optional and conservative; a sustained expensive real submission also lowers the city tier.

| Quality | Maximum DPR | Backing pixel budget | Interaction / ambient pacing targets | Atmosphere longest edge |
| --- | ---: | ---: | ---: | ---: |
| Constrained | 1 | 1.25M | 30 / 10 Hz | 512 px |
| Balanced (unknown hints) | 1.5 | 2.25M | 45 / 15 Hz | 768 px |
| High | 1.75 | 3.5M | 60 / 20 Hz | 1024 px |

`render-quality.mjs` also bounds the actual drawing-buffer area for large screens, quantizes resolution down, and accommodates maximum supported texture dimensions. These are resource budgets and scheduler ceilings, not promises of physical-device FPS. Native terrain, shrine, deck, cave and plaque raster files remain byte-identical; the camera moves one parent/group so every source cut stays registered. Stationary crop geometry is cached on both the GPU and the hidden paint mirror. The atmosphere canvas and shared color grade are registered to the original world, not the viewport: panning translates cached pixels, and an empty noon sky is cleared once rather than repeatedly rasterized/uploaded. Celestial sprites still move by the exact elapsed orbit behind real cutout alpha, including while the camera pans. Invisible/transparent meshes are skipped and their textures upload only on first use. Existing native texture resolution and occlusion remain intact.

Idle scenery updates at an adaptive ambient cadence; a reduced-motion fixed QA phase has no idle rendering callbacks. Visibility, suspension in the Abode, and leaving the viewport stop rendering. Constrained devices park the hidden city's GPU framebuffer at 1×1 without discarding its decoded art; it renders a full, correctly registered frame before switching back from paint. The fixed five-minute sun/moon clock continues independently of the renderer and user input. GPU context loss retains usable paint and native plaque interaction.

`tests/render-quality.test.mjs` checks the policy independently; `tests/city-performance-browser.py` measures actual scene draws, texture uploads, sky clears, static-style changes, native camera registration, and hidden/restored buffers on a simulated constrained Chromium viewport. Existing `city-parallax-browser.py`, `city-occlusion-browser.py` and `solar-cycle-browser.py` cover actual original-source alignment, complete/partial/clear moon and sun concealment, and elapsed scene time. Headless software-WebGL workload counts and emulated device hints are not hardware performance measurements; physical low-end phones remain a separate device-lab validation.

### Matching browser workload measurements

A separate instrumented Chromium before/after benchmark used matching baseline 38c367e and this candidate's production bundles, including explicit headless WebGL QA and forced paint. Counts/rates below are observed workload under that fixture, not physical-device FPS, battery-life or hardware-GPU benchmarks.

| Scenario / observed metric | Before | After |
| --- | ---: | ---: |
| Desktop city pan: sky texture uploads | 25 | 0 |
| Desktop city pan: hidden-paint style writes | 312 | 26 |
| Desktop city pan: long tasks over 50 ms | 24 | 1 |
| Desktop idle city: WebGL draw calls / s | 260 | 93.46 |
| Desktop idle city: animation callbacks / s | 20 | 8.5 |
| Desktop idle Abode: animation callbacks / s | 61 | 12.5 |
| Desktop Abode foreground buffer | 1366 x 686 | 346 x 385 |
| Portrait city draw calls / s | 590 | 86.7 |
| Portrait pan: sky clears / texture uploads | 25 / 26 | 1 / 3 (including first-use terrain) |
| Portrait city buffer | 682 x 1358 | 390 x 776 |
| Portrait Abode foreground buffer | 682 x 1358 | 214 x 238 |
| Portrait cultivating: animation callbacks / s | 97 | 22 |
| Compact forced-paint idle Abode: animation callbacks / s | 60.48 | 0 |

Independent reduced-motion fixed-phase constrained city QA also found zero idle draws, sky uploads, sky clears and stationary crop style writes; panning caused no sky redraw/upload and only newly visible terrain's first-use uploads. The city framebuffer parked at 1x1 in the Abode, resumed at the correct size, and retained exact registered original scenery after WebGL context loss. A separate production-default constrained-hint check verified the hardware context policy and retired hidden interior/Qi resources after four seconds with no application errors. Device and GPU capability availability vary; this verification did not use a physical low-end phone or measure its FPS.
