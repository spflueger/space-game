# Space Game

A turn-based, multiplayer space strategy game built with TypeScript. Players explore procedurally generated galactic networks, dispatch fleets along interstellar routes, and compete for planetary dominion through simultaneous, deterministic turn resolution.

---

## Documentation Quick Links

The project documentation is organized into clear domain and architectural categories:

- **Game Design & Domain**:
  - [Domain Overview](docs/domain/README.md): High-level concept, core design goals, and turn resolution loop.
  - [Planets & Routes](docs/domain/planets-and-routes.md): Map topology, planetary garrisons, and route travel.
  - [Fleets & Orders](docs/domain/fleets-and-orders.md): Fleet structures and command execution.
  - [Future Systems & Design Backlog](docs/domain/future-systems.md): Planned mechanics (cultivation, tech trees, fog of war, deck building).
- **Game Decisions (DDRs)**:
  - [Domain Decisions Index](docs/decisions/domain/README.md)
  - [DDR-001: Turn Structure and Phase Order](docs/decisions/domain/DDR-001-turn-structure-and-phases.md)
  - [DDR-002: Dice-Based Combat Resolution](docs/decisions/domain/DDR-002-dice-combat-resolution.md)
- **Technical Architecture (arc42-lite)**:
  - [Architecture Overview](docs/architecture/README.md)
  - [01. Context & Scope](docs/architecture/01-context-scope.md)
  - [03. Solution Strategy](docs/architecture/03-solution-strategy.md)
  - [05. Building Block View](docs/architecture/05-building-blocks.md)
  - [06. Runtime View](docs/architecture/06-runtime-view.md)
  - [08. Cross-Cutting Concepts](docs/architecture/08-cross-cutting.md)
- **Architecture Decisions (ADRs)**:
  - [Architecture Decisions Index](docs/decisions/architecture/README.md)
  - [ADR-001: Deterministic Game Engine](docs/decisions/architecture/ADR-001-deterministic-game-engine.md)
- **Feature Plans & Shaped Tickets**:
  - [Feature Plans Index](docs/plans/README.md): High-level epic roadmaps and sizing forecasts.
  - [Shaped Tickets Index](docs/tickets/README.md): Version-controlled ticket specifications for autonomous agents.
- **AI Development Workflow & Methodology**:
  - [AI Development Workflow](docs/ai-workflow.md): End-to-end lifecycle from feature planning and ticket shaping to autonomous PR delivery.
- **Agent & Contribution Constitution**:
  - [AGENTS.md](AGENTS.md): Coding agent prime directives, decision boundaries, commit conventions, and skill definitions.

---

## Developer Quickstart

### Prerequisites
- [Node.js](https://nodejs.org/) (v20+ recommended, v26 in devcontainer)
- `npm`

### Setup

```bash
# Clone the repository
git clone https://github.com/earendil-works/space-game.git
cd space-game

# Install dependencies
npm install
```

### Common Commands

```bash
# Run unit & domain tests
npm test

# Run tests in watch mode
npm run test:watch

# Typecheck TypeScript source
npm run check

# Verify documentation cross-references and anchors
npm run check:docs

# Compile to JavaScript
npm run build
```

---

## AI Agent Tooling: Pi & Claude Code

This repository provides dual, first-class support for both **Pi Coding Agent** and **Claude Code**, allowing developers to use their preferred environment without sacrificing native capabilities like slash skills and subagent workflows.

| Feature | Claude Code Stack | Pi Agent Stack |
|---|---|---|
| **Ideal For** | Developers with Claude Pro / Team subscriptions | Developers using API keys (Gemini, OpenRouter), local models, and CI |
| **CLI Command** | `claude` | `pi` |
| **Instructions** | `CLAUDE.md` $\to$ references `AGENTS.md` | `AGENTS.md` |
| **Skills / Commands** | `.claude/commands/plan-feature.md`<br>`.claude/commands/shape-ticket.md`<br>`.claude/commands/draft-decision.md`<br>`.claude/commands/manage-docs.md`<br>`.claude/commands/work-on-issue.md`<br>`.claude/commands/resolve-pr-feedback.md` | `.pi/skills/plan-feature/`<br>`.pi/skills/shape-ticket/`<br>`.pi/skills/draft-decision/`<br>`.pi/skills/manage-docs/`<br>`.pi/skills/work-on-issue/`<br>`.pi/skills/resolve-pr-feedback/` |
| **Subagents** | Claude Task tool & subagent delegation (Planner, Shaper, Doc Maintainer, Auditor, Reviewer) | Pi extensions & scoped subagents |

---

### Working with Claude Code (Subscription Users)

1. Launch Claude Code inside your terminal:
   ```bash
   claude
   ```
2. Log in with your Anthropic subscription when prompted:
   ```bash
   /login
   ```
3. Use project slash commands:
   ```text
   /plan-feature "Dice-based combat resolution system"
   /shape-ticket "Ticket 1: Dice combat domain types and roll reducers"
   /draft-decision ddr "Morale check mechanics"
   /work-on-issue 42
   /resolve-pr-feedback 15
   ```

---

### Working with Pi Coding Agent (API Keys / Multi-Model)

1. Copy `.devcontainer/.env.example` to `.devcontainer/.env` and supply one or more API keys:
   - **Google Gemini**: Set `GEMINI_API_KEY=AIzaSy...`
   - **OpenRouter**: Set `OPENROUTER_API_KEY=sk-or-...`
   - **Anthropic API**: Set `ANTHROPIC_API_KEY=sk-ant-...`
   - **LLM Proxy / Gateway**: Set `LLM_PROXY_BASE_URL` & `LLM_PROXY_API_KEY`
2. Launch Pi:
   ```bash
   # Launch default model or specify model
   pi
   pi --model google/gemini-2.5-pro
   pi --model openrouter/anthropic/claude-3.7-sonnet
   ```
3. Use Pi skills:
   ```text
   /skill:plan-feature "Dice-based combat resolution system"
   /skill:shape-ticket "Ticket 1: Dice combat domain types and roll reducers"
   /skill:draft-decision ddr "Morale check mechanics"
   /skill:work-on-issue 42
   /skill:resolve-pr-feedback 15
   ```

---

## Contributing

1. Review [AGENTS.md](AGENTS.md) (and [CLAUDE.md](CLAUDE.md)) for commit standards (Angular Conventional Commits) and architecture boundaries.
2. Ensure all tests and type checks pass prior to opening a PR:
   ```bash
   npm run check && npm test
   ```
