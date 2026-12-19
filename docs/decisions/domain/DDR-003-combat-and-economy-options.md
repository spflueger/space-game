# DDR-003: Combat and Economy Options (Duel, Sieges, Retreat, Production Limits)

- **Status**: Accepted
- **Date**: 2026-12-13
- **Deciders**: Playtest group (user decisions of 2026-12-13), drafted by Agent

## Game Mechanic / Balance Problem
Playtests showed that a planet always falls or holds within a single round. A whole battle is one
coin toss with no room for reaction. Forces can also be stacked without limit on one remote planet
(GENERATE stacking), so logistics barely matter. The playtest group wants to try several
alternatives side by side. Every rule below is therefore a **lobby setting**, marked "NEW" in the
settings panel, and the group can switch between whole sets of settings with **presets**.

## Considered Options / Formulas
- **Combat model:** keep the Risk dice ([DDR-002](./DDR-002-dice-combat-resolution.md)), or a
  simpler parallel *Duel* model with a configurable die.
- **Battle length:** fight to the end in one round (today), or a fixed number of exchanges per
  round with **contested planets** (sieges) in between.
- **Several attackers:** fight the defender one after another in seat order (today), or interleave
  them with 1v1 duels.
- **Economy:** unlimited GENERATE stacking and instant production on conquered planets (today), or
  a GENERATE cap and a production delay after a conquest.

All options are implemented. The **Classic** preset is today's game exactly. The **New rules**
preset is the default for new games.

## Chosen Mechanic & Justification

### 1. Settings and presets
| Setting | Classic | New rules (default) | Meaning |
|---|---|---|---|
| `combatModel` | `risk` | `duel` | Combat model, see 2 and 3 |
| `dieSides` | `6` | `6` | Sides of the die in the Duel model (2 = coin flip) |
| `exchangesPerRound` | `0` | `0` (was `2` until 2026-12-16, owner decision: battles end in their round) | Exchanges per planet per round; `0` = fight to the end |
| `retreatHitChance` | `0.25` | `0.25` | Hit chance of one retreat-fire shot, see 6 |
| `retreatCostsAction` | `false` | `false` | Whether a RETREAT order uses one action |
| `conquestProductionDelayRounds` | `0` | `1` | Rounds without production after a conquest, see 7 |
| `maxGeneratePerPlanet` | `0` | `1` | GENERATE orders per planet per round; `0` = unlimited |
| `productionTiming` | `afterBattles` | `beforeBattles` | When production applies in the round, see 8 |
| `autoGenerate` | `off` | `farthestFromHome` | Unused actions become GENERATE automatically, see 9 |
| `siegeBlocksPlanet` | `true` | `false` | A contested planet's owner gets no production, GENERATE or SCAN there, see 4 (New rules default `false` since owner decision 2026-12-18) |
| `crossingFleets` | `pass` | `skirmish` | Enemy fleets crossing on one route pass or fight in space, see 10 |

The host picks a preset from a dropdown in the lobby. Custom presets are stored in the host's
browser and can be exported and imported as JSON.

Experimental variants of the Risk and Duel rules (dice counts, die, tie rules, duel ratio) are
lobby settings in [DDR-008](./DDR-008-experimental-combat-and-deck-parameters.md); their defaults
are the rules below.

### 2. Risk model
[DDR-002](./DDR-002-dice-combat-resolution.md) unchanged: always six-sided dice. `dieSides` only
applies to the Duel model. With `exchangesPerRound > 0`, one exchange is one Risk roll.

**Classic compatibility:** with `combatModel: risk` and `exchangesPerRound: 0`, battles resolve
exactly as before, including several attackers fighting one after another in seat order.

### 3. Duel model (one attacker)
- All units fight **in parallel** in each exchange. The smaller side's units each face one enemy
  unit, or two when the other side has more (at most **2v1**). Units beyond that are idle.
- Every unit rolls a d`dieSides`; a pair uses its better roll. The higher roll destroys **one**
  enemy unit, also when the single unit wins a 2v1.
- **Tie:** 50/50 either both units die, or neither does. There is no defender bonus.

### 4. Sieges (`exchangesPerRound > 0`)
- A planet's battle stops after `exchangesPerRound` exchanges in a round. If the defender and at
  least one attacker still have units, the planet is **contested**: the attackers' units stay
  landed on it, per player.
- The defender keeps ownership. A contested planet has **no production, no GENERATE and no SCAN**
  while `siegeBlocksPlanet` is `true` (default). With `false` (added 2026-12-14, user decision) the
  owner produces, generates (also auto GENERATE, see 9) and scans there as usual. Classic has no
  sieges, so the setting only matters with `exchangesPerRound > 0`.
