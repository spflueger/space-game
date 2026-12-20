# DDR-013: Market Phase and Fanned Hand

- **Status**: Accepted
- **Date**: 2026-12-20
- **Deciders**: Owner (planning session of 2026-12-20), drafted by Agent

## Game Mechanic / Balance Problem
In the Command Deck the map orders, the card plays and the buys share one planning window. The
screen has to show the map, the hand and the market at once, which is crowded, worst on phones,
and players lose focus. The owner wants a fixed structure: first command, then buy.

## Considered Options / Formulas
1. **Market before resolution:** command phase, then market phase, then the round resolves.
   Buys stay blind to the round's outcome; resolution is unchanged.
2. **Market after resolution:** the round resolves, then players buy knowing the result. Needs
   a second resolution step and changes when Credits expire and the hand refills.
3. **Sequential buying** (one player after another): rejected, the game keeps simultaneous moves.

## Chosen Mechanic & Justification
Option 1 (owner decision of 2026-12-20). Structure without new resolution rules: the round still
resolves once ([DDR-001](./DDR-001-turn-structure-and-phases.md)), with every order of both phases.

### 1. Phases of a round (Command Deck only)
1. **Command phase:** map orders and card plays (including instant draws,
   [DDR-010 §3](./DDR-010-command-deck-rebuild.md#3-instant-draws)). No buys, no rerolls. Ends when
   every present human is ready or the round timer (`roundDurationSeconds`) runs out.
2. **Market phase:** buys only (`BUY_CARD`, rerolls in the personal market, bids in the trade row).
   The command orders are locked. Its own, shorter timer: **`marketDurationSeconds`** (default 30).
   Ends when every present human is ready again or the timer runs out.
3. **Resolution** as today, with the command orders and the buys together. Then the next round
   starts with a command phase.

### 2. Credits
Every card, Credit cards included, is played in the command phase. The market spends the bank
plus the Credits of this round's plays, as before. Credits still expire at resolution
([DDR-010 §10](./DDR-010-command-deck-rebuild.md#10-credits-expire-option-and-the-economy-ladder)),
and the hand still refills at resolution ([DDR-010 §1](./DDR-010-command-deck-rebuild.md#1-hand)).

### 3. Market modes
Both modes stay ([DDR-010 §7](./DDR-010-command-deck-rebuild.md#7-market-modes)): the personal
market and the trade row with blind bids. Everyone buys at the same time.

### 4. Readiness, pause, skips
- Readiness and pause work in both phases as in [SPEC §6](../../prototype/SPEC.md#6-round-loop);
  ready is cleared when the market phase starts.
- No market phase without the Command Deck (`cardMode: off`), and none when no present human is
  left (bots buy at resolution as before).

### 5. Screens
- **Command phase:** map and hand; the market is not shown.
- **Market phase:** the market is the focus; no hand is shown. The map stays visible read-only:
  on small screens the market fills the view with a toggle to the map and back; on large screens
  the market is a large panel next to the map.
- **Fanned hand** (command phase): the hand lies on an arc at the bottom, cards slightly rotated
  and overlapping, about the top 70% visible, so cost, name, colour and action cost stay
  readable. With a mouse, hovering a card slides it out of the fan, fully visible, and a click
  plays it. On touch, a tap selects a card: it slides out, fully visible, and tapping it again
  plays it. Dragging plays it on both; there is no Play button. Playing opens the card's usual
  targeting, choice or confirm step (owner playtest 2026-12-20); a choice or confirm bar sits
  just above the lifted card, never behind it. On large screens the hand widens for extra
  cards, up to the screen's width. When the hand has more cards than stay readable on the
  screen, a few are shown clearly and the player swipes (or scrolls) along the fan to the rest.

## Gameplay Implications
- Buys are planned without knowing the round's result, as before; the market phase only gives
  them their own time and screen.
- Rounds take longer in wall-clock time by up to `marketDurationSeconds`; ready players shorten it.
- Bots are unchanged: they still pick their buys at resolution.
