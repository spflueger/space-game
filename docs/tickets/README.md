# Project Tickets (`docs/tickets/`)

This directory contains version-controlled specifications for implementation tickets and epics.

## Core Principles
1. **The File / Tracker Split**:
   - **Git Files (`docs/tickets/`)**: Hold the truth — goal, context, settled decisions (ADRs/DDRs), boundary, acceptance criteria, and dependency line (`**Blocked by:** ...`).
   - **Issue Tracker (GitHub / GitLab)**: Holds volatile state — open/closed, assignee, labels, milestone, and discussion.
   - **No `Status:` in files**: A file on `main` is accepted and shaped. Its readiness is derived from git plus whether blockers in `**Blocked by:**` are closed.
2. **Issue Descriptions are Pointers**:
   - Once shaped, an issue's description contains only a pointer stub to its canonical file. Requirements are never duplicated between the tracker and git.

## Layout

```text
docs/tickets/
  <slug>.md                     # Standalone ticket (Size S / M / L)
  <epic-slug>/                  # Epic directory (topic slug, e.g. dice-combat/)
    README.md                   # Epic definition: Key declaration, motivation, ticket table
    <KEY>-<n>-<slug>.md         # Child tickets (e.g. CMBT-1-dice-roller.md)
  archive/
    <milestone>/                # Shipped milestone tickets
```

## Numbering & Keys
- **Standalone tickets**: Named by kebab-case slug (`<slug>.md`), without an epic prefix.
- **Epic child tickets**: Keyed and numbered `<KEY>-<n>-<slug>.md`. The `KEY` is 2–6 uppercase letters declared in the epic's `README.md` heading.

## Templates
- [Standalone Ticket Template](./TICKET-TEMPLATE.md)
- [Epic Template](./EPIC-TEMPLATE.md)
