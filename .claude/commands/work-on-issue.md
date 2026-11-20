Implement the requested GitHub issue end-to-end adhering to project rules, testing standards, and architecture decisions.

Argument: `$1` (GitHub Issue Number)

## Workflow Steps

### Phase 1: Ingest & Verify Scope
1. **Fetch Issue**:
   ```bash
   gh issue view $1 --json title,body,labels,assignees
   ```
2. **Review Specifications & Precedence**:
   - Check if the issue references a shaped ticket document (e.g. `docs/tickets/TICKET-*.md`). If so, read it in full as the primary source of truth.
   - Read acceptance criteria and scope boundaries.
   - Read relevant docs in `/docs/architecture/` and `/docs/decisions/`.
   - Check if `needs:human-review` label or text is present.
3. **Escalation Check**:
   - If the task violates an ADR, alters core architecture boundaries without an ADR, or lacks critical acceptance criteria:
     - **STOP.** Do not start writing code.
     - Post an escalation comment on the issue explaining the contradiction or ambiguity:
       ```bash
       gh issue comment $1 --body "⚠️ **Agent Escalation:** [Explain conflict/ambiguity and what decision is needed]"
       ```
     - Halt and report to the user.

### Phase 2: Setup Branch & Environment
1. Ensure git user identity is configured:
   ```bash
   git config user.name "space-game-agent[bot]"
   git config user.email "agent@users.noreply.github.com"
   ```
2. Switch to `main`, pull latest, and branch:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b feature/issue-$1-work
   ```

### Phase 3: Implementation & Subagent Verification
1. **Implement minimal changes**:
   - Focus solely on fulfilling the acceptance criteria.
   - Keep internal decisions clean, idiomatic, and documented.
2. **Write & Update Tests**:
   - Add unit/integration tests in `src/` validating the requirements.
   - Ensure edge cases mentioned in the issue are tested.
3. **Run Checks**:
   - Run the test suite:
     ```bash
     npm test
     ```
   - Run typecheck / lint if configured:
     ```bash
     npm run check 2>/dev/null || npx tsc --noEmit
     ```
   - Run doc link validation:
     ```bash
     npm run check:docs
     ```
   - If any test or check fails, analyze and fix until 100% green. Do not proceed until tests pass.

### Phase 3.5: Pre-PR Local Self-Review
Before creating a PR, perform an autonomous self-review against project standards:
1. Inspect the full diff against base:
   ```bash
   git diff origin/main...HEAD
   ```
2. Self-review checklist:
   - **Determinism**: Zero calls to `Math.random()` or non-deterministic APIs. All randomness must use seedable PRNGs. State transitions must be pure and immutable.
   - **Architectural Alignment**: Verified against `/docs/architecture/` and ADRs in `/docs/decisions/`.
   - **Strict Types**: No unsafe `any` casts or unhandled null/undefined values.
   - **Test Coverage**: All newly introduced branches, edge cases, and acceptance criteria have corresponding automated tests.
   - **Commit Cleanliness**: Commits follow Angular Conventional Commit conventions.
3. If any gaps or defects are identified, fix them and rerun `npm test` before continuing.

### Phase 4: Commit & Pull Request
1. Commit changes with conventional commits:
   ```bash
   git add -A
   git commit -m "feat(issue-$1): implement issue requirements"
   ```
2. Push branch:
   ```bash
   git push -u origin feature/issue-$1-work
   ```
3. Prepare PR metadata:
   - Determine if human review was requested in the issue (e.g. label `needs:human-review` or flagged in issue body).
   - Create PR via GitHub CLI:
     ```bash
     gh pr create --title "feat(issue-$1): implement issue requirements" --body "Closes #$1\n\n### Summary\n- Implemented changes according to issue specifications.\n\n### Pre-PR Local Self-Review\n- [x] Determinism verified\n- [x] Architectural compliance with /docs/architecture & ADRs\n- [x] TypeScript strictness & test coverage complete\n\n### Verification\n- Local tests passing cleanly: \`npm test\`\n\n### Review Mode\n- [ ] Needs Human Review\n- [x] Pre-PR Local Review Completed\n- [x] AI CI Review Ready"
     ```
4. If `needs:human-review` was specified, attach label to PR:
   ```bash
   gh pr edit --add-label "needs:human-review" 2>/dev/null || true
   ```
5. Report completion and PR URL.
