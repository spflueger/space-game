# Prototype Spec: Risk-in-Space (Round-Based)

> ⚠️ **Temporary document.** Owned by the `fast-track` skill. Deleted when the prototype graduates to production.
> Canonical rules live in [`docs/domain/`](../domain/README.md) and the [DDRs](../decisions/domain/README.md). This spec only states **what the prototype adds, narrows, or overrides**. Everything else is inherited by reference.

Task progress: see [TASKS.md](./TASKS.md).

---

## 1. Stake in the Ground

- **Round-based, not realtime.** Players act within a round, but the number of actions is limited. The pace of the game is set by a **round timer** (default 60s).
- **Playable ASAP.** Smallest possible slice that yields real playtest feedback. Polish is explicitly out of scope.
- **Gameplay is the focus.** The prototype exists to iterate on balance and fun. Every knob that influences balance is exposed in [game config](#5-game-config-tunable-knobs).
- **Fixed-size map** per game, ideally generated, and **fair**. Maps are **symmetric per player** so no seat has a structural advantage.
- **Equal start.** Every player starts on a home planet with identical stats.
- **Game mode for v1:** *Risk mode* (below). Other modes are [backlog](#9-backlog-explicitly-out-of-scope).

## 2. Inherited Rules (do not restate here)

| Topic | Canonical source |
|---|---|
| Planets, routes, route distance | [Planets and Routes](../domain/planets-and-routes.md) |
| `SEND_FORCES` order, fleets in transit | [Fleets and Orders](../domain/fleets-and-orders.md) |
| Phase order within a round | [DDR-001](../decisions/domain/DDR-001-turn-structure-and-phases.md) |
| Combat (Risk dice, ties to defender) | [DDR-002](../decisions/domain/DDR-002-dice-combat-resolution.md) |
| Combat and economy options (Duel, sieges, retreat, production limits, presets) | [DDR-003](../decisions/domain/DDR-003-combat-and-economy-options.md) |
| Pure `resolveTurn(state, orders, seed)` engine | [ADR-001](../decisions/architecture/ADR-001-deterministic-game-engine.md) |
| Module layout (`src/engine`, `src/map`, `src/utils`) | [Building Blocks](../architecture/05-building-blocks.md) |

## 3. Risk Mode: Rules Delta

### 3.1 Resources
- Only one resource: **forces** (units) stacked on planets. No energy in v1.
- Forces accumulate on a planet without a cap.

### 3.2 Action Budget (deviation from the domain docs)
- At the start of each round, a player's **action budget = `actionsPerPlanet` × planets owned** at that moment.
- Actions form one **shared pool**. A player may spend any number of actions on the same planet.
- Each action is spent *on a planet the player owns* and is one of:

| Action | Effect |
|---|---|
| `SEND_FORCES` | One `SEND_FORCES` order (any force count) from that planet, as defined in [Fleets and Orders](../domain/fleets-and-orders.md). The sum of forces sent from one planet in a round must not exceed its forces. |
| `GENERATE` | The planet gains `generateBonus` extra forces at the production step. |
| `SCAN` | Reveals exact forces on every planet within `scanRadius` route-hops of the scanning planet (see [3.4](#34-visibility-light-fog)). |

- Unspent actions are lost, unless `autoGenerate` spends them as `GENERATE` at resolve time ([3.8](#38-combat-and-economy-options-new-rules)). Attempting actions beyond the remaining budget provides immediate, non-blocking UI feedback (HUD pulse, budget counter shake, and temporary banner/toast) rather than disruptive blocking dialogs.
- **Deviation:** [Domain Overview](../domain/README.md) lists "avoid artificial action limits" as a long-term goal, and `SEND_FORCES` there is unbounded. The prototype deliberately overrides this to create pacing and tension. Confirmed by the product owner during fast-track setup. The domain docs stay unchanged until the prototype graduates.

### 3.3 Production
- Every owned planet gains `passiveProduction` forces per round, at the production step of [DDR-001](../decisions/domain/DDR-001-turn-structure-and-phases.md).
- Every `GENERATE` action adds `generateBonus` on top of that.
- **When** production applies depends on `productionTiming` ([3.8](#38-combat-and-economy-options-new-rules)). With `afterBattles` (Classic), production goes to the planet's owner **after** combat, and a `GENERATE` on a planet that changed owner in that round's combat is **void**: it does not benefit the conqueror and is not refunded. With `beforeBattles` (New rules, the default), production comes before arrivals and battles and goes to the owner at the start of the round.
- `Planet.productionRate` stays a per-planet field, but is set uniformly to `passiveProduction` in v1.
- With the New rules ([3.8](#38-combat-and-economy-options-new-rules)), a conquered planet produces nothing for `conquestProductionDelayRounds` more rounds, `GENERATE` is capped at `maxGeneratePerPlanet` per planet, and contested or neutralized planets produce nothing ([DDR-003 §7](../decisions/domain/DDR-003-combat-and-economy-options.md#7-economy)).

### 3.4 Visibility (light fog)
- A player always sees: planet set and route network topology.
- A player sees **forces** only on: their own planets, and planets with active intel from a recent `SCAN` or combat engagement.
- When `fogHidesOwnership` is enabled (default `true`), a player sees planet **ownership** for: their own planets, planets with active intel, and planets with a last known owner (below). Planets the player never had knowledge of hide their owner (displayed as neutral / unknown gray).
- When `fogHidesOwnership` is `false`, ownership of all planets is publicly visible immediately upon conquest.
- **Active intel** (rules confirmed by the product owner after the 2026-12 playtest):
  - Intel gathered by a `SCAN` or combat battle remains active for the next `scanDuration` planning rounds (default `2`): intel gathered when round r resolves is active while planning rounds r+1 to r+scanDuration.
  - A `SCAN` is **live**: while it is active, the scanned planets show their current forces and owner in every one of those rounds.
  - Combat intel (the attacker observing the attacked planet) is a **snapshot**: it shows forces and owner as they were right after that round's battles and production, and does not follow later changes.
- **Last known owner** (under fog; confirmed by the product owner after the 2026-12 playtest):
  - When active intel on a planet expires, the planet keeps showing the last owner the player saw (for a live scan: the owner in the last round the scan was active), with forces hidden.
  - A player who loses a planet in combat sees its owner right after that round's battles, with forces hidden.
  - A last known owner never expires, even when it becomes stale (for example a third player takes the planet later). It is replaced only by newer knowledge: a `SCAN`, an attack, losing the planet, or owning it again. Once anything was known about a planet, it never falls back to unknown gray.
- Fleets in transit are visible only to their owner.
- A `SCAN` from a planet lost to combat that round is void. A siege that starts in that round's battles does not void it; only a siege from the start of the round blocks scans ([DDR-003 §4](../decisions/domain/DDR-003-combat-and-economy-options.md#4-sieges-exchangesperround-0)).
- **DEV view** ([3.7](#37-dev-view-and-game-history)): reveals all forces and true owners across the galaxy.

### 3.5 Victory
- **Elimination:** a player with no planets, no landed units in a siege and no fleets in space (in transit, or stranded in Deep Space, [DDR-012 §4.4](../decisions/domain/DDR-012-deep-space-mode.md#4-flights)) is eliminated; a last fleet lost to attrition counts as gone. The last player standing wins. When a player is eliminated, a prominent tactical notification is displayed to all players and their status across commander rosters and HUD indicators reflects their elimination (💀).
- **Round limit:** at `maxRounds`, the winner is the player with the most planets. Ties are broken by total forces. If still tied, the game is a draw.
- **Surrender** (🏳 in the top bar's ☰ menu, with a confirmation): the player is out at once: their queued orders are dropped, they no longer hold up the round and can no longer order, mark ready, pause or resume. Their surrender takes effect at the start of the next resolution, before every order of that round (`applySurrender` in `src/engine/surrender.ts`), so the round stays simultaneous and replayable: every planet they own turns **neutral and keeps its units** (and a running production block), their fleets in flight and landed besiegers are withdrawn (a siege without besiegers ends), and their equip cards are removed. The public log says who surrendered, not how many planets turned neutral. The round's elimination check does not report them again; when at most one player is left, the round resolves at once and the usual victory rules end the game. The round record names the surrendered players and starts from the state after the surrender.
- **Spectating:** a player who surrendered or was eliminated stays in the room as a spectator. With `matchType: casual` (default) the server sends them the whole map (true owners, forces, sieges, equipment) and the full log, never other players' cards; with `competitive` they keep their fog, so they cannot pass hidden information to a player still in the game. Spectators cannot act: the server rejects their orders, ready, pause and resume.
- **Watching** (owner decision, 2026-12-18): in a **casual** room anyone may watch without a seat, live and with the same view as above, in the lobby and while the match runs. A room takes at most `maxSpectators` watchers (default 5, an option of `createHttpServer`). A player who **resigns** (leaves permanently, their seat becomes a bot) watches on instead of leaving; they do not count toward the limit. **Competitive** rooms allow no watchers at all (a player could otherwise watch the whole map in a second browser): the server refuses, and switching a room to competitive in the lobby drops its watchers; a player who resigns there leaves the room. A player id is either in a seat or watching, never both: taking a seat stops watching, and a seated player cannot start watching. Watchers never act, never count as online for host handover and never keep an idle room alive. The lobby lists them by name ("👁 Watching: …"); the host can remove one at any time (`POST /api/games/:id/kick {spectatorId}`), and a watcher can stop (`POST /api/games/:id/unwatch`) with **Stop watching** on the spectator banner or in the ☰ menu (in place of Quit). Spectators get no Pause button. **Past rounds** (owner request 2026-12-20): every spectator of a casual game (watchers, resigned and eliminated players) can open the round history from the ☰ menu (👁 Browse past rounds), the same view as the post-game review ([3.7](#37-dev-view-and-game-history)); it grows with every resolved round and ⏭ goes back to the live game. While the game runs the history leaves out every player's cards and beacons. Endpoints: `POST /api/games/:id/watch`; the lobby names this player's `mySpectatorId`, the room list gives `spectatorCount`, `canWatch` and `watching`.

### 3.6 Battle Log
- Every round's [events](../glossary.md#event-log) are kept for the whole game and grouped by round. Each event has one **actor** (the player who took the action) or none (game-level events).
- Logged actions: rejected orders, fleet departures, reinforcements, battles, conquests, `GENERATE`, `SCAN`, production, eliminations, game over. A `GENERATE` or `SCAN` that became void (planet lost that round) is logged as void.
- With the New rules ([3.8](#38-combat-and-economy-options-new-rules)) also: sieges that continue, retreats with their losses, planets turned neutral and blocked production. Siege events are shown to the planet's owner and the players with landed forces there; a space skirmish to the two players whose fleets met.
- **Player mode:** a player sees their **own** actions, attacks on their own planets (battles and conquests where they were the defender, with the attacking force and losses), and public events (eliminations and game over, without scores). All other actions of other players are not shown.
- **DEV view** ([3.7](#37-dev-view-and-game-history)): the log shows **all** actions of all players, grouped by round, then by acting player, colour-coded per player.

### 3.7 DEV View and Game History
For playtest analysis (added after the 2026-12 playtest).
- **USER / DEV toggle** in the top bar's ☰ menu ("👁 DEV view: on/off"; the ☰ button glows while it is on), offered only when the server runs with `DEV_MODE` (and to everyone after the game, see below). Any seated player of the game may use it. USER is the game as designed, with fog. DEV is god mode: true owners and forces on the live board, the full battle log, and the game history.
- **Server/client separation (hard rule):** hidden data is never sent by default and merely hidden in the client. The server sends it only when (1) it runs with `DEV_MODE` or the game is over, (2) the request carries the player id of a seat in that game, and (3) the client explicitly asks for it: `GET /api/games/:id/state?revealAll=true` or `GET /api/games/:id/history`. Otherwise responses stay fog-filtered, and the history endpoint answers `401` / `403`. The client calls the history endpoint only while the DEV view is on.
- **Who uses the DEV view** is visible to everyone (anti-cheat transparency): the server notes when a seat last fetched hidden data (`?revealAll=true` state or the history) and marks it `devViewing` in the public seat list for 15 s. Every player's header then shows 👁 DEV with those names ("you" for the own seat), and the lobby shows a DEV badge on the seat. Without `DEV_MODE` nobody is ever marked.
- **Game history:** the server keeps, in memory, one record per resolved round: the full state at the round's start, every player's orders as handed to the engine (bots and away players included), and all events of the round. It is cleared when the game returns to the lobby. There is no history in the USER view.
- **History panel** (DEV view): the rounds as a move list with their key events (conquests, neutralized planets, retreats, space skirmishes, eliminations, game over). Selecting a round first shows the board at that round's start: true owners and forces, sieges, every player's orders (retreats included) and fleets in transit as read-only arrows; in Deep Space the whole map like the live DEV view, with every fleet in space and its target. After a short moment that round's replay animation plays (ships, battles, retreats, space skirmishes, result labels, with every player's events) and the order markers are hidden. When it ends, the map shows the board **after** the round (the next round's start, or the current state for the last round) with the new unit numbers. **Start / End** switch between the two boards and stop the replay. ⏮ ◀ ▶ ⏭ step through the rounds (⏭ = back to live, which stops the replay), and "Play round" runs the whole sequence again from the start board. A live round that resolves meanwhile does not replay over the past board. The replay uses only the round record from the history endpoint. While a past round is shown, order input is off and a banner leads back to live. The round timer keeps running (use [Pause](#6-round-loop)).
- **After the game** (owner request 2026-12-19): once the game is over nothing is secret any more, so the same god view and history open to **every seated player**, without `DEV_MODE`. The menu entry then reads **👁 Review the game** (lit while on): the whole map without fog, every player's cards, the full battle log and the history panel to replay the whole game round by round, as above. The server allows `?revealAll=true` and the history endpoint for a finished game (the state response says so with `postGameReveal: true`) and marks nobody as DEV viewer for it. Back in the lobby the history is cleared and the toggle disappears.
- **Download:** `GET /api/games/:id/history?download=1` (same gating) returns the game record (config, seats without player ids, all round records, current state) as a JSON file. There is no import.

### 3.8 Combat and Economy Options (New rules)
Added after the 2026-12 playtest; the rules are canonical in [DDR-003](../decisions/domain/DDR-003-combat-and-economy-options.md).
- Every option is a lobby setting marked **NEW** ([5](#5-game-config-tunable-knobs)). A preset dropdown switches between **New rules** (the default for new games) and **Classic** (the rules before DDR-003). The host can save own presets in their browser, and export or import them as JSON ([DDR-003 §1](../decisions/domain/DDR-003-combat-and-economy-options.md#1-settings-and-presets)).
- **Duel** combat: units fight in parallel 1 vs 1 (at most 2 vs 1) with a `dieSides` die; ties hit both or neither ([DDR-003 §3](../decisions/domain/DDR-003-combat-and-economy-options.md#3-duel-model-one-attacker)).
- **Sieges** (off by default: `exchangesPerRound` 0 fights every battle to the end; owner decision 2026-12-16): with `exchangesPerRound` ≥ 1 a battle runs that many exchanges per round. Undecided, the planet stays **contested**: the attackers stay landed, the owner keeps it but, while `siegeBlocksPlanet` is on, it neither produces nor scans. The map shows a dashed amber ring with the landed units to the players involved ([DDR-003 §4](../decisions/domain/DDR-003-combat-and-economy-options.md#4-sieges-exchangesperround-0)).
- **Several attackers** fight the defender one at a time in a rotating order; if the defender falls while two or more colours remain, the planet turns **neutral** ([DDR-003 §5](../decisions/domain/DDR-003-combat-and-economy-options.md#5-several-attackers-on-one-planet-sieges-or-duel)).
- **Retreat** (↩ in the planet panel, or drag / click from the besieged planet to a neighbour; a queued retreat shows as a dashed amber ↩ arrow with × to cancel): the whole landed force leaves to a neighbouring planet first in the round, before departures, under fire from every defender there at the start of the round ([DDR-003 §6](../decisions/domain/DDR-003-combat-and-economy-options.md#6-retreat)).
- **Production timing:** `beforeBattles` moves production and `GENERATE` before arrivals and battles; the units defend at once and belong to the owner at the start of the round ([DDR-003 §8](../decisions/domain/DDR-003-combat-and-economy-options.md#8-production-timing-productiontiming)).
- **Auto Generate:** with `autoGenerate` on, unused actions become `GENERATE` on eligible own planets at resolve time, farthest from the original home first (or random); the header shows a hint while actions are left ([DDR-003 §9](../decisions/domain/DDR-003-combat-and-economy-options.md#9-auto-generate-from-unused-actions-autogenerate)).
- **Crossing fleets:** with `crossingFleets: skirmish`, enemy fleets on the same route in opposite directions fight in space before any planet battle, with the room's combat model and `exchangesPerRound` exchanges (`0` = until one side is gone); the survivors fly on. Only the two players see the skirmish (log 💥, a clash in the middle of the route in the replay). In Deep Space they also fight off the lanes when they meet ([DDR-012 §4.6](../decisions/domain/DDR-012-deep-space-mode.md#4-flights)). `pass` lets them fly past each other ([DDR-003 §10](../decisions/domain/DDR-003-combat-and-economy-options.md#10-crossing-fleets-crossingfleets)).
- Bots retreat when the known defenders outnumber their landed force 2:1, and reinforce their own contested planets.

### 3.8.1 Command Deck and Game Modes
Added on 2026-12-15; the rules are canonical in [DDR-004](../decisions/domain/DDR-004-command-deck-cards.md) (cards) and [DDR-005](../decisions/domain/DDR-005-game-modes.md) (modes).
- **Command Deck** (`cardMode: commandDeck`): no `GENERATE`; every player has an own deck, draws a hand each round, plays cards (`PLAY_CARD`, no action cost) for Produce, Assault, Credits, Draw and Scrap, and buys cards (`BUY_CARD`, no action cost) from 3 personal offers with banked **Credits**. Each player's market deck is used up. On wide screens the hand floats in a **card bar** over the map's bottom (owner feedback 2026-12-17): a centred frame with the draw pile, the hand (as wide as a full hand, so playing a card does not resize it; more cards scroll) and the discard pile, with played and bought cards in a column on its right. The board fits above it and the zoom controls move up when it reaches under them; with the left drawer open it centres in the rest of the map. **One market, two looks** (owner 2026-12-19, `MarketView`): on wide screens a ◈ Market pile at the bar's right end (or **M**) opens a drawer on the map's right edge with the offers as full cards with every rule, shrunk together to fit (`marketFit`); a click buys. On phones the sheet's card panel has **Hand | Market** tabs, the market being a swipe shelf of small cards. Trade row mode shows the trade row with its bids in both. **Drag** a card from the hand onto a planet to play it there (mouse and touch; valid targets get a dashed green ring, the others are dimmed; an invalid drop or a drop outside the map snaps the card back). Cards without a planet target (Credits, Draw) are played by a drop anywhere on the map. A card with a second target (Produce + Assault) or a Scrap target keeps waiting after the drop: the second target is picked by click. Click a card, then its target, still works (keyboard, accessibility); while a play waits for a target, a **banner over the map's bottom edge** names the card and what to pick ("Supply  Produce: Click one of your planets", "Tap" with touch input) with Cancel, so the card panel keeps its height (owner feedback 2026-12-16). Queued plays appear in the pending orders, as small `+N` / `✦N` markers next to the planets and as "queued" chips in the hand bar with the target name. **Undo** before Ready: the × on a chip, the × in the pending orders, or dragging a map marker back onto the hand bar returns the card to the hand (the latest play on that planet); a queued buy is cancelled the same way. Credits are in the header.
- **Overhaul of 2026-12-17** ([DDR-009](../decisions/domain/DDR-009-command-deck-overhaul.md)): a 16-card starting deck of **two-effect cards** (primary or alternative, picked in a choice bar when the card is played), card categories (permanent, consumable, equipment) on every card, **📌 keep** up to 2 unplayed cards (the rest is discarded at the end of the round), draw 5, hand limit 7, passive production only in the **capital network** (radius 1; the planet panel names a planet's network), the **🛠 Muster** action (1 action, +1 unit, once per planet), the Production Beacon and Mercenary Contract in the market, a **🎲 Reroll** button with price and free rerolls in the market, and Stealth for queued moves (click the move's destination).
- **Rebuild of 2026-12-18** ([DDR-010](../decisions/domain/DDR-010-command-deck-rebuild.md), canonical from now on; the overhaul bullet above is history): discard the whole hand and draw 5, card plays cost actions and `+Actions` cards add some, Draw plays resolve at once and lock, equipment names its destruction type, Ally bonuses replace the colour combos, icon bubbles on the cards, a new card list, and a lobby switch between the personal market and a shared trade row with blind bids.
- **Instant draws** ([DDR-010 §3](../decisions/domain/DDR-010-command-deck-rebuild.md#3-instant-draws)): a card with Draw is played at once on the server (`POST /api/games/:id/instant-play`): dropping it on the map plays it directly, a click asks first ("Draw now" / Cancel). The drawn cards join the hand; the play shows as a 🔒 chip without × in the hand bar, and its action cost, +Actions and Credits count in the draft. Bots play their Draw cards first.
- **Cards are data:** one table (`src/engine/cards.ts`) and two count tables in the config, `startingDeck` and `marketDeck`, the same for every player of a room. The host edits them in the lobby's **Deck setup** (only with the Command Deck on: −/+ per card, totals, Reset to default, Import deck from JSON); they are saved with custom presets and validated on the server ([DDR-004 §3](../decisions/domain/DDR-004-command-deck-cards.md#3-deck-hand-and-draw)). Keyword effects run through a handler registry with timing hooks ([DDR-004 §4](../decisions/domain/DDR-004-command-deck-cards.md#4-card-effects-keywords)).
- **Card gallery** (🂠 Cards, in the lobby header while the Command Deck is on and in the game header in card mode): a scrollable dialog with full card tiles (cost, name, colour, every keyword with how it works). Lobby tabs: Starting deck and Market deck with the room's counts (×N), All cards. Game tabs: Hand, Draw pile and My market deck (the own remaining cards **sorted by name**, so their order stays secret), Discard, All cards; the DEV view adds All players.
- **Card art and zoom:** every card has a small flat illustration (inline SVG, `src/client/cardArt.ts`, with a fallback per colour) in the hand bar, the market, the gallery and the zoom. Hovering a card with a mouse (300 ms by default, a ⚙ option) shows the enlarged card with every detail next to it (inside the viewport); with a mouse it **lifts the card in place**: the enlarged card grows out of the hovered card, a little raised, its notes beside it (owner feedback 2026-12-16). With touch input (`html[data-input="touch"]`) a **long-press** (400 ms) on any card (hand, market, trade row, gallery) opens it in the middle of the screen; a tap anywhere closes it. There is no "i" on the cards (owner 2026-12-19); a one-time hint above the hand says "Long-press a card for details" until the first long-press or its ✕. With the hover zoom switched off (⚙), mouse users get the "i". Dragging never opens it. **One card shape** (owner feedback 2026-12-16): every card has a playing card's proportions (63:88), in the hand, the market, the gallery and the zoom (`cardFit.ts`). Text that does not fit first gets a smaller font; a full card (gallery, zoom) then grows, keeping its shape, while the small hand and market tiles keep their size.
- **Card feel:** a designed card back (ringed planet) on the draw pile; the draw pile (left) and the discard pile (right, also the discard drop zone) sit at the ends of the hand bar with counts. Short animations (≤ 400 ms, none under `prefers-reduced-motion`, never blocking input): the refill's cards fly in from the draw pile, a reshuffle wobbles the draw pile, a played card flies to its planet with a small burst there (a dropped card only bursts), a bought card flies from the market to the discard pile, cards lift and tilt on hover and while dragged. Quiet card sounds (a swish at the refill, a soft flip on a play) use the sound engine's interface volume. The hover delay of the card zoom is a personal ⚙ option, **Card zoom delay**: off (only the "i" button, then shown with a mouse too) / 150 / 300 (default) / 600 / 1000 ms.
- **Market phase and fanned hand** ([DDR-013](../decisions/domain/DDR-013-market-phase.md), owner 2026-12-20): buying moves into its own phase after the command phase; the hand is shown as a fan at the bottom. The command phase shows the hand and no market (the card bar's Market pile and the M key are gone); the market phase shows no hand, keeps the map read-only and the market as a large panel (wide) or the full sheet with a 🗺 Map / ◈ Back to market switch (phones), with the queued buys and their × in the market. The top bar names the phase; Ready reads Mark ready, then Done buying.
- **Hand** ([DDR-010 §1](../decisions/domain/DDR-010-command-deck-rebuild.md#1-hand)): at the end of every round all unplayed cards go to the discard pile and `baseHandSize` new cards are drawn; no keeping, no voluntary discard. The 🗑 pile at the end of the hand bar only shows the discard pile.
- **Equip cards** ([DDR-007 §1–§3](../decisions/domain/DDR-007-equip-cards-and-colour-combos.md#1-equip-cards)): Long-range Scanner, Auto Factory and Laser Tower are dragged onto an own planet (at most one per planet) and lie there for some rounds; each names its destruction type ([DDR-010 §4](../decisions/domain/DDR-010-command-deck-rebuild.md#4-equipment-destruction-types)): a destroyed card leaves the game, one whose rounds run out returns to the discard pile. Autofactory, Mining Station and Long-range Scanner have no round limit and stay until the planet is lost ([DDR-010 §11](../decisions/domain/DDR-010-command-deck-rebuild.md#11-balance-pass-owner-decisions-of-2026-12-19)). A shield badge with the lives marks equipped planets on the map (where the forces are live-visible, or faded as **last seen** after a scan expired); hovering it names card, effect, lives and rounds; the planet panel names card, lives, rounds left and effect; the gallery has an **Equipped** tab. In the default market deck they have 0 copies (Deck setup adds them); the Command Deck preset has 1 of each.
- **Ally bonuses** ([DDR-010 §5](../decisions/domain/DDR-010-command-deck-rebuild.md#5-card-faces-colours-and-ally-effects)) replace the colour combos of DDR-007 §4: only a card with an `ally` field gets its bonus, once, when another card of its colour is played the same round. The card shows its Ally line; the log has a `CARD_ALLY` line for the player. In card mode the planet panel has no ⚡ Generate button.
- **Hidden:** hand, draw and discard pile (sizes and, sorted by name, contents), offers, market deck and bank go only to their owner ([3.7](#37-dev-view-and-game-history): the DEV view adds `allCards`). Opponents see an Assault only as a battle event on their own planet.
- **King of the Hill** (`victoryCondition: hill`): a neutral Hill planet in the centre (crown ♛), linked to one planet of every sector; its owner scores 1 public point per round while it is not contested; first to `hillPointsToWin` wins, at the round limit the most points. The header shows the own points.
- **Limited Moves** (`actionBudgetMode: fixed`): every player with a planet has `fixedActions` actions per round.
- **Sector bonus** (`sectorBonus`, [DDR-006 §7–§11](../decisions/domain/DDR-006-sub-sectors.md#sector-bonuses-owner-q75q77)): every sub-sector (the Core too) carries a bonus from `sectorBonusPool`; whoever owns all its planets, none contested, at the end of a round has the bonus in the next round. The bonuses rotate every `sectorBonusEveryRounds` rounds (`announce`: next one shown a round ahead, `surprise`: shown when it starts, `constant`: never, the default). The presets **Sectors** and **Deep Space** turn it on (Deep Space since owner 2026-12-20). The map writes bonus and holder under the sub-sector name; gaining and losing a sub-sector is in everyone's log.
- **Deep Space** (`deepSpace`, [DDR-012](../decisions/domain/DDR-012-deep-space-mode.md), owner request 2026-12-16): real fog of war and free flight. A player knows only their own planets; 🔭 **Survey** (a third bubble of an own planet, 1 action) finds the planets within `surveyRange` neighbour distances, 📡 Scan (`scanRange`) also shows their units, owners only with the **Decoder** card (intel, 2 copies in the preset) or `scanShowsOwner`; fleets find planets within `fleetVision` of their path. Found planets of unknown owner are dark; a "?" badge on their edge marks the unknown owner only when their units are known (after a Scan), since after a Survey the "?" in the planet already says it (owner 2026-12-20); lanes show once one end is own. A selected own planet can send to every known planet (click, as before) or, by **dragging** from the planet into empty space, to a point (flight time = distance in neighbour distances, rounded up; a point over a planet lands there). The drag line is orange, animated and thick, with a live "N rounds" label that turns red with "supplies run out"; a drop on or right next to a found planet targets that planet. A click on empty space only closes popups (owner feedback 2026-12-16). A queued flight to a point has a handle at its end: dragging it moves the target with live rounds, dropping it on a planet retargets to the planet; point and Fly arrows always show their rounds. The map keeps its full scale from round 1; rings around the selected planet show the 1-round range, the supply range and what its Scan and Survey reach. A **Long-range Scanner** scans its planet by itself each round and adds 1 unit to its Survey and Scan ([DDR-012 §4a](../decisions/domain/DDR-012-deep-space-mode.md#4a-long-range-scanner-owner-decision-2026-12-19)). Own fleets in space are a formation of three ships (the replay's spacecraft) pointing where they fly, with a round badge of their units and ⛽ supplies left; clicking one shows its target, rounds left and supplies; off the lanes they have `supplyRounds` rounds of supplies, then lose `spaceAttrition` % per round (at least 1). A fleet that finds no planet is **stranded** (orange): click it and then a planet, or drag it onto a planet or a point, to queue a `FLY` order (free unless `strandedOrderCostsAction`). **Enemy fleets** in open space show up as ship formations in their owner's colour (grey when unknown) when they are within a Scan (with units; owner colour only if the scan shows owners), a Survey or an own fleet's vision (both "?", no owner) at the end of a round (owner Q20). **Max Flight** (`maxFlightRounds`, default 1, 0 = no limit, owner Q30): a Send or Fly order may fly at most that many rounds; beyond it the drag label turns red with "too far (max 1 round)", the drop is refused and far planets are not offered; longer trips go in steps via points ([DDR-012 §4.1](../decisions/domain/DDR-012-deep-space-mode.md#4-flights)); a send along a shown lane may always take up to 2 rounds, so every link between galaxies can be flown in one order ([DDR-014 §4](../decisions/domain/DDR-014-galaxies.md#4-deep-space-flights-along-lanes)). **Fleets meeting in space** (owner 2026-12-16): with Crossing Fleets = skirmish, enemy fleets whose paths come within `contactRadius` (default 0.2 units) at the same moment of a round fight there too, flying or stranded, pair by pair in the order they meet; the replay shows the 💥 at the meeting point ([DDR-012 §4.6](../decisions/domain/DDR-012-deep-space-mode.md#4-flights)). The hit radius is a lobby setting (`hitRadius`, default 0.15). All ranges (`fleetVision`, `hitRadius`, `surveyRange`, `scanRange`) are in distance units (1 unit = 1 round of flight); a ruler of 1 unit at the map's bottom left scales with the zoom; the lobby toggle **Show Ruler** (`showRuler`, off by default, owner decision 2026-12-19, display only) shows it. The ⚙ option **Show hit and vision ranges** (always on in the DEV view) draws every found planet's hit circle (yellow, dashed) and, per own fleet, the band its vision sweeps next round (blue). The lobby toggle **Range Hints** (`rangeHints`, on by default, display only; owner Q24) shows the hit circles automatically while a flight or a point target is dragged and the vision band of a clicked fleet; turn it off once the settings feel right. The round replay shows a departure only up to where the fleet gets that round, and an attack after a multi-round flight from the start of its last leg, never from its home planet; a point order that lands on a planet plays one flight, to that planet ([DDR-012 §4.7](../decisions/domain/DDR-012-deep-space-mode.md#4-flights)). A Survey plays the other variant of the scan sound and shows three wide dashed waves with "SURVEYED · N new planets" in the round replay. **Assault on fleets** ([DDR-012 §7](../decisions/domain/DDR-012-deep-space-mode.md#7-assault-on-fleets-owner-q21-2026-12-16), owner Q21): in Deep Space an Assault card (Strike, Raider, …; it costs its actions as anywhere else) is dropped (or clicked, then the target clicked) on an own fleet's ships or on a queued flight arrow (its number disc or end), never on a planet; the valid fleets and arrows get the green drop ring. The fleet carries it and destroys that many defenders before its battle where it lands; wasted on an own or empty planet, lost with the fleet. The fleet badge and the arrow show "⚔−N" (carried plus queued, Ally bonuses included), the queued card chip names the fleet ("Assault fleet → Sector 1-2" or "→ deep space"); undo as usual. DEV and spectator views see the whole map: every planet with its real owner and units (no "?"), and every other player's fleet in space as it is now, with a faint dashed line in its owner's colour to its target; a normal player view never gets these. The DEV history shows past rounds the same way: the whole map and every fleet in space, own fleets included, with its target ([3.7](#37-dev-view-and-game-history)). Bots survey when no target is in reach (each round from another planet), only fly to known planets, go in steps (a Send to a point, then Fly orders) to a known target farther than Max Flight allows but within their supplies, fly every stranded fleet on, and put Assault on the fleet of their biggest attack.
- **Blockade** card ([DDR-011](../decisions/domain/DDR-011-blockade-card.md)): Military, 2 Credits, 1 copy in the default market deck ([DDR-010 §11](../decisions/domain/DDR-010-command-deck-rebuild.md#11-balance-pass-owner-decisions-of-2026-12-19)); a failed attack of 3+ units on the target planet stops its production next round. Bots play it on their biggest attack of 3+ units.
- **Battle odds page** (`/odds.html`): exact win chances of attackers against defenders (1–10, then 15–30 units), calculated from the dice probabilities with the battle rules of [DDR-003](../decisions/domain/DDR-003-combat-and-economy-options.md) and [DDR-008](../decisions/domain/DDR-008-experimental-combat-and-deck-parameters.md), over one round or several (sieges) with a round-by-round view, a detail panel and a "How it works" text. The lobby's Combat section links to it ("🎲 Battle odds table", new tab) with the current form values. Client only; changing values there changes nothing in the room.
- **Presets:** Command Deck, King of the Hill, Limited Moves, Deck + Hill, Sectors (sector bonus on), Deep Space (Command Deck + Deep Space + Decoder), each on top of the New rules.
- **Bots** play Produce on the own planet nearest an enemy, Assault where they attack, equip cards on their most threatened border planet, buy the dearest affordable offer (Produce first with few planets), and weight the Hill high and planets of sub-sectors with a bonus (the last missing one most).

- **Lobby settings:** the settings sit in the lobby page itself (owner feedback: use the space, keep the galaxy map preview in view). Wide screens (≥ 1400 px) show three columns: seats and start, the settings, the map preview with an "At a glance" summary (rule preset, players, planets, rounds, timer, modes) that stays in view while scrolling; medium screens put the map under the seats next to the settings; phones stack everything. The settings are section cards side by side with a jump bar on top: Presets (full width), Game (seed, players, map, rounds, timer, neutrals, fog), Combat, Economy & production, Command Deck (with Deck setup and a button to the card gallery), Modes (Hill, Limited Moves, Sectors), and on DEV servers Dev / advanced; each section folds. Apply / Discard stay at the bottom of the screen. The last card, **Advanced (experimental)**, starts folded: rule variants for trying out ([DDR-008](../decisions/domain/DDR-008-experimental-combat-and-deck-parameters.md); duel ratio and ties, Risk dice, die and ties, hand size steps, market offers), each with a `?` help and a "Reset to current rules" button; the "At a glance" summary adds "Experimental rules: on" when one differs from its default. Every field keeps its id, its NEW tag and its behaviour; other players see the same settings read-only.

### 3.9 Map Interface (playtest feedback)
Added after the 2026-12 playtest feedback; client only, nothing changes in the rules or the server.
- **Map area:** the map fills the whole space next to the sidebar, not a centred square. At zoom 1 the board's shorter side fits the screen and the longer side shows more space around it, so a click anywhere on empty space clears the selection and closes popups. Panning may move the view centre past the board edge by 40 % of the visible size, enough to centre an edge planet, but the board never leaves the screen completely.
- **Planet popup** (Generate / Scan bubbles of a selected own planet): a ✓ closes it, as do a click on empty map, a second click on the planet and Esc. Near an edge of the visible map the bubbles move inwards together (or below the planet near the top) instead of being squeezed.
- **Planned moves** are compact: a thin arrow with the units in a small disc (↩ for a retreat). Tapping the disc expands that one arrow to its pill with − / + / × and a ✓ to fold it; a click on empty map or a planet folds it too. The **E** key (map control button) expands all arrows at once. The DEV history shows the compact arrows without controls.
- **Zoom:** popups, order badges, planned-move arrows with their numbers and buttons, siege rings and replay labels grow and shrink together with the map. Limits keep them readable: an 11-unit label stays between 7 and 17 px on screen, an action bubble between 30 (touch: 44) and 64 px, and arrow buttons keep a 44 px touch target on touch screens. Planet names and unit counts keep their own minimum size.
- **Sidebar and log** (owner request, 2026-12-17): on desktop and tablets the battle log is a **drawer** that slides in over the **left** edge of the map from a bookmark tab (📜, or the L key; owner feedback 2026-12-16), so the map keeps its size. The tab shows the count of new log entries while closed; the open tab is kept per browser (`sideDrawer.ts`). A second bookmark tab (📋, or the O key; owner feedback 2026-12-17) holds the **orders**: the planet orders, the mission queue (its tab shows the count of queued orders while closed) and the DEV game history (the DEV view opens it); one tab is open at a time. On phones the log and the orders stay in the sheet. **Tablets** (owner feedback 2026-12-17): below 1280 px the wide layout uses the compact top bar (icons and short labels instead of long ones), and the drawer starts closed until the player opens it. **Top bar** (owner request 2026-12-19): on every layout there is no right column any more, so on desktop and tablets the map gets the full width; the top bar carries the game's numbers (commander, round, timer, the action budget as a plain `⚡ x/n`, Credits and the like) and on its right only **Ready** and **Pause** stay as buttons, everything else goes into the **☰ menu**: Replay the last round, the DEV / Review view, Cards, Options, How to play, 🏳 Surrender, End & Return to Lobby (creator) and Quit. The Ready toggle's label names what a press does and its colour follows that action: **green "✓ Mark ready"**, **amber "✎ Change orders"** once ready, which takes the ready back ("✓ Ready" / "✎ Change" in the compact bar; the current state, "Planning" or "✓ You are ready", is its tooltip; one wording and colour for the top bar and the lobby, where the buttons read "✓ Mark ready to play" / "✕ Cancel ready"). It is hidden while spectating and after the game. Who is ready shows as a count next to it (`✓ 1/3`, the present humans still in the game, from the server's ready ticks; none for a lone human among bots) and with names at the top of the menu. Portrait phones hide the logo, the commander pill and the count to make room: the menu names the commander and who is ready, and the dock under the map only opens the sheet (queued orders, new-log badge). The order list holds no Ready button; its × is locked while ready.
- **Level of detail** (owner 2026-12-20, for big maps on phones): how much a planet shows depends on how far apart the planets are on screen (median nearest-neighbour distance at the current zoom, `mapDetail.ts`). From 70 px every detail is drawn (**near**); from 36 px a planet is a dot in its owner's colour with its short name (**mid**); below that only the dot (**far**). The selected planet and the targets of the current order always keep every detail. A 12-planet map is at near on desktop and phone at the default zoom. At far the sub-sector names give way to an **overview**: each sub-sector shows its letter large (with its bonus icon) and, below it, the planets each player owns there as coloured counts (●3 ●1), at a fixed screen size. At far, a tap with nothing selected (no planet, fleet or card waiting for a target) **flies into** the sub-sector of the tapped planet, or of the planet next to a tap on empty space: the camera fits its planets. A **⌂ Home** map control (key **H**) centres the own capital, zoomed in at least to near. A game whose whole board is not at near at the default zoom (a dense map, a small screen) **opens at Home**; reset (0 / R) still shows the whole board. **Fixed spacing:** the board stays 800 units, but planets and their markers (rings, badges, routes, tints, capital star) are drawn at a size that follows the planet spacing: scaled by the spacing over 160 units (at most 1, at least 0.25), so a planet's radius is about 15 % of the spacing (owner playtest 2026-12-20: planets were huge next to their distance and an Assault was hard to drop on a fleet). The zoom maximum grows by the same factor, so a 100-planet map, zoomed in, looks like a 12-planet map. Deep Space takes its spacing from the distance unit, fixed from round 1; its **fleets in space** (ships, unit badge, supplies) grow and shrink with the planets and the zoom instead of keeping one screen size, with a readable badge far out and a finger-sized hit area. **Zoomed in**, an own planet grows to at most 36 px radius on screen; zooming further only adds room between the planets, for fleets, arrows and card drops. The **zoom maximum** stops where the shorter side of the map still shows 3 planet spacings (a few planets), but always allows the Home view (owner 2026-12-20).
- **Player options** (⚙ in the status header): personal settings saved in this browser only (`localStorage`), never a lobby setting. **Map icon size** 50–200 % (default 70 %) scales the action popups, order badges, planned-move arrows with their numbers and buttons, and the replay labels. The sound settings of [3.10](#310-sound) live in the same dialog.

### 3.10 Sound
Client only. Every sound is synthesized in the browser with the Web Audio API (oscillators, noise, filters, a generated reverb); there are no audio files. The sounds are a deliberately quiet, gentle set (sine and triangle voices, soft attacks, low peaks) with a soft 4500 Hz lowpass on the whole output, after the owner found the first set too loud and harsh. A make-up gain of 3.5 on the effects and interface volumes, before the compressor, brings the quiet set back to a normal listening level.
- **One sound per kind and round** (owner decision, so a busy round stays listenable): when a resolved round replays, the viewer hears at most one production sound (any own Generate, manual or auto), one scan, one fleet launch, one retreat, one space skirmish and one "siege continues", one battle sound for all own battles (attacker or defender) that grows with their number up to 5, then **one result** by priority *captured > defended > lost*, then the round bell. On game over the bell is replaced by the viewer's victory or defeat sting; an eliminated player hears the defeat sting.
- **Timing** follows the replay phases: actions while the ships fly, battles when they arrive, the result when the labels appear.
- **Variants:** every kind has two variants (A, B) from the sound sampler; one table in `src/client/sound/variants.ts` picks the variant per kind (the owner's picks: B for fleet launch, space skirmish, planet lost, siege continues and round resolved, A for the rest) and each variant has its own reverb amount (production, lasers and clicks are dry).
- **When:** live rounds and the ↺ replay button play sounds; page load and rejoin play none (there is no replay then); a DEV history round only sounds when played with "Play round". A quiet interface click sounds when an order is queued or removed and on end turn.
- **Background music** (T102): two generative pieces from the sampler, **A "Deep space drift"** (slow pad chords with sparse bell notes) and **B "Star chart"** (a soft arpeggio over a bass pad), synthesized live by a look-ahead scheduler (a timer every 120 ms schedules the steps up to 0.6 s ahead on the audio clock). The music has its own output with a make-up gain of 2.5 and its own reverb send (0.6), goes through the same compressor and lowpass, and fades out over about a second when stopped. It plays only inside a game or its lobby, starts after the first tap or key press, switches live when the option changes, stops on Off or Mute, and never runs twice at once.
- **Options** (⚙, this browser only): mute (also mutes the music), master, game sounds and interface volumes (defaults 80 / 65 / 80 %), **Music** Off / A / B (default Off) and music volume (default 15 %), applied live. Audio starts on the first tap or key press, as browsers require; without Web Audio the game is simply silent.

### 3.11 Capitals
- **Active capital:** every player starts with their home planet as capital. The capital is the centre of the passive-production network of the Command Deck ([DDR-009 §5](../decisions/domain/DDR-009-command-deck-overhaul.md); the network follows normal routes only, never Warp routes) and the target of Capital Boost. At most one capital is active per player (`capitalOf` in `src/engine/capital.ts`). Other players never see where a capital is or whether it is moving.
- **Capture reward** (Command Deck, where Credits exist): whoever conquers an opposing player's **active** capital (the one at the start of the round) from that player gets **5 Credits** at once. Each player's capital pays this only **once per match**, tracked by the original owner, so recapturing it or capturing it again after a relocation pays nothing. Conquests are settled by sorted planet id, so the reward is deterministic. A planet neutralized by several attackers pays nobody. The log tells the captor and the victim (`CAPITAL_CAPTURED`).
- **Relocation** (Command Deck): the 🏛 *Move capital here* button of an own planet queues `RELOCATE_CAPITAL`, **10 Credits**, no action. It is paid at the end of the ordering round from the same Credits as the buys (before them) and takes effect at the end of the **second full round** after it: ordered in round *r*, the capital moves after round *r + 2* resolves and is new from round *r + 3* on. The destination must be the player's when ordered and is checked again at the end of every round; if it is lost, the relocation is cancelled and the Credits are spent. Only one relocation may be pending; there is no cooldown. Until it takes effect the old capital keeps all its benefits while it is held, so the production centre (and an active Capital Boost Beacon) moves only when the relocation completes. The status bar shows 🏛 with the rounds left, the planet panel names the capital and the destination. Bots do not relocate.

## 4. Map

- Fixed planet count per game (`planetCount`), generated from `seed`.
- **Symmetry:** the map is generated for one player "sector" and replicated for each player by rotation, so every player gets the same planet layout, neutral garrisons, and route structure. `planetCount` must be divisible by `playerCount`.
- **Planet count limits:** 2 to 100 planets per map, at least 2 per player: a multiple of `playerCount` from `2 × playerCount` up to 100 (2 players: 4, 6 … 100; 3 players: 6, 9 … 99; 4 players: 8, 12 … 20, 24, 28 … 100). The lobby sets **Planets per player** (shown with the resulting total, e.g. "= 18 planets"; owner 2026-12-16) and offers only these values (`planetCountOptions`); a player count change, in the lobby or by adding or removing a bot, keeps the planets per player and moves to the closest valid total (`normalizePlanetCount`); the server rejects any other value (`validateConfig`). Adding or removing a bot seat keeps the planets per player and snaps to a valid count. Generation stays fair, symmetric and fast (< 15 ms) up to 100 planets for 2–4 players, both distributions, with and without the Hill (tested).
- Each player starts on one home planet (the starting capital) with `startingForces`. All other planets are neutral with `neutralForces`.
- **Capital placement** (`capitalPlacement`): **Outer Edge** (at the rim), **Inner Ring** (default, about 60 % of the way out), **Near Center** (about 40 %) or **Random Symmetric** (a seeded distance and angle, the same for every player). The ring layout snaps the capital to the ring planet closest to that spot. Every capital is a rotation of the first one, so all players start alike.
- The route graph must be **connected**, and every home planet must have an identical shortest-path profile to every other home.
- `distribution` controls how planets are placed within a sector (the universe is a circle, and the other sectors are rotations of sector 0):
  - `scatter`: evenly spaced, irregular positions. Seeded best-candidate sampling keeps every planet away from all others, including the rotated copies, so the whole disk is filled without overlaps or large holes.
  - `ring`: regular concentric rings, planets spread by circumference, alternate rings offset like a hex pattern.
  - `clusters`: galaxies of 4–9 planets ([DDR-014](../decisions/domain/DDR-014-galaxies.md)), packed from the centre outwards with `galaxyGap` between them; every planet knows its galaxy. The capital is the planet nearest the `capitalPlacement` spot; with the Hill the centre stays free.
    Routes on `clusters`: the Gabriel edges inside each galaxy, plus `galaxyLinksMin`–`galaxyLinksMax` links per pair of neighbouring galaxies, at most 2.1 median in-galaxy route lengths long (a Deep Space flight of 1–2 rounds) and never crossing; a longer link only where the map would fall apart. Capital links, dead-end repair and the safety net run as below, but only add those candidates or routes inside one galaxy. Extra route groups add nothing here.
    Sectors on `clusters` have 2–6 planets (seeded sizes, grown by distance, independent of the galaxies) and a public **bonus tier** 1–3 from planets × galaxies × attack points; tier N gives N × a numeric sector bonus ([DDR-014 §3, §5](../decisions/domain/DDR-014-galaxies.md#3-sectors-and-bonus-tiers)). The map draws each galaxy as a faint ring around its shown planets (in Deep Space only the found ones) and writes the tier on the sector label ("TIER 2", "+2 production"); the lobby offers `clusters` with its gap and link settings.
- **Routes** link natural neighbours only: the **Gabriel graph** of all planets, so routes never cross and have similar lengths, with a connecting backbone so no planet is isolated and every planet can reach every other planet. Edges are decided once and rotated to every sector, so the graph is symmetric. Then, in this order (`generateRoutes` in `src/map/routes.ts`):
  - **Capital links:** every capital gets **3–4 routes** that lead in different directions (they span at least a right angle where the geometry allows), never to another capital, and no two capitals share a neighbour, so capitals are at least 3 steps apart. Tiny maps (e.g. 2 players × 4 planets in rings) may stay below 3.
  - **Extra route groups** (`extraRoutes`, 0–4, default 2): each group adds one short Gabriel route rotated to every sector. Local links come first (planets 2 steps apart), so they add mobility without cross-map shortcuts that would erase chokepoints; they never duplicate or cross a route and never touch a capital that has 4 routes or a dead end kept as a Warp planet. The map preview colours them.
  - **Dead-end repair:** at most **2 dead ends per player** (planets with exactly one normal route) are kept; every other dead end gets one more short, non-crossing symmetric route (to another such dead end first).
- **Warp planets** (`addWarpRoutes`, after the Hill's routes): every remaining dead end of the normal routes becomes a Warp planet (at most 2 per player: 4, 6, 8 in all for 2, 3, 4 players). Dead ends next to a capital are never kept (they are repaired), so a Warp jump never lands next to a capital. The Warp planets of one group are linked by **Warp routes**: with 2 players the pair, with 3–4 players a ring from each sector to the next, so every player has the same Warp mobility. A Warp route is used like a route from a Warp planet the player controls: one normal Move action, any destination owner (neutral, own, enemy), the normal arrival, battle and siege rules, and crossing fleets on it skirmish (Stealth skips that as usual). A besieging force cannot retreat over it. Warp routes are no normal connection: they do not count for dead ends or the production network. The maps draw them as dashed violet lanes, Warp planets with a violet ring.
- The generator must expose a **fairness check** (pure function returning pass or fail) so bad maps are detectable by tests and by the simulation runner.
- **Sub-sectors** ([DDR-006](../decisions/domain/DDR-006-sub-sectors.md)): each player's sector is split the same way into named groups of 3–5 planets (the Hill is the "Core"); public in every view and written faintly on the map. With the sector bonus on ([3.8.1](#381-command-deck-and-game-modes)) holding one gives a bonus.

## 5. Game Config (tunable knobs)

All knobs live in a single typed `GameConfig` object with a `DEFAULT_CONFIG`. Defaults are a starting guess to be tuned by playtest.

| Knob | Default | Meaning |
|---|---|---|
| `seed` | `1` | Seeds map generation and combat dice |
| `playerCount` | `2` | Players (2–4) |
| `planetCount` | `12` | Total planets, a multiple of `playerCount`, 2 per player up to 100 ([4](#4-map)) |
| `distribution` | `scatter` | `scatter`, `ring` or `clusters` ([DDR-014](../decisions/domain/DDR-014-galaxies.md)) |
| `galaxyGap` | `0.25` | `clusters` only: empty space between two galaxies, in planet spacings (0–2) |
| `galaxyLinksMin`, `galaxyLinksMax` | `2`, `3` | `clusters` only: routes per pair of neighbouring galaxies, a seeded pick in this range (1–5) |
| `extraRoutes` | `2` | 0–4 symmetric extra route groups on top of the base routes ([4](#4-map)) |
| `capitalPlacement` | `innerRing` | `outerEdge`, `innerRing`, `nearCenter` or `randomSymmetric` ([4](#4-map)) |
| `routeDistance` | `1` | Transit rounds per route (uniform in v1) |
| `roundDurationSeconds` | `60` | Planning window length |
| `marketDurationSeconds` | `30` | NEW. Market phase length in Command Deck games ([DDR-013](../decisions/domain/DDR-013-market-phase.md)) |
| `maxRounds` | `30` | Round limit for victory |
| `startingForces` | `10` | Forces on each home planet |
| `neutralForces` | `5` | Forces on each neutral planet |
| `passiveProduction` | `0` | Forces per owned planet per round (default 0 since owner decision 2026-12-18: units come from Generate and Produce cards) |
| `generateBonus` | `2` | Extra forces per `GENERATE` action |
| `actionsPerPlanet` | `1` | Action budget per owned planet |
| `scanRadius` | `1` | Route-hops revealed by `SCAN` |
| `scanDuration` | `2` | Number of rounds that scan / combat intel remains active before locking |
| `fogHidesOwnership` | `true` | Whether planets outside own control or active intel hide their true owner |
| `neutralDistribution` | `uniform` | Strategy for neutral forces: `uniform`, `random`, or `distance` |
| `neutralForcesMin` | `3` | Minimum neutral forces for `random` / `distance` distributions (>= 0) |
| `neutralForcesMax` | `7` | Maximum neutral forces for `random` / `distance` distributions (>= min) |
| `neutralDistanceFocus` | `center` | For `distance` distribution: `center` (closer to center = stronger) or `home` (further from home = stronger) |
| `neutralJitter` | `1` | Max random variance added to distance-scaled garrisons (>= 0) |
| `combatModel` | `duel` | NEW. `duel` or `risk` ([3.8](#38-combat-and-economy-options-new-rules)). Classic: `risk` |
| `dieSides` | `6` | NEW. Die sides in the Duel model (2–100) |
| `exchangesPerRound` | `0` | NEW. Exchanges per battle per round, `0` = fight to the end (default since owner decision 2026-12-16; 1+ brings sieges back) |
| `retreatHitChance` | `0.25` | NEW. Chance per retreat shot to destroy a fleeing unit (0–1) |
| `retreatCostsAction` | `false` | NEW. Whether a retreat uses one action |
| `conquestProductionDelayRounds` | `1` | NEW. Rounds without production after the conquest round. Classic: `0` |
| `maxGeneratePerPlanet` | `1` | NEW. `GENERATE` per planet per round, `0` = unlimited. Classic: `0` |
| `autoGenerate` | `farthestFromHome` | NEW. `off`, `random` or `farthestFromHome`: unused actions become `GENERATE` at resolve time. Classic: `off` |
| `crossingFleets` | `skirmish` | NEW. `pass` or `skirmish`: enemy fleets crossing on one route fight in space first ([3.8](#38-combat-and-economy-options-new-rules)). Every preset, Classic too ([DDR-009 §2](../decisions/domain/DDR-009-command-deck-overhaul.md#2-skirmishes-on-by-default-stealth)) |
| `siegeBlocksPlanet` | `false` | NEW (default `false` since owner decision 2026-12-18). A contested planet's owner gets no production, `GENERATE` or `SCAN` there ([3.8](#38-combat-and-economy-options-new-rules)) |
| `productionTiming` | `beforeBattles` | NEW. `afterBattles` or `beforeBattles`: production before arrivals, so new units defend ([3.8](#38-combat-and-economy-options-new-rules)). Classic: `afterBattles` |
| `cardMode` | `off` | NEW. `off` or `commandDeck` ([3.8.1](#381-command-deck-and-game-modes)) |
| `baseHandSize` | `5` | NEW. Cards drawn each round after the whole hand went to the discard pile ([DDR-010 §1](../decisions/domain/DDR-010-command-deck-rebuild.md#1-hand)) (1–20) |
| `cardProductionPerPlanet` | `2` | NEW. Ordinary production cards per planet per round, `0` = unlimited (0–20) |
| `capitalProductionRadius` | `1` | NEW. Route steps of the capital's production network, `-1` = every own planet produces (−1–10) |
| `musterUnits` | `1` | NEW. Units of one Muster (0–20) |
| `beaconCapitalRadius` | `2` | NEW. Production Beacon, Capital Boost radius (0–10) |
| `beaconOutpostRadius` | `1` | NEW. Production Beacon, Forward Outpost radius (0–10) |
| `beaconRounds` | `2` | NEW. Production rounds a Beacon lasts (1–20) |
| `beaconMaxExtraPlanets` | `3` | NEW. Most planets a Beacon adds per round (0–50) |
| `freeRerollRounds` | `5` | NEW. Rounds with one free market reroll each (0–1000); no rerolls while `creditsExpire` is on |
| `rerollCosts` | `2, 4, 8, 16` | NEW. Paid reroll prices in a round, the last repeats (1–20 prices, 0–1000 each) |
| `creditsExpire` | `false` (`true` in the Command Deck presets) | NEW. Credits left after the round's buys are lost ([DDR-010 §10](../decisions/domain/DDR-010-command-deck-rebuild.md#10-credits-expire-option-and-the-economy-ladder)) |
| `startingDeck` | 4 Supply, 4 Trade, 4 Strike ([DDR-010 §8](../decisions/domain/DDR-010-command-deck-rebuild.md#8-cards), [§11](../decisions/domain/DDR-010-command-deck-rebuild.md#11-balance-pass-owner-decisions-of-2026-12-19)) | NEW. Card id → copies in every player's starting deck (0–20 each, at least 5 cards) |
| `marketDeck` | 3 / 2 / 1 of each card costing 2–3 / 4–5 / 6–7, 1 of each consumable ([DDR-010 §8](../decisions/domain/DDR-010-command-deck-rebuild.md#8-cards)) | NEW. Card id → copies in every player's own market deck (0–20 each) |
| `victoryCondition` | `elimination` | NEW. `elimination` or `hill` (King of the Hill) |
| `hillStartForces` | `10` | NEW. Neutral defenders on the Hill (0–1000) |
| `hillPointsToWin` | `10` | NEW. Hill points to win (1–1000) |
| `actionBudgetMode` | `perPlanet` | NEW. `perPlanet`, `fixed` (Limited Moves) or `deck` (the Command Deck presets: `baseActions` + 1 per `planetsPerAction` planets, [DDR-010 §2](../decisions/domain/DDR-010-command-deck-rebuild.md#2-actions)) |
| `fixedActions` | `3` | NEW. Actions per round with `fixed` (1–50) |
| `baseActions` | `3` | NEW. Actions per round with `deck`, before the planet bonus (0–50) |
| `planetsPerAction` | `4` | NEW. With `deck`: one more action per this many owned planets (1–100) |
| `sectorBonus` | `false` | NEW. Sector bonuses ([DDR-006](../decisions/domain/DDR-006-sub-sectors.md)) |
| `sectorBonusPool` | all five | NEW. Any of `credit`, `card` (both Command Deck only), `defence`, `production`, `scan` |
| `sectorBonusRotation` | `constant` | NEW. `announce`, `surprise` or `constant` (default `constant` since owner 2026-12-20) |
| `sectorBonusEveryRounds` | `2` | NEW. Rounds between reshuffles (1–3), not used with `constant` |
| `duelMaxRatio` | `2` | NEW, experimental ([DDR-008](../decisions/domain/DDR-008-experimental-combat-and-deck-parameters.md)). Duel: most enemy units one unit faces (1–5) |
| `duelTieRule` | `coin` | NEW, experimental. Duel ties in planet battles: `coin`, `defender`, `attacker`, `both`, `none` |
| `riskAttackerDice` | `3` | NEW, experimental. Risk: most attacker dice per roll (1–4) |
| `riskDefenderDice` | `2` | NEW, experimental. Risk: most defender dice per roll (1–3) |
| `riskDieSides` | `6` | NEW, experimental. Risk: die sides (2–20) |
| `riskTieRule` | `defender` | NEW, experimental. Risk: `defender` or `attacker` wins equal dice |
| `marketOffers` | `3` | NEW, experimental. Personal market offers per round (1–6) |
| `matchType` | `casual` | `casual` or `competitive`: whether players who are out spectate with the whole map ([3.5](#35-victory)) |

Every setting in the lobby has a `?` help with examples of what different values do (`src/client/settingHelp.ts`). The `?` sits between the label and the field and opens below the row; there is no separate hover tooltip (owner feedback 2026-12-20).

## 6. Round Loop

1. **Planning window** opens. Each player gets their **fog-filtered view** and an action budget.
2. Players submit and revise orders until the timer ends or all players mark ready.
3. The window closes. `resolveTurn` runs the phases from [DDR-001](../decisions/domain/DDR-001-turn-structure-and-phases.md).
4. Event log and new views are published. Next round starts, or the game ends per [3.5](#35-victory).

Players who submit nothing simply do nothing that round (planets still produce).

**Market phase** (Command Deck only, [DDR-013](../decisions/domain/DDR-013-market-phase.md), owner 2026-12-20): steps 1–2 are the **command phase** (map orders and card plays). When it ends, a **market phase** with its own timer (`marketDurationSeconds`) lets players buy; then step 3 resolves both phases' orders together.

**Readiness** (fixed after the 2026-12 playtest):
- "All players ready" means every human seat that is present (not a bot, not stepped away) and still alive. An eliminated player never holds up a round.
- The ready ticks of the lobby are cleared when the game starts, so the host's end turn in round 1 waits for the others like in every later round.
- If no alive, present human is left, the round timer resolves each round.

**Pause** (added after the 2026-12 playtest, so players can analyse a situation together, e.g. with the replay of the last round):
- Any present human player (not a bot, not a player who stepped away) can pause or resume a running game for everyone, with one Pause / Resume button in the status header.
- While paused, the round timer stops and the remaining time is kept. The round never resolves while paused, even if all humans are ready. Players can still plan orders, watch the replay and read the log.
- Resume continues the round with the remaining time (not a fresh timer). If all humans are still ready at that moment, the round resolves at once.
- Every client shows that the game is paused, the frozen timer and who paused it.
- If the last present human steps away while the game is paused, it resumes by itself so the bots play on.

**Presence, host handover and seat memory** (added after a 2026-12 playtest: a host who closed their tab kept the host role, and nobody could change the lobby until the host found the old tab again):
- **Online:** a human seat counts as online while its client has made an authenticated request in the last 10 s (clients poll every 1.5 s). The lobby shows an **Offline** badge on human seats that are not online. Bots are never online.
- **Host handover:** when the host's seat has not been seen for 30 s, or has become a bot (resigned, kicked), the host role moves to the online human with the lowest seat number, in the lobby and during a game. Without an online human the host stays. The former host is a normal player afterwards; the new host can kick them, and nothing hands the role back automatically.
- **Seat memory:** not needed: a player's seats are known to the server by their player id ([7.1](#71-deployment) "Identity and rooms"), so every tab and every reload continues as the same player.
- **AFK hosts:** a host who is away never blocks anyone: the room list is always reachable and anyone can create their own room. Waiting rooms hand the host role over (above) and are deleted after the usual inactivity time ([7.1](#71-deployment)); a running game is never ended because its creator left.

## 7. Technical Constraints

- **Pure, deterministic engine** per [ADR-001](../decisions/architecture/ADR-001-deterministic-game-engine.md). No `Math.random()`, no clock, no I/O inside `src/engine`, `src/map`, or `src/utils`.
- Engine and map generation are fully **locally testable** with Vitest and no mocks.
- **Round timer, sessions, and transport live outside the engine**, in a thin server layer (`src/server/`). Visibility filtering is a pure function so the server never leaks hidden state.
- **Play interface for v1: small web server + browser UI** with a real round timer.
- **The browser UI must be playable on phones** (portrait and landscape, touch only): the sidebar collapses so the map gets the screen, the map supports pinch-zoom, and tap targets are finger-sized. Tracked in [TASKS Phase 10](./TASKS-DONE.md#phase-10-mobile-play). **Layout and input type are separate** (owner 2026-12-19): the layout follows the screen (`html[data-layout]`: `wide`, `sheet` = portrait phone, `side` = landscape phone; `layout.ts`), the input type follows the pointer (`html[data-input]`: `mouse` for a precise pointer that hovers, else `touch`; `inputMode.ts`). Touch behaviour (long-press, 44 px targets) keys on the input type, so a tablet gets the wide layout with touch controls; a new layout can reuse the touch controls as they are. **Phone card flow** (portrait sheet, owner 2026-12-19; `phoneCardFlow.ts`): tapping a card that needs a planet closes the sheet so the map is free and the target banner shows; once every target is picked, or on Cancel or a tap on empty map space, the sheet comes back, but only if it was open. A tap on a planet that is no valid target shakes the banner and keeps it. Cards without a map target (Trade, a Scrap pick in the hand) leave the sheet open, and dragging a card closes it until the drop.
- **Transport for v1: plain HTTP with client polling.** The client `GET`s its fog-filtered state every ~2s and `POST`s orders. No WebSocket and no SSE in v1. This favours iteration speed, and the load is negligible at 2–4 players per game. Revisit (SSE before WebSocket) only if poll latency hurts playtests.
- **No new runtime dependencies for the server**: Node's built-in `http` only. If one seems necessary, record it with `/skill:draft-decision adr` first.
- **Bot players + headless simulator**: a simple bot lets one person playtest solo and lets us collect balance stats (win rate by seat, game length) without a UI.

### 7.1 Deployment

#### Anti-Cheat & Environment Modes

The game is delivered continuously as a container image.

- **Build and publish:** CI ([`ci.yml`](../../.github/workflows/ci.yml)) builds the image and pushes it to **GHCR**. Every push to `main` publishes `ghcr.io/<owner>/space-game:main` and `:sha-<short>`. `v*.*.*` tags publish the semver tag and `latest`.
- **Following updates:** a deployment host follows the **`:main`** tag, not `latest`, which only moves on release tags. The host-side pull/restart mechanism lives outside this repo.
- **Runtime contract** of the image:
  - One process serves both the API and the static browser client.
  - Listens on `PORT` (default `3000`).
  - `DEV_MODE` (boolean, default `false` in production image, `true` in local dev):
    - When `false`: server strictly rejects `?revealAll=true` and the game history, and returns only fog-filtered player views. The client hides the USER / DEV toggle.
    - When `true`: dev controls are enabled for rapid local testing and tuning, including the [DEV view and game history](#37-dev-view-and-game-history).
  - `GET /healthz` returns `200` once the server is ready.
  - `GAME_CONFIG` (optional JSON) overrides [config](#5-game-config-tunable-knobs) knobs without rebuilding. It is validated at startup and an invalid value fails fast.
  - Runs as non-root. No secrets and no volumes.
- **Docker Compose for VM hosting:**
  - Standard `docker-compose.yml` pulling `ghcr.io/<owner>/space-game:main` with health check and environment knobs.
  - To deploy on any VM:
    ```bash
    # 1. Clone repository or download docker-compose.yml and .env.example
    cp .env.example .env
    # Adjust PORT or DEV_MODE in .env if desired

    # 2. Start container in background
    docker compose pull
    docker compose up -d

    # 3. Check health and logs
    docker compose ps
    docker compose logs -f
    ```
  - **Reverse Proxy Example (Caddy):**
    ```caddy
    game.example.com {
        reverse_proxy 127.0.0.1:3000
    }
    ```
  - **Reverse Proxy Example (Nginx):**
    ```nginx
    server {
        listen 80;
        server_name game.example.com;

        location / {
            proxy_pass http://127.0.0.1:3000;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
        }
    }
    ```
- **Identity and rooms** (owner request, 2026-12-17):
  - **Player id** (owner decision, 2026-12-18, replaces the seat tokens and the profile cookie): a client first registers with `POST /api/players {name}` and gets a server-generated **player id** (a UUID). It keeps the id in `localStorage` (`space_game_player_id`), so every tab, reload and browser restart of that browser is the same player, and sends it with **every** request in the `x-player-id` header. The server keeps the players in memory (name, last seen; forgotten after 30 days unused). An unknown or missing id gets `401`; the client then registers again with its saved name. `GET /api/players/me` returns the name and the player's seats in every room, `POST /api/players/me {name}` renames. For local testing, `?as=<label>` in the page URL gives a tab its own player id (`space_game_player_id:<label>`).
  - **Seats:** seats stay `player-1` … `player-N` (the engine's player ids). A human seat has an **owner** (the player id), a bot seat none. A player holds at most one seat per room, so joining again returns the same seat. Create, join and switching seats set the owner; kicking, turning a seat into a bot and resigning clear it. Every request acts as the seat its player id owns in that room; the server names it in its responses (`mySeatId` in the room list and lobby, `seat` in the state), and the client never stores a seat id. Player ids are never sent to other players. No security for now: the player id is the only credential (no JWT, no cookie).
  - **Tab sync:** all tabs poll the same server state (orders queued on the server come back as `pendingOrders`, the seats' ready ticks as `seats`). In addition a `BroadcastChannel` makes the other tabs fetch at once after an order, ready, seat, surrender or name change in one tab. A tab's own fresh edit (the last 2.5 s) is never overwritten by an older server draft.
  - **Rooms:** any number of rooms run side by side (at most `maxRooms`, default 50, of `createHttpServer`), each with its own state, timer, orders and seats, under a random room id (`game-` and 6 characters, never reused, so a stale link never opens someone else's room). The room list (`GET /api/games`) shows every room as **waiting**, **active** (with the round) or **completed**, with host (and whether the host is away), commanders, open seats and the player's own seat; own rooms first, newest first within a group. Waiting rooms with an open seat can be joined; the host can **close** a waiting room (`POST /api/games/:id/close`), never a running one. Nothing picks a room automatically: a tab without a room shows the room list and the create form, and the lobby has a 🛰 Rooms button that leaves the page but keeps the seat.
- **Multiplayer Lobby & Sessions:**
  - Games start in a `lobby` phase where players choose call-signs, slots are allocated (human or bot), and game parameters can be configured.
  - When started, the match transitions to `in_progress`.
  - Rejoining is supported through the player id (above). Players who quit can relinquish their slot to a bot.
  - A game is deleted, whatever its status, once no seated human has made a request for 5 of its rounds (`roundDurationSeconds`), at most 15 minutes (`inactivityRounds` and `maxInactivityTimeoutMs` of `createHttpServer`). With the default 60 s rounds that is 5 minutes. Public lobby polling, resigned seats and bot play do not count. Humans keep a game alive just by having it open, since the client polls with its player id.
- **State is in memory in v1.** A redeploy or restart ends running games. This is accepted for the prototype. State is serializable ([ADR-001](../decisions/architecture/ADR-001-deterministic-game-engine.md)), so persistence can be added later.
- **Access:** GHCR packages are private by default. The pulling host needs a token with `read:packages`, or the package must be made public. Tokens are never committed.
- **Rollback depth is shallow:** the CI cleanup job keeps only the latest 3 package versions.

## 8. Assumptions to Validate in Playtest

These are prototype choices the brainstorm did not pin down. Revisit after the first games.

1. `SEND_FORCES` costs one action regardless of force count.
2. Route distance is uniformly `1`, so fleets arrive at the next resolution. Variable distance comes after we feel the base loop.
3. Scan reveals neighbours within `scanRadius` hops, not arbitrary planets.
4. One-round intel expiry is long enough to be useful but short enough to matter.
5. Default numbers in the [config table](#5-game-config-tunable-knobs) (especially `generateBonus` vs `passiveProduction`) give a fair pace. Tune with the simulator first.

### 8.1 Playtest & Simulation Findings (T20 Pass)

- **Headless Bot Simulation (200 games, 2 players, 12 planets, max 30 rounds):**
  - **Average game length:** ~8.9 rounds (well within the 30-round limit). Games are dynamic and decisive, avoiding endless stalemates.
  - **Draw rate:** 0.0% (all 200 games concluded with decisive conquests).
  - **Seat Win Rates:** Player 1: 39.5% (79 wins), Player 2: 60.5% (121 wins). The second player has a slight counter-attack advantage in symmetric simultaneous bot resolution when player 1 captures neutral planets first and defends with reduced garrisons.
  - **Action Budget & Production Tuning:** `actionsPerPlanet: 1`, `passiveProduction: 1`, and `generateBonus: 2` create a stable economic progression without runaway unit inflation. Starting garrison of 10 vs neutral garrison of 5 enables viable round 1 expansion while preventing instant elimination.

### 8.2 Map Topology: Evenly Spaced Circular Layout and Gabriel Routes (T21, corrected in T22)

T21 first shipped without a geometric check, and its claims did not hold: measured on generated maps there were overlapping planets, an empty centre, up to 44 crossing routes and edge lengths from 0.03 to 0.44 of the map width. T22 replaced the generator and added sweep tests for each property (crossings, spacing, empty areas, edge-length spread, connectivity, symmetry).

- Over seeds 1–100 × 2–4 players × 2–10 planets per sector, both distributions: 0 crossing routes, 0 unfair maps, no isolated planet, planet spacing at least 0.57 (scatter) or 0.77 (ring) of the ideal spacing, longest route at most 1.84 × the median route.
- Dead ends (planets with a single route) still occur, more so at low `extraRoutes`. Whether that is good for the game is a playtest question. *Since the capital and Warp update, only the at most 2 Warp planets per player are dead ends ([4](#4-map)).*
- **Balance shift to re-check:** with the sparser, planar graph, 200 bot games (2 players, 12 planets) took 24.1 rounds on average (was 8.9 before T21, limit 30), 0% draws, seat win rates 47% / 53%. Close to the round limit, so pacing knobs (`startingForces`, `generateBonus`, `maxRounds`) may need another tuning pass.

### 8.3 Simulation: Classic vs New rules (DDR-003)

Greedy bots, 200 games each, 6 planets per player, max 30 rounds (`npm run simulate -- --rules classic|new`):

| Players | Rules | Avg. length | Ended at round limit | Seat win rates |
|---|---|---|---|---|
| 2 | Classic | 25.9 | 59.5% | P1 45.5%, P2 54.5% |
| 2 | New rules | 29.4 | 88.0% | P1 50.0%, P2 50.0% |
| 3 | Classic | 29.6 | 92.0% | P1 23.0%, P2 40.5%, P3 36.0% |
| 3 | New rules | 30.0 | 100% | P1 24.0%, P2 34.5%, P3 41.5% |

- New rules as of 2026-12-14: with `productionTiming: beforeBattles`, `autoGenerate: farthestFromHome` and `crossingFleets: skirmish`. (Without skirmishes: 29.1 rounds / 87.0% for 2 players, P1 53.0%; 3 players 30.0 / 100%, P1 29.0%, P2 33.0%, P3 38.0%. The first version, with production after the battles and no auto Generate, gave 28.8 rounds / 82.5% for 2 players and 29.9 / 99.0% for 3.) Classic results are unchanged by the new settings.
- The New rules slow the game: more games end at the round limit. With `maxRounds` 50, 2 players: Classic 42.5% (35.9 rounds), New rules 59.5% (44.0 rounds) at the limit. Playtest whether `maxRounds` should rise with the New rules.
- Seat balance is about the same or slightly better.
- In 60 three-player games with the New rules, the bots gave no rejected orders, and there were 2653 siege continuations, 439 retreats and 30 neutralized planets.
- Not checked: whether human games end sooner than bot games (the greedy bots rarely finish an opponent).

### 8.4 Simulation: Game modes (DDR-004, DDR-005)

Greedy bots, 100 games each, 2 players, 6 planets per player, max 30 rounds, seeds 1–100 (`--rules new|deck|hill|limited|deckhill`; run from source on 2026-12-15 with the finite market deck):

| Preset | Avg. length | No elimination | Won on the Hill | Seat win rates |
|---|---|---|---|---|
| New rules | 28.9 | 85% | — | P1 49%, P2 51% |
| Command Deck | 29.4 | 87% | — | P1 52%, P2 48% |
| King of the Hill | 26.2 | 94% | 60% | P1 52%, P2 48% |
| Limited Moves | 29.8 | 98% | — | P1 45%, P2 54% (1 draw) |
| Deck + Hill | 27.4 | 94% | 41% | P1 58%, P2 42% |

- "No elimination" counts games that ended with both players alive (round limit or Hill win).
- King of the Hill ends games sooner; most Hill games are decided on the Hill. Limited Moves makes the greedy bots even slower.
- The Command Deck plays about like the New rules for the greedy bots; they play every card they can and buy greedily, so this says little about the card balance.
- Not checked: human games, 3–4 players, other deck setups.

### 8.5 Playtest: Map zoom levels (T183, owner 2026-12-20)

- Detail levels, the far sub-sector overview, fly-in, Home and fixed spacing on a 4 × 25-planet map, phone and desktop: "looks pretty good". No follow-up tasks.

## 9. Backlog (explicitly out of scope)

- **Mode: capture "special" planets** for N rounds (with rings of planets around the special planet).
- Energy as a second resource.
- Full fog of war and exploration (Milestone 2).
- Realtime play (rejected for v1: pace comes from the round timer).
- Accounts, persistence, matchmaking, and CPU difficulty levels.
