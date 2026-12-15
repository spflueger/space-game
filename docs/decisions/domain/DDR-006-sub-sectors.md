# DDR-006: Named Sub-Sectors

- **Status**: Draft (the sector bonus is open, see O1)
- **Date**: 2026-12-15
- **Deciders**: Owner (Q72 of 2026-12-15), drafted by Agent

## Game Mechanic / Balance Problem
Every player's sector is one large symmetric slice of the map. The owner wants smaller, named
regions that players can talk about ("I take the Vega Reach") and that can later carry a bonus for
holding the whole region, in the genre's tradition of continent bonuses.

## Considered Options / Formulas
- **Free clustering of the whole map:** regions of any shape across sectors; hard to keep fair.
- **Split each player's sector the same way (chosen):** the map is already rotationally symmetric
  ([SPEC §4](../../prototype/SPEC.md#4-map)), so splitting sector 0 and rotating the split keeps it fair.

## Chosen Mechanic & Justification
1. The map generator splits each player's sector into **sub-sectors of 3–5 planets**: as few as
   possible, as even as possible (6 planets → 3 + 3, 7 → 4 + 3, 11 → 4 + 4 + 3). With fewer than 3
   planets per sector the whole sector is one sub-sector.
2. Planets are grouped by their angle around the map centre, so a sub-sector is a wedge of
   neighbouring planets. Every sector uses the same grouping of planet indices (rotational symmetry).
3. Every planet belongs to exactly one sub-sector. With King of the Hill
   ([DDR-005](./DDR-005-game-modes.md)) the Hill is its own sub-sector, **Core**.
4. Names come from a fixed list (Orion Belt, Vega Reach, Lyra Drift, …, 16 names), handed out in
   order; with more than 16 sub-sectors a number is added ("Orion Belt 2").
5. The sub-sectors are public map structure: in the game state, in every player view, and drawn
   subtly on the map (the name at the centre of its planets).
6. **No rule effect yet.** Sub-sectors change nothing in the game until the bonus is decided.

## Gameplay Implications
- Players get names for regions; nothing else changes.
- Sub-sectors are wedges, not checked for route connectivity: a wedge can contain planets that are
  not linked to each other directly. Check this before a bonus depends on it.

## Open questions
- **O1 (open, owner):** the sector bonus: what holding a whole sub-sector gives (extra production,
  extra actions, extra cards, Credits), and whether the Core counts.
- **O2 (open):** whether sub-sectors must be route-connected (see above).
- **O3 (open):** whether the names should be themed per player or shown in the lobby preview.
