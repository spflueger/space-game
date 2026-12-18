# Prototype Tasks: Done (archive)

> ⚠️ Temporary document, owned by the `fast-track` skill. **Archive of finished tasks, T1–T56.** Do not read it to find work: open tasks live in [TASKS.md](./TASKS.md). Read a single task here only when you need its history (`grep -n 'T42\.' TASKS-DONE.md`). Spec: [SPEC.md](./SPEC.md).

---

## Phase 1: Foundations

- [x] **T1. Seedable PRNG**
  - Files: `src/utils/prng.ts`, `src/utils/prng.test.ts`
  - Build: Mulberry32 `createRng(seed)` returning `next()` (float in [0,1)), `int(min, max)`, `rollDie()` (1–6). The state is explicit so it is serializable.
  - Tests: same seed gives the same sequence. Different seeds diverge. `int` and `rollDie` stay within bounds over many draws. Snapshotting and restoring state continues the sequence.

- [x] **T2. Game config and domain types**
  - Files: `src/config.ts`, `src/types.ts` (extend), `src/config.test.ts`
  - Build: `GameConfig`, `DEFAULT_CONFIG`, `validateConfig()` (see [SPEC §5](./SPEC.md#5-game-config-tunable-knobs)). Extend types with `Player`, `Fleet`, `Order` (`SEND_FORCES` | `GENERATE` | `SCAN`) and `TurnEvent`. Extend `GameState` with `players`, `fleets`, `round`, `scanIntel`.
  - Tests: defaults are valid. Each invalid knob is rejected (`planetCount` not divisible by `playerCount`, `playerCount` outside 2–4, negative numbers, `extraRoutes` outside 0–1).

## Phase 2: Map

- [x] **T3. Symmetric planet layout**
  - Files: `src/map/layout.ts`, `src/map/layout.test.ts`
  - Build: `generateLayout(config)` returns planets with positions, replicated by rotation from one sector. Supports `scatter` and `ring`. Sets home planets (`startingForces`) and neutral garrisons (`neutralForces`).
  - Tests: deterministic per seed. Planet count matches config. Each player owns exactly one home planet. All homes have identical stats. Layout is rotationally symmetric (each sector's planet set maps onto the next).

- [x] **T4. Routes and fairness check**
  - Files: `src/map/routes.ts`, `src/map/routes.test.ts`
  - Build: `generateRoutes(planets, config)` builds a connected backbone, then adds `extraRoutes`, preserving symmetry. `isMapFair(state)` checks connectivity and that every home has an identical sorted shortest-path distance profile.
  - Tests: the graph is connected across many seeds, player counts and distributions. `isMapFair` passes for generated maps. It fails for hand-built asymmetric and disconnected maps. Same seed gives the same routes.

- [x] **T5. `generateMap` entry point**
  - Files: `src/map/index.ts`, `src/map/index.test.ts`
  - Build: `createInitialState(config)` composes layout and routes into a `GameState` (round 1) and throws if the map is not fair.
  - Tests: a sweep over seeds 1–200 × player counts 2–4 × both distributions always yields a fair map.

## Phase 3: Engine (per [DDR-001](../decisions/domain/DDR-001-turn-structure-and-phases.md) order)

- [x] **T6. Order validation and action budget**
  - Files: `src/engine/orders.ts`, `src/engine/orders.test.ts`
  - Build: `actionBudget(state, playerId, config)` and `validateOrders(state, playerId, orders, config)` returns accepted orders and rejections with reasons ([SPEC §3.2](./SPEC.md#32-action-budget-deviation-from-the-domain-docs)).
  - Tests: budget scales with planets owned. Orders over budget are rejected. Orders from planets the player doesn't own are rejected. Sending more than the planet holds (summed across orders) is rejected. Non-adjacent targets are rejected. Multiple actions on one planet are allowed within budget.

- [x] **T7. Dice combat**
  - Files: `src/engine/combat.ts`, `src/engine/combat.test.ts`
  - Build: `resolveBattle(attackers, defenders, rng)` implementing [DDR-002](../decisions/domain/DDR-002-dice-combat-resolution.md). It returns survivors, the winner, and combat events.
  - Tests: a scripted RNG gives exact expected outcomes. Ties go to the defender. Dice counts are capped at 3 and 2. A 1-force side rolls 1 die. It terminates with exactly one side at 0. Same seed gives the same result.

- [x] **T8. Movement and arrivals**
  - Files: `src/engine/movement.ts`, `src/engine/movement.test.ts`
  - Build: departures deduct forces and create fleets. Fleets advance by 1. Arrivals are classified as friendly reinforcement or hostile. Several arrivals on one planet are grouped (multi-player contested arrivals).
  - Tests: forces are deducted exactly once. With `routeDistance` 1, fleets arrive next resolution. With distance 2, they arrive after two. Friendly arrival reinforces. Multiple hostile fleets are grouped deterministically.

- [x] **T9. Production, generate and scan**
  - Files: `src/engine/production.ts`, `src/engine/production.test.ts`
  - Build: passive production and `GENERATE` bonus for the owners after combat. Void `GENERATE` and `SCAN` on planets lost this round ([SPEC §3.3](./SPEC.md#33-production)). `SCAN` produces `scanIntel` for the next round.
  - Tests: passive production applies to owners only. A generate bonus stacks per action. Generate on a conquered planet is void and not refunded. Scan intel covers exactly `scanRadius` hops. Scan from a lost planet is void.

- [x] **T10. `resolveTurn` and victory**
  - Files: `src/engine/index.ts`, `src/engine/index.test.ts`
  - Build: `resolveTurn(state, ordersByPlayer, config, seed)` returns `{ nextState, events }`, composing T6–T9 in DDR-001 order. Includes elimination and round-limit victory ([SPEC §3.5](./SPEC.md#35-victory)).
  - Tests: determinism (same inputs give an identical output, input state not mutated). Conquering a planet awards that round's production to the conqueror. Elimination ends the game. Round limit winner, tiebreak by forces, and draw. A full scripted 3-round scenario matches a snapshot.

## Phase 4: Information and bots

- [x] **T11. Fog-filtered player view**
  - Files: `src/engine/view.ts`, `src/engine/view.test.ts`
  - Build: `getPlayerView(state, playerId)` is a pure function ([SPEC §3.4](./SPEC.md#34-visibility-light-fog)).
  - Tests: own planets show forces. Enemy and neutral forces are hidden unless scanned last round. Owners are always visible. Enemy fleets are never present. The view has no hidden fields (assert on serialized JSON).

- [x] **T12. Simple bot**
  - Files: `src/bot/greedy-bot.ts`, `src/bot/greedy-bot.test.ts`
  - Build: `botOrders(view, playerId, config, rng)` uses only the fog-filtered view. It produces valid orders: spend the budget on attacks with a force advantage, else `GENERATE`.
  - Tests: orders always pass `validateOrders`. It never exceeds the budget. It only reads the view (type-level: accepts `PlayerView`). Deterministic per seed.

- [x] **T13. Headless simulator and balance stats**
  - Files: `scripts/simulate.ts`, `src/sim/run-game.ts`, `src/sim/run-game.test.ts`
  - Build: `runGame(config)` plays bot vs bot to completion. The CLI (`npm run simulate -- --games 200`) prints seat win rates, average game length, and draw rate.
  - Tests: a game always terminates within `maxRounds`. Same config and seed give the same result. Stats aggregation is correct on a known set.

## Phase 5: Playable web game and continuous deployment

Transport and deployment decisions: [SPEC §7](./SPEC.md#7-technical-constraints) and [§7.1](./SPEC.md#71-deployment).

- [x] **T14. Game session and round timer**
  - Files: `src/server/session.ts`, `src/server/session.test.ts`
  - Build: `GameSession` holds state, collects orders per player, and advances the round when the timer ends or all players are ready. The clock and scheduler are injected so tests can use fake timers. Missing bots fill empty seats.
  - Tests: the round advances on timeout. It advances early when all are ready. Late or invalid orders are rejected. The latest submission wins. Seats filled by bots submit automatically.

- [x] **T15. HTTP API**
  - Files: `src/server/http.ts`, `src/server/http.test.ts`
  - Build: minimal server on Node's built-in `http`, **no new dependencies**. Endpoints: create or join game, `GET` own view (fog-filtered) and round state (**client polls**, no WebSocket or SSE), `POST` orders, `POST` ready, and `GET /healthz`. It also serves static files from a configurable directory (used for the browser client).
  - Tests: only a player's own view is returned. Another player's token can't read it or submit orders. Response JSON never contains hidden fields. Orders are validated server-side. `/healthz` returns 200. Static serving rejects path traversal (`../`) and unknown files return 404.

- [x] **T16. Server entrypoint and env config**
  - Files: `src/server/env.ts`, `src/server/env.test.ts`, `src/server/main.ts`; `package.json` (add `start` script)
  - Build: `loadServerConfig(env)` is a pure function: `PORT` (default `3000`) and optional `GAME_CONFIG` (JSON partial merged over `DEFAULT_CONFIG`, checked by `validateConfig`). `main.ts` wires it to the HTTP server and the session, and `npm start` runs `node dist/server/main.js`. Contract: [SPEC §7.1](./SPEC.md#71-deployment).
  - Tests: defaults apply with an empty env. `PORT` is parsed and bad values are rejected. `GAME_CONFIG` overrides only the given knobs. Malformed JSON or an invalid knob throws a clear error (fail fast at startup). Manual smoke: `npm run build && npm start`, then `curl localhost:3000/healthz`.

- [x] **T17. Container image and CI smoke test**
  - Files: `Dockerfile`, `.dockerignore` (if needed), `.github/workflows/ci.yml`
  - **Explicit authorization:** this task commands changes to the container definition and CI workflow, which [AGENTS.md](../../AGENTS.md) §1.4 otherwise forbids. Scope is limited to the changes below. Do not touch credentials or secrets handling, and keep the existing `GITHUB_TOKEN`-based GHCR push.
  - Build:
    - `Dockerfile` (a multi-stage non-root scaffold already exists): replace the placeholder `CMD node dist/types.js` with `node dist/server/main.js`. Add `EXPOSE 3000`. Replace the no-op `HEALTHCHECK` with a real check of `GET /healthz` on `$PORT`.
    - `ci.yml`: add a job that builds the image on every PR **without pushing**, runs it, polls `/healthz`, and fails if it doesn't return 200 (so a broken image is caught before merge). Leave the existing push-to-GHCR job (`main` and `v*` tags) as is.
  - Tests: Docker isn't available in the devcontainer, so **CI is the verification**. The new job is green on the pushed commit or PR. After merge to `main`, `:main` and `:sha-<short>` appear in GHCR, and `docker run -p 3000:3000 ghcr.io/<owner>/space-game:main` serves `/healthz`. Note any one-time GitHub setup in the PR description, such as package visibility ([SPEC §7.1](./SPEC.md#71-deployment)).
  - Depends on: T15 and T16. The Dockerfile and GHCR push job are already on `main`.

- [x] **T18. Browser UI: map and state**
  - Files: `src/client/index.html`, `src/client/main.ts`, `src/client/render.ts`; plus small build plumbing: add `DOM` to `tsconfig.json` `lib` and extend the `build` script to copy `index.html` into `dist/client/` (no bundler; the image copies `dist/` as is)
  - Build: render planets, routes, owner colours, visible forces, round countdown, and action budget from the player view. Poll the server for state. No framework. Pure render functions.
  - Tests: unit tests for the pure view-model functions (e.g. `toRenderModel(view)`). Manual smoke via `npm run build && npm start`, or the local `docker run` of the CI-built image.

- [x] **T19. Browser UI: order entry**
  - Files: `src/client/orders.ts`, `src/client/main.ts` (extend)
  - Build: select a planet, choose `SEND_FORCES` (target and amount), `GENERATE` or `SCAN`, see remaining budget, then submit and mark ready. Show the event log after each round.
  - Tests: unit tests for the order-draft state machine (budget tracking, can't overspend, can't send more than the planet holds). Manual two-browser playtest.

## Phase 6: Feedback loop

- [x] **T20. First playtest and tuning pass**
  - Files: `docs/prototype/SPEC.md`, `src/config.ts`
  - Build: play several games (human and bot). Run the simulator. Record findings under [SPEC §8](./SPEC.md#8-assumptions-to-validate-in-playtest) and adjust `DEFAULT_CONFIG`.
  - Tests: `npm test` stays green with the updated defaults. Findings are written into the spec.

- [x] **T21. Homogeneous circular universe layout and Gabriel route generation**
  - Files: `src/map/layout.ts`, `src/map/layout.test.ts`, `src/map/routes.ts`, `src/map/routes.test.ts`
  - Build: Generate a circular universe with homogeneous planet distribution inside using concentric rings with count proportional to ring radius. Generate sparse routes using Delaunay/Gabriel neighborhood conditions ensuring approximately uniform edge lengths, no isolated nodes, and guaranteed connectivity while preserving rotational symmetry and fairness.
  - Tests: Layout spreads planets homogeneously inside the circle across seeds and player counts. Routes form a connected graph without isolated nodes. Map fairness verification (`isMapFair`) passes across all combinations.

- [x] **T22. Fix map generator: evenly spaced layout and planar, symmetric routes**
  - Files: `src/map/layout.ts`, `src/map/routes.ts`, plus tests in `src/map/layout.test.ts`, `src/map/routes.test.ts`, `src/map/index.test.ts`
  - Why: T21 shipped without a geometric check. Measured defects: overlapping planets (min distance 0.025 on a 1.0-wide map), empty centre, up to 44 crossing routes, edge lengths 0.03 to 0.44.
  - Build: `scatter` layout uses seeded best-candidate (Poisson-disk-like) sampling inside the disk, checked against every rotated copy, so planets are evenly spaced and fill the centre. Routes are the **Gabriel graph over all planets** (planar, so no crossings), built from rotation orbits so it stays symmetric. A symmetric Kruskal backbone guarantees connectivity. `extraRoutes` selects the share of the remaining short Gabriel edges. Edges well above the median length are only used when needed for connectivity.
  - Tests (geometric, over a sweep of seeds, player counts, planet counts): no crossing routes, minimum planet spacing, bounded edge-length ratio, no isolated node, connected, `isMapFair`, and no large empty area in the disk.

- [x] **T23. Dev / Admin Panel with live parameter tuning, fog-of-war toggle, and game restart**
  - Files: `src/server/http.ts`, `src/client/index.html`, `src/client/main.ts`, `src/server/http.test.ts`
  - Build:
    - Add server endpoint `GET /api/games/:id/config` and support updating/restarting via `POST /api/games` or `POST /api/games/:id/restart` with arbitrary partial `GameConfig`.
    - Support dev inspector mode: optional query param or endpoint `?revealAll=true` or view field in dev mode to show all planet forces (fog toggle).
    - Add collapsable Dev / Admin panel in client UI with inputs for all `GameConfig` knobs (seed, playerCount, planetCount, distribution, extraRoutes, routeDistance, roundDurationSeconds, maxRounds, startingForces, neutralForces, passiveProduction, generateBonus, actionsPerPlanet, scanRadius).
    - Add buttons: "Apply & Restart Game", "Toggle Fog of War (Reveal All)", and "Reroll Seed".
  - Tests: HTTP endpoint for config / restart behaves correctly, dev view includes unmasked forces when enabled, UI interactions work.

- [x] **T24. Admin panel tooltips and static HTML defaults**
  - Files: `src/client/index.html`, `src/client/main.ts`
  - Build: Add descriptive `title` attributes (tooltips) explaining each knob's function and constraints to each form group in the Dev / Admin panel. Fill default HTML `value` attributes matching `DEFAULT_CONFIG` so all inputs are populated immediately before the first config fetch. Also add fallback to `DEFAULT_CONFIG` when submitting if an input is left blank.
  - Tests: HTML and form inputs contain tooltips and default values; verification passes.

- [x] **T25. Map-based movement UX: Drag & drop, direct click-to-move, and floating preset dispatcher**
  - Files: `src/client/render.ts`, `src/client/main.ts`, `src/client/index.html`, `src/client/render.test.ts`
  - Build:
    - Highlight valid adjacent destinations when an owned planet is selected or dragged from.
    - Drag & drop from an owned planet to an adjacent target with an interactive SVG trajectory indicator line.
    - Direct click-to-move: clicking an owned origin then clicking a highlighted adjacent target triggers movement.
    - Modifier keys: Shift (send 100% / ALL forces), Ctrl/Cmd/Alt (send 50% forces) for 1-click moves.
    - Floating in-situ popup HUD over the target planet with presets (25%, 50%, All-1, ALL), numeric stepper, and quick confirm (`Enter` / click).
  - Tests: Unit tests for render helpers and preset calculation; UI interaction verification.

- [x] **T26. Clean deselection and auto-reset after move or drag**
  - Files: `src/client/main.ts`, `src/client/index.html`
  - Build:
    - Automatically deselect planet and clear all route highlights after an order is successfully dispatched or submitted.
    - Allow easy deselection / cancel of move: clicking on map background / outside, clicking on already selected planet, or pressing Escape immediately deselects and hides the HUD.
    - Drag release on empty space or invalid target immediately cancels drag and cleans up line / highlights.
  - Tests: Verify clean deselection behavior, tests and checks passing.

- [x] **T27. Consistent planet labeling between map, pending orders, and event log**
  - Files: `src/client/main.ts`, `src/client/render.ts`, `src/client/render.test.ts`
  - Build:
    - Display consistent human-readable planet names everywhere (pending orders list, action panel, event log, floating HUD, and map tooltips/labels).
    - If needed, display planet code/id alongside or ensure the pending order explicitly uses the exact planet names displayed on the map (`planet.name`).
  - Tests: Test formatting helper and verify render list displays consistent planet names matching map nodes.

- [x] **T28. On-planet quick-action bubbles for Scanning and Generating forces**
  - Files: `src/client/render.ts`, `src/client/main.ts`, `src/client/index.html`, `src/client/render.test.ts`
  - Build:
    - When selecting an owned planet, display two clear floating action bubbles/buttons adjacent to the planet on the map:
      - Scan bubble: radar/eye icon + `"Scan"` label to trigger `SCAN`.
      - Generate bubble: factory/plus icon + `"+N"` label (showing the actual `generateBonus` units gained) to trigger `GENERATE`.
    - Clicking a bubble immediately drafts the order, decrements remaining budget, refreshes orders list, and clears selection or updates view cleanly.
    - Style bubbles with clear icons, high-contrast dark space theme, hover effects, and distinct colors.
  - Tests: Unit tests for action bubble positioning/model, `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T29. Fix action bubble hover flicker and SVG transform glitch**
  - Files: `src/client/index.html`, `src/client/main.ts`
  - Fix: Remove CSS `transform: scale()` on SVG `<g>` element (which conflicts with SVG's `transform="translate()"` attribute and causes elements to jump to origin or trigger jitter loops). Replace with smooth CSS transitions on `stroke-width`, `fill`, and localized glow filters, backed by an invisible stable hit-target circle.
  - Tests: Verified clean hover effects without jumping/flickering, tests and checks pass.

- [x] **T30. Quick-action bubble order cancellation and seamless switching**
  - Files: `src/client/orders.ts`, `src/client/render.ts`, `src/client/main.ts`, `src/client/index.html`, `src/client/orders.test.ts`, `src/client/render.test.ts`
  - Build:
    - Add `getPlanetActiveBubbleAction` and `toggleOrSwitchBubbleAction` to `src/client/orders.ts`.
    - Clicking another action bubble than the one currently active on a planet cancels the existing order, refunds the budget, and immediately applies the new order.
    - Clicking the already active action bubble cancels/toggles off the order on that planet.
    - Display visual active state on bubbles (`.action-bubble-active` with glowing golden stroke and checkmark badge).
    - Keep planet selection active so bubbles show the updated active state and allow instant switching without touching the right-hand sidebar.
  - Tests: Unit tests for switching, cancelling, and visual model; `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T31. Stackable Generate orders on a single planet**
  - Files: `src/client/orders.ts`, `src/client/render.ts`, `src/client/main.ts`, `src/client/index.html`, `src/client/orders.test.ts`, `src/client/render.test.ts`
  - Build:
    - Allow repeatedly clicking the `Generate` bubble to stack multiple `GENERATE` orders on the same planet up to remaining budget.
    - Left-clicking adds a stack; when budget is exhausted, further left-clicking resets the stack to 0 (refunding all).
    - Right-click / context menu decrements the stack by 1.
    - Dynamic bubble display: shows total units (e.g. `+4`, `+6`), stack badge `×Count` when $>1$, and clear tooltips.
    - Switching to `Scan` cancels all `GENERATE` orders and applies `SCAN`.
  - Tests: Unit tests for stacking, decrementing, and wrapping; full check suite.

- [x] **T32. Easy decrement and increment controls for Generate bubble (stepper bubbles and mouse scroll wheel)**
  - Files: `src/client/render.ts`, `src/client/main.ts`, `src/client/index.html`, `src/client/render.test.ts`, `src/client/orders.ts`, `src/client/orders.test.ts`
  - Build:
    - Mini steppers on the Generate bubble:
      - When Generate is active (count $\ge 1$), show a mini `"-"` bubble to easily decrement by 1 with 1 click.
      - Show a mini `"+"` bubble to increment by 1.
    - Mouse scroll wheel support:
      - Scrolling down on the Generate bubble decrements the stack by 1.
      - Scrolling up on the Generate bubble increments the stack by 1 (up to remaining budget).
    - Styling: clear high-contrast mini stepper buttons with hover highlights, smooth click and scroll interactions.
  - Tests: Unit tests for mini stepper calculations and scroll action handling; full verification suite.

## Phase 7: Complete battle log

Log visibility rules: [SPEC §3.6](./SPEC.md#36-battle-log). "Dev mode" is the existing fog toggle (`revealAll=true`).

- [x] **T33. Complete, attributable turn events**
  - Files: `src/engine/index.ts`, `src/engine/index.test.ts`
  - Build: every action of a round becomes a `TurnEvent` whose `playerId` is the **actor**. New events for accepted `GENERATE` (one per planet, stacked count, void if the planet was conquered) and `SCAN` (one per order, void if lost). `BATTLE_RESOLVED` gets the attacker as actor (it had none). Descriptions use player and planet **names**, not ids (rejection reasons stay as produced by `validateOrders`), and the battle text carries no hidden force counts (no survivors line).
  - Tests: generate (single, stacked, void) and scan (ok, void) events, battle and conquest are attributed to the attacker, descriptions contain names and no ids, existing event types unchanged.

- [x] **T34. Event history and per-player log API**
  - Files: `src/engine/log.ts`, `src/engine/log.test.ts`, `src/server/session.ts`, `src/server/http.ts`, `src/server/session.test.ts`, `src/server/http.test.ts`, `docs/prototype/SPEC.md`
  - Build:
    - Pure `filterEventsForPlayer(events, playerId)`: keeps events whose actor is the player, plus public events without hidden data (`PLAYER_ELIMINATED`, `GAME_OVER`, with `GAME_OVER.data` reduced to `reason` and `winnerId`).
    - `GameSession` accumulates the events of every resolved round (`getEventHistory()`).
    - `GET /api/games/:id/state` returns `eventLog` (replacing `lastEvents`): the full history with `revealAll=true`, otherwise the filtered one.
    - Document the rule in SPEC §3.6.
  - Tests: filter keeps own and public events and hides other players' actions, no `scores` in the filtered JSON, history grows across rounds, a player's response has no other player's actions, `revealAll=true` returns all players' actions, a restart clears the history.

- [x] **T35. Client: round-grouped, collapsible, colour-coded log**
  - Files: `src/client/log.ts`, `src/client/log.test.ts`, `src/client/main.ts`, `src/client/index.html`
  - Build:
    - Pure `buildEventLog(events, { players, dev })` returns rounds (newest first). Dev: each round has one group per acting player (plus a "Game" group), so actions are grouped by player. Player mode: each round is a flat list.
    - `renderEventLogHtml(rounds, openState)` builds escaped HTML with nested `<details>` (round, plus player group in dev), player colours from `PLAYER_COLORS`, and an icon per event type.
    - `main.ts` renders it into `#event-log`, remembers manual open and close state across the 2s polls (the newest round is open by default) and skips the DOM update when nothing changed.
  - Tests: grouping by round and player, newest round first, flat list in player mode, colours per player, HTML escaping, open and closed defaults. Manual smoke with the fog toggle on and off.

- [x] **T37. Introduce Vite for client bundling, HMR, and CSS extraction**
  - Files: `package.json`, `vite.config.ts`, `src/client/index.html`, `src/client/style.css`, `docs/prototype/TASKS.md`
  - Build:
    - Add `vite` as devDependency.
    - Create `vite.config.ts` configured for bundling client assets from `src/client` into `dist/client`.
    - Extract inline CSS from `src/client/index.html` into `src/client/style.css`.
    - Update `package.json` build scripts: build server/engine with `tsc` and client with `vite build`. Provide `npm run dev` for Vite dev server (with proxy or standalone).
  - Tests: `npm run check`, `npm test`, `npm run build`, `npm run check:docs`. Verify built `dist/client/index.html` serves properly.


## Phase 8: Strategic Fog of War & Fluid Order Flow

- [x] **T38. Order auto-sync to server and undo-ready on modification**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/client/main.ts`, `src/client/index.html`, `src/server/session.test.ts`, `src/server/http.test.ts`
  - Build:
    - Submitting or changing orders automatically clears `seat.ready = false` in `GameSession` so a modified turn does not trigger premature turn end.
    - Add `POST /api/games/:id/unready` (or allow ready toggle in HTTP API).
    - Client automatically syncs drafted orders to the server on every draft modification (creation, bubble stacking, decrements, deletion) without needing to click submit.
    - Orders are always executed on round timeout even if the player never clicks ready.
    - Transform button into "Ready (End Turn Early)" / "Cancel Ready" toggle with clear status display.
  - Tests: Server unit tests verify submitting orders resets ready to false, client auto-syncs orders, round auto-executes pending orders at timer expiry.

- [x] **T39. Fog of War: Hidden ownership, combat intel, and multi-round expiring locks with dev panel controls**
  - Files: `src/config.ts`, `src/types.ts`, `src/engine/production.ts`, `src/engine/combat.ts`, `src/engine/index.ts`, `src/engine/view.ts`, `src/client/main.ts`, `src/client/index.html`, plus engine, server, and client tests
  - Build:
    - Extend `GameConfig` with `fogHidesOwnership: boolean` (default `true`) and `scanDuration: number` (default `2`).
    - Extend intel model so intel stores both `forces` and `ownerId`, plus the round observed, persisting for `scanDuration` rounds before expiring ("locking" back into fog).
    - Attacking a planet (engaging in combat) grants combat intel for the attacker on the target planet (known defender forces & owner).
    - In `getPlayerView`: when `fogHidesOwnership` is enabled, planets outside player ownership or active intel hide their owner (`ownerId: null` / masked) and forces (`null`).
    - Dev / Admin panel controls: add inputs and tooltips for `fogHidesOwnership` and `scanDuration`, supporting dynamic live updates.
  - Tests: Unit tests for multi-round intel expiry, combat intel generation, ownership masking, config validation, and dev panel controls.

- [x] **T40. Responsive map scaling: fill browser window with aspect-ratio containment and uncrowded planet spacing**
  - Files: `src/client/index.html`, `src/client/render.ts`, `src/client/main.ts`, `src/client/render.test.ts`
  - Build:
    - Remove artificial `max-width: 650px; max-height: 650px` cap on `svg#game-map`.
    - Apply `aspect-ratio: 1 / 1`, `width: 100%`, `height: 100%`, `max-width: 100%`, `max-height: 100%` on SVG with `padding: 24px` on `#map-container` so the map spans horizontal or vertical (whichever limit is reached first) while preserving clean margins.
    - Expand virtual viewport from 600×600 to 800×800.
    - Scale planet coordinates in `toRenderModel` to fill the available radius outwards with comfortable perimeter margin (68px), significantly increasing planet-to-planet spacing and reducing crowding.
    - Update planet sizes, font sizes, and action bubble positioning for the roomy layout.
  - Tests: Unit tests for `toRenderModel` and `calculateActionBubbles`, checks passing cleanly.

- [x] **T41. Symmetric neutral force distributions (uniform, random, distance-scaled) and admin panel knobs**
  - Files: `src/config.ts`, `src/map/layout.ts`, `src/client/index.html`, `src/client/main.ts`, `src/config.test.ts`, `src/map/layout.test.ts`, `docs/prototype/SPEC.md`, `docs/prototype/TASKS.md`
  - Build:
    - Extend `GameConfig` with `neutralDistribution` (`'uniform' | 'random' | 'distance'`), `neutralForcesMin`, `neutralForcesMax`, `neutralDistanceFocus` (`'center' | 'home'`), and `neutralJitter`.
    - Update `validateConfig` to ensure bounds (`neutralForcesMin >= 0`, `neutralForcesMax >= neutralForcesMin`, `neutralJitter >= 0`).
    - In `generateLayout`: calculate neutral forces for sector 0 according to chosen strategy (replicated across all sectors for rotational symmetry and fairness):
      - `uniform`: uses `neutralForces` (or fallback).
      - `random`: uniform RNG draw between `neutralForcesMin` and `neutralForcesMax` per sector-0 planet index.
      - `distance`: interpolate garrison between `neutralForcesMin` and `neutralForcesMax` based on normalized distance (closer to center or further from home), plus optional PRNG jitter within `[-neutralJitter, neutralJitter]`, clamped to `[neutralForcesMin, neutralForcesMax]`.
    - Admin panel: add controls and descriptive tooltips for all new knobs in `index.html` and wire them up in `main.ts`.
  - Tests: Unit tests verifying rotational symmetry, range limits, distance scaling, config validation, and dev panel support; `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T42. Preact UI layer: declarative components for admin panel, HUD, status bar, and battle log**
  - Files: `src/client/App.tsx`, `src/client/main.tsx`, `src/client/components/AdminPanel.tsx`, `src/client/components/BattleLog.tsx`, `src/client/components/FloatingHud.tsx`, `src/client/components/PendingOrders.tsx`, `src/client/components/PlanetActionPanel.tsx`, `src/client/components/StatusBar.tsx`, `src/client/vite.config.ts`, `tsconfig.json`, `package.json`
  - Build:
    - Introduce Preact (`preact` and `@preact/preset-vite`) for declarative DOM rendering.
    - Break down the ~1,000-line imperative `main.ts` into modular, typed Preact components (`StatusBar`, `BattleLog`, `PendingOrders`, `PlanetActionPanel`, `FloatingHud`, `AdminPanel`).
    - Keep DOM state (such as open/collapsed log sections and form inputs) reactive and declarative across 2-second polling cycles.
  - Tests: `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.

- [x] **T43. Pixi.js WebGL map renderer with Preact interactive overlay**
  - Files: `package.json`, `src/client/components/PixiMap.tsx`, `src/client/components/PixiMap.test.ts`, `src/client/App.tsx`, `src/client/style.css`, `docs/prototype/TASKS.md`
  - Build:
    - Introduce `pixi.js` (v8) as dependency for WebGL space map rendering.
    - Implement `PixiMap` component to render starfield background, Gabriel route network (with active route highlights), and planet bodies with force counts and names.
    - Maintain hybrid architecture: Preact SVG interactive overlay handles transparent hit testing, drag-to-move trajectory line, floating HUD, and action bubbles (`GENERATE`, `SCAN`, mini steppers).
  - Tests: `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.

- [x] **T44. Fix Pixi.js map interactivity and add smooth zoom and pan controls**
  - Files: `src/client/components/PixiMap.tsx`, `src/client/App.tsx`, `src/client/style.css`, `src/client/components/PixiMap.test.ts`, `docs/prototype/TASKS.md`
  - Build:
    - Fix SVG transparent hit areas (`pointer-events: all`, `fill="rgba(0,0,0,0.001)"`) and add `evt.stopPropagation()` to planet clicks/pointerdowns so planet selection, reachable targets, unit movement (drag-and-drop & click-to-move), floating HUD, and quick action bubbles (Scanning and Generating forces with mini-steppers) work reliably.
    - Implement unified camera transform (`zoom`, `panX`, `panY`) shared between Pixi.js `worldContainer` and the SVG interactive overlay (`#camera-world-group`).
    - Add smooth wheel zooming towards cursor position with clamped bounds (`0.5x` to `3.5x`).
    - Add drag-to-pan on background/empty space (and middle/right-click pan) without triggering accidental deselection.
    - Add on-screen zoom controls (`+`, `-`, `Reset view`) and double-click to reset.
  - Tests: Unit tests for camera calculations, zoom clamping, and component props; verify full build and tests.

- [x] **T45. High-resolution Pixi.js rendering, dynamic DPR resize, atmospheric planets, and polished sci-fi UI controls**
  - Files: `src/client/components/PixiMap.tsx`, `src/client/components/PixiMap.test.ts`, `src/client/components/FloatingHud.tsx`, `src/client/components/StatusBar.tsx`, `src/client/components/PlanetActionPanel.tsx`, `src/client/components/PendingOrders.tsx`, `src/client/App.tsx`, `src/client/style.css`, `docs/prototype/TASKS.md`
  - Build:
    - High-resolution dynamic DPR WebGL rendering: replace fixed 800x800 buffer with `ResizeObserver` tracking container dimensions and dynamic `app.renderer.resize(w, h, dpr)` matching native hardware pixels without blur or CSS distortion.
    - High-DPI typography: set text resolution on Pixi `TextStyle` and center force count numbers in dark pill badges.
    - Atmospheric planetary visuals: outer faction-colored atmospheric halos, 3D spherical lighting gradients (sunlit crescent and shadow depth), tactical targeting brackets with cardinal tick marks for selected planets, pulsing jump rings for reachable planets, and equatorial rings for large planets.
    - Cosmic space environment: multi-layer nebulae gas clouds, tactical coordinate range rings, and 3-tier starfield with subtle ambient twinkling.
    - Floating tactical camera dock: position zoom and recenter controls in the bottom-right corner of the container with glassmorphic styling, SVG icons, and a real-time zoom percentage badge.
    - Floating in-situ unit HUD: add boundary clamping, top-edge inversion with upward pointer arrow, segmented force preset chips, and unified stepper control.
    - Tactical command status bar: brand logo, active player badge, turn countdown warning/urgent pulse, and visual action budget token gauge.
  - Tests: Unit tests for camera world scaling and model structures; `npm run check`, `npm test`, `npm run build`, and `npm run check:docs`.

- [x] **T46. Fix Pixi.js / SVG control alignment, eliminate rendering artifacts, and upgrade sci-fi controls**
  - Files: `src/client/App.tsx`, `src/client/components/PixiMap.tsx`, `src/client/components/PixiMap.test.ts`, `src/client/components/FloatingHud.tsx`, `src/client/render.ts`, `src/client/style.css`, `docs/prototype/TASKS.md`
  - Build:
    - Fix alignment root cause: constrain `#map-viewport-wrapper` to a strictly square aspect ratio (`width: size; height: size`) computed from available container bounds via `ResizeObserver`, ensuring Pixi canvas and SVG overlay share identical 1:1 pixel dimensions and mathematical coordinates at any window aspect ratio.
    - Synchronize focal zoom and pan calculations to use viewport wrapper dimensions, eliminating camera drift.
    - Eliminate SVG rendering artifacts: remove CSS `filter: drop-shadow(...)` on SVG circles that caused rectangular clipping glitches and ghost trails, replacing with clean dual-concentric SVG glow rings.
    - Hardware-accelerated selection reticle: mount reticle on dedicated Pixi `reticleContainer` positioned at the selected planet with 60 FPS rotation in the ticker.
    - Upgrade Action Bubbles: render crisp SVG vector icons (reactor energy core for Generate, radar pulse for Scan), clear badge counter (`×N`), and docked mini stepper buttons (`+` and `−`) with generous hit areas and proper clearance from planet name badges and reticles.
    - Upgrade Fleet Dispatcher HUD: add visual percentage fill bar, force amounts on preset buttons, corner holographic accents, and keyboard navigation (`↑`/`↓`, `Enter`, `Esc`).
    - Upgrade Map Controls Dock: glassmorphic HUD panel with glowing cyan outline, hotkey indicators (`+`, `−`, `0`, `R`), and global keyboard shortcuts.
    - Dual-layer electric trajectory indicator: outer glow corridor, animated dashed beam, and destination targeting indicator.
  - Tests: Unit tests verifying 1:1 mathematical alignment between Pixi world transforms and SVG overlay transforms; `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.

- [x] **T47. Stop the map jumping on click and fix action bubble layout**
  - Files: `src/client/App.tsx`, `src/client/camera.ts`, `src/client/camera.test.ts`, `src/client/components/ActionBubble.tsx`, `src/client/components/PixiMap.tsx`, `src/client/components/StatusBar.tsx`, `src/client/render.ts`, `src/client/render.test.ts`, `src/client/style.css`, `src/client/svg-attributes.test.ts`, `docs/prototype/TASKS.md`
  - Why: the map moved and zoomed while clicking, and the `+2` / `Scan` bubble labels were misplaced. Reproduced in headless Chromium against the old build. Root causes:
    - Pan started on any press with no dead zone, so a click with hand jitter nudged the map. It also started on the right button, whose release the page never receives after the context menu, so the map then followed the pointer.
    - Wheel zoom used a fixed x1.15 per event. A trackpad swipe (many tiny events) zoomed to the 3.5x limit. Double-click on the background reset the camera.
    - `PixiMap`'s resize handler read the camera from the first render, so any resize snapped the Pixi layer to 100% while the SVG overlay kept the real camera.
    - `#map-viewport-wrapper` was clamped to a non-square box (800x776), and `#root` did not constrain `main` to the window height, so the map overflowed small windows. The stretched Pixi canvas drifted up to 12px from the SVG overlay's hit areas.
    - Preact passes SVG props through verbatim. `textAnchor`, `fontSize`, `strokeWidth`, `pointerEvents` and similar were set as literal, ignored attributes. Labels rendered at 16px and start-anchored, so they sat off-centre and spilled out of the bubble. The drag line was never dashed either.
  - Build:
    - Pan only with left or middle button, after a 5px dead zone. Stop panning on pointer cancel, lost capture, or a button-less move.
    - Wheel zoom factor scales with `deltaY` (`wheelZoomFactor` in `camera.ts`), is capped per event, and normalises line and page delta modes. ctrl+wheel (pinch) gets a higher gain.
    - Remove double-click-to-reset (reset stays on the dock button and the `0` / `R` keys) and right-button pan. **This reverses two behaviours that T44 asked for.**
    - `PixiMap` applies the camera through a ref (`applyCamera`), including on resize.
    - Make the map wrapper strictly square (drop the `max-width` and `max-height` clamp) and make `#root` a flex column so the map fits the window.
    - New `ActionBubble` component: one self-contained SVG group with icon above label, a badge, and steppers just outside the disc. Geometry comes from `BUBBLE_GEOMETRY` in `render.ts`, typography and `text-anchor` from CSS.
    - Replace all camelCase SVG attributes with kebab-case.
  - Tests: `wheelZoomFactor` (direction, symmetry, trackpad accumulation, cap, delta modes, pinch gain), bubble geometry (steppers outside the disc, no overlap between bubbles, label fits), and a guard test that fails on camelCase SVG attributes in any `.tsx`. Browser check in headless Chromium against the old and new build: jitter click, trackpad swipe, right-button drag, Pixi/overlay sync at 100%, zoomed and after a resize, small windows, and label centring (old: up to 17.7px off-centre, new: 0.0px).


## Phase 9: Container Deployment, Anti-Cheat, and Multiplayer Lobby

- [x] **T48. Server Dev Mode gating & strict anti-cheat protection**
  - Files: `src/server/env.ts`, `src/server/http.ts`, `src/server/env.test.ts`, `src/server/http.test.ts`, `src/client/App.tsx`, `src/client/components/AdminPanel.tsx`
  - Build:
    - Add `devMode: boolean` to `ServerConfig` in `src/server/env.ts` (controlled by `DEV_MODE` env var, default `false`, parsed case-insensitively; "true" or "1").
    - In `createHttpServer`: pass `devMode`. When `devMode === false`, strictly block `revealAll=true` (return unmasked player view only, ignoring any `revealAll` param) and return filtered event log only.
    - Expose `devMode: boolean` in state/lobby responses so client knows whether dev tools are permitted.
    - In UI (`App.tsx` and `AdminPanel.tsx`): hide the "Toggle Fog" button completely when `devMode` is `false`.
  - Tests: Unit tests for `env.ts` (`devMode` default and parsing) and `http.ts` (`revealAll` rejected in production devMode=false, allowed when true).

- [x] **T49. Game lobby state machine and CPU/Human slot management**
  - Files: `src/server/session.ts`, `src/server/session.test.ts`
  - Build:
    - Extend `GameSession` with status: `"lobby" | "in_progress" | "game_over"`.
    - Provide lobby methods:
      - `setPlayerName(seatId: string, name: string)`: set display name.
      - `setSeatType(seatId: string, isBot: boolean)`: toggle seat between Human and CPU Bot.
      - `updateConfig(newConfig: Partial<GameConfig>)`: update knobs during lobby phase.
      - `startGame()`: freezes config, initializes state and routes via `createInitialState(config)`, and begins round 1.
      - `quitGame(seatId: string)`: resign/leave seat, convert seat to bot (`isBot = true`) so remaining players can continue smoothly.
    - Prevent order submission or turn resolution while in `"lobby"`.
  - Tests: Unit tests for slot toggling, starting game, transitioning statuses, quitting game with bot handover, and blocking orders in lobby.

- [x] **T50. Multiplayer Lobby & Session HTTP API**
  - Files: `src/server/http.ts`, `src/server/http.test.ts`
  - Build:
    - Add lobby endpoints:
      - `GET /api/games/:id/lobby`: returns `{ status, config, seats, devMode }`.
      - `POST /api/games/:id/join`: `{ name: string }` claims first vacant human seat or creates one up to `playerCount`, returns `{ seatId, token, name }`.
      - `POST /api/games/:id/slot`: `{ seatId, isBot, name? }` toggles slot between human and CPU bot.
      - `POST /api/games/:id/start`: initiates game (`startGame()`).
      - `POST /api/games/:id/quit`: frees/converts seat to bot (`quitGame()`).
    - Guard in-game actions: reject orders and ready submissions when game is still in `"lobby"`.
  - Tests: HTTP tests for join flow, slot management, start, quit/rejoin, and error conditions.

- [x] **T51. Lobby UI component & Quit/Rejoin flow**
  - Files: `src/client/components/Lobby.tsx`, `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build:
    - Preact `Lobby` component:
      - Name entry for new players with storage in `localStorage`.
      - Slot list displaying connected humans and bot assignments with toggle controls.
      - Integrated game configuration controls before launch.
      - "Ready" / "Start Game" buttons.
    - Add "Quit Game" button in `StatusBar` to return to lobby cleanly.
    - Seamless auto-rejoin on refresh if token matches an active game session.
  - Tests: `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.

- [x] **T52. Docker Compose & VM deployment documentation**
  - Files: `docker-compose.yml`, `.env.example`, `docs/prototype/SPEC.md`
  - Build:
    - Add production-grade `docker-compose.yml` pulling `ghcr.io/${IMAGE_NAME:-earendil-works/space-game}:main`.
    - Provide `.env.example` with `PORT=3000`, `DEV_MODE=false`.
    - Document VM deployment procedures, Docker Compose startup, and Caddy/Nginx reverse proxy snippet in `SPEC.md`.
  - Tests: Validate compose file syntax, verify all documentation links with `npm run check:docs`.

- [x] **T53. Remove in-game admin panel, add creator reset-to-lobby and player resign actions**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/client/App.tsx`, `src/client/components/StatusBar.tsx`, `src/server/session.test.ts`, `src/server/http.test.ts`
  - Build:
    - In `GameSession`: add `resetToLobby()` which halts round timers, resets `status = "lobby"`, clears order history and pending orders, and restores seats to lobby state while retaining connected players. Also track `creatorSeatId` (default `player-1` or first joining player).
    - In HTTP API:
      - Add `POST /api/games/:id/reset` (accessible by creator/host or in dev mode) that resets game back to lobby so players can reconfigure.
      - Update `GET /api/games/:id/lobby` and state to report `creatorSeatId`.
    - In Client:
      - Remove `AdminPanel` from the in-game sidebar in `App.tsx` (it only belongs in `Lobby.tsx` before match launch).
      - In `StatusBar.tsx`:
        - For all players: keep/enhance "Quit / Resign" button (resign seat to bot, return to lobby).
        - For the room creator/host: provide "End Match & Return All to Lobby" button.
      - When match is reset to lobby, all connected players polling state automatically transition back to the `Lobby` view with the config ready to tune.
  - Tests: Session unit tests for `resetToLobby()`, HTTP unit tests for `POST /reset`, verification that in-game UI does not render admin panel.

- [x] **T54. Dynamic game lifecycle: game creation, owner controls (kick players, add/remove bots), lobby ready gate, and auto-cleanup**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/client/App.tsx`, `src/client/components/Lobby.tsx`, `src/client/style.css`, `src/server/session.test.ts`, `src/server/http.test.ts`
  - Build:
    - Server game lifecycle & room management:
      - Support creating a game from scratch when no game exists: creator provides commander name $\to$ creator becomes game owner/host (`creatorSeatId`).
      - Endpoints:
        - `GET /api/games`: list active games or return `{ games: [] }`.
        - `POST /api/games`: creates game, assigns creator to seat 1, starts in lobby.
        - `POST /api/games/:id/kick`: owner can kick a human player from lobby (converts to bot or frees slot).
        - `POST /api/games/:id/bots`: owner can add a bot (increases `playerCount`, generates bot) or remove a bot (decreases `playerCount`).
        - `POST /api/games/:id/lobby/ready`: human players toggle their ready status in the lobby.
        - Start game condition: owner can only click start when all connected human players are ready.
        - Auto-deletion: when all human players have quit/left the game, delete the session from memory.
    - Fix quit & rejoin flow in frontend:
      - Fix 1-click quit: instant client transition to lobby without race conditions or double clicks.
      - In Lobby: if a game is in progress and player was in it, show prominent **"Rejoin Active Game as <Seat>"** button (seat played by bot in meantime).
      - If game has ended/deleted, show "Create New Game" prompt.
  - Tests: Comprehensive unit tests in `session.test.ts` and `http.test.ts` for kicking, bot add/remove, lobby ready gate, and auto-deletion when last human quits. Full frontend verification with `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.

- [x] **T55. Empty server startup, lobby inactivity timeout, and auto-cleanup**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/client/App.tsx`, `src/server/session.test.ts`, `src/server/http.test.ts`, `docs/prototype/TASKS.md`
  - Build:
    - Server startup: do not pre-seed `"game-1"`. The server starts with 0 active game sessions so the initial landing screen is "Create Game Lobby".
    - Client initialization: `currentGameId` starts as `null` (or queries `GET /api/games` to discover any existing active games), showing "Create Game" when no rooms exist.
    - Lobby inactivity tracking:
      - Track `lastActivityAt` on `GameSession` (defaults to session creation time).
      - Mark activity (updating `lastActivityAt`) on interactive lobby actions: creating game, joining, toggling slots, kicking players, adding/removing bots, changing config, or toggling ready. Passive polling (`GET /lobby`, `GET /games`) does NOT reset the timer.
      - If a game remains in `"lobby"` status with no active adjustments for 15 minutes (`lobbyInactivityTimeoutMs`, default 15 minutes, configurable), the server destroys and cleans up the session.
    - In-match auto-cleanup: retain auto-cleanup when all humans quit permanently.
  - Tests: Unit tests for `GameSession` inactivity tracking, HTTP server 15-minute lobby timeout cleanup with injected/fake clock, and initial empty server games list. Verify `npm run check`, `npm test`, `npm run build`, and `npm run check:docs`.


- [x] **T56. Map fills its viewport with a slim edge margin**
  - Files: `src/client/render.ts`, `src/client/render.test.ts`, `src/client/App.tsx`, `src/client/style.css`
  - Why: the map was fixed at 800px after leaving the lobby (the sizing effect ran while the lobby was showing, found no container, and never attached its `ResizeObserver`). Planets also sat 85 units inside the 800-unit map, so on a 1400×900 window about 60px of dead space framed the top and bottom, and more at the sides.
  - Build:
    - Attach the sizing effect to the map container once it mounts (callback ref), and read its real CSS padding instead of a hardcoded 24. Extract the maths as pure `fitMapViewportSize`.
    - `#map-container` padding 12px → 8px.
    - `MAP_EDGE_MARGIN` (60 units, was 85) is the single edge margin. It fits the planet body plus its name label.
    - Keep action bubbles and their `−`/`+` steppers inside the map for planets on the margin ring: the horizontal clamp now leaves room for a stepper disc instead of a fixed 40.
  - Tests: `fitMapViewportSize`, outermost planet sits exactly at the margin, margin covers planet and label, bubbles and steppers stay in bounds around the whole margin ring (fails against the old clamp). Measured in headless Chromium: viewport 832px at 1400×900 (was 800), 1012px at 1920×1080, fits at 1100×650 (was clipped by 44px). Canvas, overlay and wrapper coincide.

## Phase 10: Mobile play

- [x] **T57. Responsive shell: dynamic viewport, compact header, collapsible bottom-sheet sidebar**
  - Files: `src/client/style.css`, `src/client/App.tsx`, `src/client/components/StatusBar.tsx`, `src/client/components/PendingOrders.tsx` (if the dock needs it), `src/client/index.html` (viewport meta), plus a small pure helper and test, e.g. `src/client/layout.ts` and `src/client/layout.test.ts`
  - Build:
    - Replace `100vh` with `100dvh` (keep a `100vh` fallback). Add `viewport-fit=cover` and safe-area padding for notches. Make the lobby scrollable on small screens (the body's `overflow: hidden` currently risks clipping it).
    - Add pure helpers in `layout.ts` (see **Settled design** below) and drive a single `data-layout` attribute from them.
    - Compact header: smaller pills, drop the `COMMANDER:` / `TIME:` / `BUDGET:` labels, no horizontal overflow at 360px wide. Move "Quit" and "End & Return to Lobby" into a small menu or icon buttons.
    - In compact mode the sidebar becomes a bottom sheet: collapsed by default as a dock showing the order count, the budget, and the Ready / Cancel Ready button. A handle or tap on the dock expands the sheet (selected planet panel, mission queue, battle log, up to about 70% of the screen height, scrollable). The map container takes all remaining space. Add a small badge on the dock when new log events arrive while collapsed.
    - The map container must still compute its square size from its real box (`fitMapViewportSize`). Check it follows the dock and sheet size changes (ResizeObserver already observes the container).
    - Desktop (wide) layout is unchanged.
  - **Settled design** (decided while planning, do not re-open):
    - `layout.ts` exports `isCompactLayout(width, coarsePointer)` (`width <= 800`, or coarse pointer and `width <= 960`, so landscape phones count) and `layoutMode(width, height, coarsePointer)` returning `"wide" | "sheet" | "side"`. Compact and `width >= 1.5 * height` is `side` (landscape phone), other compact is `sheet`. The aspect ratio (not `width > height`) keeps an open on-screen keyboard in portrait from flipping the layout.
    - A `useLayoutMode()` hook (`src/client/useLayoutMode.ts`, `matchMedia('(pointer: coarse)')` plus resize and orientation listeners) sets `document.documentElement.dataset.layout`. All compact styling is written against `html[data-layout="sheet" | "side"]`, **not** `@media`, so the breakpoint lives in one place only (the hook must be called before the lobby early return in `App.tsx`).
    - `sheet`: `main` becomes a column. `#sidebar` is a slim in-flow dock (handle and summary button with order count, budget and a new-log badge, plus a short Ready / Undo button). The sheet body (planet panel, mission queue, battle log) is `position: absolute` above the dock inside `main`, `max-height: min(70dvh, 100% - dock)`, so it overlays the map and does not resize it. Hide the Ready button inside `PendingOrders` in this mode (the dock has it). Wide: the dock is hidden and the sheet body is `display: contents`, so desktop is unchanged.
    - `side` (landscape phone): sidebar stays on the right, narrower (about 240–300px), smaller panel padding. **A collapse toggle is deferred**, so T60 judges whether it is needed.
    - Header: `StatusBar` gets a `compact` prop (true for `sheet` and `side`). Compact shows only the logo, then the commander pill (the one flexible item, ellipsis), `R<n>`, timer, budget value (no pips, no labels), and a `⋮` menu holding Quit and End & Return to Lobby.
    - Log badge: pure `nextSeenEventCount` and `newEventBadge` in `layout.ts`. The baseline is the first state received (no badge for history on rejoin), it follows the total while the sidebar is visible (wide, side, or sheet open), and it re-baselines when the log shrinks (restart).
    - Lobby: make `.lobby-container` scroll inside `#root` (`overflow-y: auto`) and give inputs `user-select: text` (the body's `user-select: none` blocks typing on iOS).
  - Verified in headless Chromium: 360x640 (`sheet`, no header overflow, sheet overlays without resizing the map), 640x360 (`side`, 240px sidebar), 1280x800 (`wide`, unchanged). A real phone is still needed for T60.
  - Tests: unit tests for `isCompactLayout` (width and pointer cases), `layoutMode` (portrait, landscape, keyboard-open portrait stays `sheet`) and the badge helpers. `npm run check`, `npm test`, `npm run build`, `npm run check:docs`. Manual smoke at 360x640 and 640x360 in browser devtools.

- [x] **T58. Touch map: pinch-zoom, two-finger pan, bottom-sheet send popup**
  - Files: `src/client/camera.ts`, `src/client/camera.test.ts`, `src/client/App.tsx`, `src/client/components/FloatingHud.tsx`, `src/client/style.css`
  - Build:
    - Pure helper in `camera.ts`, e.g. `pinchCamera(start, startPointers, currentPointers, ...)`, that returns the new camera from two pointer positions (zoom by the distance ratio around the midpoint, pan by the midpoint movement), clamped to `MIN_ZOOM` / `MAX_ZOOM`.
    - In `App.tsx`, track active pointers on the overlay (a `Map` by `pointerId`). With two pointers down, cancel any one-finger pan, planet drag or pending tap and run the pinch gesture. A pinch must not select planets or clear the selection on release. Keep one-finger pan and tap behaviour as is.
    - On compact layouts, start at a zoom and pan that make planets finger-sized (e.g. fit the map width so the outer ring is readable), and keep the reset button returning to that view. Keep the desktop default at zoom 1.
    - `FloatingHud`: do not autofocus or select the input on coarse pointers (no on-screen keyboard unless the user taps the input). In compact mode render it as a bottom sheet above the dock instead of a popup placed over the planet (full width, same presets and stepper, large Confirm and Cancel buttons).
  - Tests: unit tests for the pinch helper (zoom around midpoint, clamping, pure pan with equal distance, degenerate zero distance). `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.

- [x] **T59. Finger-sized action bubbles, steppers and hit areas**
  - Files: `src/client/render.ts`, `src/client/render.test.ts`, `src/client/App.tsx`, `src/client/components/ActionBubble.tsx`, `src/client/components/PixiMap.tsx`
  - Build:
    - Pure helper `bubbleScale(viewportSize, zoom, ...)` counter-scales bubbles and steppers so on-screen disc diameter is at least ~44px and steppers stay finger-sized, while desktop (zoom 1, 800px) remains 1.0.
    - `calculateActionBubbles` accepts `scale`, widens separation between Generate and Scan so the scaled `+` stepper never touches the Scan bubble, and clamps within bounds accounting for the scaled radii.
    - Extended invisible stepper hit circle (`r={Math.max(18, stepperRadius + 4)}`) in `ActionBubble.tsx`.
    - Pure helper `planetHitRadius` calculates hit radius in world units so coarse pointers reach at least ~22px on-screen radius. Overlapping hits choose the closer planet via `findClosestPlanetAtPoint`.
    - Pure helper `fontCounterScale` in Pixi (`PixiMap.tsx`) ensures force counts and planet name pills stay legible (>= 11px on screen) without enlarging on desktop.
  - Tests: unit tests for `bubbleScale`, `planetHitRadius`, `findClosestPlanetAtPoint`, `fontCounterScale`, scaled bubble clearance and margin ring clamping. `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.

- [x] **T60. Phone playtest and fixes**
  - Files: `docs/prototype/SPEC.md` (findings under §8), plus whatever fixes the playtest needs
  - Build: **needs a human.** Play at least one full game on a real phone in portrait and landscape (join the lobby, select planets, send forces, generate, scan, mark ready, read the log, rotate the device). Record findings in SPEC §8 and fix small issues. Larger ones become new tasks.
  - Tests: findings are written into the spec. `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T61. How-to-play dialog**
  - Files: `src/client/howToPlay.ts` (+ test), `src/client/components/HowToPlay.tsx`, `StatusBar.tsx`, `Lobby.tsx`, `style.css`
  - Build: a small `?` button in the game header and the lobby opens a short dialog: goal, round flow, the three orders, fog. Numbers come from the game config. Closes on `✕`, backdrop tap or Esc. Works in the compact layouts.
  - Tests: pure `howToPlaySections(config)` reflects config values, falls back to defaults, stays short. `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T62. How-to-play: generic wording until the room config is known**
  - Files: `src/client/howToPlay.ts`, `src/client/howToPlay.test.ts`, `docs/prototype/TASKS-DONE.md`
  - Build: numbers stay driven by the room's game config. A value that is not known (no room yet on the create screen, config not loaded) is worded generically ("a time limit", "a few rounds") instead of falling back to the defaults, which could be wrong for the room. Supersedes the "falls back to defaults" part of T61.
  - Tests: unknown config has no digits, partial config only generalises the missing values. `npm run check`, `npm test`, `npm run check:docs`.

## Phase 11: Session hygiene

- [x] **T63. Delete games with no human seen for a while**
  - Files: `src/server/http.ts`, `src/server/http.test.ts`, [SPEC §7.1](./SPEC.md#71-deployment) (one line)
  - Build: one inactivity timeout for every status, replacing the lobby-only rule. Rename the option `lobbyInactivityTimeoutMs` to `inactivityTimeoutMs`, default 30 minutes. Any authenticated request from a seat with `isBot === false` (state poll, orders, ready, rejoin, join with an existing token) calls `session.touchActivity()`. A join that claims a seat counts through the lobby edit it makes. Public `GET /lobby`, `GET /games` and requests from resigned (bot) seats do not count. Round advance does not count either. Sweep logic stays as is.
  - Tests: a lobby, an in-progress and a `game_over` game with no human request for 30 minutes are deleted. A game whose human polls `/state` every few minutes survives past 30 minutes. Public `/lobby` polling and resigned (bot) seats do not keep a game alive. `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T64. Reject join on a game that already started**
  - Files: `src/server/http.ts`, `src/server/http.test.ts`
  - Build: `POST /join` with a token that matches no seat returns `409 "Game already started"` unless the status is `lobby`. A request with a valid seat token still returns its seat (rejoin path, unchanged). Today it returns a bot seat's token that cannot submit orders. The client already shows the server error text from a failed join (`Lobby.tsx`), and hides the join form during a running match, so no client change.
  - Tests: join on `in_progress` and `game_over` returns 409 and leaves the seat a bot, join in the lobby still claims a seat, join with an existing token still works.

- [x] **T65. Inactivity timeout scales with the round timer**
  - Files: `src/server/http.ts`, `src/server/http.test.ts`, [SPEC §7.1](./SPEC.md#71-deployment)
  - Build: supersedes the fixed 30 minutes of T63. The timeout is per game: 5 rounds (`inactivityRounds`), at most 15 minutes (`maxInactivityTimeoutMs`), so 5 minutes with the default 60 s rounds. It is read at every sweep, so a round duration changed in the lobby takes effect. The option `inactivityTimeoutMs` is gone. The sweep interval is a fixed 10 s. Backgrounded tabs stop polling and count as gone, which is intended. There is no lower bound, so very short rounds expire quickly.
  - Tests: 30 s rounds expire after 150 s, 600 s rounds are capped at 15 minutes, a lobby round change moves the limit. The T63 tests run against the 5-minute default. `npm run check`, `npm test`, `npm run check:docs`.

## Phase 12: Fixes

- [x] **T66. Map stays blank when the Pixi renderer starts slowly or fails once**
  - Files: `src/client/components/PixiMap.tsx`, `src/client/pixiLifecycle.ts` (+ test)
  - Build: `app.init()` lazy-loads the renderer chunks, which is slow on a cold browser cache and fails on a flaky connection. Before, a failed init was an unhandled rejection (blank map until a page reload) and a container resize during init was dropped (canvas stuck at the size measured at mount, e.g. 800 or the 300 minimum after a lobby flicker). Now a fresh `Application` is tried up to 5 times with backoff, `createViewportSizer` replays the last container size once the renderer is up, a "Loading map…" hint shows meanwhile, and a "Reload" button appears if every attempt fails.
  - Tests: pure `createViewportSizer`, `measurePixiViewport` and `retryAsync` unit tests. Checked in headless Chromium (canvas renderer only, the devcontainer has no WebGL) with delayed and aborted chunk requests: one aborted chunk used to leave no canvas, now it recovers, and the canvas matches the wrapper after delayed init and later resizes.

- [x] **T67. Unique session tokens and server-side seat claiming/switching**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/server/session.test.ts`, `src/server/http.test.ts`
  - Build: Default seat tokens to `crypto.randomUUID()` instead of predictable `token-player-n` strings. Add `claimSeat(seatId, name)` and `switchSeat(fromSeatId, toSeatId)` in `GameSession`, keeping the host role if the host moves. In HTTP `/join` accept optional `seatId` to claim a specific slot. Expose `POST /api/games/:id/claim-slot` so seated players can move to empty bot slots.
  - Tests: Random token generation, explicit slot claim, slot switching, rejection of occupied slots. `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T68. Interactive lobby slot selection and browser tab session isolation**
  - Files: `src/client/components/Lobby.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: Render bot/empty slots in `Lobby.tsx` with clickable actions ("Take Seat" / "Switch to Seat"). Connect slot clicks in `App.tsx` to claim or switch slots. Isolate player tokens per browser tab (e.g. `sessionStorage` with `localStorage` fallback) so opening multiple tabs does not overwrite credentials across players.
  - Tests: `npm run check`, `npm test`, `npm run check:docs`.

- [x] **T69. Auto-sync game config across all clients in lobby**
  - Files: `src/client/components/AdminPanel.tsx`, `src/client/components/AdminPanel.test.ts`, `src/client/components/Lobby.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: Reset and synchronize `AdminPanel` form state when incoming `config` prop changes, preventing previous state from permanently overriding incoming room config. Enforce read-only mode for non-host players with clear indicator and disabled inputs, while preserving active uncommitted inputs for the host until applied or discarded.
  - Tests: `npm test` checks `AdminPanel` config conversion, clean sync, dirty edit preservation, and read-only enforcement.

- [x] **T70. Allow generate forces on a planet that also has a scan order**
  - Files: `src/client/orders.ts`, `src/client/orders.test.ts`, `src/client/render.ts`, `src/client/render.test.ts`, `src/client/App.tsx`
  - Build: Decouple scan and generate order drafting so players can issue both a scan order and generate order(s) on the same planet within their action budget. Adjust bubble rendering, steppers, context menu, and wheel handlers to manage each action independently.
  - Tests: `orders.test.ts` and `render.test.ts` verify drafting and rendering both actions on the same planet simultaneously.

- [x] **T71. Interactive map preview in the lobby**
  - Files: `src/client/components/Lobby.tsx`, `src/client/components/LobbyMapPreview.tsx`, `src/client/components/LobbyMapPreview.test.ts`, `src/server/http.ts`, `src/server/http.test.ts`, `src/client/App.tsx`, `src/client/style.css`
  - Build: Render a visual preview of the generated map layout (planets and routes based on current seed and config) in the lobby room before launching the match. Add `mapPreview` to `GET /api/games/:id/lobby` and expose dedicated `GET /api/games/:id/map-preview`. Render tactical SVG galaxy radar map with home planet auras, neutral outposts, and deduplicated hyperspace routes.
  - Tests: Unit tests in `http.test.ts` and `LobbyMapPreview.test.ts` verify endpoint response structure, coordinate projection, route deduplication, and rendering.


## Phase 14: Combat Clarity, Replay Ergonomics & Turn Resolution Help

- [x] **T72. Enrich combat replay data & symmetrical battle summary labels**
  - Files: `src/client/feedback.ts`, `src/client/feedback.test.ts`, `src/client/components/MapFeedback.tsx`
  - Build: extract `attackingForces`, enemy casualties, and own casualties in `buildRoundReplay` for both attacker and defender views. Display unified label subtext `⚔ <in> in · <killed> killed · −<lost> lost` (and `⚔ <in> in · undefended` for empty planets). Ensure text width and badge geometry fit the numbers cleanly.
  - Tests: `src/client/feedback.test.ts` covering viewer attack, viewer defense (won and lost), and undefended capture.

- [x] **T73. Configurable replay animation duration knob**
  - Files: `src/client/feedback.ts`, `src/client/feedback.test.ts`
  - Build: increase `resultMs` in `REPLAY_TIMING` from 2000 to 5000 ms (~7.5s total hold time) so combat labels stay visible long enough to comfortably read. Keep timings centralized and clean.
  - Tests: verify `REPLAY_TOTAL_MS` and ship launch delays in `src/client/feedback.test.ts`.

- [x] **T74. Prominent Replay Last Round button in Status Bar HUD & Map Dock**
  - Files: `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: add an interactive pill/button `[ ↺ Last Round ]` in the tactical status bar header when previous round events exist, re-triggering replay animations and labels on demand. Keep the dock button in sync.
  - Tests: `npm run check`, vitest component tests / smoke test.

- [x] **T75. Explain turn resolution order in How to Play dialog**
  - Files: `src/client/howToPlay.ts`, `src/client/howToPlay.test.ts`
  - Build: add a concise "Turn resolution" section explaining that friendly reinforcements land first, battles resolve before production/generate, and lost planets void their generate orders.
  - Tests: `src/client/howToPlay.test.ts`.

## Phase 15: Player Status & Non-Blocking Feedback Clarity

- [x] **T76. Non-blocking action budget feedback banner and HUD pulse**
  - Files: `src/client/App.tsx`, `src/client/components/StatusBar.tsx`, `src/client/style.css`, `src/client/toast.ts`, `src/client/toast.test.ts`
  - Build: replace blocking `alert()` calls when budget is exhausted or order cannot be added with a non-blocking in-game tactical toast/notification banner and a visual pulse/shake effect on the status bar budget gauge. Auto-dismiss after 3.5 seconds with dismiss button.
  - Tests: `src/client/toast.test.ts`, `npm test`, `npm run check`.

- [x] **T77. Defeated player public broadcast banner and commander status indicator**
  - Files: `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`, `src/client/toast.ts`, `src/client/toast.test.ts`
  - Build: detect when a player is eliminated from `PLAYER_ELIMINATED` turn events or `isAlive === false`. Broadcast a prominent non-blocking banner at the top of the map (`💀 Commander <Name> has been eliminated`). Update the commander identity pill and roster indicators to show eliminated state with 💀 icon and dimmed styling.
  - Tests: `src/client/toast.test.ts`, `npm test`, `npm run check`.

## Phase 16: Playtest Session Tools

- [x] **T78. Pause and resume the round timer**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/client/pause.ts`, `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: any present human can pause or resume a running game ([SPEC §6](./SPEC.md#6-round-loop)). Paused: server timer stopped with the remaining time kept, no resolve even if all are ready, `roundInfo.paused` / `pausedBy`. Resume continues the remaining time and resolves at once if all are still ready. `POST /api/games/:id/pause` and `/resume`. Pause / Resume pill in the status header, paused timer pill with who paused.
  - Tests: `src/server/session.test.ts`, `src/server/http.test.ts`, `src/client/pause.test.ts`, `npm test`, `npm run check`.

- [x] **T79. DEV view with full game history and export**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/types.ts`, `src/client/devHistory.ts`, `src/client/components/HistoryPanel.tsx`, `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: [SPEC §3.7](./SPEC.md#37-dev-view-and-game-history). Session keeps a `RoundRecord` per resolved round (start state, submitted orders, events). Gated `GET /api/games/:id/history` (`DEV_MODE` + valid token + explicit request, `?download=1` as attachment). USER / DEV toggle in the header; DEV history panel with move list, past-round board with all orders, ⏮ ◀ ▶ ⏭, play round, download.
  - Tests: `src/server/session.test.ts`, `src/server/http.test.ts` (gating, no hidden data in default `/state`), `src/client/devHistory.test.ts`, `npm test`, `npm run check`.

## Phase 17: Combat and Economy Options (DDR-003)

Done on branch `feat/combat-options` (not fast-track on `main`), after the 2026-12 playtest. Rules: [DDR-003](../decisions/domain/DDR-003-combat-and-economy-options.md), summary in [SPEC §3.8](./SPEC.md#38-combat-and-economy-options-new-rules).

- [x] **T80. Production delay after a conquest and Generate cap**
  - Files: `src/config.ts`, `src/types.ts`, `src/engine/production.ts`, `src/engine/orders.ts`, `src/engine/index.ts`, `src/engine/view.ts`, `src/client/orders.ts`, `src/client/App.tsx`, `src/bot/greedy-bot.ts`
  - Build: `conquestProductionDelayRounds`, `maxGeneratePerPlanet`, `PRODUCTION_BLOCKED` event, disabled Generate / Scan bubbles with the reason.
  - Tests: `src/engine/economy.test.ts`, `src/engine/orders.test.ts`, `src/bot/greedy-bot.test.ts`.

- [x] **T81. Duel combat model, sieges and several attackers**
  - Files: `src/config.ts`, `src/types.ts`, `src/engine/combat.ts`, `src/engine/siege.ts`, `src/engine/index.ts`, `src/engine/orders.ts`, `src/engine/view.ts`, `src/engine/log.ts`, `src/client/feedback.ts`
  - Build: `combatModel`, `dieSides`, `exchangesPerRound`; contested planets with landed forces, rotating 1 vs 1 order, neutral planets, `SIEGE_CONTINUES` / `PLANET_NEUTRALIZED` events with `visibleTo`. Classic settings keep the old code path.
  - Tests: `src/engine/siege.test.ts`, `src/engine/index.test.ts` (Classic).

- [x] **T82. Retreat order**
  - Files: `src/types.ts`, `src/config.ts`, `src/engine/orders.ts`, `src/engine/index.ts`, `src/client/orders.ts`, `src/client/components/PlanetActionPanel.tsx`, `src/client/App.tsx`, `src/bot/greedy-bot.ts`
  - Build: `RETREAT` with retreat fire (`retreatHitChance`), optional action cost (`retreatCostsAction`), ↩ Retreat in the planet panel, bot retreats and reinforcements of contested planets.
  - Tests: `src/engine/siege.test.ts`, `src/engine/orders.test.ts`, `src/bot/greedy-bot.test.ts`.

- [x] **T83. Lobby settings, presets and New rules by default**
  - Files: `src/config.ts`, `src/client/presets.ts`, `src/client/components/AdminPanel.tsx`, `src/client/style.css`
  - Build: NEW-tagged settings, preset dropdown (New rules, Classic, own presets in localStorage with save, overwrite, delete, JSON export / import), `DEFAULT_CONFIG` = New rules.
  - Tests: `src/config.test.ts`, `src/client/presets.test.ts`, `src/client/components/AdminPanel.test.ts`.

- [x] **T84. Contested planets on the map, in the log and in the DEV history**
  - Files: `src/client/feedback.ts`, `src/client/components/MapFeedback.tsx`, `src/client/App.tsx`, `src/client/log.ts`, `src/client/devHistory.ts`, `src/server/http.ts`
  - Build: siege ring with landed units per colour, log icons, DEV god view and revealed state include sieges, move list shows neutralizations and retreats.
  - Tests: `src/client/feedback.test.ts`, `src/client/devHistory.test.ts`.

- [x] **T85. How to Play, simulator and docs for the New rules**
  - Files: `src/client/howToPlay.ts`, `src/sim/run-game.ts`, `scripts/simulate.ts`, `docs/prototype/SPEC.md`
  - Build: rule lines that follow the room's config, `--rules classic|new` and the round-limit share in the simulator, SPEC §3.8, §5 and §8.3.
  - Tests: `src/client/howToPlay.test.ts`, `src/sim/run-game.test.ts`.

- [x] **T86. Retreats before departures**
  - Files: `src/engine/index.ts`, `docs/decisions/domain/DDR-003-combat-and-economy-options.md`, `docs/prototype/SPEC.md`
  - Build: retreats resolve first in the round; the retreat fire uses all defenders at round start, also units sent away that round.
  - Tests: `src/engine/siege.test.ts`.

- [x] **T87. Production timing setting**
  - Files: `src/config.ts`, `src/engine/index.ts`, `src/client/components/AdminPanel.tsx`, `src/client/howToPlay.ts`
  - Build: `productionTiming` `afterBattles` / `beforeBattles` (New rules: `beforeBattles`), production before arrivals goes to the round-start owner, How to Play orders the resolution lines by it.
  - Tests: `src/engine/economy.test.ts`, `src/client/howToPlay.test.ts`, `src/config.test.ts`.

- [x] **T88. Auto Generate from unused actions**
  - Files: `src/engine/autoGenerate.ts`, `src/engine/index.ts`, `src/types.ts`, `src/map/index.ts`, `src/engine/view.ts`, `src/client/orders.ts`, `src/client/components/StatusBar.tsx`, `src/client/components/AdminPanel.tsx`, `src/client/feedback.ts`
  - Build: `autoGenerate` `off` / `random` / `farthestFromHome` (New rules: `farthestFromHome`), `Player.homePlanetId`, `data.auto` events, header hint, replay label.
  - Tests: `src/engine/autoGenerate.test.ts`, `src/client/orders.test.ts`, `src/client/feedback.test.ts`.

- [x] **T89. Retreat on the map**
  - Files: `src/client/App.tsx`, `src/client/orders.ts`, `src/client/feedback.ts`, `src/client/components/MapFeedback.tsx`, `src/client/style.css`, `docs/prototype/SPEC.md`
  - Build: drag or click from a besieged planet to a neighbour queues the retreat; a queued retreat is a dashed amber ↩ arrow with the landed units and a × (no −/+), also in the DEV history.
  - Tests: `src/client/orders.test.ts`, `src/client/feedback.test.ts`.

- [x] **T90. Siege blocking setting**
  - Files: `src/config.ts`, `src/engine/orders.ts`, `src/engine/autoGenerate.ts`, `src/engine/index.ts`, `src/engine/view.ts`, `src/client/orders.ts`, `src/client/howToPlay.ts`, `src/client/components/AdminPanel.tsx`, `src/bot/greedy-bot.ts`, DDR-003 §4, SPEC §3.8 and §5
  - Build: `siegeBlocksPlanet` (both presets `true`): off, a besieged planet's owner keeps production, `GENERATE` (also auto) and `SCAN`; client hints and How to Play follow it.
  - Tests: `src/engine/economy.test.ts`, `src/client/orders.test.ts`, `src/client/howToPlay.test.ts`, `src/config.test.ts`.

- [x] **T91. Crossing fleets setting**
  - Files: `src/engine/space.ts`, `src/engine/index.ts`, `src/config.ts`, `src/client/components/AdminPanel.tsx`, `src/client/howToPlay.ts`, `src/client/log.ts`, `src/client/devHistory.ts`, `src/client/feedback.ts`, `src/client/components/MapFeedback.tsx`, DDR-003 §10, SPEC §3.8, §5 and §8.3
  - Build: `crossingFleets` `pass` / `skirmish` (New rules: `skirmish`): enemy fleets on one route in opposite directions fight in space before the planet battles (room's combat model, no defender, `exchangesPerRound` exchanges), survivors fly on; `SPACE_SKIRMISH` event for both players, replay clash in the middle of the route, retreat ships and labels in the replay.
  - Tests: `src/engine/space.test.ts`, `src/client/feedback.test.ts`, `src/client/howToPlay.test.ts`.

- [x] **T92. DEV history plays the round replay**
  - Files: `src/client/App.tsx`, `src/client/components/HistoryPanel.tsx`, `docs/prototype/SPEC.md`
  - Build: selecting or stepping to a past round in the DEV history plays its replay animation from the round record (all players' events); back to live stops it; ↻ Play round replays it.
  - Tests: none new (UI wiring; the replay model is covered in `src/client/feedback.test.ts`).

## Phase 18: Map Interface Feedback

Done on branch `feat/ui-feedback`, after the 2026-12 playtest feedback. Summary in [SPEC §3.9](./SPEC.md#39-map-interface-playtest-feedback).

- [x] **T93. Player options with the map icon size**
  - Files: `src/client/playerOptions.ts`, `src/client/components/PlayerOptionsDialog.tsx`, `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: ⚙ dialog in the header, saved in `localStorage` only; "Map icon size" 50–200 % multiplies the popup, badge, arrow and replay label scales.
  - Tests: `src/client/playerOptions.test.ts`.

- [x] **T94. ✓ closes the planet popup**
  - Files: `src/client/render.ts`, `src/client/components/ActionBubble.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: green ✓ centred on the far side of the Generate / Scan bubbles closes the popup (empty map, the same planet and Esc already did); the bubbles take optional visible bounds and move inwards as a pair instead of being clamped onto each other.
  - Tests: `src/client/render.test.ts`.

- [x] **T95. Compact planned-move arrows**
  - Files: `src/client/feedback.ts`, `src/client/components/MapFeedback.tsx`, `src/client/App.tsx`, `src/client/howToPlay.ts`, `src/client/style.css`
  - Build: arrows are a thin line with the units in a disc; tapping the disc expands it (− / + / ×, ✓ folds); empty map, a planet click and Esc fold it; E expands all (saved as `space_game_expand_all_arrows`, default off); history arrows are compact and read-only.
  - Tests: `src/client/feedback.test.ts`.

- [x] **T96. History start and end boards**
  - Files: `src/client/devHistory.ts`, `src/client/components/HistoryPanel.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.7
  - Build: selecting a round shows its start board with all orders for 1.5 s, then plays the replay with the order markers hidden, then shows the end board; Start / End switch; Play round restarts the sequence; no live replay over a past board. No new server data.
  - Tests: `src/client/devHistory.test.ts`.

- [x] **T97. The map fills its whole area**
  - Files: `src/client/mapFrame.ts`, `src/client/render.ts`, `src/client/pixiLifecycle.ts`, `src/client/components/PixiMap.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: map area = container minus padding (rectangle); SVG viewBox and Pixi offset keep the 800-unit board centred on the shorter side; pan, wheel and pinch use the frame; the camera is clamped to the board plus 40 % of the visible size; the planet popup is placed inside the visible part of the map.
  - Tests: `src/client/mapFrame.test.ts`, `src/client/pixiLifecycle.test.ts`.

- [x] **T98. Map elements follow the zoom**
  - Files: `src/client/render.ts`, `src/client/feedback.ts`, `src/client/components/MapFeedback.tsx`, `src/client/App.tsx`
  - Build: `zoomFollowScale` clamps the on-screen size instead of counter-scaling: labels 7–17 px, bubbles 30 (touch 44)–64 px; `touchMinScale` keeps arrow controls at a 44 px touch target and may go below 1; the icon size option multiplies on top. `bubbleScale` and `touchControlScale` removed.
  - Tests: `src/client/render.test.ts`, `src/client/feedback.test.ts`.

- [x] **T99. Everyone sees who uses the DEV view**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/client/devViewers.ts`, `src/client/components/StatusBar.tsx`, `src/client/components/Lobby.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.7
  - Build: `GameSession.markDevView` on every revealAll state and history request, `getDevViewers` (15 s window); `publicSeats` adds `devViewing` (tokens still stripped); header pill 👁 DEV with the names and a lobby seat badge for every player.
  - Tests: `src/server/session.test.ts`, `src/server/http.test.ts`, `src/client/devViewers.test.ts`.

- [x] **T100. Round readiness fixes**
  - Files: `src/server/session.ts`, SPEC §6
  - Build: `startGame` clears the lobby ready flags, so round 1 no longer resolves when only the host ends the turn; `checkAllReady` ignores eliminated players (only present, alive humans count).
  - Tests: `src/server/session.test.ts`.

- [x] **T101. Game sounds**
  - Files: `src/client/sound/variants.ts`, `src/client/sound/plan.ts`, `src/client/sound/engine.ts`, `src/client/playerOptions.ts`, `src/client/components/PlayerOptionsDialog.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.10
  - Build: Web Audio synthesis ported from the sound sampler, A and B variant per kind with a per-variant reverb send; `buildRoundSoundPlan` makes one cue per kind per round (battle scaled and capped, result by priority, bell or victory / defeat); played from the round replay, explicit DEV history playback only; interface click on order changes and end turn; Sound section in the ⚙ options (mute, master / game / interface volume).
  - Follow-up: replaced by the gentle set from the sampler (quiet sine / triangle voices), a 4500 Hz lowpass on the output, master volume default 70 %, battle sound capped at 6 + 5 shots and explosion size 1.2. Then a make-up gain `FX_GAIN` 3.5 on the effects and interface chain (before the compressor), since the quiet set was inaudible.
  - Tests: `src/client/sound/plan.test.ts`, `src/client/playerOptions.test.ts`.

- [x] **T102. Background music**
  - Files: `src/client/sound/music.ts`, `src/client/sound/engine.ts`, `src/client/playerOptions.ts`, `src/client/components/PlayerOptionsDialog.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.10
  - Build: `MUSIC` pieces A "Deep space drift" and B "Star chart" and `pad()` ported from the sampler; `MusicScheduler` (look-ahead, 120 ms timer, 0.6 s ahead, one timer at most); the engine gives the music its own output (gain × 2.5 into the compressor), a reverb send of 0.6 with the generated impulse response and a 0.25 s fade-out on stop; options `music` (off / A / B, default off) and `musicVolume` (50); mute or Off stops it; only in a game or its lobby, after the first gesture.
  - Tests: `src/client/sound/music.test.ts` (fake clock), `src/client/playerOptions.test.ts`, `src/client/sound/plan.test.ts`.

## Phase 19: Command Deck and Game Modes (DDR-004, DDR-005)

Done on branch `feat/command-deck` (overnight worker, 2026-12-15). Rules: [DDR-004](../decisions/domain/DDR-004-command-deck-cards.md), [DDR-005](../decisions/domain/DDR-005-game-modes.md), summary in [SPEC §3.8.1](./SPEC.md#381-command-deck-and-game-modes).

- [x] **T103. Command Deck and game modes in the engine**
  - Files: `src/config.ts`, `src/types.ts`, `src/engine/cards.ts`, `src/engine/keywords.ts`, `src/engine/orders.ts`, `src/engine/index.ts`, `src/engine/production.ts`, `src/engine/view.ts`, `src/engine/log.ts`, `src/map/index.ts`
  - Build: card table and count tables (`startingDeck`, `marketDeck` as lobby settings, validated); keyword handler registry with timing hooks; `PLAY_CARD` / `BUY_CARD` without action cost, `GENERATE` rejected and `autoGenerate` ignored in the card mode; refill up to the hand size; each player's market deck used up; Hill planet, public points, Hill victory and ranking; fixed action budget; mode presets.
  - Tests: `src/engine/cards.test.ts`, `src/engine/commandDeck.test.ts`, `src/engine/modes.test.ts`.

- [x] **T104. Cards only to their owner**
  - Files: `src/server/http.ts`, `src/client/devHistory.ts`
  - Build: the normal state carries only the viewer's cards; `revealAll` and the DEV history add `allCards`; card orders and deck settings go through the server validation.
  - Tests: `src/server/http.test.ts`, `src/engine/commandDeck.test.ts` (opponent's view and log).

- [x] **T105. Bots and simulator for the modes**
  - Files: `src/bot/greedy-bot.ts`, `scripts/simulate.ts`, SPEC §8.4
  - Build: bots play and buy cards per DDR-004 §8, go for the Hill, use the fixed budget; `--rules deck|hill|limited|deckhill`.
  - Tests: `src/bot/modes.test.ts`.

- [x] **T106. Card and mode interface**
  - Files: `src/client/cards.ts`, `src/client/components/CardPanel.tsx`, `src/client/components/CardMarkers.tsx`, `src/client/components/DeckEditor.tsx`, `src/client/components/AdminPanel.tsx`, `src/client/components/StatusBar.tsx`, `src/client/orders.ts`, `src/client/render.ts`, `src/client/presets.ts`, `src/client/App.tsx`, `src/client/style.css`
  - Build: hand bar and market, card targeting on the map, pending orders and markers, Credits and Hill points in the header, crown on the Hill; NEW-tagged mode settings, Deck setup with JSON import, mode presets, decks saved with presets.
  - Tests: `src/client/cards.test.ts`, `src/client/presets.test.ts`, `src/client/components/AdminPanel.test.ts`.

- [x] **T107. Named sub-sectors (DDR-006 draft)**
  - Files: `src/types.ts`, `src/map/index.ts`, `src/engine/index.ts`, `src/engine/view.ts`, `src/client/components/SubSectorLabels.tsx`, `src/client/App.tsx`, SPEC §4
  - Build: each sector split into 3–5-planet wedges with the same index grouping in every sector, names from a fixed list, the Hill as "Core"; `subSectors` in the state and every view; faint names on the map. No bonus yet.
  - Tests: `src/map/subSectors.test.ts`, `src/client/components/SubSectorLabels.test.ts`.

- [x] **T108. Sector bonuses (DDR-006 §7–§11)**
  - Files: `src/config.ts`, `src/types.ts`, `src/engine/sectorBonus.ts`, `src/engine/index.ts`, `src/engine/view.ts`, `src/engine/log.ts`, `src/map/index.ts`, `src/bot/greedy-bot.ts`, `src/client/components/AdminPanel.tsx`, `src/client/components/SubSectorLabels.tsx`, `src/client/presets.ts`, `src/client/howToPlay.ts`, `src/client/App.tsx`, SPEC §3.8.1, §4, §5
  - Build: NEW lobby settings `sectorBonus`, `sectorBonusPool`, `sectorBonusRotation`, `sectorBonusEveryRounds` and the preset "Sectors"; five bonuses as handlers with production, preBattle and grant hooks; seeded even start assignment and reshuffles; holders decided at round end, bonus in the next round; public view (surprise never sends the next assignment); public gained/lost log events; bonus and holder on the map; bots go for sub-sectors with a bonus.
  - Tests: `src/engine/sectorBonus.test.ts`, `src/client/components/SubSectorLabels.test.ts`, `src/client/howToPlay.test.ts`, `src/client/presets.test.ts`.

- [x] **T109. Card gallery**
  - Files: `src/engine/view.ts`, `src/engine/keywords.ts`, `src/client/cardGallery.ts`, `src/client/components/CardGallery.tsx`, `src/client/components/Lobby.tsx`, `src/client/components/StatusBar.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.8.1
  - Build: 🂠 Cards button in the lobby (Command Deck on) and in the game header (card mode); modal gallery with card tiles and tabs; `CardsView` gains `drawSorted`, `discardSorted`, `marketSorted` (own cards only, sorted by name); keyword `how` texts.
  - Tests: `src/client/cardGallery.test.ts`, `src/engine/commandDeck.test.ts` (opponents never get them, order hidden).

- [x] **T110. Card drag and drop, undo of card plays and buys**
  - Files: `src/client/cardDrag.ts`, `src/client/components/CardPanel.tsx`, `src/client/components/CardMarkers.tsx`, `src/client/App.tsx`, `src/client/style.css`, `src/client/howToPlay.ts`, SPEC §3.8.1
  - Build: pointer-event drag from the hand bar to a planet with a ghost card, target rings and dimming, snap-back; second targets by click; queued chips with × in the hand bar; map markers dragged back onto the hand bar undo the latest play there; buys cancel the same way; no undo while Ready.
  - Tests: `src/client/cardDrag.test.ts`, `src/client/howToPlay.test.ts`.

- [x] **T111. Card zoom, card art, voluntary discard**
  - Files: `src/client/cardArt.ts`, `src/client/cardZoom.ts`, `src/client/components/CardZoom.tsx`, `src/client/components/CardPanel.tsx`, `src/client/components/CardGallery.tsx`, `src/client/App.tsx`, `src/client/cards.ts`, `src/client/cardDrag.ts`, `src/client/render.ts`, `src/client/orders.ts`, `src/client/style.css`, `src/types.ts`, `src/engine/orders.ts`, `src/engine/index.ts`, DDR-004 §3, SPEC §3.8.1
  - Build: hover zoom (300 ms, mouse) and "i" zoom (touch) placed inside the viewport; inline SVG art per card with colour fallbacks; `DISCARD_CARD` validated against the hand left, resolved before the refill, own log only; discard drop zone and Discard in the zoom; undo like plays.
  - Tests: `src/client/cardZoom.test.ts`, `src/client/cardArt.test.ts`, `src/client/cardDrag.test.ts`, `src/engine/commandDeck.test.ts`.

- [x] **T112. Card back, piles and card animations**
  - Files: `src/client/cardArt.ts`, `src/client/cardMotion.ts`, `src/client/components/CardPanel.tsx`, `src/client/App.tsx`, `src/client/style.css`, `src/client/playerOptions.ts`, `src/client/components/PlayerOptionsDialog.tsx`, `src/client/sound/variants.ts`, `src/client/sound/engine.ts`, SPEC §3.8.1
  - Build: card back SVG; draw and discard piles with counts in the hand bar; refill, reshuffle, play (flight and burst), buy and hover animations, skipped under reduced motion; card sounds; "Card zoom delay" player option.
  - Tests: `src/client/cardMotion.test.ts`, `src/client/playerOptions.test.ts`, `src/client/sound/plan.test.ts`.

- [x] **T113. Lobby settings as a full-screen sectioned view**
  - Files: `src/client/components/AdminPanel.tsx`, `src/client/components/Lobby.tsx`, `src/client/settingsSummary.ts`, `src/client/style.css`, SPEC §3.8.1
  - Build: settings grouped into Presets, Game, Combat, Economy & production, Command Deck, Modes, Dev / advanced; full-screen view with a left nav on wide screens and folding sections on phones; summary and open button in the lobby card; same field ids, NEW tags and read-only view for non-hosts.
  - Tests: `src/client/settingsSummary.test.ts`, `src/client/components/AdminPanel.test.ts`.

- [x] **T114. Lobby settings spread over the lobby page instead of a full-screen view**
  - Files: `src/client/components/AdminPanel.tsx`, `src/client/components/Lobby.tsx`, `src/client/style.css`, SPEC §3.8.1
  - Build: owner feedback on T113: the settings sit in the lobby page as section cards with a jump bar; three columns (seats | settings | map preview) on wide screens, map preview stays visible; sticky Apply bar; wider fields. Checked in a headless browser at 1700, 1200 and 420 px.
  - Tests: existing suite (layout only).

- [x] **T115. Planet panel without Generate in card mode**
  - Files: `src/client/components/PlanetActionPanel.tsx`
  - Build: browser-test finding: the ⚡ Generate button showed in the Command Deck mode, where the server rejects GENERATE; hidden there.
  - Tests: `src/client/components/PlanetActionPanel.test.ts`.

- [x] **T116. Equip cards**
  - Files: `src/types.ts`, `src/config.ts`, `src/engine/cards.ts`, `src/engine/equip.ts`, `src/engine/keywords.ts`, `src/engine/combat.ts`, `src/engine/siege.ts`, `src/engine/production.ts`, `src/engine/orders.ts`, `src/engine/index.ts`, `src/engine/view.ts`, `src/server/http.ts`, `src/bot/greedy-bot.ts`, `src/client/cards.ts`, `src/client/cardArt.ts`, `src/client/cardGallery.ts`, `src/client/devHistory.ts`, `src/client/components/*`, `src/client/App.tsx`, `src/client/style.css`, DDR-007, SPEC §3.8.1
  - Build: `equip` keyword and `EQUIP_EFFECTS` registry (Long-range Scanner, Auto Factory, Laser Tower); `GameState.equipment`; battle hooks (hits on the defender go to the lives first, defender's edge) in Risk, Duel and sieges; scan radius and production hooks; leaves to the discard pile on 0 lives, owner change or after its rounds; fog-filtered `PlanetView.equipment`, own `CardsView.equipped`, DEV views; map badge, planet panel line, gallery Equipped tab, queued marker; bots equip their most threatened border planet; art for the three cards; market counts 0, Command Deck preset 1 each.
  - Tests: `src/engine/equip.test.ts`, `src/client/cards.test.ts`, `src/client/cardGallery.test.ts`, `src/bot/modes.test.ts`, `src/engine/cards.test.ts`, `src/client/presets.test.ts`.

- [x] **T117. Colour combos**
  - Files: `src/engine/cards.ts`, `src/engine/combos.ts`, `src/engine/orders.ts`, `src/engine/index.ts`, `src/bot/greedy-bot.ts`, `src/client/cards.ts`, `src/client/cardGallery.ts`, `src/client/components/CardPanel.tsx`, `src/client/components/CardGallery.tsx`, `src/client/howToPlay.ts`, `src/client/style.css`, DDR-007 §4, SPEC §3.8.1
  - Build: optional `combo` per card with colour defaults; 2+ plays of a colour apply each card's combo through the keyword hooks (booked at validation, applied after the plays); `CARD_COMBO` event for the owner; combo line on cards, hand bar hint and ✚ marks; client credits and bots count combo Credits.
  - Tests: `src/engine/combos.test.ts`, `src/client/cards.test.ts`, `src/client/howToPlay.test.ts`, `src/bot/modes.test.ts`.

- [x] **T118. Advanced (experimental) lobby settings**
  - Files: `src/config.ts`, `src/engine/combat.ts`, `src/engine/siege.ts`, `src/engine/space.ts`, `src/engine/cards.ts`, `src/engine/index.ts`, `src/engine/view.ts`, `src/map/index.ts`, `src/client/components/AdminPanel.tsx`, `src/client/settingsSummary.ts`, `src/client/howToPlay.ts`, `src/client/style.css`, DDR-008, DDR-003, SPEC §3.8.1, §5
  - Build: `duelMaxRatio` (round-robin spread, 2 = original), `duelTieRule`, `riskAttackerDice`, `riskDefenderDice`, `riskDieSides` (d6 keeps the rng stream), `riskTieRule`, `handSizeSteps`, `marketOffers`, all defaulting to the current rules and validated; Laser Tower edge overrides the tie rules; folded "Advanced (experimental)" section with NEW tags, tooltips and a reset button; summary flag; presets save them.
  - Tests: `src/engine/experimental.test.ts` (seeded bot games identical with and without the fields, exact small cases, validation), `src/client/components/AdminPanel.test.ts` (form, presets round-trip), `src/client/settingsSummary.test.ts`, `src/client/howToPlay.test.ts`.

- [x] **T119. Presence, host handover and seat memory**
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/client/seatMemory.ts`, `src/client/App.tsx`, `src/client/components/Lobby.tsx`, SPEC §6
  - Build: per-seat last-seen time from authenticated requests; `onlineSeatIds` in the lobby response and an Offline badge; the host role moves to the online human with the lowest seat number after 30 s without the host; seats remembered per game in localStorage with a Welcome back / Continue as banner; a rejected token logs the tab out. ID T119 (not T93) so it does not collide with the open feature branches, which use T93–T118. Checked in a headless browser: host tab closed, handover after ~30 s, reopened tab continues as the old seat.
  - Tests: `src/server/session.test.ts` (presence and host handover), `src/server/http.test.ts` (handover over HTTP), `src/client/seatMemory.test.ts`.

- [x] **T120. Battle odds page linked from the lobby**
  - Files: `src/client/public/odds.html`, `src/client/oddsLink.ts`, `src/client/components/AdminPanel.tsx`, `src/client/style.css`, SPEC §3.8.1
  - Build: the battle odds lab (exact win chances by dynamic programming, no simulation) as a static page served at `/odds.html`, without external fonts; it reads the combat settings from the query string. The lobby's Combat section has a "🎲 Battle odds table" link under Die Sides that opens it in a new tab with the form's current values (also unsaved ones), Risk using Risk Die Sides.
  - Tests: `src/client/oddsLink.test.ts`.

- [x] **T121. Battle odds over several rounds**
  - Files: `src/client/public/odds.html`, SPEC §3.8.1
  - Build: "Table: taken within" 1 / 2 / 3 / 5 rounds / eventually (exchanges per round × rounds, no reinforcements); a round-by-round list for the selected battle with stacked bars (taken by then, still contested, held) and the gain per round.
  - Tests: checked in a headless browser ("eventually" equals the battle to the end).

- [x] **T122. Ready button on top and ready list on the map**
  - Files: `src/client/readiness.ts`, `src/client/components/ReadyBar.tsx`, `src/client/components/ReadyRosterPanel.tsx`, `src/client/components/PendingOrders.tsx`, `src/client/components/SheetDock.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.9
  - Build: sticky Ready bar at the top of the sidebar, purple while planning and green when ready (dock too); a ready list in the top right of the map from the public seat list.
  - Tests: `src/client/readiness.test.ts`.

- [x] **T123. Spectator view after defeat**
  - Files: `src/config.ts`, `src/server/http.ts`, `src/client/App.tsx`, `src/client/components/ReadyBar.tsx`, `src/client/components/SheetDock.tsx`, `src/client/components/StatusBar.tsx`, `src/client/components/BattleLog.tsx`, `src/client/components/AdminPanel.tsx`, SPEC §3.7.1
  - Build: `spectatorView` lobby setting (`full` default / `off`); `?spectate=true` on the state request gives an eliminated player the board and battle log of the DEV view, without cards and without DEV_MODE; switch in place of the Ready button, 👁 SPECTATING in the header.
  - Tests: `src/server/http.test.ts` (spectatorAllowed, living players stay fogged).

- [x] **T124. Scans survive a siege that starts the same round**
  - Files: `src/engine/index.ts`, DDR-003 §4, SPEC §3.4
  - Build: a SCAN is void only when its planet was lost this round or was already contested at the round start (owner decision Q94); before, a siege from this round's battles voided it too, which players saw as "scan shows nothing when I get attacked".
  - Tests: `src/engine/economy.test.ts` (new siege, scan performed and intel on the attacker's planet).

- [x] **T125. Battle log in a left drawer**
  - Files: `src/client/sideDrawer.ts`, `src/client/components/SideDrawer.tsx`, `src/client/components/SheetDock.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.9
  - Build: the battle log moves out of the sidebar into a drawer over the left edge of the map, opened by a bookmark tab (📜 › / ‹) or the L key; new-entry badge moves from the sheet dock to the tab; open state kept in localStorage. Tabs are a list, so later panels add a tab.
  - Tests: `src/client/sideDrawer.test.ts`.

- [x] **T126. Sieges off by default, Blockade card, plain and ★ card versions**
  - Files: `src/config.ts`, `src/engine/cards.ts`, `src/engine/keywords.ts`, `src/engine/index.ts`, `src/bot/greedy-bot.ts`, `src/client/cardArt.ts`, DDR-009, DDR-003 §1, SPEC §3.8, §3.8.1
  - Build: New rules `exchangesPerRound` 0; every non-equip card gets a ★ version (combo, +1 cost) and the plain one loses its combo; default decks split half/half; Blockade keyword (failed attack of 3+ units → no production next round) with art and bot use.
  - Tests: `src/engine/blockade.test.ts`, updated combo, card, gallery, preset and bot tests.

- [x] **T127. Ready in the top bar, tidy top bar, card bar under the map with a scrap pile**
  - Files: `src/client/components/HeaderReady.tsx`, `src/client/components/StatusBar.tsx`, `src/client/components/CardPanel.tsx`, `src/client/cardBar.ts`, `src/client/readiness.ts`, `src/client/App.tsx`, `src/client/style.css`, `src/engine/keywords.ts` (scrapped cards), `src/engine/view.ts`, SPEC §3.8.1, §3.9
  - Build: padlock Ready button next to the round (grey → green with a lock animation, click again to undo), uniform pills, budget as `1/5`; hand bar under the map (draw, hand, discard, scrap) in compact or tall size; scrapped cards tracked per player and shown on the scrap pile with a burn animation.
  - Tests: `src/client/readiness.test.ts`, `src/client/cardBar.test.ts`, `src/engine/commandDeck.test.ts` (scrap pile).

- [x] **T128. Deep Space mode: engine, lobby settings, bots**
  - Files: `src/engine/deepSpace.ts`, `src/engine/index.ts`, `src/engine/orders.ts`, `src/engine/view.ts`, `src/engine/keywords.ts` (Decoder), `src/engine/cards.ts`, `src/map/index.ts`, `src/config.ts`, `src/types.ts`, `src/server/http.ts`, `src/server/session.ts`, `src/bot/greedy-bot.ts`, `src/client/components/AdminPanel.tsx`, `src/client/settingsSummary.ts`, DDR-010
  - Build: hidden planets found by Survey / Scan / fleet vision; flights by distance to known planets or points, stranded fleets and `FLY`; supplies and attrition off the lanes; owners hidden unless seen (Decoder card, `scanShowsOwner`); DEV and spectator views reveal the map; Deep Space preset and lobby section; bots survey, scan and attack known planets in reach.
  - Tests: `src/engine/deepSpace.test.ts`, bot validation over 20 rounds for the new preset.

- [x] **T129. Deep Space on the map**
  - Files: `src/client/deepSpace.ts`, `src/client/components/DeepSpaceLayer.tsx`, `src/client/orders.ts`, `src/client/render.ts`, `src/client/App.tsx`, `src/client/howToPlay.ts`, `src/client/style.css`, SPEC §3.8.1
  - Build: fixed map scale, Survey bubble, sends to any known planet or (click into empty space) to a point, range rings, own fleets with supplies, stranded fleets clickable for a Fly order, "?" for unknown owners, How to play section.
  - Tests: `src/client/deepSpace.test.ts`.

- [x] **T130. Playtest feedback: spotted fleets, Survey sound, card bar sizes, final marker values**
  - Files: `src/engine/index.ts`, `src/engine/view.ts`, `src/types.ts`, `src/client/deepSpace.ts`, `src/client/components/DeepSpaceLayer.tsx`, `src/client/sound/variants.ts`, `src/client/sound/plan.ts`, `src/client/components/CardPanel.tsx`, `src/client/components/CardMarkers.tsx`, `src/client/cards.ts`, `src/client/style.css`, SPEC §3.8.1
  - Build: enemy fleets in open space seen by Scan / Survey / fleet vision (`spottedFleets`); Survey plays scan variant B; hand cards one height, Larger shows the full cards; piles pinned to the bar's edges with the hand scrolling between; Produce / Assault markers show the final values with combos.
  - Tests: `src/engine/deepSpace.test.ts`, `src/client/deepSpace.test.ts`, `src/client/sound/plan.test.ts`, `src/client/cards.test.ts`.

- [x] **T131. Deep Space playtest round 2: ships, drag flights, hit radius, vision, card bar layout**
  - Files: `src/engine/deepSpace.ts`, `src/engine/index.ts`, `src/client/deepSpace.ts`, `src/client/components/DeepSpaceLayer.tsx`, `src/client/orders.ts`, `src/client/App.tsx`, `src/client/feedback.ts`, `src/client/components/MapFeedback.tsx`, `src/client/components/CardPanel.tsx`, `src/client/style.css`, DDR-010 §2–§4, SPEC §3.8.1
  - Build: hit radius 1.1 × the drawn own planet; fleet vision along the flown path with units and owners; fleets drawn as three ships with a unit badge, clickable; flights into space by drag with an orange line and live rounds, movable point targets; empty-space click only closes popups; Survey waves in the replay; card bar piles left, played cards right.
  - Tests: `src/engine/deepSpace.test.ts`, `src/client/deepSpace.test.ts`, `src/client/feedback.test.ts`.

- [x] **T132. Deep Space: Assault cards on fleets (owner Q21)**
  - Files: `src/types.ts`, `src/engine/keywords.ts`, `src/engine/orders.ts`, `src/engine/index.ts`, `src/bot/greedy-bot.ts`, `src/client/cards.ts`, `src/client/cardDrag.ts`, `src/client/orders.ts`, `src/client/deepSpace.ts`, `src/client/feedback.ts`, `src/client/render.ts`, `src/client/components/DeepSpaceLayer.tsx`, `src/client/components/MapFeedback.tsx`, `src/client/components/CardPanel.tsx`, `src/client/components/PendingOrders.tsx`, `src/client/App.tsx`, `src/client/style.css`, DDR-010 §6–§7, DDR-004 §4, SPEC §3.8.1
  - Build: sends carry a `tag`; in Deep Space the assault keyword targets `send:<tag>` or `fleet:<id>` (validated in its handler, new `fleetCarry` / `fleetLands` hooks), fleets carry `assault` to their battle, wasted on own or empty planets, lost with the fleet; bots tag their sends and put Assault on the biggest attack; the client drops or clicks Assault on fleets and flight arrows, shows "⚔−N" on badges and arrows, names the fleet in card chips and the order list, and moves or returns the plays when a send is removed.
  - Tests: `src/engine/deepSpace.test.ts`, `src/bot/modes.test.ts`, `src/client/deepSpace.test.ts`.

- [x] **T133. Hit radius as a lobby setting, hit and vision ranges on the map**
  - Files: `src/config.ts`, `src/engine/deepSpace.ts`, `src/map/index.ts`, `src/client/components/AdminPanel.tsx`, `src/client/deepSpace.ts`, `src/client/components/RangeOverlayLayer.tsx`, `src/client/playerOptions.ts`, `src/client/components/PlayerOptionsDialog.tsx`, `src/client/App.tsx`, `src/client/style.css`, DDR-010 §1–§2, SPEC §3.8.1
  - Build: `hitRadiusFactor` (0.5–3, default 1.1) sets the hit radius at game start; ⚙ "Show hit and vision ranges" (DEV view: always) draws hit circles and next round's vision bands. (T132 is reserved for Assault on fleets.)
  - Tests: `src/engine/hitRadius.test.ts`, `src/client/rangeOverlay.test.ts`.

- [x] **T134. Range hints lobby toggle**
  - Files: `src/config.ts`, `src/engine/view.ts`, `src/client/components/AdminPanel.tsx`, `src/client/App.tsx`, DDR-010 §1, SPEC §3.8.1
  - Build: `rangeHints` (default on, display only): hit circles while dragging a flight or point target, vision band of a clicked fleet.
  - Tests: covered by `src/client/rangeOverlay.test.ts` (overlay data) and the AdminPanel mapping test.

- [x] **T135. Deep Space replay does not reveal where a multi-round attack came from**
  - Files: `src/engine/index.ts`, `src/client/feedback.ts`, `src/client/deepSpace.ts`, `src/client/App.tsx`, DDR-010 §4.7, SPEC §3.8.1
  - Build: departures carry `reach` (planet or "@x,y" reached this round), Fly departures `fromPoint`; battle and conquest `origins` use the start of the last leg for 2+ round flights; the replay resolves "@x,y" points on the map.
  - Tests: `src/engine/replayOrigins.test.ts`, `src/client/feedback.test.ts`.

- [x] **T136. Deep Space: all ranges in distance units**
  - Files: `src/config.ts`, `src/engine/deepSpace.ts`, `src/map/index.ts`, `src/client/components/AdminPanel.tsx`, DDR-010 §1–§2, SPEC §3.8.1
  - Build: `hitRadiusFactor` (× planet size) becomes `hitRadius` in distance units (0.05–1, default 0.15 ≈ the old 1.1 × planet); the lobby labels Fleet Vision, Hit Radius, Survey and Scan Range "(units)".
  - Tests: `src/engine/hitRadius.test.ts`, `src/engine/deepSpace.test.ts`.

- [x] **T137. Deep Space ruler**
  - Files: `src/client/components/RangeOverlayLayer.tsx`, `src/client/App.tsx`, `src/client/style.css`
  - Build: a screen-fixed ruler at the map's bottom left shows 1 distance unit (= 1 round) at the current zoom, ticks every 0.1.
  - Tests: visual check.

- [x] **T138. A fresh seed for cards, dice and bots per started game**
  - Files: `src/config.ts`, `src/server/session.ts`, `src/map/index.ts`, `src/engine/index.ts`, `src/engine/sectorBonus.ts`, SPEC §4
  - Build: the session draws `playSeed` at each start (hrtime ns XOR random), keeps it private and passes it to the engine; the map still comes from `seed`.
  - Tests: `src/server/playSeed.test.ts`.

- [x] **T139. Deep Space DEV view is god mode again**
  - Files: `src/engine/view.ts`, `src/server/http.ts`, `src/client/deepSpace.ts`, `src/client/components/DeepSpaceLayer.tsx`, `src/client/style.css`, DDR-010 §3.5, SPEC §3.8.1
  - Build: `revealView` (DEV and spectator views) clears `ownerUnknown` and lists every other player's fleet in `spottedFleets` with owner, units and `target`; the map draws a faint dashed line in the owner's colour to the target. Normal views unchanged.
  - Tests: `src/engine/deepSpace.test.ts` (god view, no leak in a normal view), `src/client/deepSpace.test.ts`.

- [x] **T140. Stranded fleets keep a player alive**
  - Files: `src/engine/index.ts`, DDR-010 §4.4, SPEC §3.5 (elimination)
  - Build: elimination and the round-limit ranking count every fleet still in space after this round's supplies (flying and stranded); a last fleet lost to attrition still eliminates.
  - Tests: `src/engine/deepSpace.test.ts`.

- [x] **T141. One replay flight for a point order that lands on a planet**
  - Files: `src/engine/index.ts`, DDR-010 §4.7, SPEC §3.8.1
  - Build: a departure whose flight ends this round at a point inside a planet's hit radius gets that planet as `reach`, so the replay's departure and the battle origin share one key (before: two flights, to the point and to the planet).
  - Tests: `src/engine/replayOrigins.test.ts`, `src/client/feedback.test.ts`.

- [x] **T142. Planets per player in the lobby**
  - Files: `src/client/components/AdminPanel.tsx`, `src/client/settingsSummary.ts`, `src/client/style.css`, `src/server/session.ts`, SPEC §4–§5
  - Build: the lobby input "Planets per player" (2–20) with "= N planets" in its label; the config keeps `planetCount` (total), so saved configs and presets work unchanged (old presets get their per-player value from the total). Changing the players in the form or adding/removing a bot keeps the per-player value (the old minimum of 3 is gone). The summary reads "6 planets each (12)".
  - Tests: `src/client/components/AdminPanel.test.ts`, `src/server/session.test.ts`, `src/client/settingsSummary.test.ts`.

- [x] **T143. Deep Space: max flight rounds per order**
  - Files: `src/config.ts`, `src/engine/deepSpace.ts`, `src/engine/orders.ts`, `src/engine/view.ts`, `src/bot/greedy-bot.ts`, `src/client/deepSpace.ts`, `src/client/orders.ts`, `src/client/render.ts`, `src/client/App.tsx`, `src/client/components/AdminPanel.tsx`, DDR-010 §1, §4.1, SPEC §3.8.1
  - Build: `maxFlightRounds` (default 1, 0 = no limit, 0–5): the engine rejects longer Send and Fly orders ("Too far: …"); the client labels the drag "too far (max N round)" in red, refuses the drop, point moves and Fly orders, and offers only planets in reach; bots only target what they reach.
  - Tests: `src/engine/deepSpace.test.ts`, `src/client/deepSpace.test.ts`, `src/bot/modes.test.ts`.

- [x] **T144. Deep Space: ruler as a lobby toggle**
  - Files: `src/config.ts`, `src/engine/view.ts`, `src/client/components/AdminPanel.tsx`, `src/client/App.tsx`, DDR-010 §1, SPEC §3.8.1
  - Build: `showRuler` (default on, display only) reaches the client in `view.deepSpace`; off hides the 1-unit ruler.
  - Tests: `src/engine/deepSpace.test.ts`, `src/client/components/AdminPanel.test.ts`, `src/config.test.ts` (also covers `maxFlightRounds`).

- [x] **T145. Deep Space: enemy fleets meeting in open space fight**
  - Files: `src/config.ts`, `src/engine/space.ts`, `src/engine/index.ts`, `src/client/feedback.ts`, `src/client/components/MapFeedback.tsx`, `src/client/App.tsx`, `src/client/components/AdminPanel.tsx`, DDR-010 §1, §4.6, SPEC §3.8, §3.8.1
  - Build: with `crossingFleets: skirmish`, fleets of different players whose straight tracks of the round come within `contactRadius` (default 0.2 units, 0.05–1) fight pair by pair in order of first contact (lane-lane pairs stay with the lane rule); `SPACE_SKIRMISH` carries `at` ("@x,y") and each side's leg (start of this round's leg → where it gets), so the replay shows the clash there and no home planet of a longer flight.
  - Tests: `src/engine/encounters.test.ts`, `src/client/feedback.test.ts`, `src/config.test.ts`.

- [x] **T146. Card target prompt as a banner on the map**
  - Files: `src/client/components/CardPanel.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.8.1
  - Build: with the card bar, `#card-targeting` ("card: target, prompt", Cancel) is a banner over the map's bottom edge, centred above the bar; the bar keeps its height; only Cancel takes pointer events. Phones keep it in the hand.
  - Tests: visual check.

- [x] **T147. Identical hand copies: the clicked copy is the selected one**
  - Files: `src/client/cards.ts`, `src/client/components/CardPanel.tsx`, `src/client/components/CardZoom.tsx`, `src/client/App.tsx`, SPEC §3.8.1
  - Build: `CardTargeting.slot` / `targetSlots` (index in `view.cards.hand`); `handLeftSlots` removes the copy a queued play or discard remembers (client-only `WeakMap`, never sent), else the first free one; highlight (`selectedHandSlot`), play flight start (`data-slot`), drag, Scrap target and zoom Discard use the clicked copy.
  - Tests: `src/client/cards.test.ts`, `src/client/cardDrag.test.ts`.

- [x] **T148. Click a card, then the discard pile, to discard it**
  - Files: `src/client/components/CardPanel.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.8.1
  - Build: while a hand card is selected the 🗑 pile is highlighted and clickable (also Enter/Space); a click queues the same `DISCARD_CARD` as a drop (`addDiscardCardOrder`, same errors) for the selected copy, and the card flies to the pile. Tooltips and the target prompt name the new way. No scrap-pile drop exists, so there is no click-to-scrap either.
  - Tests: `src/client/cards.test.ts` (discard of the selected copy); visual check.

- [x] **T149. Hover lifts the card in place**
  - Files: `src/client/cardZoom.ts`, `src/client/components/CardZoom.tsx`, `src/client/style.css`, SPEC §3.8.1
  - Build: the mouse hover zoom is centred on the hovered card (`liftPosition`: raised 12 px, clamped to the viewport) and grows out of it in 150 ms (fixed overlay, so nothing clips it and the bar keeps its layout); the pinned "i" zoom on touch stays beside the card.
  - Tests: `src/client/cardZoom.test.ts`.

- [x] **T150. One card shape for every full card**
  - Files: `src/client/cardFit.ts`, `src/client/components/CardGallery.tsx`, `src/client/components/CardPanel.tsx`, `src/client/style.css`, SPEC §3.8.1
  - Build: `.gallery-card` is 63:88 at `--card-w` (220 px; 165 px for the bar's large cards), sizes inside in em; `fitCard` + `useCardFit` shrink the font (≥ 9 px) and then grow the card until the text fits; the bar's large cards take the row's largest growth (`equalizeCardRow`); the art is cropped to a band of the card.
  - Tests: `src/client/cardFit.test.ts`.

- [x] **T151. Four-column card bar across the full screen width**
  - Files: `src/client/components/CardPanel.tsx`, `src/client/App.tsx`, `src/client/layout.ts`, `src/client/useLayoutMode.ts`, `src/client/style.css`, SPEC §3.8.1
  - Build: `#card-bar` moves out of `#map-column` into `main` (`main.card-bar-on` is a grid: map | side panel above, the bar across both); columns piles (vertical stack) | hand | played + combos | market; the side panel no longer shows the market on wide screens; below 1100 px (`cardBarTabs`) played cards and market are tabs of one column. Phones and card mode off are unchanged.
  - Tests: `src/client/layout.test.ts`; screenshots at 1400×850, 1024×768, 390×844 and with card mode off.

- [x] **T152. DEV history shows past Deep Space rounds unfogged**
  - Files: `src/client/devHistory.ts`, `src/engine/view.ts`, `src/client/App.tsx`, SPEC §3.7, DDR-010 §3.5
  - Build: `godView` builds the past board with `revealMap` and `revealView` (as the live DEV view), with `allFleets` so own fleets are among the spotted ones too; the map draws the spotted fleets with their targets on a past round, and point targets of the round's orders get map points. Owner feedback 2026-12-17: past rounds showed the normal fog.
  - Tests: `src/client/devHistory.test.ts` (whole map and fleet targets in `godView`; the normal view of the same board stays fogged).

- [x] **T153. Deep Space bots play under the flight limit**
  - Files: `src/bot/greedy-bot.ts`, SPEC §3.8, DDR-010 §6
  - Build: cause: lanes longer than one order may fly counted as neighbours, so every bot sent an order the engine rejected (`maxFlightRounds` 1) each round and did nothing else. Lanes beyond the limit are dropped; a known target out of reach but within the supplies gets a step (Send to the point at the limit, `hopCandidates`); stranded fleets fly on (`strandedFleetOrder`: an attack they win within `supply + 1` rounds, else an own planet), and a Fly attack can carry the Assault card (`fleet:<id>`); a Survey goes from another planet each round (2 with no target at all), targets counted once.
  - Tests: `src/bot/deepSpace.test.ts` (step point, no step beyond supplies, stranded Fly, 2-bot game under the lobby defaults gives orders every round and takes planets); `src/bot/modes.test.ts`.

- [x] **T154. Orders drawer on the left**
  - Files: `src/client/sideDrawer.ts`, `src/client/components/SideDrawer.tsx`, `src/client/App.tsx`, `src/client/style.css`, SPEC §3.9
  - Build: the side drawer gets a second bookmark tab 📋 Orders (key **O**) under the log's; one tab open at a time. On wide screens the planet orders, mission queue and DEV game history leave the right sidebar for it (`ordersPanels`, `.drawer-orders`); the DEV view opens it (not stored); the open tab is remembered as before. Phones keep `#sidebar` with the sheet and have only the log tab (`drawerTabsFor`, `visibleDrawerTab`); wide screens no longer render `#sidebar`.
  - Tests: `src/client/sideDrawer.test.ts`; screenshots with the DEV view and with card mode off.

- [x] **T155. Market as the right side panel**
  - Files: `src/client/cardFit.ts`, `src/client/components/CardPanel.tsx`, `src/client/App.tsx`, `src/client/layout.ts`, `src/client/useLayoutMode.ts`, `src/client/style.css`, SPEC §3.8.1
  - Build: `MarketPanel` in `#market-panel` (wide layout, card mode): credits and hint on top, the offers as full `CardTile`s (`GalleryCard`, equal size via `equalizeCardRow`) in a grid; `marketFit` picks the scale (≤ 1, shape kept) and 1–3 columns for the round's offer count, re-measured by a `ResizeObserver`; below 97 % a card's hover opens the lift zoom (`CardTile` `lift`). The bar loses its market column and the Played | Market tabs (`cardBarTabs` removed). No card mode: no right panel.
  - Tests: `src/client/cardFit.test.ts` (`marketFit`); screenshots.

- [x] **T156. Floating card bar**
  - Files: `src/client/App.tsx`, `src/client/layout.ts`, `src/client/mapFrame.ts`, `src/client/components/PixiMap.tsx`, `src/client/style.css`, SPEC §3.8.1, §3.9
  - Build: `#card-bar` moves into `#map-column` as an absolute frame (left/right 0, auto margins, `width: max-content`, max the column minus 24 px; it moves right of an open drawer (`--drawer-w`) as far as that leaves it 640 px, else the drawer, now above it, covers its left part; the played column is 140 px below 1100 px), rounded border, blur, shadow, 280 ms slide-up (none with reduced motion). App measures it (offset*, `ResizeObserver`) into `cardBarClearance`: `MapFrame.insetBottom` makes `frameSide` / `frameViewBox` / `squareOffset` (and PixiMap's camera) fit the board above the bar, the ruler and `.map-controls` move up only when the bar reaches under them, `--card-bar-top` puts the target banner above it. `main` is a plain row again (map column | market panel).
  - Tests: `src/client/mapFrame.test.ts`, `src/client/layout.test.ts` (`cardBarClearance`); screenshots at 1400×850 (drawer open, Larger) and 1024×768.

- [x] **T157. Top bar fits tablet widths**
  - Files: `src/client/components/StatusBar.tsx`, `src/client/components/CardGallery.tsx`, `src/client/style.css`, SPEC §3.9
  - Build: hideable labels (`.pill-text`, `.btn-label`, round `ROUND ` / `R` via `.pill-short`, `aria-label` on the icon-only buttons); `html[data-layout="wide"]` media rules below 1360 px (no brand title, icon-only Pause / Cards / End match / Quit, DEV pill ≤ 120 px) and below 1100 px (smaller padding and gaps, `R3`, name ≤ 90 px, DEV pill ≤ 84 px). From 1360 px the bar is unchanged.
  - Tests: header scroll width = client width at 900, 1024, 1100, 1280, 1359 and 1360 px in the DEV view of a card game (screenshots).

- [x] **T158. Card bar keeps the width of a full hand**
  - Files: `src/client/components/CardPanel.tsx`, `src/client/style.css`
  - Build: the hand column is as wide as the room's hand size (cards of the bar or "Larger" cards), so playing cards no longer resizes the floating bar; more cards scroll, narrow screens shrink it (owner 2026-12-18).
  - Tests: visual check (814 px with 5 and 4 cards).

- [x] **T159. Large bar cards keep their size**
  - Files: `src/client/cardFit.ts`, `src/client/components/CardGallery.tsx`, `src/client/components/CardPanel.tsx`
  - Build: the card bar's "Larger" cards (`GalleryCard fixed`) only shrink their font (down to 7 px) and never grow; one long card no longer makes the whole row bigger (owner 2026-12-18).
  - Tests: `src/client/cardFit.test.ts`.

- [x] **T160. New defaults: siegeBlocksPlanet off, passiveProduction 0, showRuler off**
  - Files: `src/config.ts`, `src/client/components/AdminPanel.tsx`, tests, DDR-003 §1, DDR-010 §1, SPEC §4
  - Build: owner decision 2026-12-18.
  - Tests: updated `siege`, `economy`, `deepSpace`, `howToPlay`, `AdminPanel` tests.
