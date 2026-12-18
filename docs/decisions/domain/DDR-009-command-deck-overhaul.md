# DDR-009: Command Deck Overhaul (Two-Effect Cards, Production Network, Market Rerolls)

- **Status**: Superseded by [DDR-010](./DDR-010-command-deck-rebuild.md) (2026-12-18), except the sections DDR-010 keeps (§2, §5–§7, §9–§11)
- **Date**: 2026-12-17
- **Deciders**: Owner (card game overhaul request of 2026-12-17), drafted by Agent

## Game Mechanic / Balance Problem
The Command Deck of [DDR-004](./DDR-004-command-deck-cards.md) plays flat: a 20-card starting deck
of Supply, Trade and Strike, one effect per card, a hand that grows with the planets, passive
production on every planet and a market that only empties. The owner wants more interesting
decisions now: better starting decks, flexible tactical cards, meaningful production choices and a
better market, while keeping the deterministic simultaneous turn resolution and every important
balance value configurable.

This DDR **changes** DDR-004 §3 (deck, hand and draw), §5 (market) and the Auto Factory of
[DDR-007 §3](./DDR-007-equip-cards-and-colour-combos.md#3-the-starting-set-market-cards), and turns
on space skirmishes ([DDR-003 §10](./DDR-003-combat-and-economy-options.md#10-crossing-fleets-crossingfleets))
in every preset. Everything else in those DDRs stays.

## Considered Options / Formulas
- **More single-effect cards:** more variety, but a dead card stays dead when its target is missing.
- **Two effects per card, one per play (chosen):** every starting card has a primary effect and an
  alternative that is useful when the primary has no target. A play uses one, never both.
- **A universal card play limit or an escalating action tax:** rejected by the owner; plays stay
  free. Only strong effects (Mercenary Contract) cost an action.
- **Production on every planet vs. a capital network (chosen):** passive production now depends on
  where a planet is, which gives the map, the Production Beacon and Muster a meaning.
- **A 5-slot market, special slots, Market planets, location unlocks, card upgrades, Scorched Earth,
  an AI Commander:** out of scope (owner).

## Chosen Mechanic & Justification
Command Deck only (`cardMode: commandDeck`) unless stated. Rule values are lobby settings
(`GameConfig`, [SPEC §5](../../prototype/SPEC.md#5-game-config-tunable-knobs)); card amounts and
prices are data in the card table (`src/engine/cards.ts`), like every card of DDR-004 §4.

### 1. Starting deck and two-effect cards
The default `startingDeck` has **16 cards**. Each card shows "primary — or — alternative"; the
player picks the effect when playing it (a choice bar in the hand; order field `PLAY_CARD.mode`:
`primary` (default) or `secondary`). A card without an alternative rejects `secondary`.

| Colour | Card | × | Primary | Alternative |
|---|---|---|---|---|
| Industry | Supply | 4 | Produce 2 on an own planet | +1 Credit |
| Industry | Autofactory (equipment, §8) | 1 | Install on an own planet | Scrap it: produce 2 at once |
| Commerce | Trade | 2 | +2 Credits | +1 Credit and cycle 1 card |
| Commerce | Recycle | 1 | Remove another hand card for good, draw 1 | Remove itself for good, draw 1 |
| Intel | Recon | 2 | Reveal a planet that is not yours | Cycle 1 card |
| Intel | Stealth | 2 | Attach to a Move: no skirmishes on its route (§2) | Scan a planet next to one of yours |
| Military | Strike | 2 | +1 Assault | Produce 1 on any own planet |
| Military | Fortify | 2 | Prevent up to 2 defender casualties on an own planet | Produce 1 on an own planet |

- **Cycle N:** N other hand cards go to the discard pile and the next refill draws N extra cards
  (§3). **Draw N:** N extra cards at the next refill (DDR-004 §4). **Remove** (Recycle's scrap) takes
  a card out of the game for good.
- **Reveal** (Recon) and **scan** (Stealth's alternative) show the planet live from the next round,
  like a Scan ([SPEC §3.4](../../prototype/SPEC.md#34-visibility-light-fog)); the scan needs a
  planet next to an own planet.
- **Fortify:** in this round's battles on the planet, the first 2 hits on the defenders are
  absorbed (after equipment lives, DDR-007 §2). The owner's log has a Fortify line.
- Draws, cycles and reveals act at the **next** round: the round is resolved simultaneously, so a
  card drawn now could not be ordered any more.
- Colour combos (DDR-007 §4) and card colours stay; a combo counts the keywords of the chosen
  effect.

### 2. Skirmishes on by default, Stealth
- `crossingFleets: skirmish` is the default of **every** new game and preset (Classic too). The
  host can still pick `pass`.
- **Stealth** attaches to one of the player's Move orders of this round (target "from → to"; the
  client picks it by clicking the move's destination). That fleet takes part in **no skirmish** on
  its route, in any round of its flight: it neither fights nor blocks others. It adds no distance,
  ignores no route rule, still fights at its destination, and other fleets on the route still
  skirmish. One Stealth per move.

### 3. Hand
1. **Draw 5** (`baseHandSize`) new cards every round. The planet steps of
   [DDR-008 §3](./DDR-008-experimental-combat-and-deck-parameters.md) are off by default
   (`handSizeSteps: []`); when set, they still add cards.
2. **Keep up to 2** (`maxRetainedCards`) unplayed cards for the next round: the player marks them
   (📌, order `KEEP_CARD`, no action). Every other unplayed card goes to the discard pile at the end
   of the round, before the refill. Played cards are gone from the hand, so a kept card that is
   played is not kept.
3. **Hand limit 7** (`maxHandSize`): kept cards + new draws ≤ 7, so keeping 2 still draws 5.
   **Extra draws** from Draw and Cycle effects come on top, at most 2 (`maxExtraDraws`) per refill.
4. Permanent cards go to the discard pile after a play; the discard pile is reshuffled into a new
   draw pile when the draw pile is empty (DDR-004 §3). No card is lost except by an explicit
   remove (Recycle) or a consumable play (§9).
5. **First hand:** it always holds at least one Supply (if the starting deck has one): the last
   dealt card is swapped with the first Supply of the draw pile.
6. **No universal play limit.** Voluntary discards (DDR-004 §3) stay.

### 4. Card production limit
- Ordinary production cards (Produce effects: Supply, Strike's and Fortify's alternatives,
  Autofactory's scrap, market Produce cards) count against **2 per planet per round**
  (`cardProductionPerPlanet`, 0 = unlimited). It replaces `maxGeneratePerPlanet` for cards.
- Muster (§6), Mercenary Contract (§11), passive production (§5) and equipment production (§8) have
  their own counters and never use these slots. The combo bonus of a Produce play is part of that
  play.
- Card plays cost no action; only an explicit **Action** effect (Mercenary Contract) uses one.

### 5. Passive production: the capital network
- Passive production (`productionRate`, once per round, same place in the round order) goes only
  to the player's own planets within **`capitalProductionRadius` (1)** route steps of their capital
  (`homePlanetId`), the capital included. Distance is graph distance over the routes, in either
  direction. Planets outside the network produce nothing passively; equipment and cards still
  work there.
- Enemy and neutral planets are never part of a network, and a planet in the network does not
  link others (the radius counts steps over any planet, the owner only decides who produces).
- A player who does not hold their capital has no base network (only a Beacon's, §7).
- `capitalProductionRadius: -1` restores the old rule (every own planet produces).
- The planet panel says whether a planet is in the capital's network, a Beacon's or none.

### 6. Muster
- A basic action of the Command Deck (the Generate of DDR-004 is still off): **1 action, +1 unit**
  (`musterUnits`) on any own planet, inside or outside the network, **once per planet per round**.
  Not on a contested or recently conquered planet (like production).
- Its own counter: Supply + Supply + Muster on one planet is allowed (2 + 2 + 1 = 5 units before
  combos).

### 7. Production Beacon
- Market equipment card (Industry, cost 4). Two effects:
  - **Capital Boost** (primary): the capital network's radius becomes `beaconCapitalRadius` (2).
  - **Forward Outpost** (alternative): a temporary network of radius `beaconOutpostRadius` (1)
    around another own planet (not the capital).
- It lasts **`beaconRounds` (2) production rounds**, the round it is played in included, then goes
  to the discard pile. It also ends, to the discard pile, when its planet (the capital for Capital
  Boost) changes owner. While active it is out of the deck cycle.
- **At most one active Beacon per player.** It is stored per player, not as planet equipment, so it
  does not take the planet's equipment slot (DDR-007 §1).
- Planets already in the base network do not count again: a planet produces at most once. A
  Beacon adds at most `beaconMaxExtraPlanets` (3) planets per round, nearest first (route steps
  from the Beacon's centre), then by planet id: deterministic.

### 8. Autofactory
- Replaces the Auto Factory of DDR-007 §3 (no coin flip any more): installed on an own planet it
  produces **1 unit at once** (in the install round's production step) and 1 in each of the next 3
  rounds, **4 in total** (`rounds: 4`), then returns to the discard pile. Lives (3), one equipment
  per planet and the other rules of DDR-007 §1–§2 stay. Its production is equipment production:
  outside the card production limit and outside the network.
- Its alternative scraps it for 2 units at once; that **is** an ordinary production card (§4).

### 9. Card categories
| Category | After a play | Examples |
|---|---|---|
| Permanent | Discard pile, back in the cycle | Supply, Trade, Strike, market cards |
| Consumable | Removed from the game; buy it again | Mercenary Contract |
| Equipment | Installed, out of the cycle while active, then discard pile | Autofactory, Production Beacon, Laser Tower |

Cards, the zoom and the gallery show the category. Bought cards go to the discard pile.

### 10. Market
- Still **3 personal offers** (`marketOffers`), bought offers replaced at the next round (DDR-004
  §5). Permanent copies stay limited by the room's `marketDeck` counts.
- **A consumable's market copy stays:** buying it puts a copy in the own deck and leaves the card
  in the market deck, so it can be bought again and again.
- **Never dry:** when the own market deck has fewer cards than offer slots, it is restocked with
  copies of the room's consumable cards (default: Mercenary Contract) before the offers are drawn.
  A room without consumables in its market deck keeps the old behaviour.
- **Reroll** (🎲, any time while planning, not an order): new offers at once from the own market
  deck, same slot count, queued buys are dropped. In rounds 1–`freeRerollRounds` (5) the first
  reroll of a round is free. Paid rerolls cost `rerollCosts` (2, 4, 8, 16, then 16 each); from
  round 6 every reroll is paid, also for a player who holds their capital. The price count restarts
  every round. The hand bar shows the next price and the free rerolls left.
- A reroll is a pure server step with its own seeded rng (seed, round, seat, reroll count), so it
  is deterministic and never shifts other dice. It changes the state the round starts from; the
  round history records the state at resolution, so replays stay exact.

### 11. Mercenary Contract
- Market consumable (Commerce, cost 2 to buy). Play: **pay 4 Credits and 1 action**, **+3 units**
  on an own planet that may produce, in the production step. Consumed.
- Outside the card production limit and the Muster limit: Supply + Supply + Muster + Mercenary on
  one planet gives 2 + 2 + 1 + 3 = 8 units (before combos). Credits gained by cards played earlier
  the same round count toward the 4.

### 12. Bots
Greedy bots ([DDR-004 §8](./DDR-004-command-deck-cards.md#8-bots)) try each card's primary effect,
then its alternative, with a target picker per target kind; spend leftover actions on Muster
(front planets first); keep their two dearest unplayed cards; and buy as before.

## Gameplay Implications
- Planets far from the capital are worth holding for position, not income: expansion needs Muster,
  Beacons, Autofactories or Supply cards to pay off. Expect slower snowballing.
- Keeping 2 cards and cycling make hand management a real choice; Recycle thins the deck.
- Skirmishes everywhere make Stealth the counter for crossing fleets.
- Credits now have three sinks: buys, rerolls and Mercenary Contracts.

## Balance concerns (to watch in playtests)
- **Supply value:** with the Industry combo, two Supplies on one planet give 6 units; with Muster and
  a Mercenary Contract one planet can get 9+ per round. The per-planet limit holds the cards, not
  the planet's total.
- **Radius 1 may be harsh on big maps:** a player who loses the capital has no passive income at
  all. Watch comeback rates; `capitalProductionRadius` is the knob.
- **Mercenary Contract** (4 Credits + 1 action for 3 units) is cheaper per unit than paid rerolls
  and may become the only Credit sink late in a game; restocking makes it always available.
- **Fortify** absorbs 2 hits per battle and per card; two Fortifies on one planet stack.
- Bot simulations (20 two-player games) hit the round limit about as often as before the overhaul
  (95% vs. 90%); the greedy bots rarely finish a game in either version.

## Open questions
- Should a lost capital move the network to another planet (e.g. the oldest own planet)?
- Should the Beacon's extra planets be chosen by the player instead of nearest-first?
