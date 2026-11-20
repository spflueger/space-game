# Shaped Tasks (`docs/tasks/`)

This directory contains version-controlled specifications for autonomous agent tasks.

## Why Task Specs in Git?
1. **Single Source of Truth**: The task definition lives with the code, branches with the code, and is reviewed alongside the code.
2. **Offline & Container Accessibility**: Autonomous agents running in isolated containers or offline dev environments can access the full task specification without external API calls.
3. **Auditability & Diff History**: Changes to task requirements during shaping or review are tracked in git history.
4. **Lean GitHub Issues**: GitHub issues stay clean and lightweight, acting as notification/tracking anchors that point directly to the corresponding `docs/tasks/TASK-*.md` file.

## Task Lifecycle
1. **Shaping (`/skill:shape-ticket` or `/shape-ticket`)**: The task is specified using [TASK-TEMPLATE.md](./TASK-TEMPLATE.md). Prerequisites (ADRs, DDRs, domain docs) are resolved.
2. **Review & Confirmation**: The user confirms the shaped task doc before publication.
3. **GitHub Issue Publication**: The issue is created on GitHub referencing this file (`docs/tasks/TASK-XXX-<slug>.md`).
4. **Implementation (`/skill:work-on-issue` or `/work-on-issue`)**: The agent reads the task document and executes the implementation autonomously.
5. **Completion**: When the PR merges, the task status updates to `Completed`.

## Tasks Index
- [Template: TASK-TEMPLATE.md](./TASK-TEMPLATE.md)
