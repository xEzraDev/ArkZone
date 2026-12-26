# Qi Bar Animation Fill VFX

December 26 follow-up: the owner supplied a local implementation guide and standalone VFX demonstration. This update concerns the **cultivation progress gauge**, independently of the already-deployed full-bleed bottom ornament.

## Local user references

All three originals were read statically (no browser execution or external scripts). They remain in the ignored working directory `art/test/qi bar animation vfx/`; do not publish them.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `README.md` | 3,684 | `f5fb83a7b91edb75d285edd4e1e9783285d809856a91b1015ef8d2571fc7ffba` |
| `divine_qi_bar_vfx.html` | 51,953 | `f933854f058da3587daaffd9c3ac343418aae12bc4aeb1a3396c01362a22183b` |
| `bar.png` | 4,248,703 | `1ac1fc5d46b212f740da93d190094f85aa8bd6f0f5028b006137489920894db2` |

The supplied raster matches the earlier bottom-rail source byte-for-byte. The README describes a separate frame and fill-cavity mask, spring-damped progress, multi-octave domain-warped fluid and overlay sparks/lightning. Its HTML also contains a demonstration-only dark backdrop, sliders, auto-cycle and manual channel/drain/aspect toggles, external CDN/font references, an unmasked outer shader aura and outward particles. Those are not part of the game contract: preserve real cultivation receipts, an empty gauge that exposes the cave painting, the existing responsive layout and no outside VFX bleed. Only game-integrated runtime code and approved art derivatives are published.

## Approved frame and cavity extraction

The demo's crop box (13,1585)-(2037,2019) maps to 1040 x 260 virtual pixels, fitted at (20.8,30.9581) with size (998.4,214.0838). The extraction uses bicubic RGBA resampling. A connected flood from the central seeds (y=142, x=270-770) accepts source alpha >=128 and luminance <=62. This clears the central 78,233-pixel cavity without erasing the surrounding brass/silver ornament and smoke. The corresponding white-RGBA mask is feathered at radius 2.5 with source-alpha guarding. Its alpha>=128 bounding rectangle is (125,72)-(906,191), normalized (0.1201923,0.2769231,0.7519231,0.4576923). No feather overlaps source alpha below 128. The genuine outer transparency is preserved, and no backing plate is added.

| Runtime asset under public/art/interior | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `qi-frame-new.webp` | 1040 x 260 RGBA lossless | 104,354 | `efdd90b147288dc2788f34f6f5a47e4cbc76bdc8f8a71ec207a52425081bc9a0` |
| `qi-cavity-mask.webp` | 1040 x 260 RGBA lossless | 5,834 | `5e0db4383ba3154e88e426029aae6fa0ca07378bb6662472e9dce9035c4ff1b5` |

Both on-disk files' SHA-256 values are verified. The previous 720 x 90 jade Qi frame is historical art, while the separate full-bleed bottom-rail raster is unaffected.

## Integration contract and QA

- Only the real current/required Qi ratio controls the visible fill; do not generate income in animation code or restore demo controls.
- Treat actual breakthrough as a discrete successful event, not merely a full bar or a demonstration surge. Preserve manual advancement, carry surplus and use authoritative realm requirements.
- Match cavity mask and frame transforms at each viewport, including compact landscape and simulated iPhone safe areas. Check true empty alpha, partial fill, settling full fill, retreat/re-entry and successful breakthrough, no leak outside the cavity and no stale VFX after leaving.
- Provide reduced-motion behavior, a usable static fallback when WebGL is unavailable or lost, and stop unnecessary rendering when hidden or inactive.
- Keep the real numeric labels and accessible progress value in sync with the engine. Confirm loader assets, browser errors, no save/restore and no unexpected network requests.

## Implemented runtime

The session UI mounts `src/qi-bar-vfx.mjs` through `mountQiBarVfx` with the decoded, prepared cavity mask. The 4:1 gauge uses the supplied foreground raster and exact shared normalized aperture. Startup requires 15 decoded assets (the new raster replaces the earlier frame and a separate mask is added). The native accessible progress value and adjacent numeric text use the engine's true Qi and current requirement, not the visual animation.

The WebGL2 path uses a four-octave domain-warped jade-and-gold flow, caustics, veins and inward-facing meniscus inside the cavity. Its bounded spring (stiffness 140, damping 18) never advances past an increasing real target, and spending or a new realm snaps down to the actual new ratio. Real whole-Qi gain cues come from the existing gain meter; a .80s pulse adds smoke, sparks and a short arc. Only an actually successful manual breakthrough invokes the 1.15s masked sweep and embers. No artificial outer aura, opaque empty fill or demo slider exists.

