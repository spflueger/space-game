Address review comments, CI test failures, or AI review requests on an open Pull Request.

Argument: `$1` (GitHub PR Number)

## Workflow Steps

### Phase 1: Fetch Feedback & State
1. **Checkout PR branch**:
   ```bash
   gh pr checkout $1
   ```
2. **Retrieve PR comments and review remarks**:
   ```bash
   gh pr view $1 --comments
   ```
3. **Retrieve failing CI checks (if any)**:
   ```bash
   gh pr checks $1
   ```

### Phase 2: Analyze & Classify Feedback
1. Read each comment/failure and categorize:
   - **Bug / Regression / Missing Test**: Valid technical fix $\to$ plan the fix.
   - **Architectural Scope Change**: Reviewer is asking for an architectural change or scope expansion beyond the original issue:
     - Check `/docs/decisions/` and `/docs/architecture/`.
     - If it conflicts with existing ADRs or blows up scope, post an escalation comment and stop.
   - **Stylistic / Minor Refactor**: Apply clean code adjustment.

### Phase 3: Apply Fixes & Verify
1. Modify source files and update/add corresponding unit tests.
2. Run test verification locally:
   ```bash
   npm test && npm run check
   ```
   Do not commit until all checks pass cleanly.

### Phase 4: Push Update & Reply
1. Commit the fixes:
   ```bash
   git add -A
   git commit -m "fix(pr-$1): address review feedback"
   ```
2. Push to branch:
   ```bash
   git push
   ```
3. Post a comment on the PR detailing the resolutions:
   ```bash
   gh pr comment $1 --body "### Review Feedback Resolved\n- Addressed feedback and verified all checks pass cleanly via \`npm test\` and \`npm run check\`."
   ```
