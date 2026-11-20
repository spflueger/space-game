# Space Game AI Development Workflow

This document defines the end-to-end development lifecycle for building the Space Game with autonomous AI coding agents (**Pi Coding Agent** and **Claude Code**).

---

## 1. The Autonomous Agent Paradigm

An autonomous AI agent can reliably implement code, write tests, and open pull requests without human escalation **only if**:
1. High-level architectural boundaries and game mechanics are already established.
2. The blast radius is strictly scoped to an independently testable vertical slice.
3. Acceptance criteria are explicit, objective, and verified via automated checks (`npm test`, `npm run check`).
4. Requirements are documented once in a canonical location (Single Source of Truth) rather than restated ambiguously.

To achieve this, the workflow is organized into **three distinct tiers**:

```
                  ┌──────────────────────────────┐
                  │   Feature Idea / Mechanic    │
                  └──────────────┬───────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ Phase 1: Feature Planning                                       │
│ • Inspect architecture & domain specs                           │
│ • Detect prerequisite decisions (ADR / DDR)                     │
│ • Slice into 2–6 vertical tasks with T-shirt forecasts (S/M/L)  │
│ • Human confirmation gate                                       │
│ • Saves: docs/plans/PLAN-XXX-<slug>.md                          │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ Phase 2: Ticket Shaping                                         │
│ • Deep-dive into a single vertical slice                        │
│ • Resolve missing ADRs / DDRs & update canonical specs (SSOT)   │
│ • Draft version-controlled ticket: docs/tickets/TICKET-XXX.md   │
│ • Human confirmation gate                                       │
│ • Publish GitHub issue linking to the ticket spec               │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ Phase 3: Autonomous Implementation                              │
│ • Reads ticket spec & referenced ADRs/DDRs                      │
│ • Isolated feature branch (never commit to main)                │
│ • Implement minimal changes & comprehensive tests               │
│ • Pre-PR local self-review (determinism, types, coverage)       │
│ • Opens Pull Request                                            │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ Phase 4: Feedback & CI Resolution                               │
│ • Autonomous resolution of review comments and CI checks        │
│ • Pre-PR review checklist & automated merge                     │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. Phase 1: Feature Planning

Feature planning takes an epic, complex game system, or large refactor and analyzes how it fits into the game's architecture and domain rules.

- **Tools**:
  - Pi: `/skill:plan-feature "<feature description>"`
  - Claude Code: `/plan-feature "<feature description>"`
- **Inputs**: High-level feature concept, target mechanic, or design backlog item from `docs/domain/future-systems.md`.
- **Key Activities**:
  1. **Touchpoint Analysis**: Scan `docs/domain/`, `docs/architecture/`, and `docs/decisions/` to identify affected subsystems, state structures, or turn resolution phases.
  2. **Prerequisite Discovery**: Determine whether a technical decision (**ADR**) or gameplay balance formula (**DDR**) is missing before implementation can proceed.
  3. **Vertical Slicing**: Decompose the epic into 2–6 independently verifiable tickets. Recommended sequencing:
     - Slice 1: Domain models, pure state transitions, and reducers.
     - Slice 2: Action validation logic and business rules.
     - Slice 3: Engine execution pipeline and turn phase integration.
     - Slice 4: Presentation, serialization, or CLI bindings.
  4. **Forecasting**:
     - **S (<150 LOC diff)**: Pure types, isolated validation helper, unit tests.
     - **M (150–350 LOC diff)**: Turn phase resolution, multi-step reducer, integration tests.
     - **L (350–600 LOC diff)**: Multi-module feature slice. *(Any slice projected >600 LOC must be split)*.
- **Output**: `docs/plans/PLAN-XXX-<slug>.md` (drafted using [PLAN-TEMPLATE.md](./plans/PLAN-TEMPLATE.md)).
- **Human Gate**: The agent presents the plan and forecasts to the developer and waits for explicit approval before any tickets are scheduled.

---

## 3. Phase 2: Ticket Shaping

Ticket shaping takes a single slice from the feature plan (or a standalone requirement) and prepares it so that an autonomous implementation agent can execute it without ambiguity.

- **Tools**:
  - Pi: `/skill:shape-ticket "<slice description or plan reference>"`
  - Claude Code: `/shape-ticket "<slice description or plan reference>"`
- **Prerequisite Resolution**:
  - If the ticket touches unresolved architecture, use `/draft-decision adr` or settle the ADR first.
  - If the ticket introduces new game rules, use `/draft-decision ddr` or settle the DDR first.
- **Single Source of Truth (SSOT)**:
  - If new domain concepts or API contracts are introduced, update the canonical specification in `docs/domain/` or `docs/architecture/` directly.
  - Never copy-paste entire rule definitions into the ticket; link to the canonical document instead.
- **Output Document**: `docs/tickets/TICKET-XXX-<slug>.md` (drafted using [TICKET-TEMPLATE.md](./tickets/TICKET-TEMPLATE.md)).
  - Explicit In-Scope vs. Non-Goals.
  - Unambiguous, testable acceptance criteria checkboxes.
  - Verification & testing plan (target test file paths and test scenarios).
  - Review Mode selection:
    - **`AI CI Review Only`**: Internal logic, unit tests, non-breaking changes. Auto-mergeable once CI passes.
    - **`Human Review Required`**: Changes affecting public APIs, security boundaries, or fundamental game loop rules.
- **Human Gate & Issue Publication**:
  1. The agent presents the shaped ticket document to the developer for confirmation.
  2. Upon confirmation, the agent commits the ticket spec (`git commit -m "docs(tickets): shape TICKET-XXX..."`).
  3. The agent publishes the GitHub issue (`gh issue create`) referencing `docs/tickets/TICKET-XXX.md`.
  4. The issue number is linked back into `TICKET-XXX.md`.

---

## 4. Phase 3: Autonomous Implementation

The implementation agent takes the assigned GitHub issue and executes the ticket end-to-end.

- **Tools**:
  - Pi: `/skill:work-on-issue <issue-number>`
  - Claude Code: `/work-on-issue <issue-number>`
- **Workflow**:
  1. **Ingest & Verify**:
     - Read the GitHub issue and fetch the referenced `docs/tickets/TICKET-XXX.md`.
     - Read the linked ADRs, DDRs, and architecture chapters.
     - **Escalation Check**: If requirements are contradictory or an architectural trade-off was left unshaped, the agent stops immediately and posts an escalation comment on the issue.
  2. **Branch**:
     - Switch to `main`, pull latest, and create branch `feature/issue-<number>-<slug>`.
     - *Prime Directive: Never commit directly to `main`.*
  3. **Implement & Test**:
     - Implement minimal changes fulfilling the acceptance criteria.
     - Write comprehensive automated tests in `src/__tests__/`.
     - Run checks:
       ```bash
       npm test
       npm run check
       npm run check:docs
       ```
     - Fix any issues until 100% green.
  4. **Pre-PR Self-Review**:
     - Determinism: No `Math.random()`, seedable PRNGs only, pure state transitions.
     - Strict typing: No unsafe casts or unhandled nulls.
     - Architectural alignment with ADRs/DDRs.
     - Commits follow Angular Conventional Commits.
  5. **Pull Request**:
     - Push branch and create PR via `gh pr create`.
     - Set review mode and labels (`needs:human-review` if specified).

---

## 5. Phase 4: Feedback & CI Resolution

When automated CI checks fail or reviewers (human or bot) leave review comments, the agent resolves them autonomously.

- **Tools**:
  - Pi: `/skill:resolve-pr-feedback <pr-number>`
  - Claude Code: `/resolve-pr-feedback <pr-number>`
- **Workflow**:
  1. Checkout PR branch and retrieve review comments and check logs (`gh pr view --comments`, `gh pr checks`).
  2. Classify feedback:
     - Bug / failing test / missing edge case $\to$ apply fix and write regression tests.
     - Scope creep / architectural redesign $\to$ escalate to human.
  3. Verify all checks pass cleanly (`npm test && npm run check && npm run check:docs`).
  4. Commit fixes with conventional commits (`fix(pr-XX): address review feedback`) and push.
  5. Post summary comment on PR.

---

## 6. Documentation & Single Source of Truth (SSOT)

To keep documentation lean, discoverable, and drift-free, each folder has an exclusive canonical purpose:

| Directory | Canonical Purpose | Never Place Here |
|---|---|---|
| `docs/domain/` | Game universe, entities, mechanics, rules | Implementation details, file paths, TypeScript types |
| `docs/architecture/` | arc42 building blocks, runtime pipelines, data flow | Game design formulas (link to DDR instead) |
| `docs/decisions/architecture/` | ADRs: Technical trade-offs, patterns, data immutability | Game rules or mechanic balance |
| `docs/decisions/domain/` | DDRs: Combat calculations, turn phases, simulation balance | Code design or framework choices |
| `docs/plans/` | Feature slicing, high-level roadmaps, forecasts | Final acceptance criteria (belongs in tickets) |
| `docs/tickets/` | Shaped ticket specs, strict acceptance criteria, test plans | Re-defined rules (always link to ADR/DDR/spec) |

### Link & Reference Integrity Hook
- Run **`npm run check:docs`** anytime to verify that:
  - All Markdown links resolve to valid relative paths.
  - All Markdown anchor fragments (`#heading-slug`) match real headings in target files.
  - Zero broken references exist in `docs/`, `README.md`, `AGENTS.md`, or `CLAUDE.md`.