A lazy WebGL2 context renders only as needed, capped at approximately 30fps and device-pixel ratio 2. Canvas2D provides the same cavity-clipped animated fill when WebGL is unavailable or lost; native accessible progress and a masked DOM material fallback remain available. Reduced motion snaps to the actual target without moving fluid or emitting particles, while hidden/inactive/empty states stop unnecessary rendering. On leaving and returning, the gauge resynchronizes without replaying hidden-earned pulses. All renderer paths remain visual-only; no saves, rate changes, automatic breakthrough, or rewards are driven by the effect.

The renderer also accepts an optional visual-only aspect key when mounted and exposes `setAspect(key)` for a host to select Jade, Gold (the guide's Amber alias), Azure, Crimson or Void. The GLSL palette uniforms, Canvas2D fluid/particles and masked DOM fallback use matching palettes; the live HUD still defaults to the original jade colors. There are no new selection controls, gameplay schools, or realm-to-aspect mappings.

## Local QA results

- Production Pages package built; 63/63 Node tests passed. The generated manifest contains 20 game/license files (15 art assets). Final corrected bundle: index-DYracXkG.css and index-Djpt3sTd.js. All 20 manifest entries and 15 published artwork copies were independently verified byte-for-byte; the retired frame is omitted from the release.
- Dedicated serial WebGL2 phone test: empty gauge and post-spend zero had zero fluid pixels, and measured painted fronts at requested quarter, half, near-full, and full were 24.4%, 50.0%, 98.2%, and 100%. Fluid changed at a fixed balance. Actual gain rendered 47 sampled frames (up to 360 painted particle pixels; at most 1 edge sample attributable to antialiasing). A successful breakthrough rendered 20 sampled frames (up to 367 pixels, zero mask leaks). Context loss restored the Canvas fallback at 50%; hidden, return, and no-save checks passed.
- Dedicated serial Canvas2D desktop: fronts 24.5%, 50.0%, 98.4%, 99.5%; actual gain rendered 52 sampled frames (up to 454 pixels, maximum one antialiased boundary sample), and breakthrough 21 frames (up to 430 pixels, no mask leaks). Empty/spend remained blank and hidden/return passed.
- The initial compact reduced-motion test passed, and the corrected compact-layout rerun also passed: sampled fronts 25.2%, 50.5%, 99.1%, and 101.8% by raster-bounding-box quantization near full. Engine progress remained clamped; zero initial/post-spend fluid, static fixed-balance, zero gain/surge particles, hidden/return operation and safe controls were verified.
- Both targeted loader and VFX scenarios passed; the gate held at 14/15 images until 15/15 and successfully retried. Initial real Qi gains reached 1 then 2; no catch-up pulse on returning. Reduced motion earned Qi 2 with no emitted particles. Zero gauge interior matched the bare cave at 99.2%. The existing bottom rail remained intact: active flank motion 553 left / 384 right, zero center changes or spill; all 11,700 reduced-motion pixels unchanged.
- Full browser regression: seven journeys passed on the preceding CSS (phone, desktop, large phone, night, fallback, small phone and simulated notch). Compact landscape then exposed a genuine overlap: the 186 x 46.5px gauge began near y=188 while the dais base was at y=190.124. The final CSS reduces the compact gauge to 150 x 37.5px at unchanged 4:1 aspect, starting at y=196.109 and clearing the dais by about 6px. No acceptance assertion was weakened. On the corrected package, compact landscape, visual cycle and WebGL context-loss cases passed (3/3); the dedicated reduced-motion compact test was rerun successfully. The separate portrait/desktop renderer and two loader/VFX checks remain valid because the correction is compact-landscape CSS only. Together, 10/10 regression cases, 3/3 dedicated renderer scenarios and 2/2 loader/VFX scenarios passed.

The final local QA gate is green. Public release and independent live-site verification remain pending. Tests used Chromium, including iPhone-style viewport and safe-area emulation; physical Safari, actual mobile GPU/thermal behavior and native OS gestures remain separate checks.

## Local aspect-palette follow-up

The palette API adds no gameplay selection controls and retains the existing jade appearance. The approved raster and cavity mask are unchanged.

- 66/66 Node tests passed; the local Pages build succeeded. Its current bundles are index-DPuo79cI.css and index-lfSfqXdl.js. All 20 manifest entries, including 15 approved art copies, matched their expected hashes and sources.
- Isolated Chromium renderer QA passed for WebGL2, Canvas2D and the masked DOM fallback. At the same 50% Qi progress it verified distinct aspect colors, no visible fill at zero, safe aspect lookup and color retention after WebGL context loss.
- A separate Chromium production-entry smoke check passed for 390 x 844 WebGL2, 1366 x 768 Canvas2D and 568 x 320 reduced motion. Each exercised the actual city, Abode, cultivation, manual breakthrough, return and session reset on reload. The dedicated older browser regression command timed out in its first phone-entry step on this Windows host before testing Qi; the independent smoke check used compatible Chrome launch flags. Physical iPhone Safari and the complete legacy suite remain unverified.
