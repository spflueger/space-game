# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T196** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T99) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase: Map scale for many planets (level of detail, fixed spacing, galaxies)

Owner decisions of 2026-12-20: big maps must stay usable on phones by zooming. Far out the map shows sub-sectors, not planet details; planets keep a fixed spacing, so more planets means a bigger map to zoom around; later, planets cluster into galaxies ([DDR-014](../decisions/domain/DDR-014-galaxies.md)). Client only until T184.

- [ ] **T191. `clusters` distribution: galaxy layout** ([DDR-014 §1](../decisions/domain/DDR-014-galaxies.md#1-the-clusters-distribution))
  - Files: `src/map/layout.ts`, `src/config.ts`, `src/types.ts`, tests
  - Build: galaxies of 4–9 planets packed from the centre, setting `galaxyGap` (default 0.25), galaxy of each planet in the state; SPEC §4/§5
  - Tests: symmetric, sizes 4–9 summing to planets per player, gap kept, < 15 ms at 100 planets

- [ ] **T192. `clusters` routes: links between galaxies** ([DDR-014 §2](../decisions/domain/DDR-014-galaxies.md#2-routes))
  - Files: `src/map/routes.ts`, `src/config.ts`, tests
  - Build: Gabriel inside a galaxy, setting `galaxyLinks` (default 2–3), links ≤ 2.1 units, connectivity fallback; capital, Warp, Hill and fairness rules still hold
  - Tests: connected, no crossings, link lengths, `isMapFair` over seeds

- [ ] **T193. Mixed-size sectors and bonus tiers** ([DDR-014 §3](../decisions/domain/DDR-014-galaxies.md#3-sectors-and-bonus-tiers))
  - Files: `src/map/index.ts`, `src/engine/view.ts`, tests
  - Build: sectors of 2–6 planets for `clusters`, tier from planets × galaxies × attack points, public in the view; tier N multiplies numeric sector bonuses (§5, also `src/engine/sectorBonus.ts`)
  - Tests: sizes, tier thresholds, rotation symmetry, tier-2 bonus pays double

- [ ] **T194. Client and lobby for galaxies**
  - Files: `src/client/components/PixiMap.tsx`, lobby settings, `src/client/settingHelp.ts`
  - Build: faint galaxy outlines, sector tier on the map, lobby options `clusters`, `galaxyGap`, `galaxyLinks`; delete `scripts/galaxySpike.ts`
  - Tests: render model and settings tests

- [ ] **T195. Deep Space: lane flights up to 2 rounds** ([DDR-014 §4](../decisions/domain/DDR-014-galaxies.md#4-deep-space-flights-along-lanes))
  - Files: `src/engine/deepSpace.ts`, its test, client drag label if needed
  - Build: a flight along a shown lane may take up to 2 rounds whatever `maxFlightRounds`; open space keeps the limit; bots too
  - Tests: 2-round lane accepted with `maxFlightRounds` 1, same distance in open space rejected
  - Depends on: T192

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
