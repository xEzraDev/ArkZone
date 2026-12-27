# City and Abode: release verification

> Historical milestone evidence: the live city is now the complete static original painting, fully contained on PC and natively scrollable on touch where needed, without a custom camera loop or solar cycle. See [current static city and QA](ABODE-LOBBY.md). Earlier measurements and layer paths below describe their original release, not the current renderer.

This is the **session-only playtest** of ArkZone, the idle cultivation game. Historical combat, economy and save journeys describe engine modules, not menus that should currently be visible.

## Acceptance journey

1. Load the site fresh. The uploaded city opens directly. The upper status strip shows Mortal and zero Qi. The lower strip is decorative and has no controls. There is no floating drawer, visible exploration hint, Retreat, Hunt, Workshop or Satchel.
2. Swipe left across the city on a phone to find the small vertical **ABODE** sign on the eastern platform. Tap the sign or the cave entrance. On a desktop, drag or use arrow keys to pan; focus the panorama and press Enter when the sign is in view.
3. In the separate painted chamber, the robed cultivator sits on the dais. The painted panel offers an icon-only **Back to city** button and one **Cultivate** action. Without pressing it, Qi must stay at zero.
4. Press **Cultivate** once. The button gives way to status/progress. Return to the city; its camera position should not jump, and Qi should keep rising. Revisit using the cave entrance: the action must not reappear. Back and Escape return to the city.
5. Reload. The city opens as a new player: zero Qi, no away rewards, no save warning; entering the cave offers the button again. This is intentional, not a failed save.

## Reproduce

From the repository root, install dependencies, run the engine suite, then build exactly what GitHub Pages hosts:

```sh
npm ci
npm run pages
python -m pip install playwright Pillow
python -m playwright install chromium
python tests/abode-browser.py --dist docs --out-dir /tmp/arkzone-qa
```

Use a writable local evidence folder on Windows instead of `/tmp/arkzone-qa`. Set `CHROMIUM_EXECUTABLE` or pass `--browser PATH` for an already installed compatible Chromium. For a short fallback-only run, use `python tests/browser-smoke.py --dist docs`. The suite serves actual files under `/ArkZone/`, rejects missing or mis-rooted assets, drives browser input rather than calling game navigation methods, and closes the browser and local server.

## Scope and limitations

- City parallax, parented entrance/plaque, day/night, camera bounds, source-byte identity, viewport clipping, real touch gestures and keyboard controls are checked. Portrait, desktop, WebGL2 with software rasterization, blocked WebGL, context-loss fallback, reduced motion, and simulated notch/home-indicator padding are separate checks.
- In the cave, positive layout boxes alone do not suffice: the fallback's first screenshot after readiness is compared against both the cave image and the alpha-composited character. The figure must not be clipped or covered by the panel.
- The suite forbids access to localStorage, sessionStorage, IndexedDB, Cache Storage, and document cookies. In-memory Qi must grow through navigation and reset on reload; a separately tested engine action cannot start more than once. Stored/offline progress is intentionally not seen.
- These tests use actual Chromium browser input at iPhone-sized viewports, not physical iOS Safari. A local test of the packaged Pages path is not a claim that public deployment completed.

## Historical release results (before the current cultivation HUD and supplied portrait painting)

- Packaged JS `index-Baz6IB5L.js`, CSS `index-C2VqUk6r.css`: all 16 release files matched manifest sizes and SHA-256 values (1,891,960 bytes total). All five cave assets matched their source files byte for byte; obsolete bundle `index-D-TtsEt9.js` was absent.
- **49/49 Node tests and 9/9 production browser scenarios passed.** Scenarios: 390×844 phone, 1366×768 desktop, 430×932 phone, midnight, no-WebGL 390×844, no-WebGL 320×568, simulated 47px top/34px bottom insets, advancing sky cycle, and recovery after real WebGL context loss. Across all nine: zero uncaught exceptions, failed requests, off-origin requests, or out-of-subpath requests.
- Six city → cave → city → cave → reload journeys displayed **0 → 1 → 2 → 0 Qi**; the button did not recur until refresh and no storage guard was accessed. The 390×844 phone camera remained at **357.83 CSS pixels** before and after returning. The phone was also rotated in the active cave to 844×390 and back: the cave switched compositions and both controls stayed operable.
- The 1,536×658 city texture matched the owner's JPEG exactly (SHA-256 `dc2eef8004eac1a9999ae55221ca796639d47bfc19a548caa88db9758c946ad9`). On fallback's first ready frame the 390×844 cave background differed from the expected resampled source by a mean of **1.77/255**, the clothed figure by **4.14/255** versus **43.71/255** if absent. The corresponding 320×568 values were **3.22**, **10.66**, and **43.97**. In all six interiors the complete seated character fit without touching the panel, and both controls had hit areas of at least 44×44 CSS pixels.
