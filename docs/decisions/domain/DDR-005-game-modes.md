# DDR-005: Game Modes (King of the Hill, Limited Moves, Mode Presets)

- **Status**: Accepted
- **Date**: 2026-12-15
- **Deciders**: Playtest group (user decisions Q66 and Q70 of 2026-12-15), drafted by Agent

## Game Mechanic / Balance Problem
Every game today ends by elimination or by planet count at the round limit, and the action budget
always grows with the planet count. The playtest group wants a few distinct **game modes** that can
be picked in the lobby like the existing presets, and combined. First set: King of the Hill,
Limited Moves and Command Deck ([DDR-004](./DDR-004-command-deck-cards.md)). Capture the Flag
comes later.

## Considered Options / Formulas
- **Modes as separate rule sets:** clear, but modes cannot be combined.
- **Modes as bundles of lobby settings (chosen):** a mode is a preset that sets a few settings on
  top of the New rules ([DDR-003](./DDR-003-combat-and-economy-options.md)); combinations are just
  more presets, and players can still change single settings afterwards.

## Chosen Mechanic & Justification

### 1. Victory condition setting
New lobby setting `victoryCondition`:
- `"elimination"` (today): last player standing; at `maxRounds` the ranking by planets, then units.
- `"hill"`: King of the Hill (2). Elimination still wins at once.

### 2. King of the Hill
- The map generator places a **Hill** planet in the centre of the map, linked to the nearest
  planets, as far from every home planet as possible. It starts neutral with `hillStartForces`
  (default 10) and is drawn with a crown marker.
- At the end of every round (after battles and production), the owner of the Hill gets **1 point**,
  if the Hill is not contested. Points are public.
- The first player to `hillPointsToWin` (default 10) wins. At `maxRounds` the most points win;
  ties fall back to the normal ranking.

### 3. Limited Moves
New lobby setting `actionBudgetMode`: `"perPlanet"` (today: planets × `actionsPerPlanet`) or
`"fixed"`: every alive player has exactly `fixedActions` (default 3) actions per round, however
many planets they own. A fixed budget makes every move count and slows down a runaway leader.

### 4. Presets
The preset dropdown gets the modes, each on top of the New rules:

| Preset | Settings |
|---|---|
| Command Deck | `cardMode: commandDeck` |
| King of the Hill | `victoryCondition: hill` |
| Limited Moves | `actionBudgetMode: fixed`, `fixedActions: 3` |
| Deck + Hill | Command Deck and King of the Hill together |

Classic and New rules stay as they are. Custom presets (saved in the browser) keep working.

## Gameplay Implications
- King of the Hill forces contact in the middle instead of slow expansion at the edges, and gives
  games a clear end before the round limit.
- Limited Moves turns the game into a few sharp decisions per round; with Command Deck, cards stay
  free, so the deck carries more of the game.
- Edge cases: a Hill under siege scores for nobody; the Hill counts as a normal planet for hand
  size and production; with `fixed` budget an eliminated player has 0 actions.

## Open questions
- **O1 (assumption, implementation 2026-12-15):** "linked to the nearest planets" is implemented as
  one route each way to the same planet of every player's sector: the non-home planet of the sector
  closest to the centre. The sectors are rotations of each other, so the map stays fair
  (`isMapFair`). The Hill has id `hill`, the name "The Hill" and the normal passive production.
- **O2 (assumption):** a Hill win is checked after elimination: if a player is eliminated and
  another reaches the points in the same round, the elimination victory comes first. Only the Hill
  owner scores, so two players never reach the target in the same round.
- **O3 (assumption):** at `maxRounds` the ranking is Hill points, then planets, then units; a tie in
  all three is a draw.

## Later
Capture the Flag (home planet as flag, or a flag carried by fleets), more victory conditions.
