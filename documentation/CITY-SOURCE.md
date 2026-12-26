# Floating city: source and placement

## Which painting is the city?

The owner supplied this image and explicitly selected the **image itself as the city**, not merely as inspiration. It depicts a floating city, not a sect: the slate-roofed civic complex is central, flanked by smaller inhabited islands, mist and falls. Keep those buildings and the spacing of their silhouettes intact. The original, ungraded JPEG is the source of truth for placement, using its original 1536 x 658 logical design coordinates independent of runtime texture resolution.

| Historical source (v0.4) | Image | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `public/art/abode/city.jpg` | 1536 × 658, RGB JPEG | 283,587 | `dc2eef8004eac1a9999ae55221ca796639d47bfc19a548caa88db9758c946ad9` |

The earlier checked-in city was byte-for-byte equal to the supplied JPEG. Preserve the historical source. On December 26 the owner supplied a 4x upscaled copy for integration. The active city uses an optimized derivative of that master, not the original file bytes or regenerated artwork; see [current source and runtime hashes](UPSCALED-ART-HUD.md). The cave and optional atmospheric/foreground overlays are separate additions, not elements of the source painting. The project MIT license covers software and associated documentation; no third-party reuse license for this owner-supplied image is asserted here. Upstream artist and original publication are unverified.

The current layered-lobby revision preserves the source JPEG byte-for-byte in the repository and assembles six native, registered derived planes instead of displaying it as one opaque sprite. See [current depth rig](ABODE-LOBBY.md#current-registered-depth-rig) for the source-to-layer procedure, exact derivative hashes and tests. The source coordinate system below is unchanged.

## Abode registration

Coordinates are in original logical source-image pixels from the top left, not current runtime texture dimensions. Normalized values divide x by 1536 and y by 658. Register on the **round empty platform east of the city**, not the palace roof or the tall waterfall behind it.

- The platform's top ellipse spans about x=1009–1116 and y=292–310. Its center is **(1062, 301)**, or **(0.69140625, 0.45744681)**. Its next horizontal ink edge at y≈313 is its front lip, not the footing.
- A modest cave doorway can seat on the middle of this deck. Target about 62–76 source pixels of painted width (58–71% of the deck); the runtime uses 70 pixels, about 33 pixels tall for the 618 × 289 cave cutout (preserve aspect ratio), and a footing near y=301–303. Leave the left post (x≈1013–1021), right flag (x≈1097–1117) and the front edge legible.
- At that reference size, the highest rock is near y=274. Center the bottom of the vertical **ABODE** plaque on the cave roof or immediately above it. Align to the *painted* doorway and roof rather than any transparent asset margins. Its scale is in source space; interaction padding can be larger in screen space. The sign, cave and platform must coincide through panning and resizing.
- Keep the cliff palette muted: warm gray-brown rock, thin irregular dark contours, soft paper-grain washes and a subdued grounding shadow. Against neighboring islands, a bright halo, deep black outline or richly saturated blue stone reads as a pasted sticker.

## Checks at runtime

On a portrait iPhone, preserve the city's scale and let a horizontal swipe reveal the rest of the painting; do not squeeze the full panorama between the screen edges. The arrival view should show part of the main civic complex and a discoverable route toward the Abode. On desktop, retain the wider city context; use the same world coordinate for the Abode. A narrow viewport may crop the painting, but must not shift the cave **relative to** its platform. Test both swipe limits, day and night, and inspect the Abode with and without the overlay.

In an image-space composite at 62 × 29 pixels, the generated cave retained its open entrance and gray wash; both posts, the flag, and the outer ring edge remained visible. This is an art check independent of runtime camera/interaction QA.

## Matched supporting artwork

These additions were generated with built-in ImageGen using the city painting as a visual reference. They are separate from the source JPEG. The previous generated city, old cave and prior far/foreground layers were removed from the active public asset directory; previous Git commits preserve them.

| Historical file | Dimensions | SHA-256 |
| --- | --- | --- |
| `cave-match.webp` | 618×289, RGBA | `1b8f95de58d294fe5e125dad292799e5056fc6f679e3560146456546d73481c2` |
| `far-match.webp` | 1923×818, RGB | `375c7d65299df64da6aa8e4054ad779c744c75423619ee54e42878e4f619f63e` |
| `fore-match.webp` | 2172×724, RGBA | `7c6ea391cc5b700329811d8c45a484c8660a7d540ab3f49af4ab435aa7a02cc8` |

The earlier supporting artwork hashes above are historical. The current city plane, far scenery and cave exterior use optimized derivatives of the owner-supplied upscaled masters; the plaque and foreground remain separate layers with identical logical registration. See [current upscaled art and HUD](UPSCALED-ART-HUD.md). Night and twilight are renderer effects, not modifications to the original file.

The final opening camera is centered on the main civic gate (source x=757) in portrait rather than squeezing the palace and cave into the same cropped view. A leftward swipe reveals the right-hand Abode platform; the cave and plaque follow the original city's transform exactly. The complete source scroll is reachable at both camera limits. All original source cuts and the clean backing now use one shared transform; no foreground, structure or mountain has independent parallax. The extracted terrain remains exactly in its original source position and naturally covers the time-driven sun and moon when their world-space orbit passes behind it. This preserves the city as the main subject and the Abode as one discoverable dwelling.
