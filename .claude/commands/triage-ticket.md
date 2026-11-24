Collaborative triage of an unprocessed intake issue. Evaluates against docs, identifies duplicates or conflicts, and drafts a planning brief or resolution.

Argument: `$1` (GitHub Issue Number)

## Workflow Steps

### Phase 1: Ingest & Research
1. **Fetch Issue**:
   ```bash
   gh issue view $1 --json number,title,body,labels,assignees
   ```
2. **Context & Precedent Check**:
   - Search `docs/` and existing `docs/tickets/` to check whether this is a duplicate or overlaps with an open epic.
   - Check `docs/decisions/` to determine if this request conflicts with an established Architecture Decision (ADR) or Domain Decision (DDR).

### Phase 2: Formulate Assessment & Sizing
Evaluate the issue and classify into one of three outcomes:
1. **Needs Revision**: Missing crucial context or reproduction steps.
2. **Abandoned**: Conflicts with core architectural goals, duplicate, or out of scope.
3. **Briefed**: Worthwhile and ready to sketch.
   - Estimate whether this is an **Epic** (> Size L) or **Standalone Ticket** ($\le$ Size L).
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
    gh issue comment $1 --body "<Clarifying questions>"
    gh issue edit $1 --add-label "status:needs-revision" --remove-label "status:pending"
    ```
- If **Abandoned**:
  - Show the rationale and linked ADRs/specs.
  - On user confirmation:
    ```bash
    gh issue close $1 --comment "Closed as abandoned: <Rationale>"
    gh issue edit $1 --add-label "status:abandoned" --remove-label "status:pending"
    ```
- If **Briefed**:
  - Show the drafted Brief and Sketch table.
  - On user confirmation:
    ```bash
    gh issue edit $1 --body "<Drafted Brief with Sketch table>" --add-label "status:briefed" --remove-label "status:pending"
    ```
    If it is an epic brief, add the label `type:epic` and prefix the title with `Epic KEY — <Title>`.

### Phase 4: Summary & Next Step
Report completion to the user. Ready for optional milestone planning (`/plan-milestone`) or direct ticket shaping (`/shape-ticket`).
