# DDR-007: Equip Cards and Colour Combos

- **Status**: Accepted; §1 (where a card goes), §3 and §4 superseded by [DDR-010](./DDR-010-command-deck-rebuild.md) (2026-12-18)
- **Date**: 2026-12-15
- **Deciders**: Owner (design approved as task 7 of 2026-12-15), drafted by Agent

## Game Mechanic / Balance Problem
Every Command Deck card ([DDR-004](./DDR-004-command-deck-cards.md)) acts once and is gone. The
owner wants cards that shape a planet for a while (a scanner, a factory, a defence tower) and a
reason to build a deck around one colour. Both must fit the keyword handler registry of
[DDR-004 §4](./DDR-004-command-deck-cards.md#4-card-effects-keywords): new handlers, no special
cases in the round code.

## Considered Options / Formulas
- **Equipment as permanent planet upgrades:** strong snowballing; a card would leave the deck for
  good. Rejected: equip cards come back.
- **Equipment that adds defending units:** simple, but then it is only Produce in disguise.
- **Equipment with lives that take hits first and a limited duration (chosen):** a temporary shield
  with a side effect; it costs a card slot while it lies on the planet and returns to the deck.
- **Combos as separate combo cards:** more card text. **Combos as a colour rule (chosen):** every
  card carries an optional combo line; playing 2+ cards of one colour in a round triggers it.

## Chosen Mechanic & Justification

### 1. Equip cards
1. A card type **equip** (keyword `equip`, card table field `equip: { effect, lives, rounds }`).
   It is played by dragging it onto an **own planet** (or click, then the planet), costs no action.
2. **At most one equip card per planet.** A play on a planet that already has equipment at the
   start of the round, or that got one earlier in the same round's plays, is rejected. The owner
   cannot replace or remove equipment.
3. The card lies on the planet from the start of resolution of the round it is played in: it acts
   in that round's battles, production and scans. It is **out of the hand, the draw pile and the
   discard pile** while it lies there; the card gallery lists it as "equipped on X".
4. It leaves the planet for its **owner's discard pile** (never scrapped) when:
   - its **lives reach 0** in a battle (at once, it no longer acts later in that round);
   - the **planet changes owner** (conquered or neutralized): checked at the end of the round; from
     the moment the owner changes it no longer acts (e.g. against a second attacker in the same
     round);
   - its **rounds run out**: `rounds` counts the round it is played in, so a 3-round card acts in
     rounds r, r+1 and r+2 and leaves at the end of round r+2.
5. **Lives** (2–6 per card) are the same for every effect, see §2.

### 2. Lives: hits on the defender go to the equipment first
In a battle on an equipped planet, every hit the attackers deal to the defending units is taken by
the equipment first, 1 life per hit, like extra defending units that always die first. The
equipment has **no dice of its own** and does not count as a defender for the number of dice or
duels; a planet with 0 defending units is taken without an exchange, equipment or not.

Exactly where it hooks (`BattleHooks.absorbDefenderHits`, `src/engine/combat.ts`): after the dice
of one exchange are rolled and compared, **before its losses are applied**:
- Risk to the end (`resolveBattle`): per roll, on the roll's defender losses.
- Planet battles with the Duel model or sieges (`resolvePlanetBattle`): one attacker colour — per
  exchange, on the exchange's defender losses (Duel or Risk roll); several colours, Duel — per 1v1
  duel, in turn order; several colours, Risk — per colour's roll.
Not affected: Assault bombardment and the sector Defence bonus (before the first exchange),
crossing skirmishes in space and the retreat fire. The kills credited to an attacker in the log
count only units, not lives.

### 3. The starting set (market cards)
> **Changed by [DDR-009](./DDR-009-command-deck-overhaul.md#8-autofactory) on 2026-12-17:** the Autofactory makes 1 unit at once and 1
> in each of the next 3 rounds (no coin flip) and is in the starting deck.

| Card | Colour | Cost | Lives | Rounds | Effect |
|---|---|---|---|---|---|
| Long-range Scanner | intel | 4 | 4 | 3 | The own Scan from this planet reaches 1 route step further; in Deep Space +1 unit for Survey and Scan and a free Scan each round ([DDR-012 §4a](./DDR-012-deep-space-mode.md#4a-long-range-scanner-owner-decision-2026-12-19)) |
| Auto Factory | industry | 3 | 3 | 3 | 50% chance of +1 unit on this planet in the production step (seeded rng); blocked like production |
| Laser Tower | military | 5 | 5 | 4 | **Defender's edge** in battles on this planet |

- **Defender's edge** (`BattleHooks.defenderEdge`): Duel model — a tie between an attacking and a
  defending unit is a defender win (the attacking unit dies, no 50/50). Risk model — equal dice
  already go to the defender, so the defender rolls **one extra die and drops the lowest** (it
  still compares at most 2 dice). This was picked as the cleanest Risk variant: it keeps the
  number of comparisons and only improves the defender's dice.
- Auto Factory: the roll is made when the round's production orders are gathered (right after the
  card plays, own rng stream from the round seed); a planet that is contested, recently conquered
  or lost produces nothing, like any production.
- The equip cards are market cards with **0 copies in the default market deck** (the default deck
  is unchanged); the host adds them in the Deck setup. The **Command Deck preset** adds 1 copy of
  each.
- Each effect is a handler in `EQUIP_EFFECTS` (`src/engine/equip.ts`) with hooks (`scanRadius`,
  `production`, `defenderEdge`); the `equip` keyword handler forwards the round's timing hooks to
  it. The round code only calls keyword hooks (`battle`, `scanRadius`, `production`,
  `endOfRound`).

### 4. Colour combos
1. Every card may carry a **combo effect** (card table field `combo`, keyword amounts like the
   card's effects). Without it the colour's default applies: **military +1 Assault, industry +1
   Produce, commerce +1 Credits, intel +1 Draw**; `combo: {}` means none.
2. If a player plays **2 or more cards of the same colour** in one round, **every** played card of
   that colour applies its combo effect too, once per card (3 military cards: 3 × +1 Assault).
3. A combo keyword that needs a target uses **the card's own target** for that keyword: +1 Assault
   on the card's Assault target, +1 Produce on its Produce target. A card without that keyword
   skips the combo (e.g. Laser Tower, Auto Factory).
4. Combos run through the same keyword hooks: they are booked at validation (combo Credits pay for
   the same round's buys) and applied right after the round's card plays. A combo Produce does not
   count toward `maxGeneratePerPlanet`.
5. A `CARD_COMBO` log event per player and colour, seen only by that player (and the DEV view).
6. The cards show their combo line; the hand bar hints when one more card of a colour would
   trigger a combo and marks the cards that would.

### 5. Hidden information
- Equipment is hidden like forces: a player sees a planet's equipment (card, lives, rounds left)
  only where the planet's forces are **live**-visible to them: own planet, an active Scan, own
  landed units in a siege. Combat intel (a snapshot) shows none. The DEV view shows all.
- The map shows a small shield badge with the lives on equipped planets the viewer can see; the
  planet panel names the card, its lives, rounds left and effect.
- Hits on equipment are logged for its owner and the attackers of that battle; equipment leaving
  a planet only for its owner. Combos only for the player.

### 6. Bots
Bots play an equip card on their **most threatened own border planet without equipment**: the
most visible enemy units on neighbouring planets (an unknown count counts 1) plus landed attackers,
then the fewest own units. Combos happen as the bots play their cards; they do not plan for them.

## Gameplay Implications
- A Laser Tower on a border planet buys time; attackers may wait it out (4 rounds) or overwhelm it.
- Equip cards thin the deck while they lie on a planet and come back later; strong in long games.
- One-colour decks get a steady bonus; the default combos are small (+1) to keep mixed decks viable.

## Open questions
- **O1 (open):** whether lives should also absorb Assault bombardment.
- **O2 (open):** balance of the costs and lives after playtests.
