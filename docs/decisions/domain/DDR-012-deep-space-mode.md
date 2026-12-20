# DDR-012: Deep Space Mode (Exploration, Free Flight, Supplies)

- **Status**: Accepted
- **Date**: 2026-12-16
- **Deciders**: Owner (session answers Q7–Q13, Q16, Q17, Q21 of 2026-12-16), drafted by Agent

## Game Mechanic / Balance Problem
The owner wants real fog of war: space starts dark, planets must be found, fleets can be sent
anywhere and may miss, and supplies limit how long they survive in empty space. Conquered planets
link up into the known network of lanes, which then are the safe paths.

## Considered Options / Formulas
- **Replace today's map** vs **a new lobby mode next to it (chosen, Q9/Q13)**.
- **Targets: planets only** vs **any point in space (chosen, Q7)**.
- **A fleet out of supplies dies** vs **loses a share per round (chosen as a setting, Q8)**.
- **Integer route lengths** vs **real distances, one neighbour distance per round (chosen, Q11)**.
- **One scan** vs **three levels of intel (chosen, Q12/Q17)**: Survey (planets), Scan (+ units),
  Scan with the Decoder card or the lobby option (+ owners).

## Chosen Mechanic & Justification

### 1. Settings (lobby, Deep Space section)
| Setting | Default | Meaning |
|---|---|---|
| `deepSpace` | `false` | The mode; the preset **Deep Space** turns it on (with the Command Deck and, since 2026-12-20, the sector bonus of [DDR-006](./DDR-006-sub-sectors.md#sector-bonuses-owner-q75q77)) |
| `supplyRounds` | `2` | Rounds a fleet away from the lanes survives in space without losses (0–5) |
| `spaceAttrition` | `100` | % of a fleet lost per round once its supplies are used up (0 = never) |
| `fleetVision` | `0.2` | Radius (in distance units) in which a fleet finds planets |
| `hitRadius` | `0.15` | Planet hit radius in distance units (0.05–1; owner Q23, 2026-12-16) |
| `contactRadius` | `0.2` | Distance units at which enemy fleets in open space meet and fight, with `crossingFleets: skirmish` (0.05–1; owner Q32, §4.6) |
| `rangeHints` | `true` | Display only: hit circles while dragging a flight, vision band of a clicked fleet (owner Q24) |
| `showRuler` | `false` | Display only: the 1-unit ruler at the map's bottom left (§2.2; off by default, owner 2026-12-19) |
| `surveyRange` | `2` | Range of a Survey (distance units) |
| `scanRange` | `1.5` | Range of a Scan in this mode (distance units) |
| `scanShowsOwner` | `false` | A Scan also shows owners without the Decoder card |
| `strandedOrderCostsAction` | `false` | Whether giving a stranded fleet a new target costs an action |
| `maxFlightRounds` | `1` | Most rounds one Send or Fly order may fly (0 = no limit, 0–5; owner Q30, §4.1); a lane flight may take up to 2 ([DDR-014 §4](./DDR-014-galaxies.md#4-deep-space-flights-along-lanes)) |

### 2. Distance
1. **One distance unit** is the map's typical neighbour distance: the median length of its routes
   (as generated for the normal map). A fleet flies **1 unit per round**.
2. A planet's **hit radius** is `hitRadius` distance units (default 0.15, about 1.1 × the drawn
   planet on the generated maps; owner rule 2026-12-16: "within 1.1 of the radius counts as a hit",
   after a point right next to a planet missed it). **Every range setting uses the distance unit**
   (owner 2026-12-16): `fleetVision`, `hitRadius`, `surveyRange`, `scanRange`. The map shows a
   ruler of 1 unit (bottom left) that grows and shrinks with the zoom.
3. A flight to a planet takes ⌈(distance − hit radius) / 1⌉ rounds (at least 1): a planet 1.1
   units away is reached next round, one 1.5 away in 2 rounds. A flight to an empty point takes
   ⌈distance⌉ rounds.

### 3. What a player knows
1. A player starts knowing only their home planet. Planets once found stay known for the whole
   game (positions never change); unknown planets are not shown at all.
2. Found by: **Survey** (action on an own planet: every planet within `surveyRange`), **Scan**
   (action: planets within `scanRange` with their units, as today's Scan, live for
   `scanDuration` rounds), own fleets (planets within `fleetVision` of the whole path a fleet
   flew this round, or of its point while it waits, plus the planet it lands on), own planets,
   battles. Fleet vision sees close up: those planets show their units **and owners** for
   `scanDuration` rounds like a Scan, and enemy fleets near the path are seen with units and
   owner (owner feedback 2026-12-16).
3. **Owners** stay unknown (grey "?") unless seen: own planets, battles (the planet's owner after
   the battle), a Scan with the **Decoder** card played on the scanning planet in the same round,
   or any Scan when `scanShowsOwner` is on, or an own fleet's vision (§3.2). The last known owner stays as in SPEC §3.4.
   A Scan with the Decoder is the intended way to learn owners; `scanShowsOwner` stays off by
   default (owner decision 2026-12-19).
4. **Lanes:** a route is shown to a player when they own one end and know the other.
5. **DEV and spectator views** (SPEC §3.7) see everything: all planets with real owners and
   units, and every other player's fleet with its position, units, owner and target. Only these
   views get it; a player's own view never contains unseen fleets or any enemy target. The DEV
   game history shows every past round the same way (owner feedback 2026-12-17).

### 4. Flights
1. **Send:** from an own planet to any known planet or to any point of the map (inside its edge).
   It costs an action as before. On the map a point is picked by dragging from the planet into
   empty space (a click on empty space only closes popups, owner feedback 2026-12-16).
   A flight may take at most `maxFlightRounds` rounds (planets count their hit radius, §2.3;
   0 = no limit; owner Q30): longer orders are rejected, so a longer trip goes in steps (to a
   point, then on with a Fly order). The drag label then shows "too far (max N round)" in red and
   the drop is refused; out-of-range planets are not offered as click targets. The same limit holds
   for a stranded fleet's Fly order, counted from its point. Bots only pick targets in reach.
2. A flight along a shown lane (own planet → the known planet at its other end) is **on a lane**:
   it uses no supplies. Every other flight is in open space.
3. **Arrival at a point:** if a planet's hit radius covers the point, the fleet lands there
   (reinforcement or battle as usual, the planet becomes known). Otherwise the fleet is
   **stranded** at that point and waits for a new target.
4. **Stranded fleets** get a new target (any known planet or point) with a **Fly** order; it is
   free unless `strandedOrderCostsAction`. Fleets in flight cannot turn.
   A player whose last units are in space (flying or stranded) is not eliminated; the elimination
   check counts the fleets left after this round's supplies (owner feedback 2026-12-16).
5. **Supplies:** at the end of every round a fleet is still in open space (flying off a lane or
   stranded), it uses one supply round. With none left it loses
   `max(1, n − ⌊n × (1 − p)⌋)` units of its n (p = `spaceAttrition` %; 0 % loses nothing):
   at 50 %, 5 units → 2 → 1 → 0. A fleet at 0 is lost. Arriving on a planet ends the trip.
6. **Fleets meeting in space** (owner feedback 2026-12-16): with `crossingFleets: skirmish`, enemy
   fleets fight on lanes as in [DDR-003 §10](./DDR-003-combat-and-economy-options.md#10-crossing-fleets-crossingfleets)
   and also in open space. Every fleet moves straight over the round from its position at the
   round start to its position at the end of the movement; a waiting (stranded) fleet stands
   still. Two fleets of different players meet when they are at most `contactRadius` units apart
   at the same moment of the round (first contact of the two moving points; two fleets that are
   both on lanes are left to the lane rule). Meetings are fought one pair at a time in the order
   of their first contact (ties by fleet ids), with the lane skirmish rules (room's combat model,
   `exchangesPerRound`, 0 = until one side is gone). Several fleets of one player meeting one
   enemy fight it pair by pair in that order; a fleet that is gone meets nobody later, survivors
   fly on unchanged. The skirmish happens before landings and battles. Only the two players see
   it: the replay shows the clash at the meeting point, and each side flies from the start of
   this round's leg (its planet or Fly point when it left this round, else its position) to
   where it gets this round, so a longer flight's origin stays hidden (§4.7). With `pass` free
   flights pass each other.
7. **What the replay shows** (owner feedback 2026-12-16): a departure animates only to where the
   fleet gets this round; a battle or conquest after a flight of 2+ rounds shows the attackers
   coming from where they were at the start of that round (their last leg), never from the planet
   they left: the defender must not learn the origin. A 1-round flight still comes from its planet.
   A flight to a point that ends this round inside a planet's hit radius animates once, straight
   to that planet (attack or reinforcement), never to the point as well.

### 4a. Long-range Scanner (owner decision 2026-12-19)
The equip card of [DDR-007 §3](./DDR-007-equip-cards-and-colour-combos.md) in this mode:
1. **Range:** each extra Scan step adds **1 unit** to a Survey and a Scan from its planet: Scan
   1.5 → 2.5, Survey 2 → 3 with the defaults. (It was 0.5 units, which made a boosted Scan reach
   only the plain Survey range and never anything new.)
2. **Scans by itself:** every round it lies on the planet (the install round included, so 3 Scans
   for its 3 rounds), its planet scans for the player who played it, without an action. It is
   void like any Scan when the planet was lost or already under siege. A Scan ordered from the
   same planet is not counted twice. The log names it ("Long-range Scanner scanned from …").
3. **Owners** still need the Decoder (§3.3, §5): a Decoder played on the scanner's planet uses its
   free Scan, so the Decoder alone is enough there.
4. **On the map,** a selected own planet shows, besides the 1-round and supply rings, the rings of
   its Scan and Survey (the scanner included).

### 5. Decoder card
Intel card, cost 3, keyword `decoder`, target an own planet: a Scan from that planet in the same
round also shows the owners. Without a Scan there it is wasted (the free Scan of a Long-range
Scanner counts, §4a). 2 copies in the Deep Space
preset's market, 0 in the default market.

### 6. Bots
Bots never fly blind: they Survey when they know no target in reach, Scan before attacking, and
send fleets only to known planets they reach within their supplies. A known target farther than
one order may fly (§4.1) gets a fleet in steps: a Send to the point at the limit on the way, then
Fly orders; only when the whole trip ends before the supplies run out (owner feedback 2026-12-17:
bots idled under the 1-round limit). Every stranded fleet flies on, to a planet it can take or an
own one. They play Assault cards on the fleet of their biggest attack of the round (§7), never on
a planet.

### 7. Assault on fleets (owner Q21, 2026-12-16)
In Deep Space only, an **Assault** card ([DDR-004 §4](./DDR-004-command-deck-cards.md#4-card-effects-keywords))
is played on an own fleet instead of a planet; outside Deep Space nothing changes.
1. **Target:** a send queued in the same orders (`send:<tag>`; every send carries a client-chosen
   `tag`, unique among the player's orders of the round) or an own fleet already in space, in
   flight or stranded (`fleet:<id>`). A planet is not a valid target in this mode.
2. **Carried:** the fleet takes the amount when it starts moving that round (`Fleet.assault`);
   plays on one fleet add up, also over several rounds. An Ally bonus of Assault
   ([DDR-010 §5](./DDR-010-command-deck-rebuild.md#5-card-faces-colours-and-ally-effects)) goes to
   the same fleet. Each play costs its actions as anywhere else ([DDR-010 §2](./DDR-010-command-deck-rebuild.md#2-actions)).
3. **Used:** when the fleet lands on a planet and fights there, its Assault destroys that many
   defenders before the first exchange, exactly like a planet-targeted Assault (same `ASSAULT`
   event). On an own planet, or one without defenders, it is wasted (`ASSAULT_WASTED`, owner only).
4. **Lost:** a fleet that dies in space (attrition, skirmish) loses it with the fleet; a stranded
   fleet keeps it until it lands.
5. **Seen:** only the owner sees a fleet's Assault ("⚔−N" on its badge); spotted enemy fleets
   never show it.

## Gameplay Implications
- Early rounds are about finding planets: Survey first, then expand along new lanes.
- Long blind flights are a gamble: the range shown on the map before sending makes the risk visible.
- Hidden owners make the Decoder and battles the way to learn who is where.
