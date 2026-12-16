# DDR-009: Sieges Off by Default, Blockade Card, Plain and ★ Card Versions

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: Owner (session answers Q5, Q6, Q10, Q15 of 2026-12-16), drafted by Agent

## Game Mechanic / Balance Problem
- Sieges ([DDR-003 §4](./DDR-003-combat-and-economy-options.md#4-sieges-exchangesperround-0)) make
  battles drag over several rounds. The owner prefers battles decided in one round, with the
  "no production while under attack" effect as an optional card instead.
- With every card carrying its colour combo ([DDR-007 §4](./DDR-007-equip-cards-and-colour-combos.md#4-colour-combos)),
  players get too many Credits.

## Considered Options / Formulas
- **Remove the siege code** vs **sieges off by default (chosen, Q5)**: the owner may want them back.
- **Blockade on any attack** vs **only on a failed attack (chosen, Q6)**: a won attack takes the
  planet, so there is nothing to block.
- **One ★ copy per card** vs **half plain, half ★ (chosen, Q10)**.
- **Only ★ cards trigger a combo** vs **every card of the colour counts, only ★ cards add their
  bonus (chosen, Q15)**.

## Chosen Mechanic & Justification

### 1. Sieges off by default
The New rules preset (and so every mode preset) sets `exchangesPerRound` to `0`: every battle is
fought to the end in its round. Any value from 1 brings sieges back as before; nothing else of
DDR-003 §4 changes.

### 2. Plain and star card versions
1. Every card without an equip effect and without an own combo exists twice: the **plain** card
   (no combo) and the **★ version** (id + `Star`, name + " ★") with its colour's default combo,
   costing **1 Credit more**. Both show the same art.
2. The default decks are split half and half: n copies become ⌈n/2⌉ plain and ⌊n/2⌋ ★ (starting deck
   5 Supply + 5 Supply ★, 3 Trade + 3 Trade ★, 2 Strike + 2 Strike ★). The host changes the split
   with the deck counts in the lobby.
3. A combo still needs 2+ played cards of one colour; plain cards count toward the 2, but only the
   ★ cards add their combo effect.

### 3. Blockade
1. Card **Blockade** (military, cost 2, keyword `blockade` 1, no combo), 2 copies in the default
   market deck. Played on a planet that is not the player's own.
2. If the player attacks that planet in the same round with **at least 3 units** (counted before
   the first exchange) and the planet is **not** theirs after the battles, the planet produces
   nothing in the next round (no production, Produce or Generate; like the conquest delay of
   DDR-003 §7). A neutral planet is not blocked (it produces nothing anyway).
3. Otherwise the card is wasted (logged to the player); if the attack took the planet, nothing is
   logged. The block is logged to the attacker and the planet's owner.
4. Bots play it on their biggest attack of 3+ units.

## Gameplay Implications
- Combos become a choice: ★ cards cost more but pay back when played together.
- Blockade makes a lost attack still worth something, without multi-round battles.
- Old custom presets and imported decks keep working: the plain card ids are unchanged, but those
  cards lose their combo.
