---
name: manage-docs
description: Maintain and audit project documentation for Single Source of Truth (SSOT), link integrity, and minimal duplication. Use when updating specs or refactoring documentation.
---

# Skill: Manage Docs

Maintains the project's documentation hierarchy according to Single Source of Truth (SSOT) principles, resolves duplicate statements with canonical cross-references, and ensures link validity.

## Usage
`/skill:manage-docs "<documentation update task or audit request>"`

---

## SSOT Ownership Hierarchy

| Directory | Canonical Responsibility | Never Put Here |
|---|---|---|
| `docs/domain/` | Game universe, entities, mechanics, rules | Implementation details, file paths, TypeScript types |
| `docs/architecture/` | arc42 building blocks, runtime pipelines, data flow | Raw game design formulas (link to DDR instead) |
| `docs/decisions/architecture/` | Technical trade-offs, patterns, data immutability | Game rules or mechanic balance |
| `docs/decisions/domain/` | Combat calculations, turn phases, simulation balance | Code design or framework choices |
| `docs/plans/` | Feature slicing, high-level roadmaps, forecasts | Final acceptance criteria (belongs in tickets) |
| `docs/tickets/` | Shaped ticket specs, strict acceptance criteria, test plans | Re-defined rules (always link to ADR/DDR/spec) |

---

## Workflow Steps

### Phase 1: Identify Canonical Location
1. When new information or updates arrive, identify the *single* canonical home based on the matrix above.
2. If this is a major architectural or game balance decision, verify whether an ADR or DDR is required.

### Phase 2: Update & De-Duplicate
1. Write the canonical description in the designated file.
2. Search other docs for duplicate or conflicting statements:
   ```bash
   grep -rn "<keyword>" docs/
   ```
3. Replace redundant explanations in other documents with a direct Markdown link to the canonical source:
   *Example*: Replace repeated turn order rules with:
   `See [DDR-001: Turn Structure and Phase Order](../decisions/domain/DDR-001-turn-structure-and-phases.md) for canonical turn resolution sequencing.`

### Phase 3: Index Maintenance
1. Ensure any newly added documents are indexed in their parent directory's `README.md`.
2. Check `docs/architecture/README.md`, `docs/domain/README.md`, `docs/decisions/*/README.md`, `docs/plans/README.md`, or `docs/tickets/README.md`.

### Phase 4: Link & Anchor Validation
1. Execute the automated link checker:
   ```bash
   npm run check:docs
   ```
2. If any broken links or missing anchors are found, fix them immediately.

### Phase 5: Commit Changes
1. Commit doc updates using Angular Conventional Commits:
   ```bash
   git add docs/
   git commit -m "docs(<scope>): <concise summary of doc change>"
   ```
