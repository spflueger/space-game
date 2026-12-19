# DDR-011: Blockade Card

- **Status**: Accepted
- **Date**: 2026-12-19 (rule of 2026-12-16, ported from the `feat/deep-space` branch)
- **Deciders**: Owner (session answers Q6 of 2026-12-16 and the port decision of 2026-12-19), drafted by Agent

## Game Mechanic / Balance Problem
With sieges off by default ([DDR-003 §4](./DDR-003-combat-and-economy-options.md#4-sieges-exchangesperround-0))
every battle is decided in its round, so a failed attack leaves nothing behind. The owner wants the
old "no production while under attack" effect back as an optional card instead of a rule.

## Considered Options / Formulas
- **Blockade on any attack** vs **only on a failed attack (chosen)**: a won attack takes the planet,
  so there is nothing to block.
- **A minimum attack size (chosen, 3 units)**: a single unit thrown at a planet must not block it.
- **Copies by cost** ([DDR-010 §8](./DDR-010-command-deck-rebuild.md#8-cards), 3 for a 2-Credit card)
  vs **2 copies (chosen, owner)**: the card should stay rare.
- The plain and ★ card versions of the branch are **not** ported: DDR-010 §5 removed colour combos.

## Chosen Mechanic & Justification
Command Deck only (`cardMode: commandDeck`).
1. Card **Blockade**: Military, cost 2 Credits, 1 action (DDR-010 §2), keyword `blockade` 1, no Ally
   bonus, permanent. 2 copies in the default market deck (`marketDeck`, a lobby setting); 1 copy
   since the balance pass of [DDR-010 §11](./DDR-010-command-deck-rebuild.md#11-balance-pass-owner-decisions-of-2026-12-19).
2. Played on a planet that is not the player's own (target kind `attackPlanet`).
3. If the player attacks that planet in the same round with **at least 3 units** (counted before
   the first exchange, before Assault and other pre-battle effects) and the planet is **not** theirs
   after the battles, the planet produces nothing in the next round: no passive production, no
   Generate, no Produce cards (the conquest delay of DDR-003 §7 uses the same block). A neutral
   planet is not blocked (it produces nothing anyway).
4. Otherwise the play is wasted (logged to the player); if the attack took the planet, nothing is
   logged. The block is logged to the attacker and the planet's owner.
5. Bots play it on their biggest attack of 3+ units.

## Gameplay Implications
- A lost attack still costs the defender a round of production, without multi-round battles.
- With passive production off by default (DDR-003 table), the block mainly stops Produce cards and
  Generate on the planet.
