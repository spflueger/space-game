---
name: shape-ticket
description: Deep-dive ticket shaping into version-controlled git ticket files and opens a shaping PR. Use when turning a briefed issue or requirement into concrete ticket specs.
---

# Skill: Shape Ticket

Shapes a briefed issue or requirement into version-controlled ticket specifications under `docs/tickets/`, resolves architectural/domain forks (ADRs/DDRs), preserves the planning brief as an issue comment, replaces the issue description with a canonical pointer stub, and opens a shaping Pull Request for review.

## Usage
- Claude Code: `/shape-ticket <issue-number>`
- Pi: `/skill:shape-ticket <issue-number>`

Argument: `$1` (GitHub Issue Number)

---

## Workflow Steps

### Phase 1: Ingest Brief & Audit Prerequisites
1. **Fetch Issue State**:
   ```bash
   gh issue view $1 --json number,title,body,labels
   ```
2. **Review Brief & Open Questions**:
   - Read the existing brief and sketch table.
   - Scan `docs/architecture/`, `docs/decisions/`, and `docs/domain/`.
3. **Decide Forks (ADR / DDR Check)**:
   - Does this work meet a fork that no existing ADR, DDR, or spec answers, and that has a credible alternative?
   - If yes: draft the decision record first (using `/draft-decision <adr|ddr> "<topic>"` or `/skill:draft-decision <adr|ddr> "<topic>"`).
   - Settle all forks *before* finalizing ticket acceptance criteria. Never leave architectural trade-offs to the implementation agent.

### Phase 2: File Structure & Drafting
1. **Branch for Shaping**:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b docs/shape-issue-$1
   ```

2. **Epic vs. Standalone Ticket**:
   - **If Epic (> Size L or multi-slice capability)**:
     - Create epic directory: `docs/tickets/<epic-slug>/`.
     - Pick a 2–6 uppercase letter key (e.g. `CORE`, `AUTH`, `API`).
     - Create `docs/tickets/<epic-slug>/README.md` using `docs/tickets/EPIC-TEMPLATE.md`.
     - Create child tickets: `docs/tickets/<epic-slug>/<KEY>-<n>-<slug>.md` using `docs/tickets/TICKET-TEMPLATE.md`.
     - Set header dependencies: `**Blocked by:** [KEY]-1, ...`
   - **If Standalone Ticket ($\le$ Size L)**:
     - Create `docs/tickets/<slug>.md` using `docs/tickets/TICKET-TEMPLATE.md`.
     - Set header:
       ```markdown
       # <Ticket Title>

       **Tracked as** [#$1](...)
       **Blocked by:** None
       <!-- Labels: type:feature, size:M -->
       ```
     - *(Note: Never include a `Status:` line in the file; readiness is derived from git and whether blockers are closed).*

3. **Verify Links**:
   ```bash
   npm run check:docs
   ```

### Phase 3: Present Draft to User (Human Gate)
1. Present the shaped ticket / epic structure, criteria, and any drafted ADR/DDR to the user.
2. Ask for explicit confirmation before committing and modifying the GitHub issue.

### Phase 4: Preserve Brief & Update Issue Stub
Once confirmed by the user:
1. **Preserve Brief as Issue Comment**:
   ```bash
   gh issue comment $1 --body "**Planning brief**

<original-brief-body>"
   ```
2. **Replace Issue Description with Canonical Pointer Stub**:
   ```bash
   gh issue edit $1 --body "📄 **Canonical ticket:** [\`docs/tickets/<path-to-file>.md\`](../../blob/main/docs/tickets/<path-to-file>.md)
— motivation, scope, settled decisions, and acceptance criteria live there. This issue tracks progress: assignee, labels, discussion, and open/closed state."
   ```

### Phase 5: Commit & Open Shaping PR
1. Commit changes:
   ```bash
   git add docs/
   git commit -m "docs(tickets): shape ticket #$1 specifications"
   ```
2. Push branch and open Pull Request:
   ```bash
   git push -u origin docs/shape-issue-$1
   gh pr create \
     --title "docs(tickets): shape ticket #$1" \
     --body "### Summary
   Shaped ticket specifications for issue #$1.

   ### Artifacts
   - Ticket file: \`docs/tickets/<path-to-file>.md\`

   ### Review Mode
   - [x] AI CI Review Ready
   - Once merged to \`main\`, issue becomes \`status:ready\`."
   ```
3. Report the shaping PR URL to the user. When merged to `main`, the issue is officially ready for autonomous implementation (via `/work-on-issue $1` or `/skill:work-on-issue $1`).
