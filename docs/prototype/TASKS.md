# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T78** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T75) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase 15: Player Status & Non-Blocking Feedback Clarity

- [ ] **T77. Defeated player public broadcast banner and commander status indicator**
  - Files: `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: detect when a player is eliminated from `PLAYER_ELIMINATED` turn events or `isAlive === false`. Broadcast a prominent non-blocking banner at the top of the map (`💀 Commander <Name> has been eliminated`). Update the commander identity pill and roster indicators to show eliminated state with 💀 icon and dimmed styling.
  - Tests: `npm run check`, vitest tests for elimination display.

---

## Parking Lot (not scheduled)


## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
