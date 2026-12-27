# ArkZone — Engine overview

> The current playable milestone exposes the city, Abode interior, Character Panel attributes, a one-time Cultivate action and manual Qi-threshold Breakthrough. The engine modules below are retained for later design; player persistence and other activities are not active in the session-only playtest. See [current scope](ABODE-INTERIOR.md).

## Product direction (confirmed)
An idle, text-first cultivation RPG with lightweight 2.5D visual presentation. Both PC (landscape) and phones (portrait), prioritizing iOS screen fit. Single-player initially. Original fantasy world and original assets; Tale of Immortal and Overmortal serve as genre references rather than copied content. Start with system functionality, then polished art and content.

## Live cultivation session (current)
`session-progression.mjs` is the isolated, immutable 81-state player ladder: Mortal Realm (index 0, no stage); Qi Gathering, Foundation Establishment, Golden Core, Soul Formation, Void Amalgamation, Body Integration, Tribulation Transcendent, Mahayana (each stages I–X, indices 1–80). **Mahayana Realm X** has no outgoing cost or transition. All 80 paid transitions are manual (8 major and 72 minor). The legacy `progression.mjs` seven-realm combat/stat/save prototype remains unchanged.

Let `b` denote a state's **normal** base Qi gain/s; numbered realms use zero-based realm index `r=0..7` (Qi Gathering..Mahayana) and stage `s=1..10`.

| State or transition | Normal base or cost |
| --- | --- |
| Mortal Realm | `b=1`, outgoing 60 Qi, major transition |
| Major transition from Mortal or a stage X | New base `5 × previous b` |
| Minor transition from stage I..IX | New base `previous b + max(1, floor((previous b + 5)/10))` (integer half-up 10%) |
| Outgoing minor cost at stage I..IX | `b × (13 + 4r + 2(s-1))` Qi |
| Outgoing major cost at stage X, excluding terminal | `b × (75 + 20r)` Qi |
| Mahayana Realm X | No cost, no next state; Qi continues to accrue |

`TEST_QI_MULTIPLIER = 10_000` in `src/session-progression.mjs` is a temporary global live-session gain multiplier, currently enabled and clearly identified beside the gain. Set it to 1 for the normal rate. It modifies **only** the amount awarded per full second, never the base rate progression or threshold. The engine pays exact whole-second packets, preserves uncredited partial old-rate work across a paid promotion using private fixed-point arithmetic (credited with the next full-second packet), keeps any surplus, saturates at `Number.MAX_SAFE_INTEGER`, and publishes the immutable paid transition (`sequence`, `kind`, `from`, `to`, `cost`) only after success. UI feedback consumes that receipt's kind. There is no automatic chaining or zero-cost final step. Existing page navigation and visibility behavior continue in memory, but refreshing resets everything. Spirit Stones remain 0; no combat, economy, save, or offline account progression is added.

### Live character attributes

The same immutable 81-state ladder selects the live `SESSION_CHARACTER_STATS` baseline by realm index. This table is isolated from the older combat/mastery/equipment prototype. Mortal Realm starts at 100 maximum HP, 10 Attack and 5 Defense. For each successfully paid transition, a previous integer attribute `n` grows by `n + max(1, floor((n * percent + 50) / 100))`, using 10% for minors and 20% for majors (round half-up, always at least +1).

| Realm | Max HP | Attack | Defense |
| --- | ---: | ---: | ---: |
| Mortal Realm | 100 | 10 | 5 |
| Qi Gathering Realm I | 120 | 12 | 6 |
| Qi Gathering Realm II | 132 | 13 | 7 |
| Qi Gathering Realm X | 283 | 28 | 15 |
| Foundation Establishment Realm I | 340 | 34 | 18 |
| Mahayana Realm X | 410,948 | 41,679 | 22,356 |

Current HP is separately stored in the live session and fully restored to the new maximum in the same atomic paid breakthrough action. There is no live damage or combat action yet. Failed/unpaid attempts, ordinary Qi ticks, TEST multiplication, invalid actions and the terminal realm do not change attributes or heal. The public engine view exposes `currentHP`, `maxHP`, `attack`, and `defense`, with existing `hp`/`maxHp` aliases for vitality displays. The character panel is read-only: it never changes the simulation, awards or currency. A new page begins again at the Mortal baseline; no character persistence, gear effects or inventory are enabled.

## Planned prototype loop (not exposed live)
1. Cultivate and gain Qi over time; manually break through to the next major realm.
2. Select an enemy and enter a continuous real-time hunt. Independent player and enemy attack clocks, no turn rounds or per-hit log.
3. A kill awards mastery experience and adds drops to the expedition's unbanked loot; automatically find another enemy of the same species after a short search.
4. Retreat at any time to collect the pending loot exactly once. If the player dies, discard pending loot and return to the lobby with zero HP; banked inventory stays safe. Food and medicine restore HP.
5. Gather herbs, craft consumables and higher gear, and return to harder hunts.

## Engine architecture
- `progression.mjs`: legacy prototype realm definitions, Qi integration, breakthroughs, derived stats, 100 sword mastery levels. Minor 1.5% per level and +18% on a new ten-level rank, +25% on Sword Saint; all values provisional.
- `combat.mjs`: deterministic independent microsecond clocks, enemy respawn and loot escrow. No renderer or storage dependency.
- `economy.mjs`: harvesting, resource inventory, recipes, food, alchemy and crafting.
- `persistence.mjs`: local versioned JSON save, cap and repair.
- `engine.mjs`: live `createSessionEngine` with whole-second cultivation, immutable paid receipts, live character stats/HP restoration and no storage; separate legacy simulation orchestration retains 250 ms fixed simulation steps. Away periods are clamped to 24 hours by default, may later be tuned. Cultivation, gathering, hunt and idle lobby are separate activities for this first slice; parallel activities and whether Qi grows during hunts remain design choices.
- `session-clock.mjs`: foreground-only single timer at the next exact whole-second receipt; before Cultivate, when hidden or at saturation it schedules nothing. Visibility/pageshow reconcile absolute elapsed time, preserving the existing paid transition carry and never adding closed-game earnings.
- `ui.mjs`, `ui.css`, `scene.mjs`: full viewport in-game HUD with a single complete original city painting, world-anchored Abode plaque, static DOM layout and generated HUD icons; optional Three.js visual effects are isolated to the Abode. The city scene is independent of the simulation. See [the current city source](CITY-SOURCE.md) and [Abode lobby](ABODE-LOBBY.md). Visual renderer does not change outcomes and can degrade to CSS if WebGL is unavailable.

## Legacy prototype tuning and controls
The separate prototype has seven test realms, one sword mastery discipline, three enemy types and a small collection of recipes. This is a working engine demonstration, not a balanced content release. Equip the two crafted blade tiers automatically (no loadout screen yet). Local saves stay in the browser and are not synchronized between devices. No account, server, anti-cheat or real-money systems. An uninterrupted single-tab session is supported; cross-tab conflict resolution is a later milestone.

## Lifecycle
Build → Test → QA → Compare → Improve → Repeat. Keep game data independent from renderer, add regression tests for every fixed bug, update this document and QA report, validate portrait and landscape before releases. No publish of unreviewed secrets/assets.

## Later stages
Character creation, inventory/equipment slots, world exploration/selectable regions, scalable content definitions, multiple mastery paths/ranks, tiered crafting materials/recipes, richer encounter logic, offline summary, artwork and animated effects. Balance, lore, realm names, mastery ladders, and cap require future decisions. No monetization or multiplayer unless requested.