---

## 7. Tooling & Command Cheat Sheet

| Workflow Step | Pi Coding Agent | Claude Code | Artifact Produced |
|---|---|---|---|
| **Feature Planning** | `/skill:plan-feature "<idea>"` | `/plan-feature "<idea>"` | `docs/plans/PLAN-XXX-<slug>.md` |
| **Ticket Shaping** | `/skill:shape-ticket "<slice>"` | `/shape-ticket "<slice>"` | `docs/tickets/TICKET-XXX-<slug>.md` + GitHub Issue |
| **Draft Decision** | `/skill:draft-decision <adr\|ddr> "<topic>"` | `/draft-decision <adr\|ddr> "<topic>"` | `docs/decisions/<type>/<TYPE>-XXX-<slug>.md` |
| **Doc Maintenance** | `/skill:manage-docs "<task>"` | `/manage-docs "<task>"` | Canonical doc updates + index sync |
| **Link Verification** | `npm run check:docs` | `npm run check:docs` | Link audit report |
| **Implementation** | `/skill:work-on-issue <id>` | `/work-on-issue <id>` | Feature branch, tests, Pull Request |
| **PR Feedback** | `/skill:resolve-pr-feedback <id>` | `/resolve-pr-feedback <id>` | Fix commits, clean checks, reply comment |
