# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T138** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T99) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase: Command Deck rebuild ([DDR-010](../decisions/domain/DDR-010-command-deck-rebuild.md))

Owner decisions of 2026-12-18. Each task keeps the tree green; old cards stay playable until T134 swaps the card table.

- [ ] **T125. Hand: discard all, draw 5** ([DDR-010 §1](../decisions/domain/DDR-010-command-deck-rebuild.md#1-hand))
  - Files: `src/engine/cards.ts`, `src/engine/index.ts`, `src/types.ts`, `src/config.ts`, client hand bar / order code
  - Build: end of round discards the whole hand, draws `baseHandSize`; remove `KEEP_CARD`, `DISCARD_CARD`, `maxRetainedCards`, `maxExtraDraws`, `maxHandSize`, `handSizeSteps`, guaranteed first card, 📌 and 🗑 UI; Draw keeps adding to `extraDraw` until T128
  - Tests: refill after a round with unplayed cards, reshuffle, old tests adapted
- [ ] **T126. Action budget `deck` mode** ([DDR-010 §2](../decisions/domain/DDR-010-command-deck-rebuild.md#2-actions))
  - Files: `src/engine/orders.ts`, `src/config.ts`, `src/client/settingHelp.ts`
  - Build: `actionBudgetMode: deck` = `baseActions` + floor(planets / `planetsPerAction`); Command Deck presets use it; lobby fields
  - Tests: budget at 1, 4, 9 planets; presets
- [ ] **T127. Card action costs and +Actions** ([DDR-010 §2](../decisions/domain/DDR-010-command-deck-rebuild.md#2-actions))
  - Files: `src/engine/cards.ts`, `src/engine/keywords.ts`, `src/engine/orders.ts` (+ client action counter)
  - Build: card field `actions`, keyword `gainActions`; total budget check over orders and plays; Mercenary's `action` keyword → `actions: 1`; card face shows the cost
  - Tests: over-budget play rejected, +Actions makes room, order independence
- [ ] **T128. Instant draws in the engine** ([DDR-010 §3](../decisions/domain/DDR-010-command-deck-rebuild.md#3-instant-draws))
  - Files: new `src/engine/instant.ts`, `src/engine/index.ts`, `src/types.ts`
  - Build: `instantPlay(state, playerId, order, config)` validates, removes the card, draws N (seeded reshuffle), stores the play in `PlayerCards.locked`; `resolveTurn` resolves locked plays with the others and clears them
  - Tests: draw with reshuffle, locked play's other effects at resolution, determinism, budget counts locked plays
- [ ] **T129. Instant draws: server, bots** ([DDR-010 §3](../decisions/domain/DDR-010-command-deck-rebuild.md#3-instant-draws))
  - Files: `src/server/session.ts`, `src/server/http.ts`, `src/bot/greedy-bot.ts`
  - Build: `POST /api/games/:id/instant-play`; bots play draw cards first, then plan; view shows locked plays
  - Tests: endpoint happy/error paths, bot draws then plays
- [ ] **T130. Instant draws: client** ([DDR-010 §3](../decisions/domain/DDR-010-command-deck-rebuild.md#3-instant-draws))
  - Files: `src/client/orders.ts`, `src/client/components/CardPanel.tsx`, `src/client/App.tsx`
  - Build: a Draw play calls the endpoint (hint "cannot be undone"), locked chips without ×, drawn cards fly in
  - Tests: client order helpers keep locked plays out of the undoable list
- [ ] **T131. Equipment destruction types** ([DDR-010 §4](../decisions/domain/DDR-010-command-deck-rebuild.md#4-equipment-destruction-types))
  - Files: `src/engine/equip.ts`, `src/engine/cards.ts`, `src/engine/keywords.ts`
  - Build: `equip.destroy` = `lives` | `planetLost` | `attacked`; destroyed → removed for good, ran out → discard pile
  - Tests: each type in a battle and on a conquest
- [ ] **T132. Ally effects replace colour combos** ([DDR-010 §5](../decisions/domain/DDR-010-command-deck-rebuild.md#5-card-faces-colours-and-ally-effects))
  - Files: `src/engine/combos.ts`, `src/engine/cards.ts`, client combo hints
  - Build: only cards with an `ally` field get a bonus (another card of the colour played this round); remove default colour combos and ✚ hints
  - Tests: ally triggers once, not without a partner card, same targets
- [ ] **T133. Card faces with icon bubbles** ([DDR-010 §5](../decisions/domain/DDR-010-command-deck-rebuild.md#5-card-faces-colours-and-ally-effects))
  - Files: `src/client/cards.ts`, card components, `src/client/style.css`
  - Build: bubbles for action cost, category, destruction type, Ally; hover / tap explains; shorter card text; choice bar only for cards with an alternative
  - Tests: bubble list per card in `cards.test.ts`
- [ ] **T134. New card table and decks** ([DDR-010 §8](../decisions/domain/DDR-010-command-deck-rebuild.md#8-cards))
  - Files: `src/engine/cards.ts`, `src/engine/keywords.ts`, `src/engine/equip.ts`, `src/client/cardArt.ts`, `src/bot/greedy-bot.ts`
  - Build: DDR-010 card list, starting deck 5/3/2, market counts; new equip effects (Shipyard, Shield Generator); drop `cycle`, `scrapSelf`, `fortify` and removed cards; bot card choice by DDR-010 §9
  - Tests: deck sizes, each new card's effect, bot game finishes
- [ ] **T135. Trade row with blind bids: engine** ([DDR-010 §7](../decisions/domain/DDR-010-command-deck-rebuild.md#7-market-modes))
  - Files: new `src/engine/tradeRow.ts`, `src/engine/index.ts`, `src/types.ts`, `src/config.ts`
  - Build: `marketMode`, `tradeRowSize`; shared trade deck and row in the state; `BUY_CARD.bid` and row slot; bid resolution, ties, oldest card out, refill; always-available consumables; public log
  - Tests: contested bid, tie by planets then rotating seat, budget check, refill order, determinism
- [ ] **T136. Trade row: view, bots, client** ([DDR-010 §7](../decisions/domain/DDR-010-command-deck-rebuild.md#7-market-modes))
  - Files: `src/engine/view.ts`, `src/bot/greedy-bot.ts`, client market component, lobby
  - Build: row visible to all, own bids only; bots bid cost + premium; row UI with bid +/-; lobby switch; no reroll in this mode
  - Tests: view hides others' bids, bot bids valid
- [ ] **T137. Balance pass by simulation** ([DDR-010 §8](../decisions/domain/DDR-010-command-deck-rebuild.md#8-cards))
  - Files: `scripts/simulate.ts`, `src/engine/cards.ts`, `docs/prototype/SPEC.md` §8
  - Build: bot games in both market modes; record seat win rate, game length, plays and buys per round; tune prices; findings in SPEC §8
  - Tests: existing suite green

---

## Parking Lot (not scheduled)


## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
