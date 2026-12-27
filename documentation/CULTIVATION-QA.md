# Cultivation controls and touch input

> Historical milestone evidence: the live city is now the complete static original painting, fully contained on PC and natively scrollable on touch where needed, without a custom camera loop or solar cycle. See [current static city and QA](ABODE-LOBBY.md). Earlier measurements and layer paths below describe their original release, not the current renderer.

## What the production browser test does

- Starts in the supplied city. Enters the Abode through the world-space sign, returns with the Back icon, and re-enters through the painted cave entrance without moving the camera. A fresh page must always return to zero Qi in the city.
- Checks the cave layout in CSS pixels: Back below the top rail, no visible Abode heading, complete seated figure, centered Qi bar, readable rate and one centered action. Interactive targets must be at least 44 × 44, and the action must paint its own generated bitmap rather than using text or a placeholder alone.
- Verifies that Qi cannot start until **Cultivate** is pressed and the button remains gone for the document. The normal-rate visual fixture uses the explicit engine constructor option `qiMultiplier:1` only in intercepted QA bundle bytes: Mortal Realm 1 Qi/s, locked at 59 and ready at 60; Qi Gathering Realm I 5 Qi/s, locked at 60 and ready at 65. The live-multiplier suite `tests/cultivation-ladder-browser.py` preserves the production 10,000× flag, drives only the engine's injected clock, verifies exact whole-second gain and paid surplus, and exercises all 80 explicit manual transitions through Mahayana Realm X.
- Tests single-finger city movement in both directions, pinch, double tap, an edge swipe, touch hold, selection suppression, Ctrl-wheel and keyboard access. Ordinary touch, desktop dragging, Back, keyboard activation, Escape, room focus, simulated notch/home insets, rotation, no-WebGL mode, context loss, and reduced motion are tested separately.
- Checks no localStorage, sessionStorage, IndexedDB, Cache Storage or cookies are touched. All network resources must belong to this release's own base path. The original city art is verified by SHA-256. Actual painted fallback pixels are compared against the cave and alpha-composited figure, not just positive DOM dimensions.

## Reproduce

From the project root:

```sh
npm ci
npm run pages
python -m pip install playwright Pillow
python -m playwright install chromium
python tests/abode-browser.py --dist docs --out-dir /tmp/arkzone-cultivation-qa
```

The suite serves packaged files under `/ArkZone/`. Set `CHROMIUM_EXECUTABLE` or use `--browser` for an existing compatible Chromium. For the shorter no-WebGL phone run, use `python tests/browser-smoke.py --dist docs`. For a writable Windows evidence path replace the Unix temp directory above.

## Scope

Chromium touch emulation is not a physical iPhone Safari test. Web content cannot guarantee suppression of Safari or operating-system navigation/accessibility gestures. The tests do not claim to disable browser chrome, system magnification, keyboard/browser zoom commands or a native accessibility override.

## Historical observed release results (previous seven-realm configuration)

**10/10 local production browser scenarios passed** for the exact `docs/` package (JS `index-DW_A2zd8.js`, CSS `index-BeYUq8Pr.css`). Seven complete progression journeys passed: 320×568 fallback, 390×844 WebGL, 390×844 fallback, 390×844 with 47/34px simulated safe insets, 430×932 WebGL, 568×320 landscape fallback, and 1366×768 WebGL. The phone was also rotated to 844×390 and back inside the cave. The other three cases covered midnight, an advancing sky cycle, and a forced WebGL context loss.

- Seven journeys confirmed zero income before the one-time start, then exact 1 Qi/second, a locked 59 → ready 60 transition, spending 60, then 2 Qi/second and the 299 → 300 eligibility transition. All seven preserved progression on returning to the same city's camera and reset it on reload. The 390px painted fallback also advanced manually to Heaven Ascendant: `+64/s Qi`, active accrual and no spurious breakthrough prompt.
- On 390×844 the Back hitbox was 46×46 at x=6, y≈53, under the rail's bottom at y≈48. The bar, rate and 155×48 action all centered at x=195; the seated figure's measured center was 194.99. Both compact landscape actions and Back remained at least 44px high. All seven action stacks centered on the viewport; the greatest horizontal offset from the painted figure's box center was 5.48px at 1366px (the figure sits on the painted dais).
- Both actual bitmap actions were requested within `/ArkZone/art/interior/` and used by the visible button. No visible Abode heading, irrelevant buttons, text selection, accidental activation by pinch, or history/scroll change was observed. Pinch and double tap left Chromium's reported visual viewport scale at 1; native single-finger scene panning, tapping and keyboard activation remained functional.
- First-frame fallback pixel comparison at 320×568: mean channel error **2.88/255** in the sampled cave and **4.53/255** in the clothed figure, versus **44.09/255** if the figure were absent. The comparison rounds each destination edge, matching the browser's CSS paint geometry; the existing <12/255 figure acceptance threshold remains unchanged.
- All ten scenarios reported zero uncaught page exceptions and zero failed resource requests. No forbidden storage/cookie reads or writes were observed. These are local mounted-package results, not a physical Safari test or verification of public hosting.

## Current 81-state cultivation QA

- `python tests/cultivation-ladder-browser.py --dist docs --out-dir <private QA folder>` verifies actual 1366×768 WebGL, 320×568 Canvas2D, and 568×320 DOM-only/reduced-motion. All three cases passed. The full compact journey rotated into narrow portrait at long Foundation Establishment Realm VIII and Tribulation Transcendent Realm VIII, confirmed no clipping, paid all 80 transitions (8 major and 72 minor), continued exact Qi after Mahayana Realm X, and showed no breakthrough action or readiness badge at maximum. No Spirit Stones mutations occurred.
- Major feedback was golden with a second echo and 14 animated sparks; minor feedback was jade with 6 and no echo. Sampled particle frames never exceeded the authoritative gauge fill; reduced-motion showed only a brief static colored seal. A rapid second-click event could not pay another threshold, and leaving/re-entering the cave cleared the old effect.
- Independent normal-rate visual checks passed the 16:1 empty/partial/full/spent DOM gauge and the compact actual red-dot ready/spent/next-threshold/pan/resize journey. Physical iOS devices remain untested.
