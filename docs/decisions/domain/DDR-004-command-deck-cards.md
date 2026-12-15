# DDR-004: Command Deck (Deck-Building Card Mode)

- **Status**: Accepted (card list may still change after the card review, see O3)
- **Date**: 2026-12-15
- **Deciders**: Playtest group (user decisions Q63–Q70 of 2026-12-15), drafted by Agent

## Game Mechanic / Balance Problem
GENERATE is the only economic choice in a round, so rounds feel the same and there is little to
plan ahead. The playtest group wants a deck-building layer in the genre of trading and
deck-building card games: every player has an own deck, draws a hand each round, plays cards to
produce units and to win battles, and buys better cards from a market with a resource. It must
stay simple for a first version. Unit types, defence towers, city development and technology ages
are wanted later and are out of scope here (see "Later").

## Considered Options / Formulas
- **Shared draw pile, no buying:** simple, but no deck building and no long-term plan.
- **Real deck building, shared market row:** the genre classic, but all players act at the same
  time, so two players could buy the same market card in one round.
- **Real deck building, personal offers (chosen):** each player has an own deck and sees own
  market offers. No buy conflicts, same feel.

## Chosen Mechanic & Justification

### 1. Setting and scope
- New lobby setting `cardMode`: `"off"` (today's game) or `"commandDeck"`. Classic and New rules
  keep `off`; the new **Command Deck** preset ([DDR-005](./DDR-005-game-modes.md)) turns it on.
- With `commandDeck`, the **GENERATE order does not exist**: units come from passive production
  (unchanged) and from cards. `autoGenerate` is ignored. SCAN and SEND_FORCES stay **actions**
  with the normal budget. **Playing a card costs no action.**
- Everything else (combat model, sieges, retreat, production timing, conquest delay) works as in
  [DDR-003](./DDR-003-combat-and-economy-options.md).

### 2. Resource: Credits
- The resource is called **Credits** (the general term; a themed name such as a space gold may replace it later, see O1). Credits come from cards
  only and are **banked**: unspent credits carry over to the next round. Banking is kinder with
  simultaneous rounds, where a player cannot react to what the others buy.

### 3. Deck, hand and draw
- **Starting deck, 20 cards:** 10× *Supply* (Produce 1), 6× *Trade* (Credits 1), 4× *Strike*
  (Assault 1). Shuffled with the game's seeded rng.
- **Hand size** grows with the number of owned planets, with a minimum of 5 and growing gaps:

  | Planets owned | 1–6 | 7–9 | 10–13 | 14–18 | 19–24 | 25+ |
  |---|---|---|---|---|---|---|
  | Hand size | 5 | 6 | 7 | 8 | 9 | 10 |

  Formula: start at `baseHandSize` (5); the next card needs 2 more planets than 5, the one after
  3 more, then 4, 5, … Capped by `maxHandSize` (default 9). Both are lobby settings.
- **Refill:** at the start of every round the hand is filled up **to** the hand size from the draw
  pile. Unplayed cards **stay in the hand** (a good card can be kept), but they take a slot, so
  keeping cards means drawing fewer new ones. When the draw pile is empty, the discard pile is
  shuffled into a new draw pile.
- Played cards go to the discard pile. Bought cards go to the discard pile (they appear after the
  next reshuffle).

### 4. Card effects (keywords)
A card has a name, a cost, a colour (for the look only in this version) and one or more effects:

| Keyword | Target | Effect |
|---|---|---|
| **Produce N** | an own planet | +N units on that planet at the production step. Blocked like production: contested planet (if `siegeBlocksPlanet`), conquest delay. Counts toward `maxGeneratePerPlanet` (one Produce card = one use) |
| **Assault N** | a planet where the player fights this round (arriving attack or own landed units in a siege) | Before the first exchange of that planet battle, N defending units are destroyed (bombardment). Wasted if the player does not fight there |
| **Credits N** | — | +N credits to the bank |
| **Draw N** | — | Next round's refill draws N extra cards, even above the hand size |
| **Scrap 1** | a card in the player's hand | That card is removed from the game (makes the deck leaner) |

A card with two keywords gets a target for each keyword that needs one.

### 5. Market
- Every player sees **3 personal offers** each round, drawn with the seeded rng from the market
  pool (unlimited copies). Offers are renewed every round.
- **BUY_CARD** order: pay the cost from the bank (credits gained from cards played in the same
  round count). Several buys per round are allowed while credits last. Buying costs no action.
- **Market pool, first version (12 cards):**

  | Cost | Card | Effects |
  |---|---|---|
  | 2 | Assembly Line | Produce 2 |
  | 2 | Courier | Credits 2 |
  | 2 | Raider | Assault 1, Credits 1 |
  | 3 | Foundry | Produce 2, Credits 1 |
  | 3 | Strike Wing | Assault 2 |
  | 3 | Recycler | Credits 1, Scrap 1 |
  | 4 | Industrial Hub | Produce 3 |
  | 4 | Bombard Frigate | Assault 3 |
  | 4 | Survey Drone | Credits 1, Draw 2 |
  | 5 | Battle Cruiser | Assault 2, Produce 2 |
  | 6 | Dreadnought | Assault 4 |
  | 6 | Mega Forge | Produce 4 |

### 6. Place in the round order
Cards are submitted with the orders (PLAY_CARD with card id and targets) and validated against the
hand at round start. In the round ([DDR-001](./DDR-001-turn-structure-and-phases.md), DDR-003):
1. Validation: Credits and Scrap targets are booked, Draw is noted.
2. Assault: inside the planet battle step, before the first exchange, after crossing skirmishes.
3. Produce: at the production step (before or after the battles, per `productionTiming`).
4. Buys: at the end of the round, after production.
5. Refill for the next round: at the very end, after the victory check.

### 7. Hidden information
Hand, deck, discard pile, offers and bank are private and leave the server only for their owner
(same rule as the DEV view, SPEC §3.7). Opponents see played cards only where the log already shows
the effect (an Assault in the battle event of the defender's planet). The DEV view shows all.

### 8. Bots
Simple rules: Produce on the own planet nearest to an enemy, Assault where the bot attacks, buy the
most expensive affordable card (Produce cards first while the bot owns few planets).

## Gameplay Implications
- Production becomes a choice of *where* and *when*, with a long-term deck plan on top.
- Assault cards make an attack on a strong planet possible without huge fleets; defenders answer
  with Produce on threatened planets.
- More planets mean a bigger hand, with diminishing returns, so a runaway leader grows slower.
- Edge cases: an empty draw and discard pile draws nothing; a Produce on a planet lost in the same
  round is void (with production after battles) or goes to the round-start owner (before battles,
  as DDR-003 §8); Assault larger than the defenders just clears the planet before the exchange.

## Open questions
- **O1 (decided Q68):** the resource is called Credits for now; a themed "space gold" name may
  replace it later. The name lives in one place in the code.
- **O2 (decided Q69):** refill up to the hand size, as in 3.
- **O3 (open):** the card list, the starting deck 10 / 6 / 4 and the market prices are first
  guesses. The playtest group reviews the cards in a card sampler; the cards are data in one table,
  so the list can change without touching the rules.

## Later (out of scope)
Unit types, defence towers, city development, technology ages; colour synergies (bonus for two
cards of one colour); a shared market row.
