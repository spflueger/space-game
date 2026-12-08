---
name: fast-track
description: Fast, iterative prototyping workflow. Continuously maintains docs/prototype/SPEC.md and TASKS.md, then works through atomic tasks one commit at a time directly on main without branches, PRs or confirmation, stopping only for real blockers.
---

# Skill: Fast Track (Prototyping Mode)

> ⚠️ **Temporary Prototyping Skill**:
> This skill is strictly isolated to the exploratory / proof-of-concept phase.
> It operates exclusively on `docs/prototype/SPEC.md`, `docs/prototype/TASKS.md` (open work) and `docs/prototype/TASKS-DONE.md` (archive).
> When the prototype graduates to production, this skill and `docs/prototype/` are cleanly deleted.
> While it is active, it is the one sanctioned exception to "never commit directly to `main`" in [AGENTS.md](../../../AGENTS.md).

## Usage
- Claude Code: `/fast-track [task-or-question]`
- Pi: `/skill:fast-track [task-or-question]`

Argument: `$*` (Optional specific task description, question, or empty to take the next task)

---

## Start-up: read only what you need

Starting a session must cost a few KB, not the whole repo.
- **Orientation:**
  1. `git branch --show-current && git status --short && git log --oneline -5` (Sync, see Mode B).
  2. `read docs/prototype/TASKS.md` to see open tasks.
  3. Reading `docs/prototype/SPEC.md` for high-level domain understanding is fine (it is concise).
- **Strict Prohibition on Source Inspection Before Task Selection:**
  - Do **NOT** read or grep files in `src/`, inspect recent implementation commits, or research ideas/issues until a specific task is actively being worked on.
- **Handling No Open Tasks (Mode A Transition):**
  - If `TASKS.md` has no open `[ ]` tasks (and no task was specified in `$*`): **STOP IMMEDIATELY**. Do not investigate code or brainstorm on your own. Output a brief 2–3 line status note and ask the user what to work on next.
- **When a task is selected (Mode B):**
  - Read **only**: the task's `Files:` list, and the SPEC sections it links (`grep -n '^## \|^### ' docs/prototype/SPEC.md` for outline, then `read` with `offset`/`limit`). Use targeted grep/read only within those files.
  - Look up an archived task only on demand: `grep -n 'T42\.' docs/prototype/TASKS-DONE.md`.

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
   - Keep tasks atomic (1 commit, 1–3 files, clear test criteria).
   - **IDs:** a new task takes the number in the `Next free task ID: T<n>` line, then bump that line. Never guess the number from the tasks you can see. `npm run check:docs` rejects duplicate or stale IDs.
   - **Keep task text short:** `Files`, `Build`, `Tests`, optional `Depends on`, ideally under ~15 lines. Rationale, measurements and root-cause analysis belong in the commit body or SPEC §8, not in the task.
   - `TASKS.md` holds only open tasks, the phase intros they need and the Parking Lot. Finished tasks live in `TASKS-DONE.md`.
4. Verify link integrity: `npm run check:docs`.

### Mode B: Task Loop (Commit per task, no confirmation)
Work directly on `main`. There are **no feature branches, no PRs and no confirmation prompts**. Repeat steps 1–8 for each task until a [stop condition](#stop-conditions) is hit or no unchecked tasks remain.

1. **Determine the task**:
   - If argument `$*` was provided: match or add that task to `docs/prototype/TASKS.md`.
   - Otherwise: take the first unchecked task `[ ]` in `docs/prototype/TASKS.md` (`grep -n '^- \[ \]'`). Skip a task whose `Depends on:` is still open.
   - **If no unchecked tasks remain:** STOP and drop into Mode A. Ask the user what to tackle next. Do not touch or inspect `src/`.
2. **Sync**: make sure you are on `main` (`git branch --show-current`). Local `main` may be ahead of `origin/main`, because commits are not pushed by this loop. Never reset, rebase, or pull over local commits. Leave unrelated untracked or modified files alone (for example `brainstorm.md`).
3. **Brief scope note, then start**: read only what [Start-up](#start-up-read-only-what-you-need) allows, then state the goal, target files, and verification plan in a few lines. **Do not wait for a reply.** Continue straight to implementation.
4. **Implement the atomic chunk**:
   - Write clean, strictly-typed implementation in `src/`.
   - Write automated unit tests for normal and edge cases.
   - If tunable parameters are introduced, expose them in game config.
   - Stay inside the task's scope. Tangential ideas go to the Parking Lot in `TASKS.md`, not into the code.
5. **Run local verification** (all must pass before committing):
   ```bash
   npm run check    # tsc --noEmit
   npm test         # vitest
   npm run check:docs
   ```
   Fix failures that your change caused. Do not commit a red tree.
6. **Check off and commit**: one commit per task.
   - Mark the task `[x]` **and move its block from `TASKS.md` to the end of `TASKS-DONE.md`** (under its phase heading, add the heading if it is missing there). Drop a phase intro from `TASKS.md` once its last task moved.
   - Stage **only the files that belong to the task** (including `TASKS.md` and `TASKS-DONE.md`). Never `git add -A` or `git add .`.
   - Commit with Angular Conventional Commits:
     ```bash
     git add <task files> docs/prototype/TASKS.md docs/prototype/TASKS-DONE.md
     git commit -m "feat(prototype): <concise summary of task>"
     ```
7. **Push (best effort)**: `git push origin main`. Pushes to `main` publish the `:main` image for playtesting, see [SPEC §7.1](../../../docs/prototype/SPEC.md#71-deployment).
   - If the push is rejected (for example by a branch protection ruleset), **do not work around it**: no force-push, no editing or disabling rules, no credential changes. Keep committing locally, **skip further push attempts for the rest of the session**, and report it once in your next message to the user. Unpushed local commits are safe, and the user decides how to publish them.
   - After a successful push, check CI on that commit with `gh run list --branch main --limit 1`. If it is red, fix forward before the next task.
8. **Next task**: go back to step 1 without asking. Give a one-line progress note per finished task (task id, commit, what is next).

### Stop conditions
Stop and ask the human **only** for problems you cannot resolve yourself:

- **Ambiguity with divergent trade-offs**: two or more valid designs with significantly different consequences, and the spec does not decide. Small internal choices are yours to make. Note them in the commit body.
- **Spec conflicts**: a task contradicts an ADR, DDR, or [SPEC.md](../../../docs/prototype/SPEC.md), or needs a change to a public contract defined there.
- **Upstream breakage**: checks fail in code outside the task and cannot be fixed within the task's scope.
- **Needs a human**: the task's verification is a human playtest or manual check you cannot perform (for example a playtest on a real device or with two browsers), or it can only be verified by CI on a pushed commit while pushes are blocked. Do all the code and automated parts first and commit them, then stop at the human step.
- **Security boundary**: the task would touch secrets, credentials, `.github/workflows/`, or container definitions without explicit authorization in the task text.

Everything else (naming, internal data structures, helper functions, extra tests, edge cases) is decided autonomously.
