# ArkZone
An original, open-source idle cultivation RPG. A player accumulates Qi while idle, advances through realms, hunts monsters in continuous real-time auto-combat, gathers herbs, brews medicine, and forges gear. Inspired by the genres of Tale of Immortal and Overmortal; no franchise assets, content, or code are included.

**Stage:** Engine foundation 0.1.0 + original uploaded city landscape with matched, separately rigged artwork. Prototype balance and content are subject to revision.

- Three.js 2.5D presentation with an accessible text-first interface.
- Desktop landscape and mobile portrait; iOS-first safe-area-aware layout.
- Single-player, deterministic simulation separated from the render clock.
- Local saves with capped offline progression, automatic enemy reacquisition, voluntary retreat to collect expedition loot, defeat forfeiting unbanked drops.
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
- [Floating city visual QA](docs/ABODE-QA.md)
- [Save semantics](docs/SAVES.md)
- [QA and regression plan](docs/QA-PLAN.md)
- [Visual revision QA](docs/VISUAL-QA.md)

## License
The original software source and documentation are released under the [MIT license](LICENSE). Third-party dependencies retain their own licenses. The city image supplied by the owner is included for this project as requested; no separate public reuse license for that image is asserted here. See [asset provenance](docs/CITY-SOURCE.md).
