# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T124** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T99) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase: Watching (SPEC §3.5 "Watching")

- [ ] **T123. Client: watch a room**
  - Files: `src/client/App.tsx`, `src/client/components/RoomList.tsx`, `src/client/components/Lobby.tsx`, `src/client/rooms.ts` (+ tests)
  - Build: 👁 Watch in the room list, watcher list with host remove in the lobby, stop watching, spectator banner "You are watching", game view for watchers; resign keeps watching in casual rooms.
  - Tests: room row actions for watchable, watched and competitive rooms.
  - Depends on: T122

## Parking Lot (not scheduled)


## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
