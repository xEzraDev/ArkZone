# Art, startup and cultivation polish

> December 25 alpha-cleanup milestone. See [latest art and HUD integration](UPSCALED-ART-HUD.md) for superseding assets and effects.

## Behavior at this milestone

The game's default scene remains the owner-supplied original city; the Abode uses the exact supplied portrait cave and the existing wide counterpart. Only the exterior plaque, cave entrance, and Back icon were cleaned: their original RGB values, canvas sizes, and attachment geometry are retained while transparent boundaries and antialiased edges eliminate the old matte. The portrait and landscape paintings remain intact.

Startup now waits until all 13 active art assets have loaded and decoded and the city has painted. The loading indicator uses completed artwork counts, retains successful downloads on retry, and keeps game input inert and the session clock stopped while required art is missing. The loader and Pages packaging share the same active asset manifest.

The cultivation panel has no painted plate or empty solid track. Its newly generated raster Qi frame has a transparent opening; only earned Qi fills that opening. Both actions have new illustrated frames, live text, and centered layout. Cultivate remains a one-time session action; Breakthrough remains gated by the exact requirement. The Qi gain canvas emits brief jade and gold wisps from genuine whole-second gain receipts and stays quiet when idle, hidden, or reduced motion is requested. No saves are implemented.

## Assets at this milestone

| File | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `abode/plaque.webp` | 415×1750 RGBA | 83772 | `1c20a2caf2f32ad01ad2f9a4fd24752c8ee10c1d8a521b294d297277673dfaeb` |
| `abode/cave-match.webp` | 618×289 RGBA | 60136 | `5d70082e0c544d57e729a70473299c6c26038dad4a08ca58e846c17302e9be48` |
| `interior/back.webp` | 144×144 RGBA | 3288 | `083d4f3987d83a11b358a5b38a5231875321c99ca56c15ac04a1a78a78906b48` |
| `interior/qi-frame.webp` | 720×90 RGBA | 17636 | `6622d2bc17aa91323626ccc3b298cc2f690ad90e0479b8ee603b9bce73e6b38d` |
| `interior/cultivate-button.webp` | 456×152 RGBA | 13406 | `dd5e373979225a2b5e237ee280522fbf96f2ffeb131ccdc5a21106acf2142c4f` |
| `interior/breakthrough-button.webp` | 456×152 RGBA | 15296 | `f022c68759414a1a79f4a59515acd1f44fb06b68debff37db7fab873a7563e87` |

All new frames and action art were generated with the existing city and cave paintings as style references, without baked-in labels. Source changes and source/Pages package must be published together. The former panel asset has no runtime use.
