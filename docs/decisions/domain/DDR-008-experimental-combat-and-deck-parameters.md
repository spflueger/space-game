# DDR-008: Experimental Combat and Deck Parameters

- **Status**: Accepted; §3 superseded by [DDR-010](./DDR-010-command-deck-rebuild.md) (2026-12-18)
- **Date**: 2026-12-15
- **Deciders**: Owner (approved as task 8 of 2026-12-15), drafted by Agent

## Game Mechanic / Balance Problem
The owner wants to try rule variants (other duel ratios, tie rules, Risk dice, hand growth, market
size) without asking for code changes. The variants must not change any existing game: every new
setting defaults to the current rule.

## Considered Options / Formulas
- **Addendum to [DDR-003](./DDR-003-combat-and-economy-options.md):** would mix proven options
  with untested ones.
- **A separate DDR for experimental parameters (chosen):** one place for what is "for trying out",
  so promoted variants can later move into DDR-003 / DDR-004 and the rest be dropped.

## Chosen Mechanic & Justification
All settings sit in the lobby section **Advanced (experimental)** (folded by default; "for trying
out rules; defaults = current game rules"). The built-in presets do not set them; custom presets
save, export and import them. The lobby summary says "Experimental rules: on" when any differs from
its default. The server validates the ranges.

### 1. Duel model ([DDR-003 §3, §5](./DDR-003-combat-and-economy-options.md#3-duel-model-one-attacker))
1. **`duelMaxRatio`** (1–5, default 2): in an exchange between two sides, each unit of the smaller
   side faces up to X enemy units while the other side has more. `used = min(big, X × small)`
   units of the bigger side take part, spread round-robin over the `small` duels:
   each duel gets `floor(used / small)` dice, the first `used mod small` duels one more. The best
   die of the bigger side counts against the single die. X = 2 gives exactly the original rule
   (the first `big − small` duels 2 v 1, the rest 1 v 1, same dice in the same order). X = 1:
   only 1 v 1. Used in planet battles with one attacker and in space skirmishes; battles with
   several attackers stay 1 v 1 per defending unit (DDR-003 §5).
2. **`duelTieRule`** (default `coin`): what a tied duel does in **planet battles** (one attacker and
   several attackers): `coin` 50/50 both or neither unit dies, `defender` the attacking unit dies,
   `attacker` the defending unit dies, `both`, `none`. A Laser Tower's defender's edge
   ([DDR-007 §3](./DDR-007-equip-cards-and-colour-combos.md#3-the-starting-set-market-cards))
   overrides it: ties go to the defender. Space skirmishes and fights between attackers on an
   undefended planet keep `coin`: there is no defender there.

### 2. Risk model ([DDR-002](./DDR-002-dice-combat-resolution.md), DDR-003 §2)
1. **`riskAttackerDice`** (1–4, default 3) and **`riskDefenderDice`** (1–3, default 2): most dice
   per roll; each side rolls `min(dice, units)`, the highest dice are compared in pairs.
2. **`riskDieSides`** (2–20, default 6). At 6 the dice come from the same rng call as before, so
   seeded games stay identical; other values draw `int(1, sides)`.
3. **`riskTieRule`** (default `defender`): who wins equal dice; `attacker` gives ties to the
   attacker. With a Laser Tower the defender keeps ties whatever the rule (and rolls its extra die).
4. Used in planet battles (to the end and in sieges). Space skirmishes keep their own Risk rule
   (2 dice each side, 50/50 ties, DDR-003 §10).

### 3. Command Deck ([DDR-004 §3, §5](./DDR-004-command-deck-cards.md#3-deck-hand-and-draw))
1. **Min hand size** is the existing `baseHandSize` (Command Deck section), not a new field.
2. **`handSizeSteps`** (default 7, 10, 14, 19, 25; edited as a comma list, up to 20 increasing
   planet counts 1–1000): the hand is `baseHandSize` + one card per step the owned planets reach,
   capped by `maxHandSize`. The steps are absolute: unlike the old formula they no longer move
   with `baseHandSize` (with the default base 5 nothing changes).
3. **`marketOffers`** (1–6, default 3): personal market offers per round.

## Gameplay Implications
- Every game with default settings plays exactly as before (seeded regression tests compare whole
  bot games with and without the fields).
- Odd combinations are allowed on purpose (e.g. 4 attacker dice against 1 defender die); the
  owner judges them in play.

## Open questions
- **O1 (open):** which variants to promote into DDR-003 / DDR-004 after playtests.
