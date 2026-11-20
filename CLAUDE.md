# Claude Code Guidelines & Configuration

This project supports **Claude Code** alongside **Pi Coding Agent**.

## Core Constitution & Precedence
You must strictly adhere to the project constitution in [AGENTS.md](./AGENTS.md) and the end-to-end lifecycle defined in [AI Development Workflow](./docs/ai-workflow.md):
1. **Never commit directly to `main`**: All work happens on dedicated feature branches.
2. **Never open a PR without passing checks**: `npm test` and `npm run check` must pass cleanly.
3. **Strict Scope Discipline**: Work strictly within the boundaries of the assigned task/issue.
4. **Precedence Hierarchy**:
   1. Explicit task acceptance criteria & security boundaries
   2. Architecture Decision Records (`/docs/decisions/architecture/ADR-*.md`)
   3. Domain Decision Records (`/docs/decisions/domain/DDR-*.md`)
   4. Architecture specs (`/docs/architecture/*.md`) and Domain specs (`/docs/domain/*.md`)
   5. Existing tests and code
   6. Agent defaults / inference

## Commit Conventions
All commit messages must follow Angular Conventional Commits (enforced by `.githooks/commit-msg`):
`<type>(<scope>): <summary>`
Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`, `devai`.

## Commands & Skills Reference
Claude Code slash commands are defined in `.claude/commands/`:
- `/plan-feature <feature>`: High-level epic decomposition, vertical slicing, and effort forecasting.
- `/shape-ticket <slice>`: Deep-dive ticket shaping into a versioned `docs/tickets/TICKET-*.md` spec and GitHub issue creation.
- `/draft-decision <adr|ddr> <topic>`: Fast creation of an Architecture or Domain Decision Record.
- `/manage-docs <task>`: Documentation audit, SSOT deduplication, and link integrity verification.
- `/work-on-issue <issue-number>`: Autonomous end-to-end implementation of a GitHub issue from branch creation to pull request.
- `/resolve-pr-feedback <pr-number>`: Autonomous resolution of CI failures or human/bot review comments on an open PR.

## Subagent Delegation & Tasks
When performing complex tasks (such as planning, ticket shaping, architectural analysis, or verification), leverage Claude Code's task tool / subagents:
- **Feature Planner Subagent**: Analyzes architecture and domain docs, identifies prerequisite decisions, slices features into small vertical tasks, and computes sizing forecasts.
- **Ticket Shaper Subagent**: Performs pre-flight checks, verifies prerequisites, crafts version-controlled ticket specs (`docs/tickets/TICKET-*.md`) with testable criteria, and prepares GitHub issues.
- **Doc Maintainer Subagent**: Audits documentation for Single Source of Truth (SSOT), eliminates duplicate content with canonical links, and validates integrity via `npm run check:docs`.
- **Spec Investigator Subagent**: Reads relevant ADRs and domain specifications before code generation.
- **Test & Verification Subagent**: Runs `npm test` and `npm run check`, verifying that edge cases and error paths are covered.
- **Reviewer Subagent**: Inspects diffs prior to PR creation for determinism (no `Math.random()`, seedable PRNGs only) and style consistency.
