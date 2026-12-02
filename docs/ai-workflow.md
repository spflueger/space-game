# Autonomous AI Development Workflow

This document defines the lifecycle for software development using autonomous AI coding agents (**Pi Coding Agent** and **Claude Code**). It is designed to be **modular and project-agnostic**, allowing this system to be ported to any repository.

---

## 1. Core Principles

### Principle 1: The File / Tracker Split
To prevent requirement drift between the issue tracker (GitHub, GitLab) and git branches:
- **Git Files (`docs/tickets/`) hold the specification truth**: Goal, context, settled architectural decisions (ADRs), scope boundaries, acceptance criteria, and dependencies.
- **The Issue Tracker holds volatile state**: Open/closed status, assignees, labels (`status:pending`, `status:briefed`, `status:ready`, `status:in-progress`), milestones, and discussion.
- **The issue description carries no content of its own once shaped**: It becomes a single pointer stub to the canonical file in git.

### Principle 2: No `Status:` in Ticket Files
A ticket file never carries a `Status:` field—it goes stale immediately.
- A ticket file on `main` is accepted and shaped.
- Its readiness is derived from git plus whether dependencies in its `**Blocked by:**` line are closed.

### Principle 3: Single Source of Truth (SSOT)
Specifications, rules, and architecture decisions are documented canonically once in their designated directories (`docs/domain/`, `docs/architecture/`, `docs/decisions/`). Tickets reference these canonical sources rather than duplicating them.

### Principle 4: Pre-Settled Decisions (No Implementation Escalation)
An autonomous agent must never make high-level architectural trade-offs or invent game/domain rules during code generation. All forks are resolved during shaping via formal Decision Records (ADRs/DDRs) before implementation starts.

---

## 2. Directory Layout

```text
docs/
  architecture/               # System architecture and building blocks (arc42)
  decisions/                  # Architecture Decision Records (ADR) & Domain Decision Records (DDR)
  domain/                     # Business domain rules, models, and specifications
  tickets/                    # Version-controlled implementation tickets
    <slug>.md                 # Standalone ticket (Size S / M / L)
    <epic-slug>/              # Epic directory (topic slug, e.g. dice-combat/)
      README.md               # Epic definition: Key declaration, motivation, child ticket table
      <KEY>-<n>-<slug>.md     # Child tickets (e.g. CMBT-1-dice-roller.md)
    archive/
      <milestone>/            # Shipped milestone tickets
  glossary.md                 # Project-wide Ubiquitous Language & arc42 Section 12
  ai-workflow.md              # This workflow guide
```

---

## 3. Sizing & Dependency Standard

### Sizing Scale (Cognitive Complexity & Review Effort)
Ticket sizing is determined by **implementation and review complexity** (cognitive load, risk, and blast radius), **not raw lines of code (LOC)**. A mechanical refactoring moving 500 lines across files is Size S/M because verification is straightforward, whereas a 30-line state machine transition or balance formula may be Size M/L due to high reasoning density and review scrutiny.

- **S (Small — Low Complexity / Routine Review)**:
  - *Profile*: Isolated blast radius, routine cognitive load, high automated verifiability. Review takes ~5–15 minutes.
  - *Examples*: Pure utility functions, helper math, localized bug fixes with obvious root causes, unit test additions.
  - *Refactoring*: Mechanical refactorings (identifier renames, file moves/splits, syntax upgrades, import reorganization) even if touching many files.
- **M (Medium — Moderate Complexity / Standard Review)**:
  - *Profile*: Coherent subsystem slice, standard business logic or integration across 1–2 modules. Requires checking module interactions and edge cases. Review takes ~15–30 minutes.
  - *Examples*: Single phase reducer, game action handler, CLI command integration, stateful component slice, integration tests.
  - *Refactoring*: Structural refactorings modifying internal interfaces, extracting shared state, or decoupling modules while maintaining behavior.
- **L (Large — High Complexity / Intensive Review)**:
  - *Profile*: High cognitive load, delicate logic, or significant architectural impact within a single slice. High risk of subtle regression. Review takes ~30–60 minutes.
  - *Examples*: Turn engine / sequencing core, mathematical combat simulation models, cross-cutting protocol or serialization changes.
  - *Refactoring*: Public API contract changes, core state store redesigns with migration/deprecation paths.
- **Epic (> Size L — Compound Capability)**:
  - Any capability that exceeds Size L in complexity or requires multiple distinct implementation slices. Must be sliced into an epic directory containing child tickets of size $\le$ L during shaping.

### Dependency Headers
Tickets state dependencies on a single parseable header line:
```markdown
# CMBT-2 — Combat Round Reducer

**Tracked as** [#15](https://github.com/...)
**Blocked by:** CMBT-1
<!-- Parent: README — Labels: type:feature, size:M -->
```

---

## 4. The 5-Phase Lifecycle

