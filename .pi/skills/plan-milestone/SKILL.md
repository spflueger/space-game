---
name: plan-milestone
description: Optional milestone planning and delivery forecasting. Analyzes sketch tables across briefed and ready tickets to forecast scope and assign milestones.
---

# Skill: Plan Milestone

Inspects briefed and ready issues, reads their `## Sketch` tables and ticket sizes, calculates aggregate forecasts, and schedules selected issues into a project milestone.

## Usage
- Claude Code: `/plan-milestone "<milestone-title>"`
- Pi: `/skill:plan-milestone "<milestone-title>"`

Argument: `$1` (Milestone Title)

---

## Workflow Steps

### Phase 1: Scan Backlog
1. **Fetch Briefed and Ready Issues**:
   ```bash
   gh issue list --label "status:briefed" --json number,title,body,labels
   gh issue list --label "status:ready" --json number,title,labels
   ```
2. **Parse Sizing & Sketch Tables**:
   - For `status:briefed` issues: parse the `## Sketch` markdown table to extract projected ticket rows, sizes (S/M/L), and count ranges.
   - For `status:ready` issues: read the size label (`size:S`, `size:M`, `size:L`) or the linked ticket file in `docs/tickets/`.

### Phase 2: Compute Forecast Summary
1. Aggregate the ticket counts across sizing categories:
   - Total Small (S) tickets (<150 LOC)
   - Total Medium (M) tickets (150–350 LOC)
   - Total Large (L) tickets (350–600 LOC)
   - Unforeseen buffer count
2. Present the backlog inventory and forecast to the user.

### Phase 3: Milestone Assignment (Human Gate)
1. Ask the user which issues should be assigned to the milestone.
2. Upon user confirmation, update the issues in GitHub:
   ```bash
   gh issue edit <issue-number> --milestone "$1"
   ```
3. Report the updated milestone schedule to the user.
