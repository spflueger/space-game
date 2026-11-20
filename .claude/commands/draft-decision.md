Draft an Architecture Decision Record (ADR) or Domain Decision Record (DDR).

Argument: `$1` (adr | ddr) and `$2` (Title / Topic)

## Workflow Steps

### Phase 1: Topic Discovery & Options Analysis
1. Determine whether the decision is technical (**ADR**) or gameplay/mechanic (**DDR**).
2. Inspect existing decisions in `docs/decisions/` to ensure no conflict or duplication.
3. Formulate the problem statement and identify at least two viable options with their trade-offs.

### Phase 2: File Creation & Numbering
1. Identify the next available number in the target directory:
   - For ADR: `ls docs/decisions/architecture/ADR-*.md`
   - For DDR: `ls docs/decisions/domain/DDR-*.md`
2. Create the file:
   - ADR: `docs/decisions/architecture/ADR-XXX-<short-slug>.md` using template from `docs/decisions/architecture/README.md`.
   - DDR: `docs/decisions/domain/DDR-XXX-<short-slug>.md` using template from `docs/decisions/domain/README.md`.
3. Set status to `Draft` or `Accepted` depending on user review.

### Phase 3: Update Index & Cross-References
1. Add the new record to the `## Decisions Index` in the respective `README.md`:
   - `docs/decisions/architecture/README.md` for ADRs
   - `docs/decisions/domain/README.md` for DDRs
2. If related specs exist in `docs/domain/` or `docs/architecture/`, add a cross-reference link to the new decision rather than restating the decision.

### Phase 4: Verification & Link Check
1. Run doc reference checker:
   ```bash
   npm run check:docs
   ```
2. Fix any missing anchors or broken links.

### Phase 5: User Confirmation & Commit
1. Present the drafted decision to the user for confirmation.
2. Once confirmed, commit the decision:
   ```bash
   git add docs/decisions/
   git commit -m "docs($1): record $1-XXX <short-slug>"
   ```
