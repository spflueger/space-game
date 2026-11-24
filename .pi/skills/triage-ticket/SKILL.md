---
name: triage-ticket
description: Collaborative triage of raw intake issues. Evaluates an issue against documentation, identifies duplicates or conflicts, and drafts a planning brief or resolution.
---

# Skill: Triage Ticket

Triages an unprocessed intake issue (`status:pending`), checking it against existing architecture, domain specifications, decision records, and active tickets.

## Usage
`/skill:triage-ticket <issue-number>`

---

## Workflow Steps

### Phase 1: Ingest & Research
1. **Fetch Issue**:
   ```bash
   gh issue view <issue-number> --json number,title,body,labels,assignees
   ```
2. **Context & Precedent Check**:
   - Search `docs/` and existing `docs/tickets/` to check whether this is a duplicate or overlaps with an open epic.
   - Check `docs/decisions/` to determine if this request conflicts with an established Architecture Decision (ADR) or Domain Decision (DDR).

### Phase 2: Formulate Assessment & Sizing
Evaluate the issue and classify into one of three outcomes:

1. **Needs Revision**: The description is missing crucial context, reproductions, or user motivation that only the author can answer.
2. **Abandoned**: The request conflicts with core architectural goals, is an outright duplicate, or is deemed out of scope.
3. **Briefed**: The request is worthwhile and clear enough to sketch.
   - Estimate whether this is an **Epic** (> Size L, multi-slice capability) or a **Standalone Ticket** ($\le$ Size L).
   - Formulate a **Brief** following `.github/ISSUE_TEMPLATE/brief.md`:
     - Problem & Motivation
     - Goal & Scope Boundaries
     - Open Questions for shaping
     - `## Sketch` table listing projected tickets, areas, types, sizes (S/M/L), counts, and for epics, a final `Not yet foreseen` row.

### Phase 3: Present to Human for Confirmation
Present the proposed outcome and drafted response to the user.

- If **Needs Revision**:
  - Show the specific clarifying questions.
  - On user confirmation:
    ```bash
    gh issue comment <issue-number> --body "<Clarifying questions>"
    gh issue edit <issue-number> --add-label "status:needs-revision" --remove-label "status:pending"
    ```
- If **Abandoned**:
  - Show the rationale and linked ADRs/specs.
  - On user confirmation:
    ```bash
    gh issue close <issue-number> --comment "Closed as abandoned: <Rationale>"
    gh issue edit <issue-number> --add-label "status:abandoned" --remove-label "status:pending"
    ```
- If **Briefed**:
  - Show the drafted Brief and Sketch table.
  - On user confirmation:
    ```bash
    gh issue edit <issue-number> --body "<Drafted Brief with Sketch table>" --add-label "status:briefed" --remove-label "status:pending"
    ```
    If it is an epic brief, add the label `type:epic` and prefix the title with `Epic KEY — <Title>`.

### Phase 4: Summary & Next Step
Report completion to the user. The issue is now triaged and ready for optional milestone planning (`/skill:plan-milestone`) or direct ticket shaping (`/skill:shape-ticket`).
