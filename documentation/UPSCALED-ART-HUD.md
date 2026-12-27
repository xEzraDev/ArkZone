# December 26: Upscaled landscape and HUD reference

> Historical milestone evidence: the live city is now the complete static original painting, fully contained on PC and natively scrollable on touch where needed, without a custom camera loop or solar cycle. See [current static city and QA](ABODE-LOBBY.md). Earlier measurements and layer paths below describe their original release, not the current renderer.

The owner requested the artwork in `art/upscaled/` and review of `art/test/`. The source masters remain private and unchanged; the game uses proportional, mobile-conscious derivatives under `public/art/`. The preceding city JPEG and its byte-exact acceptance checks remain historical evidence.

## Artwork provenance

| Owner-supplied master (local) | Dimensions | SHA-256 |
| --- | --- | --- |
| `art/upscaled/city_upscaled.jpg` | 6144 x 2632 | `c66fb1e9855b6f03c1017fe10d2dc036c1b1bf1f6e254deb2ee3c93e2a1cc5f6` |
| `art/upscaled/far-match_upscaled.webp` | 7692 x 3272 | `8920f2655381ca46730476a98b410fd571ee02945aa2334adc05caee60c967b5` |
| `art/upscaled/cave-match_upscaled.webp` | 2472 x 1156 RGBA | `8c7e8cbd717b5dc6143604118fbf3da846cdd2cdbc0800775c655cece01cb230` |
| `art/test/bar.png` | Reference raster | `1ac1fc5d46b212f740da93d190094f85aa8bd6f0f5028b006137489920894db2` |
| `art/test/bar-vfx-test.html` | Reference prototype | `c103fe481efcc3320aa4bed35b0d9a41f13599f0053fb699f952b8a02ebb966c` |

| Runtime path under `public/art/` | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `abode/city.jpg` | 3072 x 1316 RGB | 1,158,785 | `96e55d008dcbdde2ffff7c60ce279caba2ba189a968e3fdf8872e8ced7ca18f6` |
| `abode/far-match.webp` | 3846 x 1636 RGB | 97,826 | `3a55b9adca83a7aede90de4fd230b263aa3475babbbf48c058ccfda5aa551596` |
| `abode/cave-match.webp` | 1236 x 578 RGBA | 161,674 | `341cb2fe878b3610cd638d0175093d19faaa4a388539d8b11747009bb38d1411` |
| `hud/bottom-rail.webp` | 1472 x 305 RGBA | 337,078 | `436a44cfdf5a89dde08e6d3c0bd8e7ee1ecb936dbb5ea47e26c0c813de1e0928` |

Each landscape derivative is twice the original runtime dimensions and half its supplied 4x master dimensions, without cropping, translation or aspect changes. The exterior cave's faint near-transparent pixels (alpha below 8) are cleared and its image boundaries fully transparent. The three decoded texture bases together occupy approximately 42 MiB at four bytes per pixel, compared with about 169 MiB for the full masters, before mipmap and browser overhead; all derivative dimensions fit within 4096 pixels.

## Registration and effects

The world continues to use the original 1536 x 658 logical city design space. The Abode footing stays at approximately (1062, 302), not at a new derivative-pixel coordinate. Preserve framing, camera limits, plaque contact, shared original-world registration and hit areas. The portrait cave interior painting is unchanged.

The new rail is a lossless WebP derived from bar.png by cropping source box (40, 1608) to (2002, 2014), clearing alpha at or below 5, and resizing to 1472 x 305; its visible bounding box is (4, 5) to (1467, 300), with fully transparent corners. Fixed caps retain their detail while the quiet center stretches. The HUD implementation uses the existing safe-area frame geometry, two clipped silver-blue motion overlays, CSS-only animation, a static fallback, hidden-tab pausing and reduced-motion support. Asset readiness must include the new art (14 required images). Maintain the current session-only cultivation rules; these effects must never drive Qi income.

## True-alpha rail correction

The owner clarified that the rail must not be backed by an extra filled rectangle or overlapping background plate. The supplied artwork already has genuine alpha: approximately 26.56% of its runtime raster pixels are fully transparent. The painted dark center belongs to the original rail itself and is retained; no separate CSS fill, artificial border or replacement asset is added.

The world now spans the previous dock row behind the rail and home-indicator inset. Both city and cave paintings continue to the bottom edge; the transparent source silhouette reveals their actual pixels, not a solid dock color. The rail remains non-interactive, above the scene only as ornament art. The 400-pixel cap slices retain an exact alpha mask (368% image sizing), with a static no-motion fallback when masking is unavailable. The middle section remains steady. The original logical city coordinates and cave/plaque anchors are unchanged; viewport height and crop recompute normally.

Cultivation retains an invisible bottom reserve equal to the rail height plus safe-bottom inset. The panel's measured height incorporates that reserve for the interior layout, keeping all control ink and touch targets clear of the ornamental rail. The top status rail is unaffected. This correction changes presentation, not the asset manifest or simulation.

## QA and publication checklist

- Confirm derivative hashes and decoded dimensions, WebGL and painted fallback, city and Abode registration through both panning limits and rotation, safe-area fitting, and rail clipping.
- Confirm preloading and retry with the new art count, no page/resource errors, one-time Cultivate, threshold-only Breakthrough and no saves.
- Compare actual before/after captures at phone and desktop sizes; test motion and reduced motion separately.
- Recheck actual world pixels through clear rail margins with the rail visible versus hidden, and ensure all motion is confined to the painted cap silhouette. Confirm the cultivation stack ends above the rail and safe-bottom reserve in portrait, compact landscape and notched layouts.
- Confirm `art/test/`, `art/upscaled/` and working originals remain excluded from Git and that the packaged runtime files match the approved derivatives.

