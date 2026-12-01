# Space Game: Domain & Game Design Overview

*Space Exploration, Cultivation & Domination — A working concept for a multiplayer, turn-based space strategy game.*

## Overview

The game is about exploring a procedurally generated network of planets, expanding across it, and competing with other players for control. It is designed to support asynchronous online multiplayer, with potential CPU players in the future.

The core game focuses on a **Risk-like experience in space**: planets, moving forces along routes, and conquering territory. More complex systems can be layered onto this foundation once the core game loop is fun and balanced.

The game uses a lightweight 2D interface. Fancy graphics are not a priority over clean, strategic gameplay.

## Core Design Goals

- **Asynchronous Play First**: Players can submit and revise orders during a planning window, allowing games across different time zones.
- **Simultaneous Turn Resolution**: All players' orders resolve together deterministically.
- **Organic Strategic Limits**: Avoid artificial action limits; in the long run, resources, population, and production capacity dictate player capability.
- **Extensible Foundation**: Keep the core rules simple and modular so advanced systems (tech trees, deck building, planet cultivation) can be introduced incrementally.
- **Diverse Viable Strategies**: Favor balance with multiple competitive paths to victory rather than one dominant strategy.

## Core Gameplay Loop

```
               +---------------------------+
               |  Planning Window Opens   |
               +---------------------------+
                             |
                             v
               +---------------------------+
               | Players Submit & Revise   |
               | Orders (Move, Build, etc) |
               +---------------------------+
                             |
                             v
               +---------------------------+
               |  Planning Window Closes   |
               +---------------------------+
                             |
                             v
               +---------------------------+
               |  Deterministic Turn       |
               |  Resolution (Phased)      |
               +---------------------------+
                             |
                             v
               +---------------------------+
               | Turn Reports Generated &  |
               | Sent to Players           |
               +---------------------------+
```

### Basic Game Elements
1. **Map**: Planets (nodes) connected by interstellar routes (edges with distance).
2. **Control**: Players start with one or more planets and garrisoned forces.
3. **Production**: Controlled planets generate new forces or resources each round.
4. **Movement**: Players dispatch fleets between connected planets with travel times based on distance.
5. **Combat**: Dice-based tactical resolution occurs when hostile forces meet at a planet.
6. **Victory**: Elimination, turn count limits, or custom scenario objectives.

## Detailed Domain Specifications

For granular rules, see:
- [Planets and Routes](./planets-and-routes.md) — Node and edge definitions, travel, and garrison rules.
- [Fleets and Orders](./fleets-and-orders.md) — Fleet structures, valid order types, and lifecycle.
- [Domain Decisions (DDRs)](../decisions/domain/README.md) — Formal records on combat dice formulas, phase order, etc.
  - [DDR-001: Turn Structure and Phase Order](../decisions/domain/DDR-001-turn-structure-and-phases.md)
  - [DDR-002: Dice-Based Combat Resolution](../decisions/domain/DDR-002-dice-combat-resolution.md)

## Future Concepts & Backlog

See [Future Systems & Design Backlog](./future-systems.md) for exploratory mechanics (deck building, planet cultivation, population models, technology trees) and open questions under consideration.
