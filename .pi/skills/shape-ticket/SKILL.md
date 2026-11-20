---
name: shape-ticket
description: Deep-dive task shaping to produce an autonomous, agent-ready ticket specification and GitHub issue. Use when turning a feature slice or requirement into a concrete task.
---

# Skill: Shape Ticket

Deep-dives on a single feature slice or technical requirement, ensures all architectural and domain prerequisites are settled, writes a version-controlled task specification in `docs/tasks/TASK-XXX-<slug>.md`, and publishes an `agent:ready` GitHub issue upon user confirmation.

## Usage
`/skill:shape-ticket "<task summary or reference to plan slice>"`

---

## Workflow Steps

### Phase 1: Prerequisite & Single Source of Truth (SSOT) Audit
1. **Analyze Requirements & Touchpoints**:
   - Locate relevant specifications in `/docs/architecture/`, `/docs/decisions/`, and `/docs/domain/`.
   - **Prerequisite Check**: Are there unresolved technical decisions (needs ADR) or game mechanics (needs DDR)?
     - If yes, use `/skill:draft-decision` first or draft the decision alongside the task.
     - **NEVER** leave architectural trade-offs or undefined mechanics to the implementation agent.
2. **SSOT Rule Enforcement**:
   - If this task introduces new canonical concepts or API contracts, update the relevant architecture/domain spec directly.
   - Do **NOT** duplicate specification text into the task doc. Always state canonical rules once in the appropriate doc and reference it.

### Phase 2: Draft Task Specification Document
1. Determine next available task number:
   ```bash
   ls docs/tasks/
   ```
2. Draft `docs/tasks/TASK-XXX-<short-slug>.md` using `docs/tasks/TASK-TEMPLATE.md`:
   - **Context & Objective**: Clear, single-paragraph statement.
   - **Canonical Specs & Decisions**: Exact paths to ADRs, DDRs, and architecture chapters.
   - **Scope Boundaries**: Explicit list of In-Scope vs. Explicit Non-Goals.
   - **Acceptance Criteria**: Strict, testable checkboxes covering normal flow, edge cases, and test runs:
     - `[ ] <Functional criterion 1>`
     - `[ ] <Functional criterion 2>`
     - `[ ] Unit tests cover normal, edge, and error scenarios`
     - `[ ] npm test passes cleanly with 100% success`
     - `[ ] npm run check passes without TypeScript errors`
     - `[ ] npm run check:docs passes with no broken links`
   - **Verification & Testing Plan**: Target test file paths and specific test scenarios.
   - **Review Mode**:
     - `AI CI Review Only`: Self-contained, fully specified internal module or test suite.
     - `Human Review Required`: Alters public API, touches critical security boundary, or modifies fundamental game loop.
3. Update `docs/tasks/README.md` to index the new task.

### Phase 3: Doc Link Verification
1. Run the documentation reference checker:
   ```bash
   npm run check:docs
   ```
2. If any broken links or missing anchors are detected, fix them immediately.

### Phase 4: User Confirmation Gate
1. Present the shaped task to the user:
   - Task summary, size forecast (S / M / L), and review mode.
   - References to settled ADRs/DDRs.
   - Acceptance criteria and verification plan.
2. **Explicitly request confirmation**:
   *"I have shaped `docs/tasks/TASK-XXX-<slug>.md`. Are you happy to commit this task spec and create the GitHub issue?"*
3. **Wait for user confirmation.** Do NOT run `gh issue create` until confirmed.

### Phase 5: Commit & Publish Issue
1. Commit the task doc and any doc updates:
   ```bash
   git add docs/
   git commit -m "docs(tasks): shape TASK-XXX <short-slug>"
   ```
2. Create the GitHub issue referencing the task specification:
   ```bash
   gh issue create \
     --title "[TASK] <Short Imperative Title>" \
     --body "### Task Specification Document
   - **Task Spec**: \`docs/tasks/TASK-XXX-<short-slug>.md\`

   ### Goal / Problem Statement
   <Brief summary>

   ### Relevant Specs & Decisions
   - Architecture: \`<spec path>\`
   - Decision (ADR/DDR): \`<decision path>\`

   ### Acceptance Criteria
   <Copy from task doc>

   ### Review Mode
   - [x] AI CI Review Only (or Human Review Required)"
   ```
3. Extract the new issue number (e.g. `#12`).
4. Update `TASK-XXX-<slug>.md` with the assigned GitHub issue number and commit:
   ```bash
   git commit -am "docs(tasks): link TASK-XXX to issue #<number>"
   ```
5. Report the created issue URL and task file path to the user. The issue is now ready for autonomous execution via `/skill:work-on-issue <number>`.
