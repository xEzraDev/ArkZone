# Abode lobby — layered panorama

> Historical v0.3 rig and generated city milestone. The current city painting is the owner’s approved upscaled runtime derivative; see [City source and registration](CITY-SOURCE.md) and [City visual QA](CITY-QA.md). The previous generated painting is not the active city texture.
The game opens directly into the cultivation lobby (no landing page). A wide hand-painted Chinese mountain panorama can be explored left and right with touch on mobile, a mouse on desktop, or keyboard navigation. Portrait iOS remains the primary layout, with a landscape desktop layout.

## Art and scene direction
- Restrained shan-shui / ink-and-color wash: smooth mineral-pigment gradients, soft mist, coherent mountain scale, trees and paths that belong to the terrain. No pixel art, copied franchise artwork, advertising, or baked UI text.
- Separate depth groups: far sky/mountains, main painted mountains, organic rock/cave structures, nearer environmental foliage, atmospheric and celestial effects.
- The **ABODE** plaque is vertically typeset on a painted frame and attached to the cave structure's coordinate system. It is not a screen HUD label. The plaque and cave use the same transform and parallax factor through swipes and viewport resizes.
- Sun/moon and color grading are visual simulation only. They must not change the game clock, HP, rewards, or cultivation speed.
- Persistent top player rail and bottom action dock use generated game art rather than SVG or emoji buttons. Existing cultivation, hunt, workshop, and satchel functionality remains reachable.

## Rig acceptance
1. A real horizontal swipe changes the camera and the actual landscape sampling; clamp camera at both limits without showing an empty strip.
2. Foreground traverses faster than the structural midground, which traverses faster than the distant hills; plaque and cave traverse together.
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

## Current registered depth rig

The current city uses the owner's exact approved flattened source painting as its artwork basis, not a replacement painting. The former opaque JPEG covered the existing distant layer; it is retained unchanged in `public/art/abode/city.jpg` for provenance and authoring, but no longer rendered or preloaded as the city. `scripts/prepare-city-layers.py` is the optional local Pillow/NumPy/OpenCV/SciPy authoring pipeline: hand-traced whole-object depth mattes, reconstructed paper and approved distant mist, color-unmixed transparent source pigment and proportionally sized optimized WebP derivatives. The original art and raw reference files are never modified. Neutral image-space recomposition has 0.99917 RGB correlation and 1.72/255 mean absolute channel error against the source. No mirrored replacement cliffs are used.

From back to front, the stitched scene is clean paper/distant mist (0.23x camera displacement), atmospheric sky and opposed sun/moon, floating back shrines (0.78x), intact central city and mountains (1x), fine moving mist, connected eastern/western framing mountain islands (1.14x, limited to keep the source scroll edges outside the viewport), the separately registered original platform, cave and native plaque (1x), and the subtle near flora (1.27x). The platform, flag, rock rim, cave, label and red breakthrough marker retain their original source-coordinate attachment. Real transparent planes let the sky bodies move behind terrain; the painted fallback uses the same layers, transforms, colors and glow as WebGL. Reduced motion removes ambient drift and twinkle without stopping the actual solar clock.

| Runtime derivative | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `city-sky.webp` | 1536 x 658 | 6,728 | `cd46fba2c77d72b5344fd8a04084568a9e7edd03e809032cf56e4a0da26b8001` |
| `city-distant.webp` | 2304 x 987 | 54,570 | `f0247272688eb582365ca9ea980589e4195f231ea0403e18e905cbe266739c1a` |
| `city-middle.webp` | 3072 x 1316 | 742,350 | `a4de4f3f71bda124aed71a5d93e47bf610089ddd42eb891d6774f459886dc17b` |
| `city-near.webp` | 2736 x 987 | 555,008 | `4136668ebaedaae606cabebea342f1660decc00e812830788730f1e917cc15b0` |
| `city-deck.webp` | 372 x 284 | 25,108 | `670e539b6154ed04d2d11549369fba6df9bbb9481682f3677e2af43fd921ebc8` |

The five new assets together are about 1.38 MB and use the original logical 1536 x 658 source coordinates at varying native resolutions. All original HUD and cave art remain unchanged. The clean opaque backing covers the full viewport at both camera clamps, while native layer aspect ratios and the interactive platform registration are invariant on resize and orientation. Run `npm test` and `python tests/city-parallax-browser.py --dist dist --out-dir /path/to/evidence` for the dedicated live pixel, touch/mouse pan, both scroll-stop, hitbox and paint/WebGL checks. `tests/solar-cycle-browser.py` covers actual time and VFX.

## Visual clock and input

The landscape starts at dawn when the play session opens. The sun's daytime half lasts five real minutes (300,000 ms); dusk begins the moon's five-minute nighttime half, and the complete orbit repeats every ten minutes (600,000 ms). Existing smooth dawn/dusk crossfades and color grading remain in both WebGL and painted terrain. The orbit follows elapsed session time even while the city is paused in the Abode or a background tab; returning to the city, resizing, and rotating do not restart it. Refreshing the game intentionally starts a new session at dawn. For visual QA, append `?scenePhase=0.5` for noon, `?scenePhase=0` for midnight, `?sceneCycle=180` for a three-minute complete orbit (starting at dawn unless `scenePhase` also specifies the start), or `?sceneRenderer=paint` to test the same rig without WebGL. These options only affect scenery. Drag/swipe, keyboard arrows and Home pan or recenter; Enter or tapping the cave/sign opens cultivation when the Abode is visible.

## New jade Abode entrance tablet

The new original, lettering-free jade/antique-gold plaque is a native transparent raster, generated specifically for ArkZone's floating mountain city. Its full 846 x 1859 RGBA canvas (SHA-256: `7c6fce09ac8c27184d330b28d3ba49cad4bfac4ca90a72375e83529ee8da2e79`) is preserved as private review art; its uniformly downsampled 400 x 879 lossless WebP runtime derivative is `public/art/abode/plaque-jade.webp` (273,684 bytes; SHA-256: `888d708b3a898ade0d302f2a39bf522546eb61aaff9fb799662a9b257d6d2e20`). There are no baked letters. The former plaque remains as historical source art but is not preloaded or shipped by the new build.

The live tablet uses the same exact cave-roof mount, unit pan factor, and natural raster aspect across paint/WebGL and viewport changes. Its desired footprint is 76-126 CSS pixels high, capped by available vertical mount space, with a broader face and at least a 44-pixel touch target. A native five-row ABODE label uses the locally installed ComicNeueSansID body face when present (the existing public fallback chain otherwise), remains centered in the clear dark panel, and does not intercept the cave's existing pointer and keyboard navigation. The world paint is unchanged.
