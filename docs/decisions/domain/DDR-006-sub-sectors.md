# DDR-006: Named Sub-Sectors and Sector Bonuses

- **Status**: Accepted
- **Date**: 2026-12-15
- **Deciders**: Owner (Q72, Q75–Q77 of 2026-12-15), drafted by Agent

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
   subtly on the map (the name at the centre of its planets). Every sub-sector but the Core also
   gets a **letter** (A, B, C, … in order), and its planets are named after the letter and their
   place in it: **A1, A2, …** (the Hill stays "The Hill"). The map shows each sub-sector as a faint
   coloured area, neighbours in different colours, and each planet's short name in that colour,
   so dense maps stay readable (owner, 2026-12-20).
6. Without the sector bonus (§7) sub-sectors have no rule effect: they are names.

### Sector bonuses (owner, Q75–Q77)
7. **Holding.** Lobby setting `sectorBonus` (off by default; on in the preset "Sectors" = New rules
   plus sector bonus). Every sub-sector, the Core too, carries one bonus. A player **holds** a
   sub-sector when, at the end of a round (after battles and production), they own all its planets
   and none of them is contested. Holding is decided at the end of round *r*; the bonus works for the
   holder **in round *r* + 1**: Credit, card and scan are there while planning *r* + 1, production
   and defence act while *r* + 1 resolves. The bonus used is the one the sub-sector has in round
   *r* + 1. Losing a planet (or a siege on it) at the end of *r* + 1 ends the bonus from *r* + 2.
8. **Pool.** Setting `sectorBonusPool`, any of:
   - **+1 Credit** in the bank each round (Command Deck only, [DDR-004](./DDR-004-command-deck-cards.md)),
   - **+1 card** at the next refill (Command Deck only),
   - **+1 defence**: on the planets of the sub-sector, every attacking colour loses 1 unit before the
     first exchange of each round's battle there (after an Assault card). A lone attacking unit is
     destroyed before it lands,
   - **+1 production** on every planet of the sub-sector (blocked like production: contested,
     recently conquered),
   - **free scan** of the neighbouring sub-sectors (those with a route to it) each round, like a Scan
     order (live, lasts `scanDuration`).
   Without the Command Deck, Credit and card are left out (the lobby greys them out; a pool of only
   those two is rejected). At game start every sub-sector gets one bonus of the pool, each bonus
   about equally often, in seeded random order. "Extra equip slot" follows when equip cards exist.
9. **Rotation.** Setting `sectorBonusRotation`:
   - `announce`: every `sectorBonusEveryRounds` rounds (1, 2 or 3, default 2) the same
     bonuses are reshuffled among the sub-sectors (seeded); the next assignment is public in the
     round before it starts,
   - `surprise`: the same reshuffle, but the next assignment is public only when it starts (it
     never leaves the server before),
   - `constant` (default since 2026-12-20, owner; before it was `announce`): the start assignment
     stays for the whole game.
   With one bonus in the pool every sub-sector has it, public from the start, and nothing rotates.
10. **Public information.** Every view shows each sub-sector's current bonus, the next one
    (`announce`, the round before the change), the round of the next change, and who holds each
    sub-sector. The map writes the bonus (icon + text) and the holder under the sub-sector's name.
    The log shows to everyone when a player gains or loses a sub-sector and when the bonuses change;
    the effects (Credit, card, scan, production) are logged for the holder, a defence for the holder
    and the attacker.
11. **Bots** attack planets of sub-sectors with a bonus first, the last missing planet most.

## Gameplay Implications
- Players get names for regions and, with the setting on, a reason to take and hold whole regions:
  a held sub-sector is visible to everyone and invites attacks (one contested planet breaks it).
- Sub-sectors are wedges, not checked for route connectivity: a wedge can contain planets that are
  not linked to each other directly. Check this before a bonus depends on it.

## Open questions
- **O1 (decided 2026-12-15, Q75–Q77):** see §7–§11. Which bonuses the owner stars on the card page
  may still change the default pool.
- **O2 (open):** whether sub-sectors must be route-connected (see above).
- **O3 (open):** whether the names should be themed per player or shown in the lobby preview.
