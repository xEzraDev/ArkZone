# Abode lobby: v0.3 historical release QA

> Historical milestone evidence: the live city is now the complete static original painting, fully contained on PC and natively scrollable on touch where needed, without a custom camera loop or solar cycle. See [current static city and QA](ABODE-LOBBY.md). Earlier measurements and layer paths below describe their original release, not the current renderer.

> Historical camera/parallax QA: the current release keeps all scenery at the same original panorama registration. See [current fixed source rig](ABODE-LOBBY.md) for the new acceptance checks and orbit occlusion.


> **Historical playable scope:** this report describes prior versions. The current session-only playtest intentionally removes other navigation and player save/restore from the active UI. See [current interior scope and QA](INTERIOR-QA.md).

This report describes the previous generated-panorama build only. For the release that uses the owner’s actual city painting see [Source City QA](CITY-QA.md).

The lobby was tested from the built HTML entry point, not a component mockup. Comparisons use matched 390 × 844 portrait and 1366 × 768 landscape Chromium captures of the preceding and current playable builds. Neither the supplied reference nor screenshots of it are part of the game.

## What is tested

- **Input and registration:** actual browser touch dispatch (not direct state mutation), mouse dragging and keyboard panning. Compare the visible plaque lettering and cave pixels in before/after screenshots against the measured transforms of all five paint layers. Verify the normalized mount after resizing and rotating, plus both camera limits.
- **Atmosphere:** render the same camera at noon and midnight. Advance a running accelerated visual clock and confirm its phase changes; sun and moon remain independent of the cultivation clock. Reduced-motion and no-WebGL rendering are exercised separately.
- **HUD and progression:** check dock art, hit testing, focus, internal panel scrolling, touch target sizes and safe insets. Play a complete cycle: breakthrough, herbs, alchemy, repeated automatic kills, voluntary retreat, banking loot, gear crafting, player defeat, healing and saved-state reload.
- **Fallback:** compare the layer-based painting with WebGL unavailable; separately trigger a real browser WebGL context loss and verify the DOM painting takes over and still pans.

## Release results (v0.3)

- **44/44 Node tests passed** (all 37 prior simulation/economy/combat/save tests plus seven rig tests). Optimized Vite build succeeded. Its optional Three.js rendering chunk still emits Vite’s >500 kB uncompressed chunk-size advisory.
- **Three full browser gameplay journeys passed**, unmodified from v0.2: 375 × 667, 390 × 844, and 1280 × 720. This covers 3 successive auto-fight kills, bank-on-leave, defeat/loot loss, recovery to 64 HP and durable reload.
- **Eight scene scenarios passed**: native WebGL phone + desktop; midnight; no-WebGL paint path; 320 × 568 small phone; 390 × 844 notch/home inset simulation; automatically advancing visual clock; and live WebGL context loss. Zero page errors, failed asset requests or document overflow in those runs. All four distinct generated raster nav icons loaded, and both bars and all panel actions tested passed hit testing and 44 px minimum target checks.
- At **390 × 844**, a 163.8 px browser touch swipe translated the cave and plaque by 163.8 px in geometry. Independent pixel matching measured **164 px horizontally and zero vertically for each**. The reverse gesture restored the initial view. Far terrain/middle terrain/cave/plaque/foreground displacement ratios were **0.23 / 1.00 / 1.00 / 1.00 / 1.27**. The 77 px-high sign’s bottom-center stayed at approximately **(0.558, 0.351)** in cave-local coordinates during swipes, at 430 × 932, and after rotating to 844 × 390. Tapping the plaque opened Cultivation.
- Total horizontal travel at 390 × 844: **783.8 CSS px** (−486.12 to +297.68). At both clamps an extra keypress produced zero travel and both distant terrain layers still spanned the viewport. The near foliage source edge was moved out of view after QA spotted a vertical cutoff in the earlier desktop draft.
- With 47 px top and 34 px bottom safe-area values, player identity began at **y=54** and all four 95 × 55 px dock buttons spanned **y=752–807**. Both directional touch gestures and a left-edge test gesture left document scroll and browser history unchanged in Chromium.
- At the same camera position, a 360 × 560 px terrain crop averaged **202.5/255 luminance at noon** and **148.1/255 at midnight**. The automated clock also advanced without manually forcing the phase; a real WebGL context loss switched to a pannable painted fallback.
- Visual comparison with the user’s reference: the original art uses clustered tiled neighborhoods, floating cliff islands, bridges, pines, waterfalls and cloud-paper negative space. The cave is attached to the rock shelf east of the inhabited city rather than to the interface. Time of day changes the grade; the paper is warmer at noon than in the supplied reference.

## Reproduction

Run `npm ci`, `npm test`, and `npm run build`. The existing gameplay journey is reproducible with `CHROMIUM_EXECUTABLE=/path/to/chromium python tests/browser-smoke.py` and the Python Playwright package. To run the scene matrix and retain screenshot evidence, use `CHROMIUM_EXECUTABLE=/path/to/chromium python tests/abode-browser.py --out-dir /path/to/qa-output`. Omit the environment variable to use the Python Playwright install’s default Chromium. For manual visual checks serve `dist/` and compare `?scenePhase=0.5` (noon), `?scenePhase=0` (midnight) and `?sceneCycle=180` (accelerated visual day). Drag the cave across the viewport rather than moving the DOM manually. Use an actual iPhone in Safari for device acceptance: Chromium touch emulation and injected safe-area values are not physical Safari, GPU or system edge-navigation tests.
