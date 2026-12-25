# City and Abode interior (current playtest)

## Owner's direction
The default screen is the exact uploaded floating-city painting. It offers world swiping and the Abode interaction, not an extra menu. The fixed top status strip and bottom ornamental frame remain. No floating cultivation drawer, visible "Swipe to explore" prompt, Retreat / Hunt / Workshop / Satchel buttons, or other gameplay panels are exposed in the city.

Tap the **ABODE** plaque/cave in world space to enter the dwelling. The interior is a separate game scene with an original painted stone cave and a cultivator meditating on a dais. The centered generated panel contains the Qi bar, per-second gain, and conditional actions. The generated Back icon sits independently below the top rail on the left; there is no visible Abode title. Back returns to the city without resetting its camera or interrupting cultivation.

## One-time action, no player saves
- Fresh page session starts in the city with zero Qi and no cultivation running.
- On the first entry to the cave, a new player can press **Cultivate** once. It starts idle Qi accumulation; the action is not repeated on re-entering the cave in that session.
- The Qi bar and per-second rate remain visible inside the cave. Breakthrough appears only when the current realm's required Qi is reached after cultivation starts. It spends the required Qi, carries any excess, advances the realm and rate, and disappears until the next threshold. Other game features remain unexposed.
- Player state is held only in memory. There is no player save, restore, localStorage or sessionStorage access, offline reward claim, or automatic progression across reloads. A refresh is a new player. Core economy/combat/mastery/save modules may remain tested for later development, but are not exposed or called by the session-only playtest.

## Standing ArkZone art direction
**All future generated assets must use the actual uploaded city Background Art Style and Textures as the visual reference:** restrained original Chinese ink-and-mineral-pigment painting, simple irregular charcoal outlines, muted limestone gray, slate-blue and subdued jade colors, smooth washes and paper texture. Avoid glossy 3D, noisy synthetic detail or neon/modern SaaS graphics. Keep additions distinct from and visually consistent with the exact city JPEG. Use generated raster art for game panels and button icons, not emoji or SVG replacements.

## Technical boundaries
The city source JPEG, matching cave exterior, parented world plaque and pan geometry are retained. The interior's art and character render on separate layers; the presentation has no control over the simulation clock. Desktop landscape and iOS portrait use responsive framing. Local testing can emulate iPhone dimensions and gestures, but physical iPhone Safari is a separate acceptance step.

## Generated interior art

Each asset below was generated with the actual city background as a visual reference and inspected prior to integration. Wide and portrait backgrounds depict the same limestone grotto, lantern, pine-framed opening and meditation dais. The transparent meditator preserves its seated ground anchor. Panel and back arrow are generated raster UI art.

| Asset | Size | SHA-256 |
| --- | --- | --- |
| `back.webp` | 144×144 RGBA | `58090508dedd3f4470870a6e56beb466747b9783ad5d87eae5e682a1dcc68e64` |
| `cave-portrait.webp` | 941×1672 RGB | `b80d9939e4888aab1d0a3de58e583043dfba05ad832794a62596cd1eacde36ae` |
| `cave.webp` | 1672×941 RGB | `53bb2750c91ab7a667847493a454bbdb7f595eb96987e013716d5b66414a14c5` |
| `meditator.webp` | 530×580 RGBA | `b570eea30c11ae306e5d45ecbdc964f8a86bb1c360abd38756b79277d7bc3f7e` |
| `panel.webp` | 720×240 RGBA | `d5c30c311d14079c7a2cba41be2c3c7b6d76b39c5610049f17f7f45266c9619b` |
