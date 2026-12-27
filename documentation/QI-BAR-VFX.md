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

The initial implementation used a lazy WebGL2 context capped at approximately 30fps and device-pixel ratio 2; the current adaptive resource budgets supersede those fixed limits (see below). Canvas2D provides the same cavity-clipped animated fill when WebGL is unavailable or lost; native accessible progress and a masked DOM material fallback remain available. Reduced motion snaps to the actual target without moving fluid or emitting particles, while hidden/inactive/empty states stop unnecessary rendering. On leaving and returning, the gauge resynchronizes without replaying hidden-earned pulses. All renderer paths remain visual-only; no saves, rate changes, automatic breakthrough, or rewards are driven by the effect.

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

## Long, thin platform gauge

The live gauge now uses a 3120 x 260 (12:1) lossless frame and matching mask. The two original 520 x 260 halves are copied pixel for pixel without rescaling, and 2080 pixels of straight rail are assembled from an eight-pixel-wide center strip. The generator, scripts/extend-qi-bar.py, preserves the previous 1040 x 260 source files and verifies exact cap pixels. Only the long derivatives are in the active artwork manifest.

| Active asset | Size | SHA-256 |
| --- | ---: | --- |
| qi-frame-long.webp | 108,058 bytes | 88955946a31e67e59d92b2b3f6316bf9d56160445b3636b5ea687a2ceb5bb664 |
| qi-cavity-long.webp | 5,978 bytes | ed648f480ec3eb51950987d496086eb49647302005512132ce73af5041a223dd |

The uniformly scaled 12:1 frame and the actual connected aperture govern all renderers. An independent, masked dark jade backing makes zero Qi legible while leaving the area outside the cavity transparent. The WebGL shader and Canvas2D paths adjust horizontal detail frequency and front/surge width to the longer rail without stretching the effects. The native progress value and masked DOM fallback retain the same ratio and no gameplay data are changed.

The threshold is centered above the bar, and the gain rate and conditional action sit below. The original cave paintings are reframed uniformly around their existing source seat coordinates; the bar now belongs to the platform just below the character rather than the floor beyond its front edge. Phone and compact layouts reserve their measured stack and footer safe area.

Local QA: the focused long-layout browser regression verified five complete journeys (1919 x 970 desktop WebGL, 390 x 844 portrait WebGL, portrait Canvas2D, portrait DOM-only, and 568 x 320 compact/reduced motion). The desktop frame's visible bounds were approximately x588–1330 and y614–662, with the threshold above, rate below and no character/footer overlap. Empty and spent fluid were zero; measured 30/60 and 60/60 fronts matched the engine, including the dark masked track and at most two antialiased edge samples on the small fallback views. Every journey verified manual Breakthrough, 0/300, +2/s, the next actual two-Qi receipt, city return and stateless reload. The isolated three-renderer aspect QA and actual desktop/phone cave pixel checks also passed. Physical-device Safari remains a separate validation goal.

## Thinner gauge, typography and breakthrough seal

The active gauge is now 16:1 instead of 12:1. Both original 520 x 260 decorative halves and a repeated 8-pixel-wide straight rail are assembled at a 4160 x 260 size, then the **entire** frame and mask are reduced uniformly to 3328 x 208. The width stays the same in the responsive HUD, so the rendered height is 25% smaller without squashing either ornament. The original frame and 12:1 files remain available as source/history, but neither is loaded by this release.

The redesigned Breakthrough action reuses the silver smoke, metallic frame and end ornaments drawn from the owner's approved bar.png derivative, removes only 160 central straight-rail pixels to form an 880 x 260 compact plate, and adds a masked, subdued dark-jade inner field. Its artwork is displayed with uniform contain scaling inside a real HTML button; the required 44px minimum target and state/label are independent of the raster. The Cultivate artwork and progression rules are unchanged.

| Active asset | Bytes | SHA-256 |
| --- | ---: | --- |
| qi-frame-thin.webp | 82,658 | f36196e458e01a4129f193c4519e41f5a75fcfcca33b033907ce9d5571d13a65 |
| qi-cavity-thin.webp | 8,154 | 1fc344d5cb5310b65ca8dcfbbb6c1f2d88c2b906df1921bf76cda61c972d29d9 |
| breakthrough-button-jade.webp | 114,732 | 05f7f9c992032f4f5e5cfb4b454f731adcabe417717304c6284422886d44745c |
| ma-shan-zheng-latin.woff2 | 12,488 | 23578f412c173b6ca8e5b6aa9de31b67a0f821599d38c3050748051ed9832b5e |

The owner-supplied Ma Shan Zheng Latin WOFF2 is bundled under its [SIL Open Font License](../public/fonts/ma-shan-zheng-OFL.txt) for headings and Abode sign lettering; unsupported glyphs use the font stack's system fallback. ComicNeueSansID (Dominique Idiart) is the first-choice normal text face **only when locally installed**. Its [author listing](https://www.dafont.com/comicneuesansid.font) specifies personal use, and the provided TTF contains no license granting public redistribution. It is deliberately not bundled or fetched by the website. Devices without that installed face use the explicitly defined Comic Neue, Comic Sans MS and system font fallback chain. A private browser font fixture can use the owner's existing TTF without adding it to the project or public release.

## Original matched Cultivate and Breakthrough plaques

The owner approved two newly generated and matching 2172 x 724 RGBA action plaques: cool jade/silver with peaceful Qi wisps for Cultivate, and aged gold/amber for Breakthrough. The artwork is independent of the gauge frame. Both whole transparent canvases are reduced uniformly to 768 x 256 (3:1) and exported as lossless WebP; neither crop nor anisotropic resize is applied. The exact source PNGs are retained privately, and `scripts/prepare-action-buttons.py` verifies their SHA-256 before deriving the web assets.

