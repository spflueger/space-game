---
name: fast-track
description: Fast, iterative prototyping workflow. Continuously maintains docs/prototype/SPEC.md and TASKS.md, scopes atomic chunks, writes code and tests, and opens single-slice PRs.
---

# Skill: Fast Track (Prototyping Mode)

> ⚠️ **Temporary Prototyping Skill**:
> This skill is strictly isolated to the exploratory / proof-of-concept phase.
> It operates exclusively on `docs/prototype/SPEC.md` and `docs/prototype/TASKS.md`.
> When the prototype graduates to production, this skill and `docs/prototype/` are cleanly deleted.

## Usage
- Claude Code: `/fast-track [task-or-question]`
- Pi: `/skill:fast-track [task-or-question]`

Argument: `$*` (Optional specific task description, question, or empty to take the next task)

---

## Operating Modes

### Mode A: Setup & Specification (Brainstorm / Planning)
Use when initializing the prototype or refining gameplay rules:
1. Discuss the game concept, parameters, or mechanics with the user.
2. Maintain `docs/prototype/SPEC.md`:
   - Game concept and stake in the ground.
   - Core entities (Planets, routes, units, players).
   - Turn loop and player actions.
   - Tunable game configuration knobs (round times, generation rates, map counts).
   - Technical constraints (deterministic engine, seedable PRNG, local testability).
3. Maintain `docs/prototype/TASKS.md`:
   - Keep tasks atomic (1 PR, 1–3 files, clear test criteria).
   - Track progress via `[x]` (completed) and `[ ]` (pending).
4. Verify link integrity: `npm run check:docs`.

### Mode B: Slice Implementation (Delta Coding Loop)
Use when executing tasks:
1. **Determine the Task**:
   - If argument `$*` was provided: match or add that task to `docs/prototype/TASKS.md`.
   - If no argument: inspect `docs/prototype/TASKS.md` for the first unchecked task `[ ]`.
2. **Pre-flight Scope Confirmation**:
   - Check current code in `src/`.
   - State the goal, target files, and verification plan clearly to the user before writing code.
3. **Branch Creation**:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b prototype/<task-slug>
   ```
4. **Implement Atomic Chunk**:
   - Write clean, strictly-typed implementation in `src/`.
   - Write automated unit tests for normal and edge cases.
   - If tunable parameters are introduced, expose them in game config.
5. **Run Local Verification**:
   ```bash
   npm run check    # tsc --noEmit
   npm test         # vitest
   npm run check:docs
   ```
   Do not proceed until all checks pass cleanly.
6. **Update Progress & Commit**:
   - Check off the completed task `[x]` in `docs/prototype/TASKS.md`.
   - Commit with Angular Conventional Commits:
     ```bash
     git add -A
     git commit -m "feat(prototype): <concise summary of task>"
     ```
7. **Push & Open PR**:
   - Push branch and open PR with `gh pr create` (or provide git push command).
   - Note in PR summary: what was built, how it was verified, and the next pending task.
