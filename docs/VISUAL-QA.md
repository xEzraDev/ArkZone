# ArkZone • Painted game HUD verification

> **Historical playable scope:** this report describes prior versions. The current session-only playtest intentionally removes other navigation and player save/restore from the active UI. See [current interior scope and QA](INTERIOR-QA.md).

The startup screen is the playable cultivation lobby. The status rail shows the character's realm, Qi and vitality. The center field presents a seated swordsman in a painted mountain retreat; the command panel and persistent dock operate the game. No promotional page or “enter game” gate sits in front of it.

## Before and after

The original engine-validation build placed journal cards below a webpage header. In a 390×844 Chromium viewport, the Retreat document reached 907 px and the Workshop reached 1,096 px. The redesigned HUD fits the same 844 px viewport, keeping controls in a scrollable command panel rather than scrolling the page. At 1366×768, the original Workshop reached 820 px; the new layout remains 768 px tall. The before/after screenshots were recaptured at **matching viewport dimensions** from the old and new production bundles.

## Acceptance checks

| Check | Evidence |
| --- | --- |
| Core game | All 37 Node tests pass. No changes to combat, economy, progression or save formats were required for the redesign. |
| Full player journey | Production UI passed keyboard-accessible cultivation, breakthrough, gather, alchemy, combat, voluntary retreat, forge, defeat, healing, save and reload at 375×667, 390×844 and 1280×720. |
| Screen fit | Retreat, Hunt, Workshop and Satchel checked at 320×568, 390×844, 430×932 and 1366×768 with WebGL. Each tab stays inside the viewport. Action and target controls are at least 44 CSS px tall and can be reached, including by scrolling their internal panel. |
| Safe areas | A 390×844 portrait layout with simulated 47 px top and 34 px bottom CSS safe insets retained bounded layout and reachable controls on all four tabs. This is not a physical notch measurement. |
| Artwork and fallback | The original 1672×941 opaque landscape and 1254×1254 alpha character both load from local WebPs. The Three.js field renders the composed artwork. With WebGL unavailable at 390×844 and 1366×768, both original assets still load and the hunt remains operable. |
| Runtime | No captured page exceptions, failed resource requests or HTTP errors in the final visual matrix. Combat can start and retreat at all seven test configurations. |
| Visual regression fixed | Capitalizing the live realm label through CSS changed its rendered text and broke the existing “Mortal” smoke assertion. The label now keeps its semantic case; the original journey test passes without loosening its expectations. |

Tested bundle: CSS `index-DtIRyAdH.css`, app `index-D5JphGPZ.js`, Three.js `three.module-Dcbj-bkz.js`. Software-rendered desktop Chromium exercised both WebGL and DOM fallback; no claim of physical iPhone Safari validation. Production bundle builds successfully; Vite still notes the optional Three.js chunk above 500 KB uncompressed.

## Repeat

Run `npm ci && npm test && npm run build`. See [the engine QA plan](QA-PLAN.md) for the optional Playwright journey and system-browser override. For visual verification also enable WebGL, test small portrait and wide landscape viewports, exercise all four dock controls, enter/leave combat, and compare against the prior bundle at the same dimensions. Close disposable browser contexts after capture.
