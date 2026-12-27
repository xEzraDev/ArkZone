# Original city painting: release acceptance

> Historical milestone evidence: the live city is now the complete static original painting, fully contained on PC and natively scrollable on touch where needed, without a custom camera loop or solar cycle. See [current static city and QA](ABODE-LOBBY.md). Earlier measurements and layer paths below describe their original release, not the current renderer.

> **Historical playable scope:** this report describes prior versions. The current session-only playtest intentionally removes other navigation and player save/restore from the active UI. See [current interior scope and QA](INTERIOR-QA.md).

The actual game entry point was tested after a production Vite build using the original city JPEG. This is the city-centered revision, not the previous generated-panorama test. The release candidate loaded `index-Da9-35M8.js`. No physical iPhone or Safari session was available; touch and safe-area results below come from Chromium.

## Is the owner's city really on screen?

- The local asset and the bytes received by Chromium were exactly 283,587 bytes with SHA-256 `dc2eef8004eac1a9999ae55221ca796639d47bfc19a548caa88db9758c946ad9`. The image element used by the renderer decoded the unaltered 1536 × 658 JPEG. Neither the prior generated panorama nor its old cave was requested.
- To check that fetching the file wasn't enough to falsely pass, the uploaded JPEG was independently sampled at the screen positions used by the production camera. Comparison excluded the HUD and intentional cave/sign artwork. Midday screenshot vs. original: 216,450 visible pixels on the 390 × 844 arrival had RGB correlation **0.99892**, mean absolute channel difference **1.41 / 255**. On desktop (1366 × 768), 638,106 pixels had correlation **0.99834**, difference **1.57 / 255**. Both portrait swipe limits exceeded 0.996 correlation; the painted fallback reached 0.99859. This measures the rendered art, not a claim that in-game grading and overlays are byte-identical.
- The phone arrival centers the slate-roofed civic gate. A leftward finger swipe reveals the Abode east of the city. In the actual capture the small neutral-gray stone shelter sits between the existing posts on the original platform. The flag and front rim are still visible; no new floating island is used. Fine details are filtered to avoid sparkly reduced-scale contours.

## Interaction and layout

- All **8** release scenarios passed: desktop Three.js, portrait Three.js, midnight, painted fallback with WebGL unavailable, compact phone, simulated notched phone, accelerated time cycle, and WebGL context loss with fallback panning. No unhandled page errors or failed art requests.
- Genuine touchscreen gestures traversed both camera limits (about **1,326 CSS px** total on 390 × 844), reversed without page scroll/history navigation, revealed the full plaque and opened the Abode. Desktop tested actual mouse dragging and keyboard panning. No exposed black seam was found at either stop; visible side columns were independently sampled.
- The shelter foot mapped to original image position **(1062, 302)** within **0.02 source pixel** in the 390 × 844 and 1366 × 768 captures. A pan moved the cave, sign and city equally (1.000 × camera travel). The mount was checked again after resizing to 430 × 932, 844 × 390, and 390 × 844. Its vertical lettering is part of the world texture, not a fixed HUD item.
- Top rail, bottom dock, tab geometry and generated icon atlas assignments matched the preceding build across all eight scenarios. The four tabs and panel controls remained operable; minimum targets were 44 × 44 CSS px. Controls stayed inside injected 47 px top / 34 px bottom safe insets and the viewport had no document overflow.
- Noon and midnight from the same camera were visibly distinct. Mean scene luminance in a sample excluding the HUD fell from **135.65 to 104.72 / 255**. The accelerated visual clock advanced during the test. On the phone the solar disc clears the swipe hint.

## Gameplay and evidence

All **45** Node tests passed. Three separate browser gameplay journeys at 375 × 667, 390 × 844, and 1280 × 720 passed, including keyboard navigation, breakthrough, gathering, crafting, auto-combat, loot and durable reload. All opened QA browsers were closed after capture.

Before/after evidence pairs use the same viewport, camera-arrival state and midday phase for the relevant releases. The portrait transition intentionally changes the view from the previous generated scenery to the actual city's center. Four review sheets were generated from unaltered screenshots: `City-before-after-phone.jpg`, `City-before-after-desktop.jpg`, `City-swipe.jpg`, and `City-day-night.jpg`. They are delivery artifacts, not runtime game textures.

## Reproduce

Build using `npm ci`, `npm test` and `npm run build`. With Python Playwright and Chromium installed, run `python tests/abode-browser.py --out-dir /path/to/evidence` and `python tests/browser-smoke.py`; optionally set `CHROMIUM_EXECUTABLE` to a local Chromium binary. The scene test checks actual network response bytes, decoded dimensions, world-coordinate attachment, both camera limits, real interactions, UI bounds and the context-loss fallback. Use `?scenePhase=0.5` and `?scenePhase=0` for deterministic noon and midnight. Physical Safari, device thermal/GPU performance, and OS-level back gestures remain separate device acceptance checks.
