# ArkZone

**A quiet world. An endless path to immortality.**

An open-source, single-player idle cultivation RPG set in a painted Xianxia world. Explore the floating city of Quiet Reach, cultivate spiritual energy in your Abode, and pursue higher realms through patient progression.

[**Play ArkZone in your browser**](https://xezradev.github.io/ArkZone/) · [Report an issue](https://github.com/xEzraDev/ArkZone/issues) · [View source](https://github.com/xEzraDev/ArkZone)

`Early development` · `Three.js` · `Desktop & mobile web` · `MIT software license`

![Quiet Reach, a floating city of mountain islands, traditional buildings, bridges, and waterfalls.](public/art/abode/city.jpg)

*City artwork from the current playtest.*

## Overview

ArkZone is inspired by the cultivation progression and atmosphere of Xianxia RPGs such as **Tale of Immortal** and **Overmortal**. Its long-term vision combines idle cultivation, martial mastery, continuous combat, gathering, alchemy, and equipment crafting in an original world.

The game pairs a 2.5D, ink-wash presentation with a text-first interface. It is designed for portrait mobile play, particularly iOS, and landscape desktop browsers. The game opens directly into its world rather than a marketing landing page.

> **Current milestone:** The floating-city lobby, Abode cultivation loop, full-screen Character Panel, and the first playable Explore region are available. Mastery training, inventory, equipment, crafting and persistent saves are not yet available in the current player interface. Refreshing the page intentionally starts a new session.

## Play the current build

1. View the complete original painting of Quiet Reach on PC, or swipe horizontally through it on iOS/touch screens. Find the vertical **Abode** plaque on the eastern platform. Only the visible solid sign, cave and main platform activate the entrance; transparent gaps and surrounding scenery do not.
2. Enter the Abode and select **Cultivate** once. Mortal Realm normally earns 1 Qi per second; the temporary, explicitly labelled **TEST ×10,000** multiplier is currently enabled, so the live starting gain is 10,000 Qi per second.
3. When you have **60 Qi**, select **Breakthrough** to advance from Mortal Realm to Qi Gathering Realm I. Continue manually through each Roman-numbered stage; costs are paid exactly and surplus is carried.
4. Tap your avatar in the city or Abode to inspect your current realm, HP, ATK and DEF. Back returns to the same scene and does not interrupt cultivation.
5. Return to the city whenever you like. Cultivation continues within the same session.
6. Select **Explore** in the leftmost city dock slot, choose **Ancient Bamboo Forest**, and start an expedition. Move with WASD or the touch joystick. Your sword attacks the nearest eligible beast automatically in melee range; stay out of hostile areas to heal or return to Quiet Reach.

| Action | Mobile | Desktop |
| --- | --- | --- |
| View the city | Bounded horizontal swipe when the height-fitted painting is wider than the screen | Complete original painting fits the available area; no swipe |
| Enter the Abode | Tap its entrance or plaque | Click the entrance or plaque |
| Begin cultivation | Tap Cultivate | Click Cultivate |
| Advance a realm | Tap Breakthrough when available | Click Breakthrough when available |
| Open character panel | Tap the avatar | Click the avatar or focus it and press Enter |
| Close character panel | Tap Back | Click Back or press Escape |
| Return to the city | Tap Back | Click Back or press Escape |
| Explore Ancient Bamboo Forest | Drag the movement joystick | WASD / arrow keys (automatic fixed camera) |
| Auto-attack | Approach a beast | Approach a beast |
| Leave an expedition | Tap Return outside combat | Click Return or press Escape outside combat |

**Note:** Closed-game earnings and player saves are intentionally disabled in this milestone. Current progress is not retained after a page reload.

## Features & roadmap

| System | Current status | Direction |
| --- | --- | --- |
| World exploration | Playable | Original city painting, world-anchored Abode, and Ancient Bamboo Forest: smooth painted 2.5D hunting grounds, individually illustrated eight-way cultivator and spirit beasts, pose-matched ground shadows, fixed follow camera, three connected arenas and fog-revealed minimap |
| Cultivation | Playable | Passive Qi, a transparent progression gauge, 80 manual transitions across Mortal and eight ten-stage cultivation realms (81 states) |
| Character attributes | Playable | Original standing cultivator portrait, read-only HP / ATK / DEF; paid realm advances grow attributes and restore HP |
| Presentation | Playable | Static DOM scenery, compositor breathing, Unity-authored Dantian and breakthrough VFX, hardware WebGL with a Canvas fallback, Qi effects, responsive HUD and reduced-motion support |
| Real-time auto-combat | Playable (first map) | Manual movement, automatic sword attacks, zone-local chase/leash, individual respawns, Spirit Stone rewards, out-of-combat healing and entrance revival |
| Martial mastery | Engine prototype | Sword mastery from level 1 to 100, rank bonuses and the Sword Saint title |
| Gathering & crafting | Engine prototype | Herbs, food, alchemy and equipment forging |
| Save & offline progression | Not enabled | Introduce persistent progression after the core gameplay loop is stable |

### Cultivation realms

Mortal Realm has no stage. Each following realm has stages **I through X**: Qi Gathering, Foundation Establishment, Golden Core, Soul Formation, Void Amalgamation, Body Integration, Tribulation Transcendent, and Mahayana. A major breakthrough enters a new realm; a minor breakthrough advances within the current realm. Each paid step preserves surplus Qi. At **Mahayana Realm X** cultivation continues but no further breakthrough is available.

Normal base gain starts at 1 Qi/s with a 60-Qi Mortal threshold. Minor advancements increase the previous base gain by 10% rounded half-up (minimum +1), while major advancements multiply it by five. Outgoing thresholds derive only from the normal base rate, never the temporary test multiplier. Detailed threshold formulas, the exact clock, and the isolated test switch are in [Engine overview](documentation/ENGINE.md). The test multiplier can be returned to normal by changing `TEST_QI_MULTIPLIER` in `src/session-progression.mjs` to 1. The ladder itself remains independent of Explore; the hunting system reads its actual live HP, Attack and Defense and credits separate session Spirit Stones.

## Technology

| Layer | Technology |
| --- | --- |
| Runtime | JavaScript ES modules |
| Rendering | [Three.js](https://threejs.org/) 0.180.0 for optional Abode effects with a painted fallback |
| Interface | HTML, CSS and responsive layout |
| Build tooling | [Vite](https://vite.dev/) 7.3.1 |
| Testing | Node.js test runner; Python Playwright browser scenarios |
| Deployment | GitHub Pages from `main` / `docs` |

The game simulation is separated from visual rendering, so progression rules can be tested independently. Required artwork is decoded before the game begins; visual effects respond to actual cultivation gains rather than driving the simulation. The full original 3072 × 1316 city painting stays between both HUD rails and safe insets. PC displays every edge at once without swipe; iOS/touch screens fit the full image height and use strictly bounded horizontal swipe input to view every source edge without stretching. Native elastic overscroll is disabled, so holding a swipe past either extreme cannot reveal blank space. When a desktop/landscape aspect ratio is wider than the complete image, a source-color ink-wash matte fills both side gutters without cropping or resizing the painting. The original painting is top-aligned below the actual ornamental overhang, with source-color mattes directly joining the top HUD and continuing the lower ink wash behind the bottom menu circles. Neither the original source pixels nor the HUD art is cropped or covered. The lobby changes only a single compositor transform during actual touch movement, with no animation loop, canvas or GPU context, and the day/night cycle has been removed. The browser compositor handles the resting cultivator; active character-scale effects follow native display refresh up to 120 Hz on high-tier hardware, 60 Hz on balanced hardware or 30 Hz on constrained hardware. Actual speed depends on the device; no physical frame-rate guarantee is made.

## Getting started

### Prerequisites

- Git
- Node.js 22.12 or newer (Node 20.19+ within the Node 20 series is also supported)
- npm, included with Node.js

### Run locally

```bash
git clone https://github.com/xEzraDev/ArkZone.git
cd ArkZone
npm ci
npm run dev
```

Open the local URL printed by Vite in your browser.

### Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run automated engine and utility tests |
| `npm run build` | Generate the production bundle in `dist/` |
| `npm run preview` | Preview the production bundle locally |
| `npm run pages` | Run tests, build and package the GitHub Pages files in `docs/` |

Publishing is separate from building. See the [GitHub Pages deployment guide](documentation/PAGES.md) for the release procedure.

## Project structure

```text
ArkZone/
├── src/                    Game runtime, rendering and UI
│   ├── engine.mjs          Session and simulation orchestration
│   ├── progression.mjs     Legacy prototype realms, Qi and mastery rules
│   ├── session-progression.mjs Live 81-state cultivation ladder and test gain
│   ├── scene.mjs           Floating-city rendering
│   ├── abode-rig.mjs       Full painting contain geometry and original Abode registration
│   ├── interior-scene.mjs  Abode presentation
│   ├── asset-loading.mjs   Startup asset loading
│   ├── explore/            Live forest exploration, map, sprites, combat simulation
│   ├── combat.mjs          Legacy combat prototype
│   ├── economy.mjs         Future gathering and crafting
│   └── persistence.mjs     Future save system
├── art/                    Private working artwork and references
├── public/art/             Approved source game artwork
├── tests/                  Unit tests and browser QA
├── scripts/                Build and packaging utilities
├── documentation/          Project guides and QA reports
├── docs/                   Generated GitHub Pages build
├── LICENSE
└── README.md
```

Working reference and upscaled artwork and local examples belong in [`art/`](art/README.md). Only artwork approved for the game should be moved to `public/art/` and included in the published build.

## Quality & testing

Development follows a build, test, QA, compare and improve cycle. Changes should be validated at the engine level and in the actual browser experience, including small portrait screens and desktop layouts.

The current playtest's regression report covers complete cultivation journeys, asset-loading failures and recovery, transparency, touch and keyboard input, day/night motion, WebGL fallback and reduced motion. See the [latest QA report](documentation/UPSCALED-ART-HUD.md) for reproducible test steps and results. Mobile browser emulation is covered; validation on physical iPhone Safari remains a separate testing goal.

## Documentation

See the [documentation index](documentation/README.md) for all project guides and historical reports.

| Topic | Guide |
| --- | --- |
| Game systems and future engine design | [Engine design](documentation/ENGINE.md) |
| Current lobby and world registration | [Floating city](documentation/ABODE-LOBBY.md) |
| Playable forest and combat | [Explore](documentation/EXPLORE.md) |
| Cultivation scene and interactions | [Abode interior](documentation/ABODE-INTERIOR.md) |
| Artwork, assets and effects | [Upscaled art and HUD](documentation/UPSCALED-ART-HUD.md) |
| UI and gesture design | [Cultivation HUD](documentation/CULTIVATION-HUD.md) |
| Test strategy | [QA plan](documentation/QA-PLAN.md) |
| Deployment | [GitHub Pages](documentation/PAGES.md) |

## Contributing

Bug reports, design feedback and focused code contributions are welcome.

- Use [GitHub Issues](https://github.com/xEzraDev/ArkZone/issues) to report a bug or suggest an improvement.
- For UI issues, include your device, browser, screen orientation, steps to reproduce, and expected versus actual behavior. Screenshots are helpful.
- Keep pull requests focused. Run `npm test` and include browser verification or before/after comparisons for visual changes.
- Follow the existing ink-wash art direction and keep player progression independent of visual effects. Do not introduce persistent player storage into the current milestone without a design decision.

## License & credits

Copyright © 2026 [xEzraDev](https://github.com/xEzraDev).

The original software source and documentation are released under the [MIT License](LICENSE). Third-party dependencies retain their own licenses; see the [Three.js license notice](docs/third-party/three-LICENSE.txt). The supplied Ma Shan Zheng Latin webfont is under its separate [SIL OFL notice](public/fonts/ma-shan-zheng-OFL.txt). ComicNeueSansID is used only as an optional locally installed body face and is not distributed with ArkZone.

The city and portrait cave paintings supplied by the project owner are included for use in ArkZone. No separate public reuse license for these images is asserted. See the [city artwork provenance](documentation/CITY-SOURCE.md) and [cave artwork provenance](documentation/CAVE-SOURCE-QA.md). Genre references are credited for inspiration; ArkZone is an independent project.

---

**ArkZone** · Cultivate. Ascend. Forge your own path.

## Unity effects in the web game

Unity is the effects workshop; this repository is the playable browser game. No Unity player or WebGL game download is required. See [how the Abode effects are imported, positioned and tested](documentation/UNITY-WEB-VFX.md).