- **Scan and a new siege** (added 2026-12-16, owner decision Q94): only a siege that already exists
  at the start of the round blocks a SCAN (the order is rejected then). A SCAN from a planet that
  becomes contested in this round's battles still happens, so the defender sees the attackers'
  side; a planet lost this round still voids it.
- Both sides may reinforce. Arriving units of a landed attacker join its landed force; arriving
  units of the owner join the defenders. A new attacker joins the siege.
- **Visibility:** the defender sees the landed forces. Each landed attacker sees the defenders and
  the other landed forces. Uninvolved players see nothing of the siege.
- The battle continues in the next round's battle step.
- **Mutual wipe:** if the last defenders and the last attackers die in the same exchange, the
  defender keeps the planet with 0 units.

### 5. Several attackers on one planet (sieges or Duel)
- Always **1v1**, no 2v1. Each defending unit fights one duel per exchange. The duels go to the
  attacker colours in turn: the start colour is drawn at random, and each later exchange starts
  with the next colour. A colour without units drops out. Attackers never fight each other while
  the planet has defenders.
- With the Risk model, each attacker colour makes one Risk roll against the defender per
  exchange, in the same rotating order.
- If the defenders are wiped out while **two or more** attacker colours still have units, the
  planet **belongs to nobody**: it becomes neutral with 0 units. This is the same as two players
  attacking the same empty or neutral planet at once.
- **Assumption (to confirm with the playtest group):** the remaining colours stay landed on the
  neutral planet and fight each other in later exchanges. Units are paired 1v1 across colours in
  rotating order, and these duels always use the Duel rules (`dieSides`, tie 50/50), even in the
  Risk model. The last colour standing conquers the planet.

### 6. Retreat
- A `RETREAT` order moves a player's **whole landed force** from a contested planet to **any
  neighbouring planet**. A planet that is not the player's is attacked, or occupied if empty.
- Retreats resolve **first in the round, before departures** (order: validate → retreats →
  departures → movement → battles → production). Retreat fire comes first:
  `min(defending units, fleeing units)` shots, each destroying one fleeing unit with
  `retreatHitChance`. The defending units are those on the planet **at the start of the round**,
  including units the owner sends away this round. Defenders lose nothing and still fight other
  attackers. (Corrected by the product owner, 2026-12-14: first drafted at the departure step, after
  departures.)
- The surviving units travel as a normal fleet (route distance).
- A RETREAT uses an action only if `retreatCostsAction` is on. A player with landed forces but no
  planets can still retreat.

### 7. Economy
- **Production delay:** with `conquestProductionDelayRounds = N > 0`, a planet conquered in round
  r produces nothing (no passive production, no GENERATE) in rounds r .. r+N. GENERATE orders on
  it are rejected. With `0`, production starts in the conquest round (as before).
- **GENERATE cap:** at most `maxGeneratePerPlanet` GENERATE orders per planet per round; further
  ones are rejected. The cap only limits stacking: passive production is not affected.
- A planet that becomes neutral (see 5) produces nothing.

### 8. Production timing (`productionTiming`)
Added 2026-12-14 (user decision). The New rules preset uses `beforeBattles` (user decision Q44,
2026-12-14); Classic keeps `afterBattles`.
- `afterBattles` (as before, [DDR-001](./DDR-001-turn-structure-and-phases.md)): production and
  GENERATE apply after the battles. A GENERATE on a planet lost that round is void.
- `beforeBattles`: production (passive and GENERATE) applies **after retreats and departures, but
  before arrivals and battles**. The order is validate → retreats → departures → production →
  space skirmishes (see 10) → movement and arrivals → battles. The new units defend in this round's battle, and a GENERATE can
  no longer become void through a loss in the same round.
- The same limits apply in both timings: the GENERATE cap, the production delay after a conquest,
  and no production on planets contested at that moment (after retreats).
- **Production belongs to the owner at the start of the round.** With `beforeBattles`, a planet
  conquered in round r already produced for its old owner in round r, before the battle. The delay
  still blocks the new owner in rounds r .. r+N, so the new owner waits as long as with
  `afterBattles`. This is accepted: the old owner's last units simply fight in the battle.
- Planets that become contested in round r's battles still produced in round r (before the battle);
  the block starts in round r+1.

### 9. Auto GENERATE from unused actions (`autoGenerate`)
Added 2026-12-14 (user decision).
- At resolve time, every action a player left unused (budget minus the accepted orders that cost
  an action) is spent automatically as a GENERATE on one of their planets. This holds for every
  player, whether the round ended by the timer or because all were ready. Bots and away players
  normally use their budget already; if they do not, the same rule fills it.
