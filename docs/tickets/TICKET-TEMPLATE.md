# TICKET-XXX: [Short Imperative Title]

- **Status**: [Draft | Shaped | Ready | In Progress | Completed]
- **Size**: [S (<150 LOC) | M (150-350 LOC) | L (350-600 LOC)]
- **Review Mode**: [AI CI Review Only | Human Review Required]
- **GitHub Issue**: [#IssueNumber or Unassigned]

## 1. Context & Objective
<!-- Concise explanation of what needs to be accomplished and why. -->

## 2. Canonical Specifications & Decisions (SSOT)
<!-- Point to the single sources of truth. Do NOT duplicate domain rules here; reference them. -->
- Architecture: `docs/architecture/05-building-blocks.md`
- Architectural Decisions: `docs/decisions/architecture/ADR-001-deterministic-game-engine.md`
- Domain Decisions: `docs/decisions/domain/DDR-001-turn-structure-and-phases.md`
- Domain Specs: `docs/domain/planets-and-routes.md`

## 3. Scope Boundaries
### In-Scope
- ...
- ...

### Explicit Non-Goals
<!-- Crucial for autonomous execution: what the agent MUST NOT attempt in this ticket -->
- Unrelated refactorings or cosmetic adjustments outside touched files.
- Modifying architectural boundaries not explicitly specified.

## 4. Acceptance Criteria
<!-- Explicit, objective, testable criteria defining 'done'. -->
- [ ] Criterion 1
- [ ] Criterion 2
- [ ] Automated tests cover normal, edge, and error cases
- [ ] `npm test` passes cleanly with 100% success
- [ ] `npm run check` passes without TypeScript errors
- [ ] `npm run check:docs` passes with no broken links

## 5. Verification & Testing Plan
<!-- What unit/integration tests must be added or updated? -->
- Target test files: `src/__tests__/path-to-test.test.ts`
- Scenarios:
  - Scenario A: ...
  - Scenario B: ...
