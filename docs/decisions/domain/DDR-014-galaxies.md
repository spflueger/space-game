# DDR-014: Galaxies (Clustered Maps) and Sector Bonus Tiers

- **Status**: Accepted
- **Date**: 2026-12-20
- **Deciders**: Owner (T184 sample reviews of 2026-12-20), drafted by Agent

## Game Mechanic / Balance Problem
Planets keep a fixed spacing, so big maps are big areas to zoom around
([SPEC §8.5](../../prototype/SPEC.md#85-playtest-map-zoom-levels-t183-owner-2026-12-20)). An evenly
scattered map of 100 planets has no landmarks. The owner wants planets grouped into **galaxies**,
small clusters that give the map a structure to read and talk about, without breaking the sectors
of [DDR-006](./DDR-006-sub-sectors.md) or the Deep Space flights of [DDR-012](./DDR-012-deep-space-mode.md).

## Considered Options / Formulas
Compared on generated samples (a throwaway spike script, three review rounds, removed in T194):
- **Galaxy sizes:** as even as possible (≤ 9) vs **mixed, 4–9 (chosen)**.
- **Gap between galaxies:** touching (most links one Deep Space round), medium (two rounds, big
  empty space), **in between, so links take 1–2 rounds (chosen)**. The owner rejected galaxies far
  apart: the sectors have to stay one connected space.
- **Sectors = galaxies** vs **sectors independent of galaxies (chosen)**: a sector may span two galaxies.
- **Bonus tier score:** a sum of planets, extra galaxies and attack points vs **a product (chosen)**.

## Chosen Mechanic & Justification

### 1. The `clusters` distribution
1. A third value of `distribution` ([SPEC §4](../../prototype/SPEC.md#4-map)) next to `scatter` and
   `ring`. The map stays rotationally symmetric: sector 0 is generated and rotated to every player.
2. Each player's planets are split into **galaxies of 4–9 planets**, sizes drawn at random (seeded)
   so that they add up to the planets per player.
3. Inside a galaxy the planets keep the normal fixed spacing. Galaxies are **packed from the map
   centre outwards**: each takes the free spot nearest the centre (with some jitter) that keeps the
   gap to every galaxy, rotated copies included.
4. **`galaxyGap`** (new setting, default **0.25** planet spacings) is the empty space between the
   rims of two galaxies. Larger gaps make longer links between galaxies (§2.3).
5. Galaxies are public map structure, drawn as faint outlines. They have no rule effect of their
   own; they count for the sector bonus tier (§3).

### 2. Routes
1. Inside a galaxy: the Gabriel graph of its planets (natural neighbours, no crossings, connected).
2. Between galaxies: every pair of neighbouring galaxies (Gabriel graph of the galaxy centres) gets
   **`galaxyLinks`** routes (new setting, a range, default **2–3**), short pairs of planets picked at
   random among the shortest, never crossing a route, never two links on one planet.
3. A link is at most **2.1 distance units** long (the unit as in
   [DDR-012 §2](./DDR-012-deep-space-mode.md#2-distance)), so in Deep Space it is a flight of 1–2
   rounds. With the default gap about one link in four is a one-round flight.
4. If galaxies would stay unconnected, their shortest longer link is added anyway, so the route
   graph is connected.
5. Capital links, Warp planets, the Hill and the fairness check work as for the other
   distributions; where they need adapting to galaxies, the implementing task decides it and notes
   it in SPEC §4.

### 3. Sectors and bonus tiers
1. With `clusters`, sectors ([DDR-006](./DDR-006-sub-sectors.md)) have **mixed sizes of 2–6
   planets**, grown by distance, independent of the galaxies. They are drawn as the tinted areas
   of DDR-006 §5. The player-facing word is **sector** (owner, 2026-12-20).
2. Each sector gets a **bonus tier** from
   `score = planets × galaxies it spans × attack points`, where an attack point is a planet of the
   sector with a route leaving it. Tier **1** for score ≤ 9, **2** for ≤ 18, **3** above (the
   thirds of about 1,300 sample sectors). The tier is public like the bonus itself; §5 says what it does.

### 4. Deep Space: flights along lanes
A flight along a shown lane ([DDR-012 §4.2](./DDR-012-deep-space-mode.md#4-flights)) may take up to
**2 rounds** whatever `maxFlightRounds` says, so every link between galaxies can be flown in one
order. Lanes use no supplies anyway (owner, 2026-12-20). Flights in open space keep `maxFlightRounds`.

### 5. What a tier does
Only on `clusters` maps. A sector of tier N gives **N ×** its bonus where the bonus is a number
(Credit, card, defence, production); a free scan stays one scan. The values are to be tuned in
playtests; the mechanic is what matters now (owner, 2026-12-20). On `scatter` and `ring` maps
sectors have no tier and work as in DDR-006.

## Gameplay Implications
- Galaxies are natural chokepoints: 2–3 links per neighbouring galaxy pair.
- On the normal map a link is a route like any other (`routeDistance`, one round). Only in Deep
  Space does its length count, and a jump to the next galaxy usually takes 2 rounds (§4).
- Big, spread-out sectors with many entries are worth more but are harder to hold.

## Decided questions
- **O1–O3 (owner, 2026-12-20):** lane flights up to 2 rounds (§4), tier multiplies numeric bonuses
  (§5), tiers only on galaxy maps (§5).
