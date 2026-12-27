# Cultivation HUD and input behavior

The current shared interface follows the owner's updated portrait HUD reference, in both Quiet Reach and the Abode. The older artwork and button history are retained below; see [startup and Qi polish](ART-LOADING-QI.md) for the transparent cultivation frame and earned gain effects.

## Global status and decorative slots

The upper full-width charcoal-and-smoke plate reuses the exact approved ornamental rail artwork from the owner's mockup. Its inner bronze rectangle (x=96..1380, y=26..249 in the 1472×305 source) registers to the entire game width and its measured bottom edge begins the world. On phone widths the whole artwork is uniformly scaled, with the natural smoky silhouette extending below the panel onto actual scenery; wide/compact layouts preserve both caps and extend the quieter center slice. No additional opaque rectangle fills the smoke fringe. The avatar is registered to the left bronze edge, overlapping the silhouette, and the realm/crystal rows are slightly inset from the name, just as in the reference. A circular portrait uses the existing meditator art inside the supplied filled ring and empty trim. The visible status stacks Wandering Cultivator, the full current realm (including the exact Roman I–X stage, with no stage at Mortal Realm) and the Spirit Stones balance beside the approved blue crystal icon. The single realm label fits within the existing rail on narrow screens without clipping or truncating the name; it retains the local-first body font. Vitality and sword mastery remain available to assistive technology and in the profile hover hint, but do not add extra visible rows. The blue crystal denotes **Spirit Stones**, a separate currency for a future economy update. The current session starts at zero and has no earning, spending or saving mechanics for Spirit Stones. Cultivation and breakthroughs affect only Qi. The true Qi balance and rate remain in the Abode gauge, with an exact, separate accessible Qi status on the shared interface.

The four centered filled rings above the footer are decorative empty slots, not buttons or new gameplay. The full slot row reserves space above the painted dock and device home indicator; the scenery remains visible underneath the cutout. Portrait, desktop and compact landscape share the same assets and layout.

- `art/update/circle.png`, `circle_empty.png` and `spirit_stones.png` stay as the owner's original local working assets. The approved `public/art/hud/` WebP derivatives preserve alpha, content and square proportions at 512, 384 and 192 pixels respectively; no original artwork was redrawn.
- Labels, including Wandering Cultivator and the Abode plaque, use the existing local-first ComicNeueSansID stack. The personal-use TTF is not served or packaged; devices without it use the Comic Neue/Comic Sans MS/system fallback.
- Spirit Stones, Qi and required Qi use the same compact number formatting for display only (999, 1K, 1.2K, 1M, etc.). Suffixes truncate, never round into an unearned threshold. Full unabridged whole-Qi counts remain available in tooltips and accessible text; the native progress element and engine retain actual numeric values, never the display string.

Run `node --test tests/number-format.test.mjs` and `python tests/global-hud-browser.py` for amount thresholds and real in-game desktop/phone, compact, and simulated safe-area geometry and rendered art. The browser suite also compares actual phone header pixels against the natural source projection (including scenery visible through overhanging smoke), verifies the avatar/title/realm/crystal placement against the mockup proportions, and checks two paid breakthroughs with exact remaining Qi after compact display and confirms the independent Spirit Stones counter never changes. Chromium emulation is not a substitute for physical iPhone Safari validation.

## Cultivation and input design history
The city remains the default lobby and preserves the supplied painting and its original logical registration, a complete static contained original city on PC and bounded horizontal swipe on iOS/touch without a custom camera loop or solar cycle, and Abode entry. The upper-left Back icon inside the cave is positioned below the top status rail; the former visible "Abode" label is removed.

The bottom ornament is a slightly thicker, full-bleed transparent cutout over continuous scenery, not a panel plate. The city has a separate, noninteractive edge-matched ink-wash continuation beneath the circular menu and rail; the original city picture ends above the dock and its actual pixels are never obscured. The Abode continues to use its original cave background beneath the rail. It extends decor into the bottom safe area, while the cultivation stack retains an invisible reserve for the rail and home indicator. See [full-bleed rail implementation and QA](UPSCALED-ART-HUD.md).

Inside the cave, the centered group below the meditating character follows the owner's layout:
- Qi progress bar, showing current and required Qi. See [new animated fill VFX](QI-BAR-VFX.md) for its source guide, exact cavity mask, integrated real-Qi shader and verified regression report. The current gauge retains its 16:1 proportions and masked aperture at every viewport, so the controls clear the meditation dais and rail.
- The actual current realm's compact gain rate, e.g. +10K/s Qi, with small TEST ×10,000 indicator and exact accessible gain. The temporary live multiplier never affects costs.
- Cultivate appears once for a fresh page session and disappears after activation.
- Breakthrough only appears after the required Qi is reached while cultivating; the action consumes the requirement, carries excess, advances the realm and updates the gain rate. It is hidden whenever the next requirement is not met. The red plaque badge follows the same readiness, whether the next transition is major or minor. At Mahayana Realm X the native gauge denotes completed attainment (MAX REALM), not another cost; the actual exact Qi and gain remain accessible, with no breakthrough action or marker.

The two action faces are generated raster artwork using the owner's city painting as reference. Text is live UI, not baked into the artwork. No save or offline account restore is enabled. No old navigation menus are restored.

## Input
The game surface is a fixed app-like viewport. Disable accidental web pinch/double-tap zoom, horizontal overscroll, selection/tap highlighting and touch callout where browser APIs permit. Retain game panning, accessible normal single taps, and keyboard focus. Do not alter browser history to defeat navigation. Native iOS Safari edge gestures and accessibility zoom remain under browser/OS control; emulated Chromium tests are not a guarantee of physical iOS suppression.

Platform reference: [WebKit's iOS interaction behavior](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/) explains that Safari may allow accessibility zoom despite authored viewport-scale limits. The game suppresses page-handled gestures as far as the web platform permits; it does not promise control over Safari's own UI or accessibility features.

## Generated action art

Both button faces were generated through ImageGen using the exact uploaded city and existing interior panel as style references: restrained matte charcoal/jade and antique mineral-gold edging, blank centers for runtime labels. Both are 3:1 transparent WebP.

| File | Size | SHA-256 |
| --- | --- | --- |
| `breakthrough-button.webp` | 456×152 RGBA, 9606 bytes | `1ac238e425b5902b1188f4fe1c9133809f4f9285b41ea6bc585c6d59450d7302` |
| `cultivate-button.webp` | 456×152 RGBA, 9190 bytes | `17b94e9776488856d3fb5ac32f2f6d73b4bedfabac8fa93bb206d477d79987e7` |
