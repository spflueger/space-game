---
name: plan-feature
description: High-level feature planning, epic decomposition, and effort forecasting. Use when planning a new game mechanic, major system, or complex feature before shaping individual tickets.
---

# Skill: Plan Feature

Takes a feature concept, game mechanic, or architectural epic, evaluates touchpoints across domain and architecture docs, and produces a decomposed plan of deliverable vertical slices with effort forecasts.

## Usage
`/skill:plan-feature "<feature description or epic goal>"`

---

## Workflow Steps

### Phase 1: Context & Touchpoint Discovery
1. **Search existing documentation**:
   - Inspect `/docs/domain/` for related gameplay concepts and mechanics.
   - Inspect `/docs/architecture/` for relevant structural building blocks and runtime pipelines.
   - Inspect `/docs/decisions/` (`architecture/` and `domain/`) to see if decisions have already been made or if related ADRs/DDRs exist.
2. **Identify Touchpoints & Boundaries**:
   - Determine which engine phases (see `DDR-001`) or data structures are affected.
   - Clarify what is strictly in-scope for this epic and what should be explicitly out-of-scope (deferred to future epics).

### Phase 2: Prerequisite Decision Detection
1. **Check for missing decisions**:
   - Does this feature introduce a new game rule, combat calculation, or economy formula?
     $\to$ Flag that a **Domain Decision Record (DDR)** is needed.
   - Does this feature alter how state is stored, serialized, or executed deterministically?
     $\to$ Flag that an **Architecture Decision Record (ADR)** is needed.
2. Note these as blocking prerequisites before individual slices can be implemented.

### Phase 3: Vertical Slicing & Forecasting
1. **Slice the feature into 2–6 bite-sized tickets**:
   - Each slice must be deliverable, verifiable with unit tests, and bounded to a single concern.
   - Slices should typically follow this dependency order:
     1. Domain types, interfaces, and pure state transitions / reducers.
     2. Validation logic and business rules.
     3. Engine execution pipeline / phase integration.
     4. Presentation / serialization / CLI hooks (if applicable).
2. **Forecast each slice**:
   - Assign T-shirt sizing:
     - **S (Small)**: `<150 LOC diff`. Pure types, helper functions, isolated validation rules, unit tests.
     - **M (Medium)**: `150–350 LOC diff`. Phase resolution, multi-step reducer, integration tests.
     - **L (Large)**: `350–600 LOC diff`. Multi-module feature slice. *(If >600 LOC, split the slice!)*
   - Identify dependencies between slices (e.g. Slice 2 depends on Slice 1).
   - Set initial Review Mode (`AI CI Review Only` vs `Human Review Required`).

### Phase 4: Draft Plan Document
1. Determine next available plan number:
   ```bash
   ls docs/plans/
   ```
2. Draft `docs/plans/PLAN-XXX-<short-slug>.md` using `docs/plans/PLAN-TEMPLATE.md`.
3. Add the plan to the index in `docs/plans/README.md`.

### Phase 5: User Review & Confirmation
1. Present the draft plan to the user:
   - Summary of the feature and approach.
   - Prerequisite ADRs/DDRs identified.
   - Proposed slices, sizes, and dependencies.
2. **Wait for user confirmation**:
   - Do NOT commit or create tickets until the user approves the breakdown.
3. Once approved, commit the plan:
   ```bash
   git add docs/plans/
   git commit -m "docs(plans): add PLAN-XXX <feature-slug>"
   ```
4. Advise the user on next steps:
   - Use `/skill:draft-decision` if prerequisite ADRs/DDRs need resolution.
   - Use `/skill:shape-ticket` to shape the first slice.
