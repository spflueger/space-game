# DDR-010: Command Deck Rebuild (Actions, Instant Draws, Trade Row with Blind Bids)

- **Status**: Accepted
- **Date**: 2026-12-18
- **Deciders**: Owner (rebuild discussion of 2026-12-18), drafted by Agent

## Game Mechanic / Balance Problem
After the overhaul of [DDR-009](./DDR-009-command-deck-overhaul.md) the Command Deck is hard to
read and its balance feels random: every starting card has an alternative effect, players keep
cards between rounds, draws only pay off a round later, colour combos add text to every card, and
card prices were set by feel. The owner wants a classic deck-building loop that can snowball through
card draw, a tension between playing cards and moving fleets, passive planet cards that can be
destroyed, and a shared market as an option.

This DDR is the **single source of truth for the Command Deck** from 2026-12-18. It supersedes
DDR-009 except where a section below keeps a rule, and the deck parts of
[DDR-004](./DDR-004-command-deck-cards.md) §3–§5, [DDR-007](./DDR-007-equip-cards-and-colour-combos.md)
§1, §3–§4 and [DDR-008](./DDR-008-experimental-combat-and-deck-parameters.md) §3.
Kept unchanged from earlier DDRs: Credits are banked (DDR-004 §2; the option of §10 makes them expire), cards are data and keywords are
handlers (DDR-004 §4), hidden information (DDR-004 §7), equipment lives take hits first (DDR-007 §2),
the capital production network, Muster, the Production Beacon and the Mercenary Contract (DDR-009
§5–§7, §11), skirmishes on by default and Stealth (DDR-009 §2), card categories (DDR-009 §9) and
the personal market with rerolls (DDR-009 §10).

## Considered Options / Formulas
- **Keep the hand between rounds (fill up to a limit):** the rule of non-deck-builders; weak cards
  clog the hand and decks matter less. **Discard the whole hand (chosen):** the rule of Dominion,
  Star Realms, Ascension, Clank! and Slay the Spire.
- **Draws at the next refill vs. instant draws (chosen):** instant draws allow chains in one round.
  Undo would let a player peek at the deck, so **a draw play locks**: it cannot be undone.
- **Free card plays vs. plays that cost actions (chosen):** actions become the shared budget of
  cards and fleets; "+Actions" cards make chains possible.
- **Global colour combos vs. Ally effects on single cards (chosen):** colours only show a card's
  role; cards may print their own Ally bonus (in the direction of Star Realms).
- **Shared trade row:** buy conflicts in simultaneous rounds. Options were rotating initiative,
  catch-up order, first come first served and **blind bids (chosen)**. It is a lobby switch next to
  the personal market, not a replacement.

