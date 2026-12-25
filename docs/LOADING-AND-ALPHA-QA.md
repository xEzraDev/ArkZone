# Asset loading, cutouts, and cultivation QA

## Reproduce

From the project root, run `npm run pages`, then:

```sh
python -m pip install playwright Pillow
python -m playwright install chromium
python tests/abode-browser.py --dist docs --out-dir /tmp/arkzone-abode
python tests/loading-vfx-browser.py --dist docs --out-dir /tmp/arkzone-abode
```

Set `CHROMIUM_EXECUTABLE` to use an existing Chromium executable. Run the motion check on its own after the full journey suite. Both tests host the **packaged** game under `/ArkZone/`, not a development server. Dependencies are test-only.

## What is measured

- **Startup:** a fixture allows the last required image to finish its network transfer but withholds its decoded result. With 12 of 13 ready, the loader must be visible, keyboard/touch must not enter the game, and neither the simulation nor the city may start. Releasing the same image permits entry. A separate fresh browser context returns a controlled HTTP 503 on that asset; the loader must explain the error, offer keyboard-focused Retry, and recover without discarding the other 12 decodes.
- **Transparency:** alpha is checked on the exterior cave, plaque, Back icon, frame, and both action buttons. Transparent image corners and opaque artwork must coexist; the frame's central aperture must be open. A second test compares an empty in-game gauge on the actual cave against the same pixels of bare cave. A CSS-only check or a screenshot over a blank field would not establish this.
- **Motion:** before cultivation, there must be no painted particles and no income. After clicking Cultivate, the normal game clock must create an earned whole-Qi receipt. The test reads distinct real canvas frames with nonzero alpha, checks Back clears them and checks returning from the city does not replay a burst. Reduced motion must still earn Qi without particle motion. The still-image evidence freezes a previously observed frame from the actual particle canvas at its native position.
- **Ordinary gameplay:** seven complete cultivation journeys, plus night, an advancing sun cycle and recovering from WebGL context loss. Coverage includes touch, keyboard, 320px small portrait, iPhone-size portrait, simulated notch/home insets, compact landscape, desktop, WebGL/paint fallback, orientation change, 59/60 and 299/300 unlocks, non-persistent state, and the final realm. See [cultivation QA](CULTIVATION-QA.md) for the individual checks.
- The original portrait cave painting and source city are checked by file hash; the requested **cave cutout** is the exterior entrance, not the portrait room background. Screenshots and assertions use Chromium on a local server; this is not a physical iPhone Safari test or proof of publication.

## Release results

Tested package: `index-4tDzQBIA.js` and `index-WfhgVITF.css`. All **10/10** standard browser scenarios passed, including **seven end-to-end progression journeys**. There were zero uncaught page errors, failed requests, or forbidden storage accesses in those ten runs. At 320×568 the measured mean RGB error of real fallback output against the supplied cave painting was 3.04/255 and the meditating figure 4.50/255 (40.98/255 if missing).

All six updated cutout files decode with fully transparent corners and substantial painted areas. In the three cleaned assets, pixels with very low nonzero alpha (1–15) changed from 3.03% to 0.14% for the entrance, 1.11% to 0.24% for the plaque and 0.81% to 0.13% for Back. The original world anchor remains unchanged after a swipe or rotation. Generated buttons are different raster files, both with cutout edges; neither relies on invisible placeholder art. The obsolete panel is not packaged or requested.

Both independent **feature scenarios passed**. The deliberate blocked decode and simulated 503 each held at **12 / 13** without creating the city or simulation. On recovery all 13 distinct images had decoded; the failed frame was requested twice (first 503, next success), while good decodes were retained. The normal-motion test observed the first burst activate at **1 Qi**, changing nonzero-alpha pixel patterns on separate real browser frames, immediate cleanup on exit, no replay on return and no motion after enabling reduced motion. A fresh reduced-motion session independently reached 2 Qi with no particles. In the zero-fill screenshot, **78.82%** of the tested central strip matched the bare cave to within 2/255 per RGB channel, including the portion covered by the numeric label in the denominator.
