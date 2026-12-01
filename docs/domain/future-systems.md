# Future Systems & Design Backlog

These mechanics and ideas were explored during initial design sessions. They are **future possibilities** to be considered once the core game loop is stable, tested, and enjoyable.

## Proposed Future Systems

### Planet Development & Cultivation
- Planets could feature variable resource yields, environmental hazards, and development limits.
- Certain harsh worlds might require specialized infrastructure or terraforming technologies before they can be colonized or mined efficiently.

### Population Mechanics
- Population could grow over time constrained by planetary housing capacity.
- Population could serve as a production prerequisite for building facilities or crewing fleets, with workers assigned to specific infrastructure.

### Technology Trees & Specialization
- Empire-wide technologies unlocking new passive abilities, unit types, or planetary upgrades.
- Specialized planetary facilities that provide local bonuses or unlock unique construction options.

### Card & Deck Building Mechanics
- Unit commands, planetary developments, or technological breakthroughs represented as cards drawn from a deck.
- *Exploration paths*: A single empire-level deck vs. distinct localized decks per planet.

## Open Game Design Questions

- **Exploration & Fog of War**:
  - Show the entire network topology from turn 1, or reveal routes and planets gradually as fleets explore?
  - What sensor fidelity levels should exist (e.g., detecting presence vs. knowing owner vs. exact fleet composition)?
- **Tactical Combat Decisions**:
  - Should players have real-time or round-based battle tactics choices, and how does this affect asynchronous flow when a player is inactive?
- **Victory Conditions**:
  - Elimination of all rivals vs. score threshold vs. control of key anchor systems.
- **Asynchronous Planning Windows**:
  - Standard timeframes (e.g., 24 hours per turn) vs. host-configured limits.
  - Pausing mechanisms for player absence (host authority vs. unanimous vote).

## Milestone Roadmap

- **Milestone 1 (Core Prototype)**:
  1. Procedurally generated network map of connected planets.
  2. Multi-player turn planning with garrison forces.
  3. Simple force generation on controlled planets.
  4. Interplanetary fleet movement along routes.
  5. Deterministic dice combat resolution upon collision.
  6. Simple elimination or turn-limit victory condition.
- **Milestone 2 (Exploration & Sensors)**: Fog of war, sensor levels, route exploration.
- **Milestone 3 (Expansion & Depth)**: Planet infrastructure, technology progression, and custom victory objectives.
