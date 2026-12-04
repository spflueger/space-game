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
  - [12. Glossary & Ubiquitous Language](docs/glossary.md)
- **Architecture Decisions (ADRs)**:
  - [Architecture Decisions Index](docs/decisions/architecture/README.md)
  - [ADR-001: Deterministic Game Engine](docs/decisions/architecture/ADR-001-deterministic-game-engine.md)
- **Project Tickets & Epics**:
  - [Shaped Tickets & Epics](docs/tickets/README.md): Version-controlled specifications for autonomous agents.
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
git clone https://github.com/spflueger/space-game.git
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
| **Ideal For** | Developers with Claude Pro / Team subscriptions | Developers using ChatGPT Plus/Pro subscriptions, API keys (Gemini, OpenRouter), local models, and CI |
| **CLI Command** | `claude` | `pi` |
| **Instructions** | `AGENTS.md` (auto-discovered natively) | `AGENTS.md` |
| **Skills / Commands** | `.claude/commands/*.md`<br>*(symlinked to `.pi/skills/*`)* | `.pi/skills/*/`<br>*(canonical definitions)* |
| **Subagents** | Claude Task tool & subagent delegation (Triage, Shaper, Doc Maintainer, Reviewer) | Pi extensions & scoped subagents |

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
   /triage-ticket 12
   /plan-milestone "v0.1-alpha"
   /shape-ticket 12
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
   /skill:triage-ticket 12
   /skill:plan-milestone "v0.1-alpha"
   /skill:shape-ticket 12
   /skill:draft-decision ddr "Morale check mechanics"
   /skill:work-on-issue 42
   /skill:resolve-pr-feedback 15
   ```

### Working with Pi Coding Agent (ChatGPT Plus / Pro Subscription)

No API key or `.env` entry is needed. The project's `.pi/settings.json` already enables the `openai/*` and `openai-codex/*` model families, so you only need to sign in once:

1. Launch Pi and run the login command:
   ```bash
   pi
   /login openai
   ```
   Select **Sign in with ChatGPT** (provider `openai`). The separate **OpenAI Codex** login (`/login openai-codex`) also works with Plus/Pro.
2. Complete the browser flow. The OAuth callback listens on `localhost:1455`; inside the devcontainer, if the browser can't reach it, paste the final redirect URL (or code) back into Pi when prompted. `openai-codex` also offers a headless device-code login.
3. Pick a model with `/model` or `pi --model openai/gpt-6.1-sol` (or `openai-codex/gpt-6.1-sol`).

Credentials are stored in `~/.pi/agent/auth.json`, which the devcontainer keeps in the `pi-agent-home` Docker volume. The login survives container rebuilds and stays outside the repo. Run `/logout` to remove it, or `docker volume rm` the volume to wipe all Pi state.

---

## Contributing

1. Review [AGENTS.md](AGENTS.md) for commit standards (Angular Conventional Commits) and architecture boundaries.
2. Ensure all tests and type checks pass prior to opening a PR:
   ```bash
   npm run check && npm test
   ```