```
[ Raw Idea / Bug / Feedback ]
              │
              ▼
    Phase 1: Intake & Triage (/triage-ticket)
    ├── Needs Revision  ──> Asks questions, labels 'status:needs-revision'
    ├── Abandoned       ──> Closes issue with rationale, labels 'status:abandoned'
    └── Briefed         ──> Replaces description with Brief & ## Sketch table,
                            labels 'status:briefed'
              │
              ▼
    Phase 2: Milestone Planning (/plan-milestone) [Optional]
    └── Reads sketch tables across briefed issues to forecast delivery & set milestones
              │
              ▼
    Phase 3: Ticket Shaping (/shape-ticket)
    ├── Slices into Standalone Ticket (<slug>.md) or Epic (<epic-slug>/)
    ├── Settles architectural forks via /draft-decision (ADRs/DDRs)
    ├── Preserves previous brief as issue comment (**Planning brief**)
    ├── Replaces issue description with canonical pointer stub
    └── Opens Shaping PR against main (human review / CI)
              │
              ▼ (Shaping PR merges to main ──> Issue is 'status:ready')
              │
    Phase 4: Autonomous Implementation (/work-on-issue)
    ├── Autonomous agent claims unassigned ready ticket
    ├── Creates branch feature/issue-<id>-<slug>, sets 'status:in-progress'
    ├── Implements minimal code + comprehensive automated tests
    ├── Runs Pre-PR self-review (determinism, strict types, coverage)
    └── Opens Pull Request with 'Closes #<id>', sets 'status:in-review'
              │
              ▼
    Phase 5: Review & Feedback Resolution (/resolve-pr-feedback)
    ├── Autonomous agent addresses review remarks and CI failures
    └── PR merges ──> Issue automatically closes ('Done')
```

---

## 5. Phase Details

### Phase 1: Intake & Triage
- **Skill**: `/triage-ticket <issue-number>`
- **Inputs**: Raw issue submitted via `.github/ISSUE_TEMPLATE/intake.md` with label `status:pending`.
- **Outcomes**:
  1. **Needs Revision**: Flags missing reproduction steps or unclear scope. Posts clarifying questions to author.
  2. **Abandoned**: Rejects duplicates or ideas that violate core architecture. Closes issue with clear rationale.
  3. **Briefed**: Formulates a **Planning Brief** containing:
     - Problem & Motivation
     - Goal & Scope Boundaries
     - Open Questions for shaping
     - `## Sketch` table estimating ticket rows, sizes (S/M/L), and an unforeseen buffer row for epics.
     - Sets label `status:briefed`.

### Phase 2: Milestone Planning (Optional)
- **Skill**: `/plan-milestone "<milestone-title>"`
- **Activities**: Reads `## Sketch` tables across `status:briefed` and `status:ready` issues. Calculates aggregate sizing forecasts (number of S, M, L tickets) and assigns issues to a milestone upon human approval.

### Phase 3: Ticket Shaping
- **Skill**: `/shape-ticket <issue-number>`
- **Activities**:
  1. Checks if architectural trade-offs exist; calls `/draft-decision` if a new ADR or DDR is needed.
  2. Branches `docs/shape-issue-<number>`.
  3. Writes git ticket file(s):
     - Epic: `docs/tickets/<epic-slug>/README.md` and child tickets `<KEY>-<n>-<slug>.md`.
     - Standalone: `docs/tickets/<slug>.md`.
  4. Preserves the earlier brief as an issue comment (`**Planning brief**`).
  5. Replaces the issue description with the canonical pointer stub:
     ```markdown
     📄 **Canonical ticket:** [`docs/tickets/<path-to-file>.md`](...)
     — motivation, scope, settled decisions, and acceptance criteria live there. This issue tracks progress.
     ```
  6. Opens a shaping PR against `main`. Once merged, the issue transitions to `status:ready`.

### Phase 4: Autonomous Implementation
- **Skill**: `/work-on-issue <issue-number>`
- **Activities**:
  1. Ingests the canonical ticket file directly from git.
  2. Creates feature branch: `feature/issue-<number>-<slug>`.
  3. Implements code fulfilling all acceptance criteria.
  4. Adds automated tests covering normal, edge, and error scenarios.
  5. Pre-PR local self-review:
     - Verifies zero non-deterministic APIs (seedable PRNGs only).
     - Verifies architectural alignment with ADRs.
     - Verifies strict typing and zero lint warnings.
     - Verifies documentation links via `npm run check:docs`.
  6. Pushes branch and creates PR with `Closes #<issue-number>`.

### Phase 5: Feedback & CI Resolution
- **Skill**: `/resolve-pr-feedback <pr-number>`
- **Activities**:
  1. Fetches review remarks and failing CI logs.
  2. Categorizes remarks (bugs, missing tests, or stylistic tweaks).
  3. Implements fixes, verifies all tests pass cleanly, and pushes updates.
  4. PR merges into `main`, which automatically closes the GitHub issue.

