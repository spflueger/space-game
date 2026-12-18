# Design: Learned Playtest Agent (Balance Training)

> ⚠️ **Temporary prototype document.** Proposal, **not scheduled** (no task in [TASKS.md](./TASKS.md) yet). It is tooling, not a game rule, so it needs no DDR. Findings that change rules go into DDRs ([DDR-004](../decisions/domain/DDR-004-command-deck-cards.md)).
>
> - **Status:** Draft
> - **Date:** 2026-12-16
> - **Related:** [SPEC §8.4](./SPEC.md#84-simulation-game-modes-ddr-004-ddr-005) (current simulation), [IDEAS §8](./IDEAS.md#8-deck-building-cards-as-actions) (deck building brainstorm), [ADR-001](../decisions/architecture/ADR-001-deterministic-game-engine.md) (deterministic engine)

## 1. Problem

Balance work on the Command Deck needs a simulation in which **the player that wins has the better strategy**. Today it does not:

- The only bot is `greedy-bot.ts`: one fixed formula. It never thins its deck and never scans. SPEC §8.4 says its results "say little about the card balance".
- A human found a dominant build by playing: buy Recycler, thin the deck, buy better cards later, with no money problems. The simulation could not have found it.
- Hand-written strategy bots would only test the strategies we already thought of.

We want a model that **learns to play the game by itself** against itself, so we can read which strategies it finds and use that as a red team for card and rule changes.

## 2. Goals and Non-goals

**Goals**

1. Train an agent from game outcomes alone (win, draw, loss), in **hours** on the dev container (16 cores, no GPU).
2. Make the learned strategies **readable**: card buy and scrap statistics, deck size over time, planet count over time, replays.
3. Make balance checks repeatable: change cards or rules, retrain (warm start), compare the reports.
4. Stay independent of the individual cards: the agent sees keyword amounts and costs, never card names (as the rules do, [DDR-004 §4](../decisions/domain/DDR-004-command-deck-cards.md#4-card-effects-keywords)).

**Non-goals**

- A shipped opponent AI for players (CPU difficulty levels stay in the SPEC backlog; this could feed them later).
- A replacement for human playtests. A human found the first exploit; the agent is a second red team.
- Any change to game rules or to `src/engine/` (the agent only uses public interfaces).
- Deep learning frameworks (PyTorch, GPU). See [§10](#10-alternatives-considered).

## 3. Baseline Measurements (2026-12-16, dev container)

Greedy bots, 2 players, 12 planets, 30 rounds, Command Deck preset, 100 games unless stated:

| Measure | Value |
|---|---|
| Cost of one round | 0.21 ms (view 0.03, bot 0.04, `resolveTurn` 0.13) |
| One game | 5.4 ms |
| Throughput, 16 worker threads | **828 games/s** (about 3M games/hour) |
| Hardware | 16 cores, 58 GB RAM, no GPU, no `torch` or `numpy` |
| Action budget fully used by the greedy bots | 6.9% of 5,592 player-rounds (average 1.3 of 4.8 actions) |
| `SCAN` orders by the greedy bots | 0 |
| Unit income from Produce cards | 35% (27,595 of 78,690) |

Consequences: the training loop can run on plain Node `worker_threads`; the action vocabulary must include `SCAN` (the bot never exercises it, so intel is untested today); with the current budget, moves and cards hardly compete (see the command budget discussion in IDEAS).

## 4. Overview

```
                 ┌─────────── trainer (main thread) ───────────┐
                 │ Evolution Strategies · league · checkpoints │
                 └───────┬─────────────────────────▲───────────┘
          noise seeds, θ │ (SharedArrayBuffer)     │ fitness per seed
                 ┌───────▼─────────────────────────┴───────────┐
                 │ worker pool (16 threads): paired games      │
                 │   agent θ±σε  vs  league opponent           │
                 │   each game = existing engine loop          │
                 └───────┬─────────────────────────────────────┘
                         │ per round, per seat
        ┌────────────────▼────────────────┐
        │ Agent: PlayerView → Order[]      │
        │  candidates → features → scorer  │
        │  pick one, apply, repeat, END    │
        └──────────────────────────────────┘
```

The engine is the environment: `getPlayerView` → agent → `resolveTurn`, exactly as in `src/sim/run-game.ts`. Everything new lives beside it (proposed layout in [§9](#9-delivery-plan)).

## 5. The Agent

### 5.1 Decision loop

One round, one seat. The agent builds the order set **one order at a time** and sees the effect of its earlier picks:

```
ctx = PlanningState(view)            // forces left per planet, hand, bank, budget left
orders = []
repeat:
  cands  = generate(ctx)             // only legal orders, plus END
  scores = cands.map(c => scorer(features(ctx, c)))
  c      = sample(softmax(scores))   // training and evaluation (see below)
  if c is END: break
  orders.push(c.order); ctx.apply(c)
return orders
```

- **Stochastic on purpose.** Orders are simultaneous, so a deterministic policy is exploitable (guess-the-target cards such as Assault). Evaluation also samples, with a lower temperature.
- **Legality comes from the engine.** The generator proposes, `validateOrders` and the keyword `check` hooks dispose. An illegal candidate never reaches the scorer. The generator may read the true state for legality of the agent's **own** things (own planets, own hand); features read only the `PlayerView`.

### 5.2 Action vocabulary

| Candidate | Variants | Notes |
|---|---|---|
| `SEND_FORCES` | to every adjacent planet, amount ∈ {estimated defenders + 2, half, all but 1}, duplicates removed | Own targets are reinforcements. Unknown defenders use the last known value or `neutralForces`, as the greedy bot does |
| `RETREAT` | from a siege to an own neighbour | Only where own units are landed |
| `SCAN` | each own planet that may scan | In from the start (intel must be learnable) |
| `PLAY_CARD` | each distinct hand card × target tuple, by `TargetKind` | `ownPlanet`: own eligible planets. `attackPlanet`: only planets that are the destination of a chosen `SEND_FORCES` or have own landed units. `handCard`: distinct hand cards. Two-target cards: product, capped to the best K by a cheap rule |
| `BUY_CARD` | each affordable offer (credits of already chosen plays count) | |
| `DISCARD_CARD` | each distinct hand card | |
| `END` | — | Score depends on global features only |

Targets are picked by `TargetKind` (`src/engine/keywords.ts`), as `botCardOrders` does. A new keyword with an existing target kind needs no new generator code; a new target kind needs one rule. Expected size: about 60 candidates per step, about 8 steps per player-round.

### 5.3 Features (fair information)

Built from the `PlayerView` plus the agent's own bookkeeping; **never** from hidden state. Enemy numbers come with their age (rounds since last intel).

- **Global:** round / `maxRounds`, planets owned, known enemy planets, own units, hand size, bank, draw and discard sizes, actions left, last round's result.
- **Planet (source and target):** owner class (own, enemy, neutral, unknown), units (exact if own, else estimate plus intel age), production rate, contested, landed, equipment, threat (visible enemy units next door), hops to the nearest enemy, sub-sector progress, Hill flag.
- **Card (played or offered):** cost, colour one-hot, amount per keyword (produce, assault, credits, draw, scrap, equip kind), combo state (cards of that colour already played this round), copies in hand.
- **Deck profile:** deck size and the sums and averages of the keyword amounts over the **whole** deck (draw + hand + discard), cards per colour. Without it the model cannot value thinning against buying.
- **Move:** amount ratio against the estimated defenders, units left at the source, fraction of all own units.

### 5.4 Scorer

A small MLP: input ≈ 48–64 features (with a candidate-type one-hot) → one hidden layer of 16–32 (tanh) → one output head per candidate type. About **2–10k parameters** in a `Float32Array`. Weights serialise to JSON with the ruleset hash (card table and relevant settings).

**Performance budget (to be verified in phase 0):** at about 1 GMAC/s in plain JS, 60 candidates × 800–1,000 MACs × 8 steps ≈ 0.4 ms per player-round, so about 35 ms per game (engine included) and **about 450 games/s** on 16 threads (≈ 1.6M games/hour). 150 candidates with hidden width 32 would be about 5× slower. Mitigations if needed: cache the features of candidates a pick did not change, cap candidates harder, hidden width 16, WASM SIMD.

### 5.5 Warm start

Generation 0 should play roughly like the greedy bot so the first training signal is not pure noise.

1. **Greedy-prior feature (default):** each candidate gets `inGreedyPlan` = 1 if the current greedy bot would also issue it, with a large initial weight. Everything else starts near 0. The weight is learnable, so training can leave the prior.
2. **No prior (control):** random small weights. Run it too: it shows whether the agent finds strategies the prior biases away, such as thinning. Expect slower learning.
3. Behaviour cloning of greedy is possible later but not needed.

## 6. Training

### 6.1 Algorithm: Evolution Strategies

- Parameters θ; each generation: `P` perturbations (antithetic pairs) θ ± σ·ε(seed).
- Fitness of a perturbation: mean result of paired games (win 1, draw 0.5, loss 0) against league opponents, on random map seeds, both seats per seed.
- Update: rank-normalised fitness, θ += α · Σ rankᵢ·εᵢ / (P·σ) through Adam.
- **No backprop, no credit assignment.** The signal is the end-of-game result, which suits long deck plans.
- Workers rebuild ε from the seed (no vectors are sent); θ sits in a `SharedArrayBuffer`.
- Starting guesses, to tune: `P` = 256, 8 games each (4 seeds × both seats), σ = 0.05, α = 0.02. One generation is about 2,000 games, about 4–5 s at 450 games/s, so a 4-hour run is about 3,000 generations (about 6M games).

### 6.2 Reward

Win, draw, loss at game end, including the existing round-limit tiebreak ranking. **No shaping** (no "planets are good" bonus): shaping would encode our opinion and hide the strategies we want to see.

### 6.3 League

Plain self-play can cycle (rock-paper-scissors) or find tricks against only itself. Opponents are drawn from a pool:

- **greedy** (fixed), always present;
- **own checkpoints** (every 50 generations), weighted toward those the current agent beats least;
- **mirror** (current θ);
- **exploiters** (phase 3): separate runs that train only to beat the current champion; their best is added to the pool periodically.

**Held-out probes** are never used in training: parameter variants of the greedy bot (rush: attack margin 0 and military buys; turtle: large home reserve and defence buys; economy: scripted Recycler-thin). They measure whether the agent adapts to opponents it has not seen.

### 6.4 Curriculum (optional)

Stage 0 masks the deck verbs (`BUY_CARD`, `DISCARD_CARD`, Scrap targets) and lets the greedy rules decide them, so the agent learns map play first. Stage 1 unmasks everything. Skip stage 0 if stage 1 learns directly.

### 6.5 Setup

2 players, 12 planets, 30 rounds, one fixed ruleset per run (stored with the weights). Maps vary by random seed; evaluation uses held-out seeds. 3–4 players and other map sizes are out of scope for the first version.

## 7. Evaluation

Every comparison uses **paired seeds with swapped seats** and at least 2,000 games (≈ ±2.2% at 95%).

### 7.1 Is the agent realistic? (acceptance tests)

1. **Fair information.** Unit test: features computed from two states that differ only in hidden information are identical.
2. **Adapts.** Win rate against the held-out probes (§6.3) is clearly above 50% without having trained against them.
3. **Skill pays off.** Training checkpoints form a monotone ladder (generation 0 < 200 < 1,000 < final) in head-to-head play.
4. **Rediscovery.** Trained **without** the prior on the current Command Deck rules, the agent finds the Recycler-thin plan: Scrap plays per game and a shrinking deck show up in the statistics, and the plan beats the greedy buyer. If it does not, the agent cannot yet be trusted for balance.

### 7.2 Balance report (per run)

- Card pick rate and win rate when bought, per card; cards never bought (dead cards).
- Deck size, deck colour mix, Scrap plays and unspent Credits per round.
- Planets, units and unit income (passive vs. Produce) per round; round of the first attack; game length.
- Final decks clustered into archetypes; across **independent runs** (different seeds), the payoff matrix of their champions. One run's champion beating all others means one dominant strategy; several champions that beat each other in a cycle is the goal.
- A human can watch replays of any game (same engine, same seeds).

## 8. Risks

| Risk | Mitigation |
|---|---|
| ES with sparse win/loss reward is noisy or stalls | Paired seeds, rank normalisation, large population; **gate G2** below |
| The scorer is slower than budgeted | Phase 0 benchmark before anything else; mitigations in §5.4 |
| The candidate set cannot express good play | Check that the greedy bot's orders are in the candidate set (gate G1); widen amount variants |
| Agent exploits an engine bug or degenerate rule | That is a finding; triage it, fix the rule, retrain |
| Overfits the sim (finds tricks that work only against its own league) | League, exploiters, held-out probes, human calibration (you play it) |
| Policy is stale after card or rule changes | Ruleset hash in the weights file; features are keyword-generic, so a warm start usually works |
| Intel and deception stay untested | `SCAN` in the vocabulary from day one; decoy cards would need new candidates later |
| Learns shallow plans only (small net, a few hours) | Accept; the report says what it did **not** find. Escalate to a larger model only if the gates pass |

## 9. Delivery Plan

Proposed layout (nothing exists yet): `src/agent/` (`candidates.ts`, `features.ts`, `scorer.ts`, `policy.ts`, `weights.ts`), `src/sim/train/` (`es.ts`, `league.ts`, `worker.ts`, `evaluate.ts`), `scripts/train.ts`, `scripts/evaluate-agent.ts`. Training output goes to a git-ignored directory; whether champions are committed is open (§11). Unit tests cover candidate legality (every candidate passes `validateOrders`), determinism (same weights and seed give the same game) and fog safety. Training itself is not part of `npm test`.

| Phase | Work | Gate (stop and rethink if missed) |
|---|---|---|
| 0 | Micro-benchmark: scorer cost per player-round, 16-thread throughput with a stub agent | **G0:** ≤ 0.5 ms per player-round, ≥ 400 games/s |
| 1 | Candidate generator, features, scorer, greedy prior | **G1:** prior-only agent scores 50% ± 3% against greedy (2,000 games); ≥ 99% of greedy's orders are in the candidate set |
| 2 | ES trainer and worker pool, training against greedy | **G2:** ≥ 60% against greedy on held-out seeds within about 1 hour of training |
| 3 | League, exploiters, held-out probes, evaluation report | Ladder is monotone; probes beaten |
| 4 | Use for balance: baseline report on the current rules (rediscovery test), then after each rule or card change | — |

Effort for phases 0–3 is a few days of engineering, as a rough guess; the training runs themselves are hours.

## 10. Alternatives Considered

| Alternative | Why not (now) |
|---|---|
| Tune a fixed parameter vector of the greedy bot | The map play stays scripted and the family is narrow, so "the winner" is only the best weights inside our own idea of the game |
| Rollout agent (greedy plus Monte Carlo lookahead) | Needs a determinizer for hidden information and is weak at long deck plans (a single buy shows its payoff many rounds later); a possible later complement |
| ISMCTS | Same determinization problems, plus simultaneous moves; more complex, not obviously stronger here |
| PPO / AlphaZero-style with PyTorch | No GPU, no `torch`, a Node↔Python bridge per step; heavy for hours-scale training. Revisit if ES stalls but the gates of phase 2 show learning |

## 11. Open Questions

1. **Warm start or scratch** as the main run (§5.5)? Proposal: prior for the main run, scratch as a control and for the rediscovery test.
2. **Which ruleset first?** Proposal: the current Command Deck preset (to reproduce the Recycler finding), then the revised cards and rules once decided.
3. **Commit champion weights?** Small JSON files per ruleset would let anyone replay and probe without retraining, but add churn.
4. **Reuse as an in-game opponent** later (CPU difficulty levels)? Out of scope here.
5. **Card and command budget redesign** (see [IDEAS §8](./IDEAS.md#8-deck-building-cards-as-actions) and the discussion): the agent is keyword-generic, but every new `TargetKind` needs a generator rule, and a shared command budget changes the legality filter and the features.
