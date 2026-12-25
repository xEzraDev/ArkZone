# ArkZone engine acceptance plan

> **Historical playable scope:** this report describes prior versions. The current session-only playtest intentionally removes other navigation and player save/restore from the active UI. See [current interior scope and QA](INTERIOR-QA.md).

Test the original single-player cultivation engine, not the unrelated older tower-defense project. Balance values in the first slice are examples; the rules below are what matter. This file defines acceptance criteria, not a claim that every check has passed.

## One complete player journey

Start a new save → idle long enough for the first breakthrough → spend Qi to advance one realm → gather herbs → make a recovery item → hunt one enemy species until at least two kills → withdraw while the next enemy is alive → verify both kills' drops entered inventory exactly once → craft stronger gear → enter an encounter that can defeat the player → return to the lobby and use a consumable → start another hunt. Reload between steps: a previously committed action must not run a second time.

## Regression cases

| Area | Exercise | Pass condition |
| --- | --- | --- |
| Reproducibility | From identical saves simulate the same elapsed time once vs many irregular short updates. Include an attack boundary, enemy respawn, and a mastery threshold. | Realm, inventory, HP, kills, pending drops and mastery agree. Floating timers may differ only by a documented epsilon. No simulation depends on render FPS. |
| Independent combat clocks | Pick unequal player/enemy attack intervals; advance just before, exactly at and just after an impact. | Shorter interval can act twice before the other acts; hits stop on defeat. Simultaneous lethal events follow one documented outcome. No turn button or per-hit message feed. |
| Repeat hunt | Defeat two identical enemies without touching the UI. | Subsequent fights target the same enemy with fresh HP. No prompt interrupts the loop; existing player damage carries over. |
| Withdrawal and drops | After two wins but before a third kill, note bag and unbanked counters. Withdraw twice; also try withdrawing before any win. | Bank only completed enemies' drops once. No reward for a target still alive. No claim for a second withdrawal. |
| Defeat and recovery | Start with banked inventory, lose a hunt after earning unbanked loot, then consume a healing item. | Return to lobby, stop combat immediately, keep banked inventory, clear unbanked drops. HP never negative; no free resurrection from re-entering at 0 HP. Healing removes exactly one item and cannot exceed max HP. Check recovery still exists after starting food runs out. |
| Switching activities | During a hunt, tap gather, cultivate and lobby. Try switching enemy selection rapidly. | No implicit, unexplained loot loss; explicit withdrawal (or an equally clear disclosed action) ends an expedition. Never duplicate combat rewards or start multiple loops. |
| Idle and offline | Close/reopen with a fixed measured gap; immediately reload again. Repeat with a backward clock, long absence and a background tab. | Award only eligible work, never negative time, no duplicate grant. Cap and offline combat choice are documented. Hidden time is counted once, not once by a background timer and again on resume. |
| Save integrity | Save immediately after withdrawal, defeat, consuming and crafting; reload. Test missing/invalid JSON, unsupported versions, non-finite values and unavailable storage. | Valid progress survives; invalid saves and storage failure do not crash the UI or silently claim permanent storage. A failed craft cannot remove materials. |
| Progression | Set Qi one unit below and exactly at breakthrough; continue to final realm. At mastery Lv. 10, 11, 99 and 100 inspect title, next XP and stats. | Ordinary levels give small benefits; major ranks give a distinctly larger increase. Third Rate Swordsman X → Second Rate Swordsman I. Lv. 100 earns Sword Saint and further XP cannot advance it. |
| Crafting | Try every recipe unaffordable, exactly affordable, twice rapidly and after reload. | All inputs consumed atomically; output/equipment granted once. New gear changes combat stats, alchemy products can actually be used. |
| Screen and input | Browser-test a 375×667 and 390×844 iPhone-sized portrait viewport and a 1280×720 desktop landscape viewport, including the active combat panel. | No horizontal overflow; text labels and primary controls remain reachable. PC makes use of its width. Test touch and keyboard activation, visible focus, text contrast, accessible names, readable status text and mobile safe-area spacing. |
| Presentation independence | Disable WebGL or enable reduced motion; play one cycle. | Game remains playable as text; no essential information only available on the canvas, through movement or through color. Background rendering has no effect on game time. |

## Assumptions and scope

- **Loot (confirmed):** Each defeated enemy adds unbanked expedition loot. Voluntary withdrawal banks the accumulated drops; player defeat wipes only unbanked loot. Previously banked inventory is unaffected.
- **Offline:** Establish which activities run offline, cap duration, and what happens to a mid-hunt save. A closed tab is not automatically a deliberate withdrawal. Avoid silently risking the player unless combat while away is deliberately supported.
- **Balances:** Realm names, ranks between Second Rate Swordsman and Sword Saint, rates, recipe costs and boost sizes are tunable, not final progression promises.
- **Limits:** This milestone validates engine behavior and layout, not final character art, a full economy, multiplayer, sync across devices, native packaging, or release to an app store. Emulated iPhone dimensions are not a physical Safari test.

## Engine 0.1 verification record

- Production build completed and all 37 repository tests passed. An independent seeded sweep compared 1,200 whole-vs-partitioned hunts and withdrawals at fixed stats across all three enemy species, including different HP, attack speed and encounter lengths.
- Played the complete journey above through the production UI in desktop Chromium emulating **375×667**, **390×844** and **1280×720** screens. With WebGL disabled and reduced motion enabled, every flow remained usable, every journal tab worked from a keyboard, interactive controls had accessible names and were at least 44 CSS pixels tall, and none of the four tabs had horizontal overflow. No uncaught page exceptions were observed.
- After defeat, the provision restored HP to 64. Both HP and the new realm persisted across reload. In an independently simulated away-time case, a 120-second garden absence awarded ten herbs exactly once. One stress run of a high-powered 24-hour hunt produced 36,000 kills without stepping individual frames.
- The screen tests above exercised the CSS fallback, not iOS Safari on physical hardware. No assertion is made about cross-device cloud saves or simultaneous multi-tab play.

### Reproduce the smoke test

From the repository root:

    npm ci
    npm test
    npm run build

The end-to-end simulation regression lives in `tests/journey.test.mjs`. To repeat the actual browser journey with optional Python Playwright (use a virtual environment if desired):

    python -m pip install playwright
    python -m playwright install chromium
    python tests/browser-smoke.py

The script serves only the built `dist/` directory on an ephemeral loopback port, creates fresh contexts for each viewport and closes them afterward. To use an existing compatible Chromium installation, set the `CHROMIUM_EXECUTABLE` environment variable to its executable path. The fallback test intentionally disables WebGL; verify the Three.js renderer separately on a hardware-capable browser.

### Three.js renderer verification
Separate Chromium runs exercised the actual Three.js WebGL scene and app navigation at 320×568, 390×844 and 1366×768 (12 layout/navigation checks); a 375×812 reduced-motion/no-WebGL run verified CSS fallback. A doubled sun in the initial scene was corrected by hiding the fallback landmarks while the WebGL scene is active. Renderer context loss restores the fallback. No horizontal overflow or uncaught page exceptions were observed. Physical iOS Safari remains untested.
