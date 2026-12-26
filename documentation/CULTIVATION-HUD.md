# Cultivation HUD and input behavior

> Previous HUD design and art history. See [current startup and Qi polish](ART-LOADING-QI.md) for the transparent frame, new buttons and gain effects.
The city remains the default lobby and preserves the supplied painting and its original logical registration, bounded horizontal world pan, and Abode entry. The upper-left Back icon inside the cave is positioned below the top status rail; the former visible "Abode" label is removed.

The bottom ornament is a slightly thicker, full-bleed transparent cutout over continuous scenery, not a panel plate. It extends decor into the bottom safe area, while the cultivation stack retains an invisible reserve for the rail and home indicator. See [full-bleed rail implementation and QA](UPSCALED-ART-HUD.md).

Inside the cave, the centered group below the meditating character follows the owner's layout:
- Qi progress bar, showing current and required Qi. See [new animated fill VFX](QI-BAR-VFX.md) for its source guide, exact cavity mask, integrated real-Qi shader and verified regression report. The compact-landscape gauge retains its 4:1 aspect at up to 150px wide so the controls clear the meditation dais and rail.
- The actual current realm's gain rate, displayed as e.g. +1/s Qi.
- Cultivate appears once for a fresh page session and disappears after activation.
- Breakthrough only appears after the required Qi is reached while cultivating; the action consumes the requirement, carries excess, advances the realm and updates the gain rate. It disappears until the next requirement is met. No action appears at the final realm.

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
