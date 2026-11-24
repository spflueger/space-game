# Ubiquitous Language & Glossary

This document serves as the project-wide **Ubiquitous Language** (Domain-Driven Design) and **arc42 Section 12: Glossary**. It provides canonical definitions for domain, engine, and AI development terminology.

---

## 1. Game & Domain Concepts

### Combat Round
A single cycle of dice rolling and casualty allocation during battle at a contested planet. Battles continue across multiple combat rounds until one side retreats, is eliminated, or morale breaks.
- *Reference*: [DDR-002: Dice-Based Combat Resolution](decisions/domain/DDR-002-dice-combat-resolution.md)

### Dice Pool
The set of dice rolled by a combatant during a combat round, typically determined by unit count, unit combat values, and planetary defensive bonuses.
- *Reference*: [DDR-002: Dice-Based Combat Resolution](decisions/domain/DDR-002-dice-combat-resolution.md)

### Fleet
An organized collection of ships controlled by a single player, capable of traveling along routes and participating in combat.
- *Reference*: [Fleets and Orders](domain/fleets-and-orders.md)

### Garrison
Defensive forces stationed permanently on a planet to protect it against hostile invasion.
- *Reference*: [Planets and Routes](domain/planets-and-routes.md)

### Order
An instruction issued by a player during the planning window (e.g. Move Fleet, Build Ships, Colonize, Garrison). Orders are submitted privately and resolved simultaneously during the turn resolution phase.
- *Reference*: [Fleets and Orders](domain/fleets-and-orders.md)

### Planet (Node)
A celestial body on the galactic network graph. Planets have garrison forces, production capacity, resource attributes, and can be connected to other planets via interstellar routes.
- *Reference*: [Planets and Routes](domain/planets-and-routes.md)

### Planning Window
The asynchronous time window in which players inspect the state of the galaxy and submit, update, or cancel orders for the upcoming turn.
- *Reference*: [DDR-001: Turn Structure and Phase Order](decisions/domain/DDR-001-turn-structure-and-phases.md)

### Route (Edge)
An interstellar lane connecting two planets. Routes have integer distances that dictate fleet transit times in turns.
- *Reference*: [Planets and Routes](domain/planets-and-routes.md)

### Turn Resolution Phase
The deterministic pipeline where all submitted player orders are processed in strict sequential order according to the turn structure specification.
- *Reference*: [DDR-001: Turn Structure and Phase Order](decisions/domain/DDR-001-turn-structure-and-phases.md)

---

## 2. Engine & Architecture Concepts

### Deterministic Engine
A game loop design where the next game state is a pure mathematical function of the current state, player orders, and a fixed PRNG seed. Given identical inputs, execution produces identical outputs on any machine.
- *Reference*: [ADR-001: Pure Deterministic Game Engine](decisions/architecture/ADR-001-deterministic-game-engine.md)

### Event Log
A structured, append-only record of all events that occurred during turn resolution (e.g. combat outcomes, fleet arrivals, planetary production). Sent to players in turn reports.
- *Reference*: [06. Runtime View](architecture/06-runtime-view.md)

### Pure Reducer
A state transition function `(state, action) => nextState` that does not mutate existing state objects or produce observable side effects.
- *Reference*: [05. Building Block View](architecture/05-building-blocks.md)

### Seedable PRNG
A pseudo-random number generator (such as Mulberry32 or PCG) initialized with an integer seed, ensuring repeatable pseudo-random sequences without using `Math.random()`.
- *Reference*: [08. Cross-Cutting Concepts](architecture/08-cross-cutting.md)

### State Snapshot
A complete, serializable representation of the game world at turn $N$.

---

## 3. AI Workflow & Development Concepts

### Abandoned
An intake issue or idea that was evaluated during triage and rejected (e.g. out of scope, duplicate, or contrary to core goals), closed with a clear recorded rationale.

### Agent-Ready
A ticket that has completed shaping: its specifications are committed in `docs/tickets/`, all prerequisite ADRs/DDRs are resolved, and explicit acceptance criteria are defined. Ready for autonomous execution without human escalation.

### Brief
The intermediate state of an issue after triage but before full technical shaping. Summarizes the motivation, goal, open questions, and a rough sketch table of projected tickets for forecasting.

### Epic
A cohesive feature or capability that exceeds Size L in complexity or requires multiple distinct implementation slices. Sliced into an epic directory (`docs/tickets/<epic-slug>/README.md`) containing child tickets (`<KEY>-<n>`).

### Needs Revision
An issue that cannot proceed because vital information or design clarity is missing; sent back to the author or team with specific questions.

### Shaping
The analytical process of taking a planned item, resolving architectural trade-offs (ADRs), settling game mechanics (DDRs), defining testable acceptance criteria, and producing a version-controlled ticket document.

### Single Source of Truth (SSOT)
The architectural documentation principle that any rule, constraint, or decision is documented canonically in exactly one file and cross-referenced everywhere else, preventing specification drift.

### Standalone Ticket
A self-contained unit of work sized $\le$ Size L, stored directly at `docs/tickets/<slug>.md`.
