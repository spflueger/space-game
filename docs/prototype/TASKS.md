# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T67** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T59, T61–T66) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase 10: Mobile play

Goal: the browser client is playable on a phone with touch only ([SPEC §7](./SPEC.md#7-technical-constraints)). Planned in a design discussion, findings from reading the client code:

- Layout: `main` is a flex row, the sidebar (`#sidebar` in `style.css`) has `min-width: 330px`, so on a phone it takes the whole width and the map shrinks to `MIN_MAP_VIEWPORT_PX`. The sidebar holds the Ready button, the order queue and the battle log, which are needed every round, so "just hide it" is not enough: a collapsed state needs a slim dock with the queue count and the Ready toggle.
- Map scale: the map is drawn in an 800-unit virtual space. At about 360px wide that is about 0.43x, so planets are about 20px wide, the Generate steppers (radius 10.5 units) about 9px, and text tiny. Bubbles, steppers and planet hit circles live inside `#camera-world-group` and scale with the map and zoom.
- Input: drag, tap and one-finger pan already use pointer events and `touch-action: none` on the map wrapper. Missing: pinch-zoom (zoom is wheel and +/- buttons only; `camera.ts` has `calculateZoom` with a focal point). Right-click and wheel on the Generate bubble have no touch equivalent, but the +/- steppers cover that once they are big enough.
- Other blockers: `body { height: 100vh; overflow: hidden }` (clipped by mobile browser bars, and the stacked lobby probably cannot scroll), the header pills overflow a narrow screen, and `FloatingHud` autofocuses its number input (opens the keyboard) and is a fixed 230-250px popup over the target planet.
- Verification limit: the devcontainer has no browser. Pure logic is unit tested. Layout needs a real phone: `npm run dev -- --host` (Vite on the LAN, API proxied to `npm start` on port 3000) or the CI-built Docker image.

Decisions: one breakpoint (800px wide, coarse pointer extends it to 960px, see T57). Portrait uses a **bottom sheet** for the sidebar. Landscape phones keep the side layout with a narrower sidebar (collapse toggle deferred to the T60 playtest). Keep desktop behaviour unchanged.

- [ ] **T60. Phone playtest and fixes**
  - Files: `docs/prototype/SPEC.md` (findings under §8), plus whatever fixes the playtest needs
  - Build: **needs a human.** Play at least one full game on a real phone in portrait and landscape (join the lobby, select planets, send forces, generate, scan, mark ready, read the log, rotate the device). Record findings in SPEC §8 and fix small issues. Larger ones become new tasks.
  - Tests: findings are written into the spec. `npm run check`, `npm test`, `npm run check:docs`.
  - Depends on: T57, T58, T59. Stop at the human step after the code is done.
  - **On hold:** the user asked to skip it for now. Do not pick it up unless asked.

## Parking Lot (not scheduled)

- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- Host-side auto-pull and restart of `:main` (e.g. Watchtower or a compose and timer setup). It lives outside this repo.
- SSE instead of polling if poll latency hurts playtests.
- Record the container delivery approach as an ADR when the prototype graduates.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
