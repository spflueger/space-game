---
name: Feature Ticket
about: Standard ticket for autonomous agent execution
title: "[TICKET] "
labels: ["agent:ready"]
assignees: ""
---

### 1. Ticket Specification Document
<!-- Path to the shaped ticket spec in git (Single Source of Truth) -->
- **Ticket Spec**: `docs/tickets/TICKET-XXX-<slug>.md`

### 2. Goal / Problem Statement
<!-- Concise summary of the goal from the ticket spec. -->

### 3. Relevant Specs & Decisions
<!-- Point to the specific relevant arc42 sections, ADRs, or DDRs. -->
- Architecture: `docs/architecture/05-building-blocks.md`
- Tech Decisions (ADR): `docs/decisions/architecture/ADR-001-deterministic-game-engine.md`
- Game Design Decisions (DDR): `docs/decisions/domain/DDR-001-turn-structure-and-phases.md`
- Domain Specs: `docs/domain/planets-and-routes.md`

### 4. Acceptance Criteria
<!-- Must match the criteria in docs/tickets/TICKET-XXX.md -->
- [ ] Criterion 1
- [ ] Criterion 2
- [ ] Automated tests covering new behavior pass cleanly (`npm test`)
- [ ] TypeScript typecheck passes (`npm run check`)
- [ ] Documentation link checks pass (`npm run check:docs`)

### 5. Review Mode
<!-- Check one of the following: -->
- [ ] **AI CI Review Only** (Auto-mergeable when CI & AI review pass)
- [ ] **Human Review Required** (Blocks merge until human sign-off)
