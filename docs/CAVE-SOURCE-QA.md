# Owner-supplied portrait Abode artwork

The December 25 portrait replacement uses the owner's actual 864×1536 RGB JPEG, exactly as supplied. `public/art/interior/cave-portrait.jpg` and the packaged `docs/art/interior/cave-portrait.jpg` contain all 357,685 original bytes without a redraw, re-encode, or color correction. SHA-256: `f0b22a9c2c546034ddc3dc3bc11142dd25aa9e53411de4781c4e8e41950b52c7`. The prior portrait WebP is retired; landscape retains its existing composition.

The painted dais seat is registered at native source pixel (434,1070), and the foreground edge at y=1190. The original painted rock texture is scaled uniformly as needed to fit the responsive cave viewport. The same separate meditator, controls, and cultivation engine remain in use; foreground placement and in-memory progression remain independent of the illustration.

## Verified packaged release

**55/55 engine tests and 10/10 browser scenarios passed** for the packaged entry at `/ArkZone/` (JS `index-CMH5XezV.js`). The seven full city→cave→breakthrough→city→reload journeys cover 320×568, 390×844 Three.js, 390×844 painted fallback, 390×844 simulated notch/home-indicator, 430×932, 568×320 landscape fallback and 1366×768 desktop. The remaining three test night, the advancing day clock and live WebGL context loss. No uncaught page exceptions, failed requests or forbidden storage accesses.

- Each portrait case downloaded the exact original JPEG according to the SHA-256 of the actual HTTP response body, and decoded the native 864×1536 dimensions. The phone rotated to landscape and back and verified both correct HTTP content hashes; no obsolete portrait asset was requested.
- The inverse projection of the seated figure's ground anchor returned (434,1070) within 0.06 source pixels in all five portrait cases. The Qi bar remained at least 13 CSS pixels below the projected foreground edge of the dais.
- On the 390×844 fallback's first ready frame, sampled cave luminance/color error against the resampled supplied artwork averaged 1.764/255 per RGB channel. The sampled alpha-composited seated character differed by 4.165/255, versus 41.484/255 for an absent-character control. On the 320×568 fallback the corresponding errors were 3.027, 4.500, and 40.978.
- The 1366×768 desktop and 568×320 landscape cave screenshots matched their prior release pixel-for-pixel (all decoded RGB differences zero). Likewise, the 390×844 and 1366×768 city screenshots were pixel-identical. The change is confined to the requested portrait backdrop and its art registration.
- All seven full journeys retained the exact one-time Cultivate and Breakthrough threshold behavior, including rate changes, centered controls, Back, same-camera city return, and reset on refresh. See [cultivation QA](CULTIVATION-QA.md) for the earlier control release and [interior art](ABODE-INTERIOR.md) for current asset provenance.

## Repeat the checks

```sh
npm run pages
python tests/abode-browser.py --dist docs --out-dir /tmp/arkzone-portrait-qa
```

The existing Python/Playwright/Pillow browser suite now checks decoded cave dimensions, source-image HTTP bytes before navigation, seat registration, and foreground control placement. Its Chromium device emulation is not physical iPhone Safari testing. Public Pages availability is separate from these local packaged-file tests.
The release deliberately keeps separate portrait and wide artwork; the original portrait JPEG is never stretched non-uniformly.
