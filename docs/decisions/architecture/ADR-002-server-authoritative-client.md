# ADR-002: Server-Authoritative Client

- **Status**: Accepted
- **Date**: 2026-12-20
- **Deciders**: space-game team

## Context & Problem Statement
The server already validates every order with the engine (`validateOrders`) and resolves the round
([ADR-001](./ADR-001-deterministic-game-engine.md)). The browser, however, also works out planning
numbers itself (action budget, actions left, forces left per planet, why an order is blocked) and
keeps them in its order draft. When such a kept number goes stale, the screen and the server
disagree.

Example: the round-1 action budget is computed while the room is still in the lobby (from the
default settings, 1 action per planet). Starting the game with the Command Deck rules gives 3
actions on the server, but the round number stays 1, so the client never recomputes and shows 1
action until round 2. Bots read the server and get 3.

Also, the reply to `POST /orders` carries only `success`, a count and the ready flag, and a
rejected submission is only logged in the browser, so the screen can show orders the server will
not run.

Which side decides, and what may the client compute and keep?

## Considered Options
- **Option A: Strict thin client.** The client sends input only. Every edit goes to the server and
  the screen changes only when the answer arrives. One truth, no client logic, but a round trip
  per click and drag step, which makes planning feel slow.
- **Option B: Server-authoritative with a display-only preview.** The server decides everything.
  The client keeps only the player's input and shows the server's latest answer; until that
  answer arrives it may show a preview, which the answer replaces.
- **Option C: Keep the status quo.** The client keeps derived values and duplicates rules, and the
  server only rejects bad orders. Fast, but client and server can drift, as in the example.

## Decision
Option B.

1. **The server decides everything.** Order validity, action budget, actions left, forces left and
   every round result come from the server (engine functions called by the server).
2. **The client keeps only user input.** Its persistent planning state is the list of draft orders
   (and UI state such as selection). It never stores a value derived from game state, such as a
   budget or a remaining-forces count, across renders or polls.
3. **The server answers every order submission with the planning result**: accepted orders,
   rejections with reasons, actions left and forces left per planet. That answer replaces whatever
   the client showed. Rejections are shown to the player, never dropped.
4. **Previews are display-only.** For instant feedback the client may compute a preview from the
   latest server view and the draft orders, by calling the shared engine functions in
   `src/engine/`. Game rules are never re-implemented in client code. A wrong preview is a display
   glitch that the next server answer corrects; it can never change a game result.
5. **Ready never runs ahead of the server.** Marking ready applies to the orders the server holds;
   the client sends pending order changes before (or together with) the ready request and shows
   the server's resulting state.

## Consequences
### Positive
- One source of truth: the client, bots and round resolution can never disagree about what is
  legal or what happens; a server bug is at least consistent and reproducible (ADR-001).
- Stale-copy bugs like the round-1 budget cannot happen, because the client keeps nothing derived.
- Rejected orders become visible instead of silently disappearing.
- Planning stays instant, thanks to the preview.

### Trade-offs / Mitigations
- The `/orders` reply grows by the planning result. It is small compared to the full view that the
  client already polls every 1.5 s.
- A preview can briefly differ from the server's answer. Mitigation: previews use the same engine
  functions as the server, and the answer always wins.
- `src/client/orders.ts` currently stores derived values and repeats some rules. It is moved to
  this model step by step, as tickets touch that code, not in one rewrite; new client code follows
  this ADR from now on.