- **Eligible planets:** owned at the start of the round, not contested (while `siegeBlocksPlanet`), not production-blocked
  (see 7), and below `maxGeneratePerPlanet` counting the player's own GENERATE orders of the round
  (`0` = unlimited). The planets are filled in passes of one GENERATE each, so with no cap every
  eligible planet gets one before any gets a second.
- **Order:** `farthestFromHome` sorts by route hops from the player's **original** home planet,
  farthest first, also after the home planet is lost; ties are broken by the seeded rng.
  `random` uses the seeded rng. `off`: unused actions are lost (as before).
- Actions left when no planet is eligible are lost.
- Auto GENERATEs are ordinary GENERATEs (same timing, cap and void rules, see 7 and 8). They are
  logged as `GENERATE_APPLIED` (or `GENERATE_VOID`) with `data.auto: true` and shown as "auto".
- Determinism ([ADR-001](../architecture/ADR-001-deterministic-game-engine.md)): the rng for auto
  GENERATE is a separate stream derived from the round seed, so it never changes the battle dice.
- The original home planet is stored as `Player.homePlanetId` when the map is created. Games
  created before fall back to the layout's home id. Other players' home ids are not sent to clients.

### 10. Crossing fleets (`crossingFleets`)
Added 2026-12-14 (user decisions Q45, Q46). New rules: `skirmish`; Classic: `pass`. Since
2026-12-17 `skirmish` is the default of every preset, Classic too ([DDR-009](./DDR-009-command-deck-overhaul.md#2-skirmishes-on-by-default-stealth)),
and a Stealth fleet skips skirmishes.
- `pass` (as before): enemy fleets on one route in opposite directions fly past each other.
- `skirmish`: fleets of **different players** on the **same route** in **opposite directions** meet
  in space in the movement step: after retreats, departures and (with `beforeBattles`) production,
  before the fleets advance and before any planet battle. Fleets flying the same way, or to the
  same planet over different routes, do not meet in space.
- **When they meet:** a fleet's place on its route counts in route-distance units. Two fleets meet
  in the round in which they are still apart before the move and have met or passed each other
  after it, so they meet exactly once. With route distance 1 (the default) every pair of crossing
  fleets in flight meets in the round they fly.
- **Groups:** all fleets of one player at the same place flying the same way fight as one group.
  Losses come off the biggest fleet first.
- **Combat:** the room's combat model, with no defender. Duel: the parallel 1 vs 1 (at most 2 vs 1)
  exchange of 3 with `dieSides`; a tie hits both or neither (50/50), as on planets. Risk: each side
  rolls up to 2 d6, the highest dice are compared in pairs, and a tie hits both or neither (50/50)
  instead of going to a defender.
- **Length:** `exchangesPerRound` exchanges (the same setting as sieges); `0` = until one side is
  gone. There is no siege in space: after the exchanges the survivors of both sides fly on and arrive
  as usual, possibly weakened.
- With three or more players, the pairs of meeting groups fight one after another in a fixed order
  (by route and player id); a group fights the next pair with its survivors.
- **Visibility and log:** one `SPACE_SKIRMISH` event per pair, visible to both players
  (`data.visibleTo`), with each side's units, origin, destination and losses. A destroyed fleet
  simply does not arrive. The replay draws the clash in the middle of the route.
- Determinism: the skirmishes use the round's seeded rng only when a skirmish happens, so rounds
  without one keep their dice.

## Gameplay Implications
- Sieges turn big battles into multi-round fights where reinforcements, retreats and intel matter.
  Taking a neutral planet usually takes 1–2 rounds with the New rules preset.
- `beforeBattles` makes empty planets harder to grab (they always have at least their production
  when attacked) and makes a last-minute GENERATE a real defence.
- `autoGenerate` removes the penalty for running out of time: forgotten actions still grow the
  frontier (`farthestFromHome` usually means the front line).
- The GENERATE cap and the production delay slow snowballing and reward spreading production
  across planets (logistics).
- All of this slows the game: compare the round-limit share in simulations before changing
  `maxRounds` (see SPEC §8).
- `crossingFleets: skirmish` makes trading attacks on the same route costly: both attacks arrive
  weakened. Attacking over a different route avoids the skirmish.
- **Edge cases:**
  - A mutual wipe leaves the defender's planet at 0 units, still owned.
  - A player whose only units are landed on a contested planet is still alive.
  - Landed forces count towards total forces in the round-limit tiebreak.
