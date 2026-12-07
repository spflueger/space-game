# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T69** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T66) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase 12: Fixes

- [ ] **T68. Interactive lobby slot selection and browser tab session isolation**
  - Files: `src/client/components/Lobby.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: Render bot/empty slots in `Lobby.tsx` with clickable actions ("Take Seat" / "Switch to Seat"). Connect slot clicks in `App.tsx` to claim or switch slots. Isolate player tokens per browser tab (e.g. `sessionStorage` with `localStorage` fallback) so opening multiple tabs does not overwrite credentials across players.
  - Tests: `npm run check`, `npm test`, `npm run check:docs`.
  - Depends on: T67


## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
