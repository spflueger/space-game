# PLAN-XXX: [Feature Name]

- **Status**: [Draft | Approved | Superseded | Completed]
- **Target Epic / Goal**: [Brief description of the feature or epic]

## 1. Executive Summary & Objective
<!-- High-level motivation, user value, and end-state vision. -->

## 2. Architectural & Domain Touchpoints
<!-- Existing docs, modules, or state affected by this feature. -->
- Architecture: `docs/architecture/05-building-blocks.md`
- Relevant ADRs: `docs/decisions/architecture/ADR-001-deterministic-game-engine.md`
- Relevant DDRs: `docs/decisions/domain/DDR-001-turn-structure-and-phases.md`
- Domain specs: `docs/domain/planets-and-routes.md`

## 3. Prerequisite Decisions Needed
<!-- Any architectural trade-offs or game rules that must be settled in an ADR or DDR before shaping/implementation -->
- [ ] ADR needed for: ...
- [ ] DDR needed for: ...

## 4. Decomposed Slices & Forecasting
<!-- Slices must be sequenced logically to maximize autonomous agent execution. -->

| Slice # | Ticket Title | Size | Dependencies | Review Mode | Target Ticket Doc |
|---|---|---|---|---|---|
| 1 | Define domain types and pure state transitions | S (<150 LOC) | None | AI CI Review | `docs/tickets/TICKET-001-*.md` |
| 2 | Add action validation rules | M (150-350 LOC) | Slice 1 | AI CI Review | `docs/tickets/TICKET-002-*.md` |
| 3 | Integrate into turn engine pipeline | M (150-350 LOC) | Slice 2 | Human Review | `docs/tickets/TICKET-003-*.md` |

### Sizing Guidelines:
- **S (Small)**: `<150 LOC diff`. Pure types, helper functions, isolated validation rule, unit test additions.
- **M (Medium)**: `150–350 LOC diff`. Single phase resolution, multi-step reducer, integration tests.
- **L (Large)**: `350–600 LOC diff`. Multi-module feature slice. *If a slice exceeds L, split it into two.*

## 5. Risk Analysis & Out of Scope
### Risks & Mitigations
- Risk 1: ...

### Out of Scope
- Mechanics deferred to future epics: ...
