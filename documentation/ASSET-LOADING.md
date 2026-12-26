# Before the city opens

Quiet Reach shows an artwork counter before opening the city. It measures **decoded images**, not elapsed time or downloaded bytes. No reservation of network speed is assumed: a large painting and a small button each count as one ready asset.

- `src/asset-loading.mjs` lists the required city, interior, and UI art in `REQUIRED_ART`. Use the same list when packaging the Pages site. Include both the portrait and wide cave paintings: rotating the device must not require a new network download.
- Up to four images load at a time. The approved city runtime derivative and original portrait cave are decoded directly from their packaged JPEGs. The world renderers reuse the decoded images; there is no separate preload copy on disk or saved player state.
- The game root remains inert during loading. Once all images are ready, the city is mounted first as paint. Its first rendered frame precedes enabling input and starting the game clock. Optional Three.js initialization never makes the painted city unusable.
- An unavailable, invalid, or stalled image (30 seconds) leaves the gate up and reveals **Retry loading**. A retry keeps completed images and requests only the missing ones. If the scene itself cannot initialize, **Reload game** starts cleanly.
- For QA, `#asset-loader` exposes `data-state="loading|error|ready"`; a successful gate is hidden. The native progress element `#asset-load-progress` and `#asset-load-count` expose actual readiness.

Run `node --test tests/asset-loading.test.mjs`. To check the failure path on a built Pages copy, block the request for `art/interior/qi-frame.webp` on a cold load: the city stays inert with one asset outstanding. Unblock it, click **Retry loading**, and verify the painted city appears, the root is no longer inert, and the successful images were not requested again.