## Previously verified local candidate (before true-alpha correction)

- Production Pages build: passed; 62/62 Node tests, 19 packaged game/license manifest files. All 14 decoded assets total 2,635,342 download bytes, approximately 66.9 MiB aggregate base RGBA before mipmaps/browser overhead.
- Chromium: 10/10 browser cases passed (including seven cave/cultivation journeys), covering portrait phones, desktop, large phone, night, painted fallback without WebGL, 320px compact screen, simulated iPhone safe insets, compact landscape, day/night and WebGL context loss.
- Two targeted loading and VFX tests passed. The loading gate held at 13/14 until 14/14, including retained successful assets during retry; real rail motion changed 333 left and 342 right pixels but zero center pixels. With reduced motion, all 9,360 examined pixels stayed identical. Qi income, threshold gating and transparency passed.
- Packaged copies of the four changed artwork files match the approved runtime hashes above. Private test/reference masters remain excluded from Git.
- Physical iPhone Safari, device thermal/GPU behavior and native browser edge gestures were not tested.

## Corrected true-alpha build: verified local results

- Production build and 62/62 Node tests passed. The corrected 10/10 Chromium journey suite passed, including city/Abode entry, cultivation and responsive layouts.
- Eight actual screenshot pairs verified that the world is visible through the ornament's transparent regions. Mobile city, mobile Abode, painted-fallback city and painted-fallback Abode each matched the underlying terrain at all 2,316 sampled pixels. Desktop city matched all 9,506 sampled pixels; desktop Abode matched 99.99%. Simulated notched-phone city and Abode each matched all 15,576 sampled pixels, with the entire home-indicator strip matching the underlying world. The actual painted ornament regions matched their expected reference at 99.85-100%.
- Live masked VFX changed 248 left and 179 right pixels, zero center pixels, and leaked into none of the 2,316 fully transparent sample locations. No backing plate or added border is present.
- Both serial loading and VFX scenarios passed after an initial timeout during concurrent software-rendered Chromium runs. Reduced motion left all 9,360 rail pixels static and 2,316 transparent pixels matched terrain. No particles appeared while actual Qi reached 2; the zero-fill gauge retained the bare cave across 75.25% of its interior. Final local QA: 62/62 Node, 10/10 Chromium journeys and 2/2 targeted scenarios passed. Physical iPhone Safari and actual device GPU/thermal performance remain untested.

The owner approved public release after QA passes. Deployment and independent live-site verification remain pending.
## Full-bleed rail refinement

The owner requested edge-to-edge coverage and a slightly thicker rail. The existing 1472 x 305 lossless raster and its verified SHA-256 are unchanged. The normal ornament thickness increases from 24-40px to clamp(30px, 4.5vmin, 46px); compact landscape increases from 17px to 22px. The art now also occupies the bottom safe area, but gameplay controls retain a separate invisible reserve equal to the ornament height plus safe-bottom inset.

The renderer extends the existing artwork just beyond its clip: top overscan is 1.8% of the reserve, bottom overscan 24%, and side overscan 24% of each cap width. Cap width is the complete art height multiplied by 400/305, capped at 40vw; the original 400px border-image slices and corresponding 368%-wide alpha masks stay in exact alignment. Only naturally clipped source ornament pixels occupy the edges, not a duplicate backing, drawn frame, or plate. Transparent areas still reveal the continuous world beneath the rail; motion remains clipped to original art and the middle remains steady.

### Verified refinement checks so far

- Fresh Pages build passed (19 packaged game/license manifest files). Runtime CSS index-2FKixw76.css and JS index-D2U2ROH6.js; 62/62 Node tests passed.
- Both targeted loading/VFX browser scenarios passed. At 390 x 844 the dock height increased from 24 to 30px. The actual visible ornament reached its full bounds (0,0 to 389,29), including an entirely painted bottom-center final row. Of 747 truly transparent sample pixels, 99.87% matched the underlying terrain; 99.99% of opaque-art samples matched the expected artwork.
- Live flank motion changed 553 left and 384 right pixels, no center pixels and no transparent-region spill. Reduced motion kept all 11,700 examined rail pixels static.

### Final full-bleed regression

- All 62 Node tests, 10/10 Chromium browser cases and 2/2 targeted loading/VFX scenarios passed.
- Actual painted bounds: 390 x 30 mobile rail (x=0-389, y=0-29); 1366 x 35 desktop rail (x=0-1365, y=1-34); 390 x 64 simulated notched-phone rail (x=0-389, y=0-63). Every bottom-center sampled row was fully painted. The shaped alpha areas still matched underlying terrain at 99.73-100%; no flat background was introduced.
- Compact landscape rail measured 22px. Cultivation controls and safe-area boundaries passed all viewport scenarios.

The owner approved pushing and deploying after QA passes. Full-bleed release 80dbdc9 was independently verified live at 11:21 PHT, with successful GitHub Pages workflow 51889501739. The actual live index-D2U2ROH6.js and index-2FKixw76.css loaded all 14 required assets, reported a transparent rail, matched the 1363px viewport width and ended exactly at viewport y=936. Physical iPhone Safari has not been tested.

## Subsequent Qi bar fill update

The new cultivation gauge reference, exact asset extraction, animated masked fill and verified QA are documented in [QI-BAR-VFX.md](QI-BAR-VFX.md). They are independent of this deployed lower ornament and preserve its art and full-bleed sizing. The prior 14-image startup manifest is superseded by the new 15-image manifest.
