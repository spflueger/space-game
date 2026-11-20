# Shaped Tickets (`docs/tickets/`)

This directory contains version-controlled specifications for autonomous agent tickets.

## Why Ticket Specs in Git?
1. **Single Source of Truth**: The ticket definition lives with the code, branches with the code, and is reviewed alongside the code.
2. **Offline & Container Accessibility**: Autonomous agents running in isolated containers or offline dev environments can access the full ticket specification without external API calls.
3. **Auditability & Diff History**: Changes to ticket requirements during shaping or review are tracked in git history.
4. **Lean GitHub Issues**: GitHub issues stay clean and lightweight, acting as notification/tracking anchors that point directly to the corresponding `docs/tickets/TICKET-*.md` file.

## Ticket Lifecycle
1. **Shaping (`/skill:shape-ticket` or `/shape-ticket`)**: The ticket is specified using [TICKET-TEMPLATE.md](./TICKET-TEMPLATE.md). Prerequisites (ADRs, DDRs, domain docs) are resolved.
2. **Review & Confirmation**: The user confirms the shaped ticket doc before publication.
3. **GitHub Issue Publication**: The issue is created on GitHub referencing this file (`docs/tickets/TICKET-XXX-<slug>.md`).
4. **Implementation (`/skill:work-on-issue` or `/work-on-issue`)**: The agent reads the ticket document and executes the implementation autonomously.
5. **Completion**: When the PR merges, the ticket status updates to `Completed`.

## Tickets Index
- [Template: TICKET-TEMPLATE.md](./TICKET-TEMPLATE.md)
