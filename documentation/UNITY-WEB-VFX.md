# Unity effects, web gameplay

**To play:** enter the Abode and look just below the cultivator’s navel. The faint gray point is the Mortal Dantian, even before cultivation starts. Choose **Cultivate**. When enough Qi has accumulated, choose **Breakthrough**. The first payment opens the jade Qi Gathering formation. The core stays on the body when the surrounding formation fades.

**To author:** use the native Unity project as the effect workshop; keep the game, buttons, Qi, stats, and player session in the existing web app. Share effect assets, not the Unity scene, character, camera, HUD, or a compiled player. A change to the source art can be imported independently of a change to effect timing, color, geometry, or shader math. The latter require updating the browser adapter as well; this is not a live link to the Unity Editor.

| Web asset or adapter | Purpose |
| --- | --- |
| `public/art/vfx/divine-atlas.png` | The original Unity 1024×512 straight-alpha atlas. Eight square tiles, 4 across, 2 down; plasma is tile 4. |
| `public/art/vfx/meditator-guard.png` | The original single-channel 530×580 body silhouette. Red/luminance, **not** PNG alpha, controls occlusion. |
| `src/unity-divine-choreography.mjs` | Pure sampler for registered quads, old/new realm palettes and their timing. Used by both GPU and Canvas. |
| `src/unity-divine-material.mjs`, `src/unity-divine-gpu.mjs` | Material port and bounded transparent WebGL composition. The immutable meditator image is the local lens source. |
| `src/unity-divine-fallback.mjs` | No-WebGL Canvas playback uses the same atlas, registration, receipt choreography, and guard. It simplifies per-pixel refraction and sprite warping. If Canvas is denied too, a static local core and side ornaments remain. |

The web character is never painted a second time. Its art and effects share one uniformly breathing transform. Realm tier selects the Dantian even when no breakthrough is in progress. The center is (265,399) from the original sprite’s top left; its native guard radius is 29.5 pixels. Major events use their real paid source/destination, not the next ready threshold. Minor takes 2.40 seconds (held .96–1.84); major takes 4.50 (held 1.62–3.26). Reduced Motion shows one still pose for .85/1.15 seconds instead. An event is never replayed on return from another screen or tab. There is no particle playback in the lobby.

**Test a new export:** run `npm test` and `npm run build`, then exercise the Abode (idle, Cultivate, major, minor, leave/re-enter, avatar, and Reduced Motion) on desktop and a phone-sized viewport. Set `?sceneRenderer=paint` to exercise the non-WebGL path; the normal URL requests available hardware acceleration. Look at hair and sleeve fringes during the held formation, and check the source core stays attached during breathing/resize. Keep raw source material, unrelated artwork, and the Unity project out of the web release.