| Active asset | Bytes | SHA-256 |
| --- | ---: | --- |
| cultivate-button-ink.webp | 113,358 | d0d3cddeaefdb3c72fc2c31b019927031bece80ba97681ff0fd1893e8ecc9a69 |
| breakthrough-button-ink.webp | 123,308 | e8a9edd61108bf636ef9ad6dac799c344bd097ba8c735e5b481aa9ad9642c8f5 |

The buttons share a compact 156 x 52px target (144 x 48px in short landscape), with a 44px minimum interaction height and CSS `contain` art scaling. The dark centers remain clear for the existing live HTML labels, accessible names, focus outlines, and state rules. Only these two artwork IDs and their layout sizing change; the prior plaques remain as source/history but are omitted from the active manifest. The existing 16:1 Qi bar, cave artwork, font configuration, and realm progression are preserved.

## Retained Qi presentation / intermittent flicker

The 30 FPS fluid renderer must retain its most recently completed WebGL image while other browser frames composite. The previous non-preserved drawing buffer could become transparent immediately after presentation: on the unmodified release, a native Chromium framebuffer probe at half Qi measured alpha 0 on all 16 reduced-motion samples and on 8 of 16 moving samples, exactly on refreshes without a new draw. Chromium's software compositor retained its last screenshot layer in this fixture, but the underlying buffer was gone and an independently recomposited layer could expose that blank frame.

The fluid context now requests a preserved drawing buffer; its fullscreen pass writes every RGBA pixel without an intermediate clear. Canvas readiness remains distinct from renderer selection until a complete sized frame exists. Repeated static observations reuse the painted frame, canvas dimensions change only when necessary, and size/DPR changes redraw synchronously. GPU loss hands off to Canvas2D, and Canvas2D loss hands off to the existing masked DOM fill. The decorative frame, dark empty track, live Qi values, earned receipt effects, 16:1 geometry, typography and action buttons are unchanged.

Run `python tests/qi-flicker-browser.py --browser <Chromium executable> --out-dir <private QA folder> --dist docs --case webgl-static webgl-moving canvas2d dom game-phone game-desktop` after packaging. The focused test samples real GPU/2D backing alpha across consecutive refreshes and visible screenshots, zero-width re-entry, fractional resizing, DPR changes, threshold/spend and context loss. It also exercises the production city-to-Abode UI and actual session clock on phone and desktop. The fixed positive field should remain opaque even on a skipped refresh, with no residual Qi after an earned breakthrough spends its threshold.

## Current paid minor and major breakthroughs

The live cultivation ladder has 81 states; its existing 16:1 frame, mask, ink-wash fluid, empty track, buttons, original assets, and body fonts are unchanged. The WebGL and Canvas2D fluid render **only actual earned fill** up to the native numeric progress ratio, even while a paid transition occurs. No shock-wave material can fill an empty or partially spent reservoir. Genuine whole-second receipts retain the existing masked particles. A newly paid immutable transition receipt selects a brief independent jade minor seal (6 sparks, no echo, about 0.72 seconds) or clearly stronger golden major seal (14 sparks, second expanding echo, more clipped particles, about 1.5 seconds). The same pointer-transparent DOM decoration works even without canvas/WebGL; reduced motion shows only the static colored seal for 350 ms, without moving particles. Feedback restarts on the next paid action, clears on visibility change or leaving the Abode, and never replays on re-entry. A failed or accidental second-click action cannot trigger a surge.

Current live gain is temporarily 10,000× and labelled inline next to the actual compact Qi-per-second amount. Costs and base rates are unaffected, exact tooltips/accessible values remain, and MAX REALM replaces fictitious thresholds at Mahayana Realm X. The old normal-rate visual regression explicitly opts into `qiMultiplier:1` only in its test fixture to sample starter partial fills; the new `tests/cultivation-ladder-browser.py` tests the actual live multiplier, paid effects and maximum realm with all three renderer paths. Previous milestone measurements above describe their historical configurations.

## Adaptive GPU and Canvas2D budgets

The real gauge ratio, paid minor/major effects, mask registration, immediate spend snap and artwork remain unchanged. The optional hardware WebGL2 fluid samples an R8 alpha-only cavity texture instead of uploading four color channels. On constrained devices this mask is also downsampled by half in each dimension (173,056 bytes rather than the previous 2,768,896-byte RGBA upload), and the fluid uses three rather than four noise octaves. Canvas2D caches its resized mask rather than rebuilding it every animation frame. The shared [adaptive render budget](ABODE-LOBBY.md#gpu-first-city-rendering-and-adaptive-performance) governs drawing-buffer density.

Active fill/effect targets are 20 Hz constrained or 30 Hz otherwise; settled moving fluid uses the lower shared 10/15/20 Hz idle targets. Empty, settled constrained-tier and reduced-motion static gauges stop waking the scheduler. The low tier only wakes for an actual gain, a fill change or a paid pulse; steady material uses the last complete frame. Particle drawing is separately paced and unnecessary clear/mask work is skipped. Hidden or inactive buffers park at 1x1, with unused GPU resources released after four seconds on constrained devices or twelve seconds otherwise. The visual-only Canvas2D and DOM fallbacks remain functional under denied/lost WebGL, with no fake income or altered breakthrough. Explicit QA renderer selection or `gpuQA=1` permits headless software GPU tests; the normal production path does not force that renderer.

Constrained lifecycle browser QA recorded an alpha upload of 173,056 bytes, zero idle fluid draws/host-measurement reads and correct resource retirement/re-entry. Static and moving WebGL flicker tests retained nonblank alpha255 in sampled filled frames through resize, DPR change, re-entry, full gauge and context loss, with no repeated draws for unchanged static fill. These browser tests validate behavior, not physical GPU speed.
