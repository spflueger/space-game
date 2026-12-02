# Space Game Agent Constitution

## 1. Prime Directives
1. **Never commit directly to `main`**: All work happens in isolated feature branches. *Sole exception: while the temporary [fast-track prototyping mode](docs/ai-workflow.md#7-fast-track-prototyping-mode-temporary-early-phase-exception) is active, the `fast-track` skill commits task by task directly on `main`.*
2. **Never open a PR or mark work complete without passing automated checks**: Code must be accompanied by tests, and the project test suite (`npm test`) must pass cleanly.
3. **Strict Scope Discipline**: Work strictly within the boundaries of the assigned issue. Do not perform unrelated refactoring, rewrite unrelated subsystems, or add unasked-for features.
4. **Security & Credential Boundaries**: Never log, commit, or expose API keys, tokens, or credentials. Never alter `.github/workflows/`, container definitions, or credential configs unless the issue explicitly commands it.

## 2. Authority & Decision Boundaries
- **Autonomous Decisions (Allowed without human input)**:
  - Internal algorithm and data-structure choices inside scoped modules.
  - Adding helper functions, unit tests, and internal types.
  - Resolving non-breaking edge cases aligned with existing specs and ADRs.
- **Mandatory Escalation (Stop and request human input)**:
  - **Scope Creep / Architectural Drift**: The ticket unexpectedly requires modifying a core architectural boundary or public API defined in an ADR.
  - **Specification Conflicts**: Acceptance criteria contradict an existing ADR or architecture document.
  - **Ambiguity with Divergent Trade-offs**: Missing requirements where two or more distinct, valid designs exist with significantly different consequences.
  - **Upstream Breakage**: Unresolvable test/build failures in code outside the issue scope.

## 3. Precedence Hierarchy
When guidelines or documents appear to conflict:
1. **Security rules & explicit task acceptance criteria**
2. **Architecture Decisions (`/docs/decisions/architecture/ADR-*.md`)**
3. **Domain & Game Design Decisions (`/docs/decisions/domain/DDR-*.md`)**
4. **Architecture specs (`/docs/architecture/*.md`) and Domain specs (`/docs/domain/*.md`)**
5. **Existing automated tests and code**
6. **Agent inference / general defaults**

*If a conflict arises between levels 1–4, document the conflict and escalate to a human. Never guess.*

## 4. Commit Message Conventions
All commit messages must strictly adhere to the Angular Conventional Commits format:
```
<type>(<scope>): <summary>

[optional body]

[optional footer(s)]
```

### Allowed Types:
- `feat`: A new feature
- `fix`: A bug fix
- `docs`: Documentation changes only
- `style`: Formatting, missing semicolons, etc. (no logic change)
- `refactor`: Refactoring production code without changing behavior
- `perf`: Code change that improves performance
- `test`: Adding or correcting tests
- `build`: Changes to build system or external dependencies
- `ci`: Changes to CI configuration and automation scripts
- `chore`: Maintenance tasks, dev environment, tooling
- `revert`: Reverts a previous commit
- `devai`: Changes to AI agent instructions (`AGENTS.md`), prompts, skills, or AI developer configuration (`.pi/*`)

### Rules:
- Scope is optional (e.g. `feat(core):`, `devai(skills):`, `chore(env):`).
- Summary in lowercase, imperative mood, without trailing period.
- Header length should not exceed 100 characters (recommended $\le 72$).
- Verified locally via Git `commit-msg` hook (`.githooks/commit-msg`).

## 5. Documentation & Single Source of Truth (SSOT)
- **Workflow Guide**: See [AI Development Workflow](docs/ai-workflow.md) for the complete end-to-end lifecycle (Planning $\to$ Shaping $\to$ Implementation $\to$ Review).
- **Document Once, Reference Everywhere**: Never duplicate game rules or architectural decisions across documents. State the rule canonically once, then use relative markdown links.
- **Canonical Directories**:
  - `docs/domain/`: Game universe, concepts, entities, and mechanics.
  - `docs/architecture/`: arc42 structural building blocks, runtime view, and pipelines.
  - `docs/decisions/architecture/`: ADRs for technical trade-offs and structural decisions.
  - `docs/decisions/domain/`: DDRs for game rules, combat formulas, turn phases, and balance.
  - `docs/tickets/`: Shaped ticket and epic specifications with strict acceptance criteria and verification plans.
- **Reference Integrity**: All internal links must be valid and verified via `npm run check:docs`.

## 6. Skills & Commands Reference
Workflow procedures are defined canonically in `.pi/skills/` (and shared with Claude Code via symlinks in `.claude/commands/`, avoiding duplicate definitions):
- `/skill:triage-ticket <id>` (or `/triage-ticket <id>`): Ingest raw intake issues, evaluate against specs, and draft planning briefs with sketch tables.
- `/skill:plan-milestone <title>` (or `/plan-milestone <title>`): Optional milestone planning and delivery forecasting from sketch tables.
- `/skill:shape-ticket <id>` (or `/shape-ticket <id>`): Deep-dive ticket shaping into version-controlled git ticket files and shaping PR.
- `/skill:fast-track [task]` (or `/fast-track [task]`): [Prototyping Mode] Conversational spec drafting and autonomous task-by-task execution with one commit per task directly on `main` (no branches or PRs) for early-stage proof of concepts.
- `/skill:draft-decision <adr|ddr> <topic>` (or `/draft-decision <adr|ddr> <topic>`): Fast creation of an Architecture or Domain Decision Record.
- `/skill:manage-docs <task>` (or `/manage-docs <task>`): Documentation audit, SSOT deduplication, and link integrity verification.
- `/skill:work-on-issue <id>` (or `/work-on-issue <id>`): Pick up an autonomous issue, build it, test it, and open a PR.
- `/skill:resolve-pr-feedback <pr-id>` (or `/resolve-pr-feedback <pr-id>`): Address CI AI review feedback or human review comments on an open PR.

### Subagent Delegation & Tasks
When performing complex workflows (such as planning, ticket shaping, architectural investigation, or test verification), agents may delegate to specialized subagents or sub-tasks:
- **Triage & Planning**: Ingests raw issues, checks against existing architecture and active tickets, and drafts planning briefs.
- **Ticket Shaper**: Settles architectural/domain forks (ADRs/DDRs), crafts version-controlled ticket files, and updates issue tracking.
- **Doc Maintainer**: Audits documentation for Single Source of Truth (SSOT), eliminates duplicate content with canonical links, and validates integrity via `npm run check:docs`.
- **Test & Verification**: Runs `npm test` and `npm run check`, verifying edge cases and error paths before submitting PRs.


## 7. Refactoring & Code Intelligence Tooling
To ensure fast, reliable refactorings with minimal token expenditure and zero regex fragility, agents have access to **native MCP tools** (and corresponding CLI fallbacks):

### 1. Structural Search & Rewrite: `ast_grep_search` & `ast_grep_rewrite` (Universal)
Works natively across TypeScript, Rust, Go, Python, and C/C++.
- **Native Tool**: Call `ast_grep_rewrite({ pattern: "$OBJ.oldMethod($$$ARGS)", rewrite: "$OBJ.newMethod($$$ARGS)", paths: [...] })`.
- **Rule**: Never execute dozens of repetitive manual string edits for multiline AST transformations. Use `ast_grep_rewrite`.
- **CLI Fallback**: `ast-grep run -p '<pattern>' -r '<replacement>' -U [paths]`.

### 2. Module Movement & Import Updates: `ts_move_module` (TypeScript)
- **Native Tool**: Call `ts_move_module({ sourcePath: "src/old/path.ts", targetPath: "src/new/path.ts" })`.
- **Rule**: When moving, renaming, or reorganizing TypeScript files, do **not** manually calculate and rewrite relative `../` import paths across dozens of files.

### 3. Symbol Renaming: `ts_rename_symbol` (TypeScript)
- **Native Tool**: Call `ts_rename_symbol({ filePath: "src/file.ts", currentName: "oldFunc", newName: "newFunc" })`.
- **Rule**: When renaming an exported function, class, interface, type, or variable across the project, use the compiler AST renamer rather than global string search-and-replace.

### 4. Verification Loop
After any refactoring operation, verify project integrity before opening a PR:
```bash
npm run check   # Typecheck (tsc --noEmit)
npm test        # Test suite (vitest)
npm run check:docs # Link integrity
```

