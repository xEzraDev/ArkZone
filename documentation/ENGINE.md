# ArkZone — Engine overview

> The current playable milestone exposes only the city, Abode interior and a one-time Cultivate action and manual Qi-threshold Breakthrough. The engine modules below are retained for later design; player persistence and other activities are not active in the session-only playtest. See [current scope](ABODE-INTERIOR.md).

## Product direction (confirmed)
An idle, text-first cultivation RPG with lightweight 2.5D visual presentation. Both PC (landscape) and phones (portrait), prioritizing iOS screen fit. Single-player initially. Original fantasy world and original assets; Tale of Immortal and Overmortal serve as genre references rather than copied content. Start with system functionality, then polished art and content.

## Loop
1. Cultivate and gain Qi over time; manually break through to the next major realm.
2. Select an enemy and enter a continuous real-time hunt. Independent player and enemy attack clocks, no turn rounds or per-hit log.
3. A kill awards mastery experience and adds drops to the expedition's unbanked loot; automatically find another enemy of the same species after a short search.
4. Retreat at any time to collect the pending loot exactly once. If the player dies, discard pending loot and return to the lobby with zero HP; banked inventory stays safe. Food and medicine restore HP.
5. Gather herbs, craft consumables and higher gear, and return to harder hunts.

## Engine architecture
- `progression.mjs`: realm definitions, Qi integration, breakthroughs, derived stats, 100 sword mastery levels. Minor 1.5% per level and +18% on a new ten-level rank, +25% on Sword Saint; all values provisional.
- `combat.mjs`: deterministic independent microsecond clocks, enemy respawn and loot escrow. No renderer or storage dependency.
- `economy.mjs`: harvesting, resource inventory, recipes, food, alchemy and crafting.
- `persistence.mjs`: local versioned JSON save, cap and repair.
- `engine.mjs`: simulation orchestration, commands and presentation snapshot; 250 ms fixed simulation steps. Away periods are clamped to 24 hours by default, may later be tuned. Cultivation, gathering, hunt and idle lobby are separate activities for this first slice; parallel activities and whether Qi grows during hunts remain design choices.
- `ui.mjs`, `ui.css`, `scene.mjs`: full viewport in-game HUD with a swipeable floating-city painting, separate structure and environment layers, world-anchored Abode plaque, and generated HUD icons; Three.js render-only layered 2.5D presentation with DOM fallback. The city scene is independent of the simulation. See [the current city source](CITY-SOURCE.md) and [Abode lobby](ABODE-LOBBY.md). Visual renderer does not change outcomes and can degrade to CSS if WebGL is unavailable.

## First-pass tuning and controls
Seven test realms, one sword mastery discipline, three enemy types and a small collection of recipes. This is a working engine demonstration, not a balanced content release. Equip the two crafted blade tiers automatically (no loadout screen yet). Local saves stay in the browser and are not synchronized between devices. No account, server, anti-cheat or real-money systems. An uninterrupted single-tab session is supported; cross-tab conflict resolution is a later milestone.

## Lifecycle
Build → Test → QA → Compare → Improve → Repeat. Keep game data independent from renderer, add regression tests for every fixed bug, update this document and QA report, validate portrait and landscape before releases. No publish of unreviewed secrets/assets.

## Later stages
Character creation, inventory/equipment slots, world exploration/selectable regions, scalable content definitions, multiple mastery paths/ranks, tiered crafting materials/recipes, richer encounter logic, offline summary, artwork and animated effects. Balance, lore, realm names, mastery ladders, and cap require future decisions. No monetization or multiplayer unless requested.
