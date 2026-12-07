# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T72** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T68) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase 10: Elevation & Quality of Life (Active)

- [ ] **T70. Allow generate forces on a planet that also has a scan order**
  - **Files:** `src/client/orders.ts`, `src/client/orders.test.ts`, `src/client/components/ActionBubble.tsx`
  - **Build:** Decouple scan and generate so a planet can have both a scan order and generate order(s) within the player's action budget, rather than replacing or cancelling each other.
  - **Tests:** Unit tests in `orders.test.ts` verify drafting both SCAN and GENERATE on the same planet.

- [ ] **T71. Interactive map preview in the lobby**
  - **Files:** `src/client/components/Lobby.tsx`, `src/client/components/LobbyMapPreview.tsx`, `src/server/http.ts`, `src/server/http.test.ts`
  - **Build:** Render a visual preview of the generated map layout (planets and routes based on current seed and config) in the lobby room before launching the match.
  - **Tests:** Automated tests for lobby map endpoint / preview rendering.

---


## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
