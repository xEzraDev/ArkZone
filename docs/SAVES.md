# ArkZone local saves

> **Current playtest:** saving and restore are disabled. The following design and tests describe a future-facing module only, not the current session-only game. Refresh begins a new player. See [Abode interior](ABODE-INTERIOR.md).

The engine runs on the device. V1 stores a JSON snapshot under `arkzone.save.v1` in the current site's `localStorage`. This is not an account or cloud save: Safari on one iPhone and a desktop browser keep separate characters. Removing site data removes that browser's character.

## Host contract

- Start with a fresh-state factory; pass the function, not one shared mutable state.
- On startup, sample `nowMs` once. Call `load(storage, nowMs, factory)`. The result contains an independent `state`, bounded `elapsedSeconds`, and `warning` (null on success).
- Validate cross-field game rules (activity, enemy ID, phase, health) before running the simulation. Apply the elapsed time once according to the game's offline policy, then immediately call `save(storage, state, nowMs)`. Reopening at the same time must earn zero. Loading alone is intentionally read-only.
- Save after player commands and before a live page is suspended; on resume do not count the same interval in both the live loop and the offline step. A periodic checkpoint limits lost progress after a crash.
- `save` returns false if the browser blocks storage or quota is exhausted. Show that saving is unavailable; do not tell the player that state has been saved. If the `localStorage` getter itself throws, pass `null` to `load`/`save`.
- The provisional cap is 24 hours per absence. Use `{offlineCapSeconds:n}` as the final argument of `load` or `deserialize` to tune it. The timestamp is still advanced to the actual current time when checkpointing, so the discarded excess cannot be claimed again on reload.
- Time is never negative; a clock rollback preserves the existing checkpoint watermark. A local device clock and storage are not authoritative or tamper-proof; this design makes no anti-cheat or multi-device synchronization guarantees.
- Treat one window as the writer. Independent tabs can overwrite each other's saves; this engine does not merge simultaneous sessions.

## Format and recovery

The envelope is `{version:1,savedAtMs:<nonnegative epoch milliseconds>,state:{...}}`. `serialize(state,nowMs)` returns a JSON string on successful validation, otherwise null. `deserialize(raw,nowMs,factory,options?)` is the matching storage-independent read.

Fresh schema defaults define the permitted structure. Unknown state fields are ignored; named resources in inventory, mastery and unbanked loot maps can grow. Invalid known field types receive their defaults and a warning, with no offline grant for that damaged snapshot. Invalid envelopes start fresh. Unknown save versions are never overwritten by this version's save writer. This is format validation, not a substitute for domain-specific limits.

Tests: `node --test tests/persistence.test.mjs`.
