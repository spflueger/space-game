# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T76** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T71) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase 14: Combat Clarity, Replay Ergonomics & Turn Resolution Help

- [ ] **T73. Configurable replay animation duration knob**
  - Files: `src/client/feedback.ts`, `src/client/style.css`, `src/client/App.tsx`
  - Build: increase `resultMs` in `REPLAY_TIMING` from 2000 to 5000 ms (~7.5s total hold time) so combat labels stay visible long enough to comfortably read. Keep timings centralized and clean.
  - Tests: verify `REPLAY_TOTAL_MS` and ship launch delays in `src/client/feedback.test.ts`.

- [ ] **T74. Prominent Replay Last Round button in Status Bar HUD & Map Dock**
  - Files: `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: add an interactive pill/button `[ ↺ Last Round ]` in the tactical status bar header when previous round events exist, re-triggering replay animations and labels on demand. Keep the dock button in sync.
  - Tests: `npm run check`, vitest component tests / smoke test.

- [ ] **T75. Explain turn resolution order in How to Play dialog**
  - Files: `src/client/howToPlay.ts`, `src/client/howToPlay.test.ts`
  - Build: add a concise "Resolution order" section explaining that friendly reinforcements land first, battles resolve before production/generate, and lost planets void their generate orders.
  - Tests: `src/client/howToPlay.test.ts`.

---


## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
