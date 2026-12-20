# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T186** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T99) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase: Map scale for many planets (level of detail, fixed spacing, galaxies)

Owner decisions of 2026-12-20: big maps must stay usable on phones by zooming. Far out the map shows sub-sectors, not planet details; planets keep a fixed spacing, so more planets means a bigger map to zoom around; later, planets cluster into galaxies (DDR pending). Client only until T184.

- [ ] **T176. Detail level from planet spacing**
  - Files: `src/client/mapDetail.ts` (new), its test
  - Build: `planetSpacing(points)` = median nearest-neighbour distance (map units); `mapDetailLevel(pxPerSpacing)` → `far` / `mid` / `near`, limits as constants
  - Tests: spacing of grids and of 1–2 planets, level limits, a 12-planet map at default zoom is `near` on desktop and phone

- [ ] **T177. Pixi map draws by detail level**
  - Files: `src/client/components/PixiMap.tsx`, `src/client/App.tsx`
  - Build: `mid` drops the force badge and planet ring (dot in owner colour + short name), `far` drops the names too; the selected and reachable planets always keep full detail
  - Tests: draw-list test per level

- [ ] **T178. Far level: sub-sector overview**
  - Files: `src/client/components/SubSectorLabels.tsx`, its test, `src/client/App.tsx`
  - Build: at `far` the sub-sector label grows (fixed screen size) and shows planets owned per player as coloured counts, plus the bonus icon
  - Tests: owner counts, label shown only at `far` in full form

- [ ] **T179. Tap a sub-sector to fly in**
  - Files: `src/client/camera.ts`, its test, `src/client/App.tsx`
  - Build: `cameraToFit(bounds, frame, pad)`; at `far` a tap on a sub-sector's area or label sets the camera to fit its planets (clamped to the zoom limits)
  - Tests: fit maths (wide and tall frames, a single planet, the zoom clamp)

- [ ] **T180. Home button**
  - Files: `src/client/App.tsx`, `src/client/camera.ts`, its test
  - Build: a ⌂ map-control button (key H) centres the own capital at `near` detail; hidden without a capital
  - Tests: `cameraToCentre` maths

- [ ] **T181. Fixed planet spacing**
  - Files: `src/client/render.ts`, `src/client/camera.ts`, `src/client/components/PixiMap.tsx`
  - Build: instead of growing the 800-unit board, scale the world-sized parts (planet radius, badges, routes) by `s = min(1, spacing / reference spacing of a 12-planet map)` and raise the zoom maximum by `1/s`, so a 100-planet map looks like a big 12-planet map when zoomed in; SPEC §3.9 updated
  - Tests: radius and zoom maximum for 12 and 100 planets; 12-planet maps unchanged

- [ ] **T182. Dense maps start at home**
  - Files: `src/client/camera.ts`, its test, `src/client/App.tsx`
  - Build: when the whole map is not at `near` on screen, the first camera of a game centres the own capital at `mid` detail; reset (0 / R) still shows the whole map
  - Tests: start camera for small and dense maps
  - Depends on: T180, T181

- [ ] **T183. Playtest of zoom levels (human)**
  - Build: owner plays 4 players × 25 planets on a phone and on a desktop; findings into SPEC §8 and new tasks
  - Depends on: T182

- [ ] **T184. Galaxy spike and DDR (owner decisions)**
  - Files: `scripts/galaxySpike.ts` (throwaway), `docs/decisions/domain/DDR-014-galaxies.md`
  - Build: sample maps (SVG) for a `clusters` distribution: ≤ 9 planets per galaxy, separate from sub-sectors, a symmetric map, 2–3 random routes between neighbouring galaxies; sub-sectors of mixed sizes; bonus strength tiers from spread across galaxies, attack points and size. Owner picks from the samples, then the DDR is drafted
  - Depends on: owner review of the samples

- [ ] **T185. Deep Space without route lines (owner decision)**
  - Build: hide route lines in Deep Space. First settle with the owner how a player then sees the supplied lanes ([DDR-012](../decisions/domain/DDR-012-deep-space-mode.md)): a shaded supplied zone, lanes only while planning a flight, or no supply by lane
  - Depends on: owner decision

## Phase: Market phase and fanned hand ([DDR-013](../decisions/domain/DDR-013-market-phase.md))

Owner decisions of 2026-12-20: buying gets its own phase after the command phase (the round still resolves once, after the market), and the hand becomes a fan at the bottom. New client code follows [ADR-002](../decisions/architecture/ADR-002-server-authoritative-client.md).

- [ ] **T172. Playtest of the market phase and the fan (human)**
  - Build: owner plays a Command Deck game on desktop and phone; findings into SPEC §8 and new tasks
  - Depends on: T171

## Phase: Deep Space branch port and mobile UI

Owner decisions of 2026-12-19: port the open features of the `feat/deep-space` branch onto main's DDR-010 command deck, and rework the card UI for phones (one layout per screen size, one input type per device). Tasks name the branch commits they port.

## Phase: Command Deck rebuild ([DDR-010](../decisions/domain/DDR-010-command-deck-rebuild.md))

Owner decisions of 2026-12-18. Each task keeps the tree green; old cards stay playable until T134 swaps the card table.

- [ ] **T137. Balance pass by simulation** ([DDR-010 §8](../decisions/domain/DDR-010-command-deck-rebuild.md#8-cards))
  - Files: `scripts/simulate.ts`, `src/engine/cards.ts`, `docs/prototype/SPEC.md` §8
  - Build: bot games in both market modes; record seat win rate, game length, plays and buys per round; tune prices; findings in SPEC §8
  - Tests: existing suite green

---

## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