## Chosen Mechanic & Justification
Command Deck only (`cardMode: commandDeck`). Rule values are lobby settings (`GameConfig`,
[SPEC §5](../../prototype/SPEC.md#5-game-config-tunable-knobs)); card amounts and prices are data
in the card table (`src/engine/cards.ts`).

### 1. Hand
1. At the end of every round **every card left in the hand goes to the discard pile**; then
   `baseHandSize` (5) new cards are drawn. An empty draw pile takes the shuffled discard pile.
2. No keeping (📌), no hand limit, no extra draws at the refill, no hand growth from planets, no
   voluntary discards, no guaranteed first-hand card. Removed settings: `maxRetainedCards`,
   `maxExtraDraws`, `maxHandSize`, `handSizeSteps`.
3. Later option: a "Retain" keyword printed on single cards.

### 2. Actions
1. New `actionBudgetMode: deck` (the default of the Command Deck presets): **`baseActions` (3) +
   1 per `planetsPerAction` (4) owned planets** per round, for every player with a planet.
2. Moves, scans and Muster cost an action as before. **Playing a card costs its action cost**:
   field `actions` in the card table, 1 for most cards, 0 for small ones. The card face shows it.
3. **+N Actions** (keyword `gainActions`) adds N actions to this round's budget. The budget check
   is a total: the action costs of all orders and plays ≤ budget + all gained actions. Plays that
   only give actions reveal nothing, so they stay undoable.
4. The Mercenary Contract's `action` keyword becomes its action cost (1).

### 3. Instant draws
1. A play with **Draw N** resolves on the server at once while the round is planned (like a
   reroll): the card leaves the hand, N cards are drawn into the hand (an empty draw pile takes the
   shuffled discard pile, with an own seeded rng from seed, round, seat and draw count), and the
   play is **locked**: it cannot be undone. The whole play locks, its other effects and targets too.
2. The other effects of a locked play act at resolution like every other play. Its action cost and
   gained actions count in the round's budget. Drawn cards can be played the same round.
3. Locked plays are part of the game state (`PlayerCards.locked`), so the round record holds them
   and replays stay exact. Every other order stays undoable.
4. Bots play their draw cards first, then plan the round with the new hand.

### 4. Equipment: destruction types
Every equip card names how it is **destroyed** (field `equip.destroy`):
- **A `lives`**: its lives take hits on the defenders first (DDR-007 §2); at 0 lives it is destroyed.
  Losing the planet also destroys it. For protection cards.
- **B `planetLost`**: destroyed only when the planet changes owner. For mild buffs.
- **C `attacked`**: destroyed at the start of the first battle on its planet, before it acts there.
  For strong buffs.

A **destroyed** card leaves the game for good. A card whose rounds run out goes to the owner's
discard pile. A card **without a round limit** (no `equip.rounds`; Autofactory, Mining Station,
Long-range Scanner since §11) stays until it is destroyed, so it leaves its owner's deck for good.
The Production Beacon (DDR-009 §7) keeps its own rules.

**Visibility:** equipment shows where the forces are live: own planet, live scan, own landed units.
When a live scan of a planet with equipment expires, the player keeps it as **last seen** (with
the round) until the next scan of that planet, or until the planet is theirs again or they lose it
(§11). The map badge shows card, effect, lives and rounds on hover; a last-seen badge is faded.

### 5. Card faces, colours and Ally effects
1. **Colours show the role:** Industry = production, Military = attacks and protection,
   Commerce = Credits and actions, Intel = scouting and drawing. The global colour combos of
   DDR-007 §4 are removed.
2. **Ally:** any card may print an Ally bonus (`ally` in the card table); not every card needs
   one, and how many have one is a balance choice, not a rule. When the player plays
   another card of the same colour in the same round, the bonus acts once with the same targets.
   A card may require that the other card is **not a copy of itself** (`allyOtherCards`, Trade §11).
3. **Alternatives** (DDR-009 §1) stay possible but only where a card's primary effect often has
   no target (Recon Drone, Production Beacon).
4. **Icon bubbles** at the top of a card show its action cost, category (permanent, consumable,
   equipment), destruction type and Ally; hovering a bubble (tapping on touch) explains it.

### 6. Production limit
`cardProductionPerPlanet` stays a setting (default 2, `0` = no limit).

### 7. Market modes
Lobby setting **`marketMode`**: `personal` (default) or `tradeRow`. Both use the room's `marketDeck`
counts and the card prices.
1. **`personal`**: the market of DDR-009 §10 (own market deck, offers, restock, rerolls).
2. **`tradeRow`**:
   - One shared **trade deck**: the room's `marketDeck` counts × player count, consumables left
     out, shuffled at the game start. **`tradeRowSize` (5)** cards lie face up for everyone.
   - **Always available** next to the row: every consumable of the `marketDeck` (count > 0), at its
     printed price, unlimited, no bids.
   - **Blind bids:** a buy of a row card carries a bid ≥ the printed cost (the client sets the cost
     by default; +/- raises it). The sum of a player's bids and fixed-price buys ≤ their Credits
     (bank plus the Credits of this round's plays).
   - At the end of the round, per row slot: **the highest bid wins and pays its own bid**; the
     other bidders pay nothing. Ties: fewer owned planets first, then a seat order that rotates by
     one each round. Bought cards go to the discard pile.
   - Then the **oldest unbought card** of the row goes to the bottom of the trade deck, and the row
     is refilled from the top to `tradeRowSize`; new cards are the youngest.
   - Everyone's log shows the results of contested and uncontested buys with every bid
     ("Alice won Dreadnought for 9, Bob bid 7").
   - No rerolls in this mode.

### 8. Cards
Value guide for first drafts (not a rule; playtests and simulations decide): Produce 1 ≈ 1,
Credits 1 ≈ 1, +1 Action ≈ 1, Draw 1 ≈ 1.5, Assault 1 ≈ 1.5, Reveal/Stealth ≈ 1; minus 1 per action
the card costs, minus a discount for destruction type C.

**Starting deck, 12 cards:** 4× Supply, 4× Trade, 4× Strike (§11; 5 / 3 / 2 before 2026-12-19).

| Card | Colour | Cost | Acts | Effect |
|---|---|---|---|---|
| Supply | Industry | 0 | 1 | Produce 2 |
| Trade | Commerce | 0 | 0 | +1 Credit. Ally: +1 Credit with a Commerce card that is not a Trade (§11; +2 Credits before) |
| Strike | Military | 0 | 1 | Assault 1 |
| Courier | Commerce | 3 | 0 | +3 Credits. Ally: +1 Credit |
| Logistics Hub | Commerce | 3 | 1 | +2 Actions, Draw 1 |
| Command Center | Commerce | 5 | 1 | +2 Actions, Draw 2, +1 Credit |
| Salvage Yard | Commerce | 2 | 1 | Scrap 1 hand card, +1 Credit (action cost since 2026-12-19) |
| Tax Office | Commerce | 4 | 1 | +1 Credit per 2 owned planets (§10) |
| Mining Station | Commerce | 5 | 1 | Equip B: +2 Credits at the end of each round for the next one, no round limit (§10, §11) |
| Exchange | Commerce | 6 | 0 | +4 Credits. Ally: +1 Credit per other Commerce card (§10) |
| Vault | Commerce | 3 | 0 | Keep up to 3 unspent Credits for the next round (§10) |
| Survey Drone | Intel | 4 | 0 | Draw 2 (no action cost, price 4 since 2026-12-19) |
| Sabotage | Intel | 4 | 1 | Destroy enemy equipment on a planet before the battles (§10) |
| Recon Drone | Intel | 2 | 0 | Reveal a planet — or — Stealth on a move |
| Long-range Scanner | Intel | 4 | 1 | Equip B: scan bonus (DDR-007 §3), no round limit (§11) |
| Assembly Line | Industry | 3 | 1 | Produce 3 |
| Mega Forge | Industry | 7 | 1 | Produce 5 (§11) |
| Autofactory | Industry | 5 | 1 | Equip B: 1 unit now and in every round after, no round limit (§11) |
| Shipyard | Industry | 5 | 1 | Equip C: 2 units per round, 4 rounds |
| Production Beacon | Industry | 4 | 1 | Capital Boost — or — Forward Outpost (DDR-009 §7) |
| Raider | Military | 3 | 1 | Assault 1, +1 Credit. Ally: Assault 1 |
| Strike Wing | Military | 4 | 1 | Assault 3 |
| Dreadnought | Military | 7 | 1 | Assault 5 |
| Titan | Military | 9 | 1 | Assault 7 (§10) |
| Blockade | Military | 2 | 1 | A failed attack of 3+ units stops the planet's production next round ([DDR-011](./DDR-011-blockade-card.md)); 1 copy (§11) |
| Shield Generator | Military | 4 | 1 | Equip A: 3 lives, 4 rounds |
| Laser Tower | Military | 5 | 1 | Equip A: 4 lives, 4 rounds, ties go to the defender |
| Planetary Fortress | Military | 8 | 1 | Equip A: 6 lives, 5 rounds, ties go to the defender (§10) |
| Mercenary Contract | Commerce | 3 | 1 | Consumable: +3 units on an own planet |
| Scout Probe | Intel | 1 | 0 | Consumable: Reveal a planet |

Removed cards: Recycle, Recon, Stealth, Fortify, Recycler, Foundry, Industrial Hub, Bombard Frigate, Battle Cruiser
(Courier gets a new effect). Removed keywords: `cycle`, `scrapSelf`, `fortify`
(DDR-009 §1). The default `marketDeck` has 3 copies of each card costing 2–3, 2 of each costing
4–5, 1 of each costing 6 or more, and 1 of each consumable; Recon Drone has 2 and Blockade 1 (§11).

### 9. Bots
Greedy bots play draw cards first, then +Actions cards, then the rest by the DDR-009 §12 target
pickers while actions last; spare actions go to moves, then Muster. In the trade row they bid the
printed cost plus a premium for cards they rate highly (seeded, deterministic).

### 10. Credits expire (option) and the economy ladder
Owner decisions of 2026-12-19. Lobby setting **`creditsExpire`**: on in every Command Deck preset
(Command Deck, Deck + Hill, Deep Space), off in the plain defaults; the host may change it.
1. **Why:** with banked Credits a player saves up for any card, so Credits never limit anything.
   When they expire, a dear card (5 and more) needs a deck that makes that many Credits in one
   round: buying Credit cards becomes an investment of its own.
2. **Rule:** after the round's buys and keyword end-of-round hooks, the bank keeps only the Credits
   granted for the next round: the sector Credit bonus ([DDR-006 §8](./DDR-006-sub-sectors.md)),
   the capital capture reward ([SPEC §3.11](../../prototype/SPEC.md#311-capitals)) and Mining
   Station income; plus up to the amount of this round's Vault plays. Everything else is lost.
   While planning, Credits work as before: bank plus the Credits of this round's plays.
3. The tooltip of the Credits pill tells the player that unspent Credits are lost.
4. **No rerolls** while Credits expire, not even the free ones (owner): a reroll is paid from the
   bank while planning, before the round's Credits arrive, so it could hardly ever be paid. The
   server refuses them and the market shows no reroll button; `freeRerollRounds` and
   `rerollCosts` only apply with banked Credits. The capital relocation (10 Credits) is paid from
   the same round's Credits.
5. **Economy ladder** (card table in §8): Trade (2) → Courier (3) → Tax Office (4, grows with the
   planets) → Mining Station (5, income that an attacker can take away) → Exchange (6, scales with
   Commerce plays). Vault (3) keeps a few Credits on purpose.
6. **Top tier:** Titan (9) and Planetary Fortress (8) are meant to be reachable only with a Credit
   engine.
7. **Sabotage** (keyword `sabotage`): targets a planet that is not the player's. After every play
   of the round, before skirmishes and battles, it destroys the equipment of another player there
   (out of the game), also equipment installed this round. Without enemy equipment the play is
   wasted; the validation never tells whether a hidden planet has equipment. Both players see the
   destruction, only the saboteur sees a wasted play.
8. **Balance changes:** Salvage Yard costs an action (thinning the deck is not free), Survey Drone
   costs none and 4 Credits (with an action it was worse than the Logistics Hub), Mega Forge
   produces 6 (changed again in §11).

### 11. Balance pass (owner decisions of 2026-12-19)
Based on bot simulations (Command Deck preset, 2 players, 12 planets, one seat given an extra copy
of a card; 50 % = the card adds nothing) and the owner's goals: great cards should take time to
reach, and the starting deck is weak on purpose so that scrapping (Salvage Yard) matters.
1. **Starting deck 4× Supply, 4× Trade, 4× Strike** (12 cards): bigger and weaker.
2. **Trade: +1 Credit, Ally +1 Credit with another Commerce card that is not a Trade.** Trades
   alone make 1 Credit each (three make 3, not 6); they grow once other Commerce cards are bought.
   Simulated: the first card of 5+ is bought around round 15 (11.6 before), and Courier and
   Exchange become investments. Trade +1 without an Ally was too poor (more than half the players
   never reached 5 Credits); Trade +2 with 4 copies made the economy richer, not poorer.
3. **Mega Forge: Produce 5, no Ally, 7 Credits.** It won 95 % of the games with one extra copy
   (83 % from round 10); a smaller Produce alone did not fix it, the price keeps it a Credit-engine
   reward.
4. **Autofactory, Mining Station and Long-range Scanner have no round limit** (§4): they stay until
   the planet is lost. Autofactory costs 5 (4 before); in simulations the permanent versions gained
   only a few points of win rate.
5. **Fewer weak cheap cards in the market:** Recon Drone 2 copies (3 before), Blockade 1 (2 before).
6. **Equipment last seen** after a scan expires, and hover text on the map badges (§4).
7. Left as they are (owner): Tax Office (owner rates it strong despite weak simulation numbers),
   Decoder 2 copies in Deep Space.

## Gameplay Implications
- Every card play competes with fleet moves for actions; +Actions and draw cards are the engine.
- Snowballing is possible through draw chains; the capital network and blind bids (weak players win
  ties) hold it back.
- Bids are public after the round, so players learn what the others value.

## Balance concerns (to watch in playtests)
- 3 base actions may make the first rounds slow when a hand holds 3 Supplies and an attack is due.
- Draw chains with two Command Centers may draw the whole deck; watch average hand plays per round.
- Blind bids may drain Credits early; watch the share of uncontested buys at the printed cost.
- With expiring Credits: how early the first card of 5+ is bought, whether Command Center (left at 5
  on purpose) dominates, and whether Vault makes the option toothless.
- §11: whether the 12-card starting deck feels too slow, whether Salvage Yard is bought early
  enough, and whether permanent Autofactories snowball on safe back planets.
- Seat order: in the simulations player 2 wins about 55 % (not a card issue; to look into).

## Open questions
- Should a destroyed type-C card give the attacker anything?
- Should "Retain" come back as a keyword on single cards?
