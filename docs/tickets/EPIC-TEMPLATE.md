# Epic [KEY] — [Epic Title]

**Tracked as** [#{issue-number}](<link-to-issue>)
<!-- Labels: type:epic -->

## 1. Motivation & Scope
<!-- Why is this epic needed? What capability does it introduce? -->

## 2. Architecture & Domain Touchpoints
<!-- Affected systems, specifications, or decision records -->
- Architecture: `docs/architecture/...`
- Decisions: `docs/decisions/...`
- Domain / Business Specs: `docs/domain/...`

## 3. Prerequisite Decisions
<!-- Any architectural trade-offs or domain rules that must be settled in an ADR/DDR before child tickets start -->
- [ ] ADR: ...
- [ ] DDR: ...

## 4. Child Tickets & Sequencing

| ID | Title | Size | Blocked by | Target Ticket File |
|---|---|---|---|---|
| [KEY]-1 | ... | S | None | `[KEY]-1-<slug>.md` |
| [KEY]-2 | ... | M | [KEY]-1 | `[KEY]-2-<slug>.md` |
| [KEY]-3 | ... | M | [KEY]-2 | `[KEY]-3-<slug>.md` |

### Sizing Reference (Complexity & Review Effort):
Ticket sizing is based on **implementation and review complexity** (cognitive load and blast radius), not raw lines of code:
- **S (Small — Low Complexity)**: Isolated blast radius, routine logic, high automated verifiability (review ~5–15 min). Pure helpers, types, isolated fixes, or *mechanical refactorings* (renaming, moving files, import updates) even across many files.
- **M (Medium — Moderate Complexity)**: Single subsystem slice, standard business logic or 1–2 module integration (review ~15–30 min). Action handlers, phase reducers, structural refactoring of internal interfaces.
- **L (Large — High Complexity)**: High cognitive load, delicate logic, or significant architectural impact (review ~30–60 min). Core turn/state engine, combat simulation models, cross-cutting protocol changes. *(If beyond L in scope, split into another child ticket)*.

## 5. Out of Scope
<!-- Scope deliberately deferred or excluded from this epic -->
- ...
