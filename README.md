# ArkZone
An original, open-source idle cultivation RPG. A player accumulates Qi while idle, advances through realms, hunts monsters in continuous real-time auto-combat, gathers herbs, brews medicine, and forges gear. Inspired by the genres of Tale of Immortal and Overmortal; no franchise assets, content, or code are included.

**Stage:** Current playtest: original floating-city landscape and Abode interior, with one-time **Cultivate**, threshold-gated **Breakthrough**, and session-only Qi progression. Economy, combat, mastery and saves are future-facing engine modules, not exposed in this playable UI. Prototype balance and content are subject to revision.

- Three.js 2.5D presentation with an accessible text-first interface.
- Desktop landscape and mobile portrait; iOS-first safe-area-aware layout.
- Single-player, deterministic simulation separated from the render clock.
- Future engine modules include capped offline progression, auto-combat, loot escrow and the save system; the current runtime deliberately does not read, write or restore player saves.
- Sword mastery through level 100 (Sword Saint), normal-level and major-rank bonuses.
- Gathering, cooking, alchemy and two forge tiers as initial vertical slice.

## Start locally
Requires Node.js 20.19+ or 22.12+ (Vite 7).
```bash
npm ci
npm test
npm run dev
```
To make a production bundle: `npm run build`; then `npm run preview`.

## Documentation
- [Game and engine design](docs/ENGINE.md)
- [Art direction and asset provenance](docs/ART-DIRECTION.md)
- [Floating city lobby and scene rig](docs/ABODE-LOBBY.md)
- [Current city source and registration](docs/CITY-SOURCE.md)
- [Current city QA](docs/CITY-QA.md)
- [Abode interior and current art direction](docs/ABODE-INTERIOR.md)
- [Supplied portrait cave artwork QA](docs/CAVE-SOURCE-QA.md)
- [Earlier interior QA](docs/INTERIOR-QA.md)
- [Current asset loading, transparent artwork and Qi effects](docs/ART-LOADING-QI.md)
- [Asset-loading and VFX regression QA](docs/LOADING-AND-ALPHA-QA.md)
- [Asset-loader implementation](docs/ASSET-LOADING.md)
- [Cultivation HUD and input design](docs/CULTIVATION-HUD.md)
- [Cultivation HUD and gesture QA](docs/CULTIVATION-QA.md)
- [Floating city visual QA](docs/ABODE-QA.md)
- [Save semantics](docs/SAVES.md)
- [QA and regression plan](docs/QA-PLAN.md)
- [Visual revision QA](docs/VISUAL-QA.md)

## License
The original software source and documentation are released under the [MIT license](LICENSE). Third-party dependencies retain their own licenses. The city and portrait cave images supplied by the owner are included for this project as requested; no separate public reuse license for these images is asserted here. See [asset provenance](docs/CITY-SOURCE.md).
