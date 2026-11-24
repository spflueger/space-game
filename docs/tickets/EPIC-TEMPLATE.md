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

### Sizing Reference:
- **S (Small)**: `<150 LOC diff`. Pure types, helper functions, isolated validation rules, unit tests.
- **M (Medium)**: `150–350 LOC diff`. Single phase/reducer, integration tests.
- **L (Large)**: `350–600 LOC diff`. Multi-module feature slice. *(If >600 LOC, split into another child ticket)*.

## 5. Out of Scope
<!-- Scope deliberately deferred or excluded from this epic -->
- ...
