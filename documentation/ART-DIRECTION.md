# ArkZone visual direction

> Historical v0.2 visual milestone. The current lobby is the swipeable floating city described in [Abode lobby](ABODE-LOBBY.md). The prior meditator and terrace art are retained as reusable original concept artwork, not used in the city lobby.

## The game opens directly into the playable cultivation lobby

The v0.1 interface proved engine behavior but its journal/atlas composition read as a web landing page. This redesign has no splash, advertising copy, site footer, or marketing hero. It uses a persistent status rail, character-centered cultivation scene, interactive game panels and an in-game bottom navigation dock. It retains the existing cultivation, hunt, workshop and inventory gameplay.

## References reviewed

- [Tale of Immortal — official Steam page and screenshots](https://store.steampowered.com/app/1468810/_Tale_of_Immortal/): hand-painted Chinese fantasy imagery, paper/ink panels, dark brush plaques, stat bars and ornamental metal/gold details.
- [Overmortal — publisher](https://ltgamesglobal.com/) and [official App Store listing](https://apps.apple.com/us/app/overmortal-idle-rpg/id6450879111): ink-style idle cultivation and text-oriented progression. Character-first screens, understated dark controls, progression meters and game-native navigation are useful genre conventions.

These are visual references, not imported artwork, templates, or source code. ArkZone uses its own characters, scene, icons, names and game design.

## Art specification

- Ink-wash scenery: atmospheric layered Chinese mountains, mist, traditional architecture and pale rice-paper brush texture, warm mineral pigment and restrained jade.
- Player character: dignified original sword cultivator in traditional robes, shown cross-legged in meditation; natural anatomy and detailed ink-and-color linework. Character and terrain are separate raster textures.
- UI: ink-black and graphite plaques, muted jade, parchment and antique gold. Compact typography with functional labels and meaningful meters. Avoid generic hero headings, glossy SaaS cards, and pixel art.
- Three.js: presentation-only layered scene with subtle motion. Normal gameplay persists with reduced motion or when WebGL is unavailable.
- Layout: portrait mobile HUD designed first; desktop landscape expands the scene and commands without stretching the phone design. All essential controls and stats remain accessible; only the panel scrolls when necessary.

## Asset provenance

Original generated artwork is stored in `public/art/`. No art extracted from either reference game. The game logic, save format, stat system and advance/combat rules remain separate from the visual layer.

| File | Role | Dimensions | SHA-256 |
| --- | --- | --- | --- |
| `realm.webp` | Misty mountain sect terrace; original gongbi/shan shui mineral pigment on ivory, open stone ground for the player | 1672×941 | `50d5adec593ef7f0733128820d58c10b55d37fe312acc393c0f4f5296e042cb4` |
| `cultivator.webp` | Original cross-legged sword cultivator, ivory/ink-gray/jade layered robes, front-facing meditation, isolated with alpha | 1254×1254 | `609faa26d921da7bc4ad7b59b619f4e37a056f444d9c86b7142f2aa373d336a8` |

Both images generated with built-in ImageGen, inspected independently, then encoded locally to WebP for game loading (combined ~810 KiB). The landscape and transparent figure are separately rendered and responsive, not a flattened UI image. No copied third-party art, logos, game screenshots or static text are baked into the assets.