---

## 6. Dual-Stack Tooling Reference

Every workflow capability is available in both **Pi Coding Agent** and **Claude Code**:

| Workflow Stage | Pi Skill | Claude Code Command | Primary Output |
|---|---|---|---|
| **Triage** | `/skill:triage-ticket <iid>` | `/triage-ticket <iid>` | Brief with `## Sketch` table |
| **Milestone Planning** | `/skill:plan-milestone <name>` | `/plan-milestone <name>` | Sizing summary & milestone assignment |
| **Ticket Shaping** | `/skill:shape-ticket <iid>` | `/shape-ticket <iid>` | Git ticket file(s) & Shaping PR |
| **Draft Decision** | `/skill:draft-decision <type> <topic>` | `/draft-decision <type> <topic>` | `docs/decisions/<type>/...` |
| **Doc Maintenance** | `/skill:manage-docs <task>` | `/manage-docs <task>` | SSOT synchronization & link audit |
| **Link Integrity** | `npm run check:docs` | `npm run check:docs` | Link audit report |
| **Implementation** | `/skill:work-on-issue <iid>` | `/work-on-issue <iid>` | Feature branch, tests, Pull Request |
| **Feedback Resolution**| `/skill:resolve-pr-feedback <iid>` | `/resolve-pr-feedback <iid>` | Fix commits & comment update |

### Avoiding Tool Duplication (Single Source of Truth)
To eliminate duplicate maintenance across agent platforms:
- **Canonical Skill Definitions**: All workflow steps are defined canonically under `.pi/skills/<skill-name>/SKILL.md` conforming to the open Agent Skills specification.
- **Claude Code Symlinks**: Each command in `.claude/commands/<command-name>.md` is a git symbolic link to its canonical `SKILL.md` counterpart.
- **Project-Agnostic Workflows**: The skills and commands contain zero project-specific domain rules or formulas. All project-specific constraints (determinism, combat formulas, architecture boundaries) live canonically in `AGENTS.md`, `/docs/domain/`, `/docs/architecture/`, and `/docs/decisions/`.
- **Automated Verification**: `npm run check:docs` validates that every skill in `.pi/skills/` has an active, valid symlink in `.claude/commands/`.

---

<!-- ========================================================================= -->
<!-- TEMPORARY EXTENSION: FAST-TRACK PROTOTYPING MODE                         -->
<!-- REMOVAL INSTRUCTION: Delete this entire section, docs/prototype/, and    -->
<!-- .pi/skills/fast-track/ when graduating to the standard production cycle. -->
<!-- ========================================================================= -->

## 7. Fast-Track Prototyping Mode (Temporary Early-Phase Exception)

> ⚠️ **Strict Scope Limitation & Future Deprecation**:
> This mode is **only permitted in early-phase projects or proof-of-concept stages** where the core game loop is not yet proven and rapid, experimental iterations are required to discover fun and balance.
>
> **Once core mechanics and architectural foundations are validated, this fast-track mode must be deprecated and removed.** From that point forward, the standard 5-phase lifecycle (with formal ADR/DDR gates and shaped tickets on `main`) is the sole authorized path.

### How Fast-Track Works (Zero Ceremony, Continuous Slices):

The Fast-Track operates on an isolated sandbox (`docs/prototype/`), leaving standard skills and documentation structure completely untouched:

```text
docs/prototype/
  SPEC.md       <-- The living game design & configuration knobs (the "What")
  TASKS.md      <-- The living task list & session memory (the "How" and "Where we are")
```

```text
[ Brainstorm / Idea in Chat ]
              │
              ▼
    Fast-Track Loop (/fast-track)
    ├── Mode A (Planning): Updates SPEC.md and appends atomic tasks to TASKS.md
    └── Mode B (Task loop, directly on main, no branches or PRs):
        ├── Identifies next pending task [ ] in TASKS.md
        ├── Implements minimal code + automated unit tests
        ├── Runs local checks: npm run check && npm test && npm run check:docs
        ├── Marks task complete [x] and makes one commit per task
        ├── Tries to push (a push to main triggers CD for playtesting)
        └── Continues with the next task without confirmation, stopping only for real blockers
```

### Graduation to Standard Production Mode:
When the core game loop is proven fun and ready for production hardening:
1. Transfer settled concepts and rules from `docs/prototype/SPEC.md` into `docs/domain/`, `docs/architecture/`, and `docs/decisions/`.
2. Delete `docs/prototype/`.
3. Delete `.pi/skills/fast-track/` and `.claude/commands/fast-track.md`.
4. Delete this Section 7 from `docs/ai-workflow.md`.
5. Remove the `ai-review` label condition from `.github/workflows/ci.yml` to re-enable automated CI reviews on all PRs.


