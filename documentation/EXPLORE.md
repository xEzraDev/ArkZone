# Explore — Ancient Bamboo Forest

The first expedition is a separate game view opened by the leftmost dock control in Quiet Reach. The original lobby, cultivation screen, Character Panel and Unity-authored web VFX remain intact. Exploring does not initiate or suspend cultivation. The player's actual current cultivation HP, attack, and defense drive combat.

## How to play

1. Select **Explore**, then **Start Exploration** on Ancient Bamboo Forest.
2. Move manually with WASD (arrow keys also work), or drag the on-screen movement joystick on touch devices. Release the input to stop.
3. Follow painted paths into one of the three hunting grounds. The sword automatically hits the nearest eligible beast within melee range; it does not move the player.
4. Continue hunting or retreat to a trail. Each killed beast independently returns after 3 seconds at its own spawn. Spirit Stone payouts are immediately reflected in the global HUD. Outside combat, health regenerates; Return becomes available. A defeated cultivator automatically revives with full HP at the entrance after 3 seconds; stones already earned remain.
5. Zoom with mouse wheel, two-finger pinch, or the explicit zoom controls. The minimap reveals the traveled terrain and each arena as it is discovered. Return takes you to map selection, then back to Quiet Reach.

## Provisional first-map tuning

The 3072 × 2048 logical map uses an original 1536 × 1024 painted forest texture. Five monsters occupy each of three connected, separately authored areas, with fixed escalating stats and individual home/spawn positions. The combat engine, ground-plane navigation and snapshots use the same world-pixel coordinates (+x right and +y down). Model tests audit route reachability and legal body footprints; visual occluder cutouts are registered from the original painting.

| Beast | HP | ATK | DEF | Spirit Stones per kill |
| --- | ---: | ---: | ---: | ---: |
| Spirit Boar | 24 | 8 | 2 | 1–3 |
| Spirit Wolf | 45 | 14 | 4 | 3–5 |
| Spirit Tiger | 84 | 24 | 9 | 6–10 |

The sword uses 72 world-pixel melee range and a 650 ms cooldown. Damage is attack minus defense, at least 1. Enemy attack/range/cooldowns are data in `src/explore/model.mjs`. Beasts neither wander into another arena nor chase beyond their own zone. Combat persists for 2 seconds after the most recent hostile action; regeneration is 5% max HP per second only when safe. These figures are provisional, not changes to cultivation progression or an equipment system.

Rewards and damage are committed to the real live session (not the unrelated legacy prototype). Defeat, return and re-entry do not reset the session's currency/health. Refresh still starts a new session. No loot equipment, item inventory, save, offline farming, auto-walk, or additional realm/stat changes were introduced.

## Runtime

A fixed 50 ms combat simulation owns collisions, timers, attacks and receipts. Rendering interpolates positions independently and uses a single orthographic textured-quad WebGL pipeline on eligible hardware, with bounded-resolution Canvas2D fallback. Safari/iOS defaults to the native Canvas compositor because its WebGL layer can otherwise report success but display a black scene. Ground gait phase follows only actual collision-resolved distance, not held keys or extra root-motion translations. Walk, jog, run and sprint use the validated rig's normalized contact cycles and direction-specific projected stride lengths. All eight movement headings have aligned ground projections; the original painted upper-body views remain shared/mirrored where appropriate. The renderer uses the nearest real raster pose and a bounded subframe visual offset, without moving the collision body or camera, to avoid holding a planted-foot pose while sliding its displayed root. Analog joystick headings between the eight views remain approximate. Eleven transparent sprite atlases contain 968 authored/rig-derived frames (about 14.9 MB encoded, 64.7 MiB decoded RGBA), loaded only when entering Explore. Only visible actors/foreground cutouts are drawn. The forest atlases load on entry rather than delaying required city startup artwork, and the exploration animation loop is inactive after exit or in hidden documents. Rendering honors the existing device frame-budget tiers; actual device FPS depends on browser/hardware.

See `tests/explore-model.test.mjs`, `tests/explore-map.test.mjs`, `tests/explore-render.test.mjs`, and the portable `tests/explore-browser.py` (Python Playwright + Pillow, served build required) for regression coverage. Browser emulation is not a physical iPhone test. All artwork is original game art, not copied from another game.
