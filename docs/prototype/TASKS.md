# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T122** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T99) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase: Player identity (SPEC §7.1 "Identity and rooms")

- [ ] **T120. Server: server-issued player ids**
  - Files: `src/server/identity.ts`, `src/server/session.ts`, `src/server/http.ts` (+ tests)
  - Build: `PlayerStore` (register, get, rename, prune) replaces `ProfileStore` and the cookie; `POST /api/players`, `GET`/`POST /api/players/me`; `x-player-id` on every request, `401` when unknown. Seats get `ownerId` instead of `token`/`profileId`; `mySeatId` in room list and lobby. Random room ids, `createdAt` in the room list.
  - Tests: register, unknown id 401, one seat per player per room, join twice returns the same seat, switch/kick/bot/resign clear the owner, owner ids never in public seats.
- [ ] **T121. Client: send the player id**
  - Files: `src/client/App.tsx`, `src/client/rooms.ts`, `src/client/seatMemory.ts` (deleted) (+ tests)
  - Build: player id in `localStorage` (`?as=<label>` for test tabs), sent as `x-player-id`; re-register on 401; seat from server responses only; drop tokens, seat memory and the "continue as" offer; rooms sorted by `createdAt`.
  - Tests: player id storage and `?as`, room sort.
  - Depends on: T120

## Parking Lot (not scheduled)


## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
