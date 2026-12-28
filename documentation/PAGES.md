# ArkZone web playtest

GitHub Pages serves the game itself, not a landing page. The release target is
**https://xezradev.github.io/ArkZone/** (including the trailing slash).
Developers and players use the same `main` branch; no `gh-pages` branch is required.

## Build and publish

1. Use Node 22.12+ or Node 24 and run `npm ci` at the repository root.
2. Run `npm run pages`. This runs the engine tests, builds the game with relative
   URLs, then copies its entry point, hashed bundles and active artwork into
   `docs/`. The exact approved original city JPEG and active art are copied without re-encoding. The
   unused prototype paintings are not part of the release.
3. Review and commit the source changes and generated `docs/` files to `main`.
4. For the initial deployment, in the repository's **Settings → Pages → Build and
   deployment**, choose **Deploy from a branch**, **main**, **/docs**, then **Save**.
   Subsequent pushes with changed published files deploy automatically.
5. Wait for the Pages deployment to succeed, then open the URL above. Verify that
   it shows the floating city and not the repository README. On iPhone, try
   the original painting without distortion or HUD overlap (bounded swipe to reveal all on iOS with no blank at either edge, full image at once with source-color side mattes and no swipe on desktop), tapping the world-anchored Abode plaque, entering its interior, starting Cultivate once, breakthrough when the required Qi is reached, and returning to the city. Also open Explore, start Ancient Bamboo Forest, test manual movement, automatic nearby attacks, stone rewards, returning outside combat, and the phone joystick, fixed camera, and cancellation of multi-touch steering. Refresh resets all session progression/currency in this milestone; no offline farming is introduced.

`docs/pages-build.json` records the byte count and SHA-256 of each shipped file.
The release includes the complete [Three.js MIT license](../docs/third-party/three-LICENSE.txt)
from the pinned package alongside its compiled engine.
The packaging script replaces only its selected paths and obsolete, previously
recorded fingerprinted JS/CSS bundles and retired game artwork; project guides live outside the generated release folder in `documentation/`.
To try the exact static release before pushing, serve `docs/` with a local HTTP
server (not a file:// URL). To test path prefixes locally, mount that folder
under `/ArkZone/`. Do not serve the source-tree index directly on Pages.
