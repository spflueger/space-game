# Claude Code Guidelines & Configuration

This project supports **Claude Code** alongside **Pi Coding Agent**.

## Core Constitution & Precedence
You must strictly adhere to the project constitution in [AGENTS.md](./AGENTS.md):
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
- `/work-on-issue <issue-number>`: Autonomous end-to-end implementation of a GitHub issue from branch creation to pull request.
- `/resolve-pr-feedback <pr-number>`: Autonomous resolution of CI failures or human/bot review comments on an open PR.

## Subagent Delegation & Tasks
When performing complex tasks (such as large architectural analysis, comprehensive test verification, or deep search), leverage Claude Code's task tool / subagents:
- **Spec Investigator Subagent**: Reads relevant ADRs and domain specifications before code generation.
- **Test & Verification Subagent**: Runs `npm test` and `npm run check`, verifying that edge cases and error paths are covered.
- **Reviewer Subagent**: Inspects diffs prior to PR creation for determinism (no `Math.random()`, seedable PRNGs only) and style consistency.
