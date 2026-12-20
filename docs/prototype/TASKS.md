# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T173** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T99) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase: Market phase and fanned hand ([DDR-013](../decisions/domain/DDR-013-market-phase.md))

Owner decisions of 2026-12-20: buying gets its own phase after the command phase (the round still resolves once, after the market), and the hand becomes a fan at the bottom. New client code follows [ADR-002](../decisions/architecture/ADR-002-server-authoritative-client.md).

- [ ] **T166. Phase rules in the engine** ([DDR-013 §1](../decisions/domain/DDR-013-market-phase.md#1-phases-of-a-round-command-deck-only))
  - Files: `src/engine/orders.ts`, `src/config.ts`, `src/engine/orders.test.ts`
  - Build: type `RoundPhase = "command" | "market"`; pure `phaseOrders(phase, held, submitted)` (command: every order but `BUY_CARD`; market: the held command orders plus the submitted `BUY_CARD`s); `hasMarketPhase(config)` (Command Deck on); knob `marketDurationSeconds` (default 30, validated > 0)
  - Tests: both phases, buys dropped in command, command orders kept in market, config default and validation

- [ ] **T167. Market phase on the server** ([DDR-013 §1, §4](../decisions/domain/DDR-013-market-phase.md#4-readiness-pause-skips))
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/server/session.market.test.ts`
  - Build: session phase; all ready / round timer in command starts the market phase (ready cleared, `marketDurationSeconds` timer); all ready / timer in market resolves; skipped without the Command Deck or without a present human; submissions filtered by `phaseOrders`; rerolls only in market, instant plays only in command; pause and resume keep the phase's remaining time; `RoundInfo.phase` in the session reply
  - Tests: full round through both phases, timers, pause in market, skip cases, phase errors for reroll and instant play
  - Depends on: T166

- [ ] **T168. Phase screens in the client** ([DDR-013 §5](../decisions/domain/DDR-013-market-phase.md#5-screens))
  - Files: `src/client/App.tsx`, `src/client/components/StatusBar.tsx`, `src/client/style.css`
  - Build: phase label and the phase timer in the top bar; command phase hides the market (pile and drawer); market phase hides the hand, makes the map read-only and shows the market as the focus (large screens: large panel next to the map; phone: full view with a Market / Map toggle); Ready works in both phases
  - Tests: unit tests for any new pure helper (e.g. which parts show per phase and layout); suite green
  - Depends on: T167

- [ ] **T169. Fan layout** ([DDR-013 §5](../decisions/domain/DDR-013-market-phase.md#5-screens))
  - Files: `src/client/handFan.ts`, `src/client/handFan.test.ts`
  - Build: pure `fanLayout(count, width, cardWidth, selected, offset)` → per card x, y, rotation, z-order and whether it is in the readable window; overlap shrinks with the hand size down to a readable minimum, past it a window of cards with a scroll offset
  - Tests: 1, 5 and 12 cards, narrow and wide, selected card raised, offset clamped

- [ ] **T170. Fanned hand in the card bar** ([DDR-013 §5](../decisions/domain/DDR-013-market-phase.md#5-screens))
  - Files: `src/client/components/CardPanel.tsx`, `src/client/style.css`, `src/client/App.tsx`
  - Build: the hand renders on the fan (desktop and phone, replacing the phone sheet's hand row where they conflict), about the top half visible; piles stay at the ends; desktop hover lifts a card a little
  - Tests: suite green; layout logic stays in T169's tested helper
  - Depends on: T168, T169

- [ ] **T171. Select, play and swipe on the fan** ([DDR-013 §5](../decisions/domain/DDR-013-market-phase.md#5-screens))
  - Files: `src/client/components/CardPanel.tsx`, `src/client/handFan.ts`, `src/client/handFan.test.ts`
  - Build: tap / click selects (the card slides out, fully visible; the others close the gap), tap again plays it (existing click flow: choice bar, targeting, instant confirm), drag plays as today; tap elsewhere deselects; swipe or wheel moves the window of a large hand
  - Tests: pure select / play / deselect state step and the swipe offset in `handFan.test.ts`
  - Depends on: T170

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
