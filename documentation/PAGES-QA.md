# GitHub Pages package verification

> Historical milestone evidence: the live city is now the complete static original painting, fully contained on PC and natively scrollable on touch where needed, without a custom camera loop or solar cycle. See [current static city and QA](ABODE-LOBBY.md). Earlier measurements and layer paths below describe their original release, not the current renderer.

> **Historical playable scope:** this report describes prior versions. The current session-only playtest intentionally removes other navigation and player save/restore from the active UI. See [current interior scope and QA](INTERIOR-QA.md).

The packaged `docs/` directory was served locally at the case-sensitive project path `/ArkZone/`, rather than at a host root. The verification used Chromium with Three.js/WebGL and a 390 × 844 mobile touch viewport. This is a release-package test, not a physical iPhone Safari test or a check of the public URL.

- The game (not a landing page) loaded. Its 11 requested URLs, including HTML, code and art, stayed under `/ArkZone/`. No HTTP failures, failed requests, external requests or JavaScript errors were observed.
- The city decoded at 1536 × 658, and the response matched the owner's original JPEG byte for byte (283,587 bytes; SHA-256 `dc2eef8004eac1a9999ae55221ca796639d47bfc19a548caa88db9758c946ad9`). The matched environment layers, cave, plaque and painted HUD loaded.
- Two touchscreen swipes moved the camera from 0 to 340.69 CSS pixels and brought the Abode plaque into view; tapping the plaque opened the cultivation panel.
- All four tabs opened the expected panel, each with a different crop of the generated icon artwork. The document stayed inside the portrait viewport.
- Gathering remained active after reloading the page. The isolated test context and browser were closed afterward.
