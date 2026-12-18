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
- **Elimination:** a player with no planets, no landed units in a siege and no fleets in space (in transit, or stranded in Deep Space, [DDR-010 §4.4](../decisions/domain/DDR-010-deep-space-mode.md#4-flights)) is eliminated; a last fleet lost to attrition counts as gone. The last player standing wins. When a player is eliminated, a prominent tactical notification is displayed to all players and their status across commander rosters and HUD indicators reflects their elimination (💀).
- **Round limit:** at `maxRounds`, the winner is the player with the most planets. Ties are broken by total forces. If still tied, the game is a draw.

### 3.6 Battle Log
- Every round's [events](../glossary.md#event-log) are kept for the whole game and grouped by round. Each event has one **actor** (the player who took the action) or none (game-level events).
- Logged actions: rejected orders, fleet departures, reinforcements, battles, conquests, `GENERATE`, `SCAN`, production, eliminations, game over. A `GENERATE` or `SCAN` that became void (planet lost that round) is logged as void.
- With the New rules ([3.8](#38-combat-and-economy-options-new-rules)) also: sieges that continue, retreats with their losses, planets turned neutral and blocked production. Siege events are shown to the planet's owner and the players with landed forces there; a space skirmish to the two players whose fleets met.
- **Player mode:** a player sees their **own** actions, attacks on their own planets (battles and conquests where they were the defender, with the attacking force and losses), and public events (eliminations and game over, without scores). All other actions of other players are not shown.
- **DEV view** ([3.7](#37-dev-view-and-game-history)): the log shows **all** actions of all players, grouped by round, then by acting player, colour-coded per player.

### 3.7 DEV View and Game History
For playtest analysis (added after the 2026-12 playtest).
- **USER / DEV toggle** in the status header, offered only when the server runs with `DEV_MODE`. Any seated player of the game may use it. USER is the game as designed, with fog. DEV is god mode: true owners and forces on the live board, the full battle log, and the game history.
- **Server/client separation (hard rule):** hidden data is never sent by default and merely hidden in the client. The server sends it only when (1) it runs with `DEV_MODE`, (2) the request carries a valid player token for that game, and (3) the client explicitly asks for it: `GET /api/games/:id/state?revealAll=true` or `GET /api/games/:id/history`. Otherwise responses stay fog-filtered, and the history endpoint answers `401` / `403`. The client calls the history endpoint only while the DEV view is on.
- **Who uses the DEV view** is visible to everyone (anti-cheat transparency): the server notes when a seat last fetched hidden data (`?revealAll=true` state or the history) and marks it `devViewing` in the public seat list for 15 s. Every player's header then shows 👁 DEV with those names ("you" for the own seat), and the lobby shows a DEV badge on the seat. Without `DEV_MODE` nobody is ever marked.
- **Game history:** the server keeps, in memory, one record per resolved round: the full state at the round's start, every player's orders as handed to the engine (bots and away players included), and all events of the round. It is cleared when the game returns to the lobby. There is no history in the USER view.
- **History panel** (DEV view): the rounds as a move list with their key events (conquests, neutralized planets, retreats, space skirmishes, eliminations, game over). Selecting a round first shows the board at that round's start: true owners and forces, sieges, every player's orders (retreats included) and fleets in transit as read-only arrows; in Deep Space the whole map like the live DEV view, with every fleet in space and its target. After a short moment that round's replay animation plays (ships, battles, retreats, space skirmishes, result labels, with every player's events) and the order markers are hidden. When it ends, the map shows the board **after** the round (the next round's start, or the current state for the last round) with the new unit numbers. **Start / End** switch between the two boards and stop the replay. ⏮ ◀ ▶ ⏭ step through the rounds (⏭ = back to live, which stops the replay), and "Play round" runs the whole sequence again from the start board. A live round that resolves meanwhile does not replay over the past board. The replay uses only the round record from the history endpoint. While a past round is shown, order input is off and a banner leads back to live. The round timer keeps running (use [Pause](#6-round-loop)).
- **Download:** `GET /api/games/:id/history?download=1` (same gating) returns the game record (config, seats without tokens, all round records, current state) as a JSON file. There is no import.

### 3.7.1 Spectator View
Owner request (2026-12-16): a player who is out can keep watching the game.
- **Lobby setting** `spectatorView` (Game section, "Spectators After Defeat"): `full` (default) or `off`.
- **Switch:** an eliminated player gets "👁 Watch the game (spectator view)" in place of the Ready button (sheet layout: "👁 Watch" in the dock). While it is on, the header shows 👁 SPECTATING; a second click switches it off.
- **What it shows:** the live board as in the DEV view (true owners and forces on every planet, every siege, equipment on every planet) and the full battle log of all players. It never shows other players' cards, the game history or the download.
- **Gating (exception to the hard rule of [3.7](#37-dev-view-and-game-history), owner decision):** the server sends it only for `GET /api/games/:id/state?spectate=true` with a valid token whose player is eliminated (`isAlive: false`) in a room with `spectatorView: full`. A living player who asks gets the normal fogged view. It does not need `DEV_MODE` and does not mark the seat as a DEV viewer.

### 3.8 Combat and Economy Options (New rules)
Added after the 2026-12 playtest; the rules are canonical in [DDR-003](../decisions/domain/DDR-003-combat-and-economy-options.md).
- Every option is a lobby setting marked **NEW** ([5](#5-game-config-tunable-knobs)). A preset dropdown switches between **New rules** (the default for new games) and **Classic** (the rules before DDR-003). The host can save own presets in their browser, and export or import them as JSON ([DDR-003 §1](../decisions/domain/DDR-003-combat-and-economy-options.md#1-settings-and-presets)).
- **Duel** combat: units fight in parallel 1 vs 1 (at most 2 vs 1) with a `dieSides` die; ties hit both or neither ([DDR-003 §3](../decisions/domain/DDR-003-combat-and-economy-options.md#3-duel-model-one-attacker)).
- **Sieges** (off by default since 2026-12-16: `exchangesPerRound` 0, [DDR-009 §1](../decisions/domain/DDR-009-blockade-and-combo-versions.md#1-sieges-off-by-default)): a battle runs `exchangesPerRound` exchanges per round. Undecided, the planet stays **contested**: the attackers stay landed, the owner keeps it but, while `siegeBlocksPlanet` is on, it neither produces nor scans. The map shows a dashed amber ring with the landed units to the players involved ([DDR-003 §4](../decisions/domain/DDR-003-combat-and-economy-options.md#4-sieges-exchangesperround-0)).
- **Several attackers** fight the defender one at a time in a rotating order; if the defender falls while two or more colours remain, the planet turns **neutral** ([DDR-003 §5](../decisions/domain/DDR-003-combat-and-economy-options.md#5-several-attackers-on-one-planet-sieges-or-duel)).
- **Retreat** (↩ in the planet panel, or drag / click from the besieged planet to a neighbour; a queued retreat shows as a dashed amber ↩ arrow with × to cancel): the whole landed force leaves to a neighbouring planet first in the round, before departures, under fire from every defender there at the start of the round ([DDR-003 §6](../decisions/domain/DDR-003-combat-and-economy-options.md#6-retreat)).
- **Production timing:** `beforeBattles` moves production and `GENERATE` before arrivals and battles; the units defend at once and belong to the owner at the start of the round ([DDR-003 §8](../decisions/domain/DDR-003-combat-and-economy-options.md#8-production-timing-productiontiming)).
- **Auto Generate:** with `autoGenerate` on, unused actions become `GENERATE` on eligible own planets at resolve time, farthest from the original home first (or random); the header shows a hint while actions are left ([DDR-003 §9](../decisions/domain/DDR-003-combat-and-economy-options.md#9-auto-generate-from-unused-actions-autogenerate)).
- **Crossing fleets:** with `crossingFleets: skirmish`, enemy fleets on the same route in opposite directions fight in space before any planet battle, with the room's combat model and `exchangesPerRound` exchanges (`0` = until one side is gone); the survivors fly on. Only the two players see the skirmish (log 💥, a clash in the middle of the route in the replay). In Deep Space they also fight off the lanes when they meet ([DDR-010 §4.6](../decisions/domain/DDR-010-deep-space-mode.md#4-flights)). `pass` lets them fly past each other ([DDR-003 §10](../decisions/domain/DDR-003-combat-and-economy-options.md#10-crossing-fleets-crossingfleets)).
- Bots retreat when the known defenders outnumber their landed force 2:1, and reinforce their own contested planets.

### 3.8.1 Command Deck and Game Modes
Added on 2026-12-15; the rules are canonical in [DDR-004](../decisions/domain/DDR-004-command-deck-cards.md) (cards) and [DDR-005](../decisions/domain/DDR-005-game-modes.md) (modes).
- **Command Deck** (`cardMode: commandDeck`): no `GENERATE`; every player has an own deck, draws a hand each round, plays cards (`PLAY_CARD`, no action cost) for Produce, Assault, Credits, Draw and Scrap, and buys cards (`BUY_CARD`, no action cost) from 3 personal offers with banked **Credits**. Each player's market deck is used up. On wide screens the hand sits in a **card bar** that floats over the bottom of the map (owner Q31, feedback 2026-12-17): a frame with rounded corners, centred (right of an open side drawer if that leaves it enough room, else the drawer lies over it), as wide as a full hand of the room's hand size (so playing cards does not resize it; more cards scroll) and at most the map's width, sliding up when it appears; the map goes on behind it, but the board fits and centres in the part above it, and the Deep Space ruler and the zoom controls move up above it when it reaches under them. The **market** is the whole right side panel (owner feedback 2026-12-17): credits on top, the offers as full cards with every rule, stacked vertically; click a card to buy it. When the offers do not fit, they all shrink together and keep the card shape (a second column only if that keeps them larger), and hovering a shrunk card lifts it to full size in place. Without card mode there is no right panel and the map takes the width. On phones hand and market stay in the sidebar. The card bar has two sizes, remembered in this browser: compact (hovering a card enlarges it) and **▴ Larger** (the full cards as in the zoom, with every rule, readable without hovering). In both sizes every card of the bar has the same height (owner feedback 2026-12-16; in Larger the row takes the height of the tallest card). The bar has three columns: draw, discard and scrap pile as a small vertical stack, all the same size; the hand, which takes the remaining width and scrolls sideways when it is too long; the played cards (chips with ×) and the combo hints, a narrow column that scrolls instead of making the bar taller. The **scrap pile** holds the cards that left the game by Scrap (count, names in the tooltip; the gallery's piles are unchanged); a newly scrapped card burns into it. **Drag** a card from the hand onto a planet to play it there (mouse and touch; valid targets get a dashed green ring, the others are dimmed; an invalid drop or a drop outside the map snaps the card back). Cards without a planet target (Credits, Draw) are played by a drop anywhere on the map. A card with a second target (Produce + Assault) or a Scrap target keeps waiting after the drop: the second target is picked by click. Click a card, then its target, still works (keyboard, accessibility). While a card waits for its target, its prompt (card, target, Cancel) is a banner at the bottom of the map, just above the card bar, laid over the map so the bar never changes height; only Cancel takes clicks (owner feedback 2026-12-16; phones keep it at the top of the hand). With two copies of a card in the hand, the copy that is clicked or dragged is the one highlighted, animated and taken from the hand (also a Scrap target and the zoom's Discard); after a reload the first copy is used. Queued plays appear in the pending orders, as small `+N` (units produced) / `⚔−N` (defenders destroyed before the battle) markers next to the planets, with the colour combos included, so they show the final values, not the number of cards (owner feedback 2026-12-16), and as "queued" chips in the hand bar with the target name. **Undo** before Ready: the × on a chip, the × in the pending orders, or dragging a map marker back onto the hand bar returns the card to the hand (the latest play on that planet); a queued buy is cancelled the same way. Credits are in the header.
- **Cards are data:** one table (`src/engine/cards.ts`) and two count tables in the config, `startingDeck` and `marketDeck`, the same for every player of a room. The host edits them in the lobby's **Deck setup** (only with the Command Deck on: −/+ per card, totals, Reset to default, Import deck from JSON); they are saved with custom presets and validated on the server ([DDR-004 §3](../decisions/domain/DDR-004-command-deck-cards.md#3-deck-hand-and-draw)). Keyword effects run through a handler registry with timing hooks ([DDR-004 §4](../decisions/domain/DDR-004-command-deck-cards.md#4-card-effects-keywords)).
- **Card gallery** (🂠 Cards, in the lobby header while the Command Deck is on and in the game header in card mode): a scrollable dialog with full card tiles (cost, name, colour, every keyword with how it works). Lobby tabs: Starting deck and Market deck with the room's counts (×N), All cards. Game tabs: Hand, Draw pile and My market deck (the own remaining cards **sorted by name**, so their order stays secret), Discard, All cards; the DEV view adds All players.
- **Card art and zoom:** every card has a small flat illustration (inline SVG, `src/client/cardArt.ts`, with a fallback per colour) in the hand bar, the market, the gallery and the zoom. Every full card (hover lift, "i" zoom, gallery, the bar's ▴ Larger cards) has one shape, a playing card's 63:88, one size per place (220 px wide; 165 px in the bar, where all cards of the row share one size); text that does not fit first gets a smaller font (not below 9 px), only then the card grows, keeping its shape (`src/client/cardFit.ts`, owner feedback 2026-12-16). Hovering a card with a mouse (300 ms by default, a ⚙ option) lifts the card in place: the enlarged card with every detail grows out of the hovered card (centred on it, a little raised, inside the viewport, over everything, the bar does not move; owner feedback 2026-12-16); on touch screens a small "i" on every card opens it next to the card, ✕ or a tap outside closes it. Dragging never opens it.
- **Card feel:** a designed card back (ringed planet) on the draw pile; the draw pile (left) and the discard pile (right, also the discard drop zone) sit at the ends of the hand bar with counts. Short animations (≤ 400 ms, none under `prefers-reduced-motion`, never blocking input): the refill's cards fly in from the draw pile, a reshuffle wobbles the draw pile, a played card flies to its planet with a small burst there (a dropped card only bursts), a bought card flies from the market to the discard pile, cards lift and tilt on hover and while dragged. Quiet card sounds (a swish at the refill, a soft flip on a play) use the sound engine's interface volume. The hover delay of the card zoom is a personal ⚙ option, **Card zoom delay**: off (only the "i" button, then shown with a mouse too) / 150 / 300 (default) / 600 / 1000 ms.
- **Voluntary discard** ([DDR-004 §3](../decisions/domain/DDR-004-command-deck-cards.md#3-deck-hand-and-draw)): drag a hand card onto the 🗑 Discard pile at the end of the hand bar, or click the card and then the pile (it lights up while a card is selected; owner feedback 2026-12-16), or press Discard in its enlarged card; it is queued like a play (chip with ×, pending orders) and leaves the hand at the end of the round, before the refill.
- **Equip cards** ([DDR-007 §1–§3](../decisions/domain/DDR-007-equip-cards-and-colour-combos.md#1-equip-cards)): Long-range Scanner, Auto Factory and Laser Tower are dragged onto an own planet (at most one per planet) and lie there for some rounds; their lives take the hits on the defenders first. They return to the discard pile when their rounds or lives run out or the planet is lost. A shield badge with the lives marks equipped planets on the map (only where the forces are live-visible); the planet panel names card, lives, rounds left and effect; the gallery has an **Equipped** tab. In the default market deck they have 0 copies (Deck setup adds them); the Command Deck preset has 1 of each.
- **Colour combos** ([DDR-007 §4](../decisions/domain/DDR-007-equip-cards-and-colour-combos.md#4-colour-combos)): 2+ cards of one colour played in a round each add their combo (military +1 Assault, industry +1 Produce, commerce +1 Credits, intel +1 Draw, same target). The cards show the combo line; the hand bar says when one more card of a colour triggers it and marks those cards with ✚; the log has a `CARD_COMBO` line for the player. In card mode the planet panel has no ⚡ Generate button. Since 2026-12-16 only the **★ versions** carry the combo ([DDR-009 §2](../decisions/domain/DDR-009-blockade-and-combo-versions.md#2-plain-and-star-card-versions)): every card exists plain and as "Name ★" (1 Credit dearer, same art); the default decks are half plain, half ★; plain cards still count toward the 2 cards of a colour.
- **Blockade** ([DDR-009 §3](../decisions/domain/DDR-009-blockade-and-combo-versions.md#3-blockade)): played on an enemy planet you attack this round; if your attack of 3+ units fails, the planet produces nothing next round. 2 copies in the default market.
- **Hidden:** hand, draw and discard pile (sizes and, sorted by name, contents), offers, market deck and bank go only to their owner ([3.7](#37-dev-view-and-game-history): the DEV view adds `allCards`). Opponents see an Assault only as a battle event on their own planet.
- **King of the Hill** (`victoryCondition: hill`): a neutral Hill planet in the centre (crown ♛), linked to one planet of every sector; its owner scores 1 public point per round while it is not contested; first to `hillPointsToWin` wins, at the round limit the most points. The header shows the own points.
- **Limited Moves** (`actionBudgetMode: fixed`): every player with a planet has `fixedActions` actions per round.
- **Sector bonus** (`sectorBonus`, [DDR-006 §7–§11](../decisions/domain/DDR-006-sub-sectors.md#sector-bonuses-owner-q75q77)): every sub-sector (the Core too) carries a bonus from `sectorBonusPool`; whoever owns all its planets, none contested, at the end of a round has the bonus in the next round. The bonuses rotate every `sectorBonusEveryRounds` rounds (`announce`: next one shown a round ahead, `surprise`: shown when it starts, `constant`: never). The map writes bonus and holder under the sub-sector name; gaining and losing a sub-sector is in everyone's log.
- **Battle odds page** (`/odds.html`): exact win chances of attackers against defenders (1–10, then 15–30 units; the table shows the chance to take the planet within 1, 2, 3 or 5 rounds or eventually, and the selected battle has a round-by-round list: taken by the end of each round, still contested, held, assuming no reinforcements and no production on the planet), calculated from the dice probabilities with the battle rules of [DDR-003](../decisions/domain/DDR-003-combat-and-economy-options.md) and [DDR-008](../decisions/domain/DDR-008-experimental-combat-and-deck-parameters.md), with a detail panel and a "How it works" text. The lobby's Combat section links to it ("🎲 Battle odds table", new tab) with the current form values: combat model, die sides (Risk: Risk Die Sides), exchanges per round and the experimental duel and Risk rules. Client only; changing values there changes nothing in the room.
- **Deep Space** (`deepSpace`, [DDR-010](../decisions/domain/DDR-010-deep-space-mode.md), owner request 2026-12-16): real fog of war and free flight. A player knows only their own planets; 🔭 **Survey** (a third bubble of an own planet, 1 action) finds the planets within `surveyRange` neighbour distances, 📡 Scan (`scanRange`) also shows their units, owners only with the **Decoder** card (intel, 2 copies in the preset) or `scanShowsOwner`; fleets find planets within `fleetVision` of their path. Found planets of unknown owner are dark with a "?" badge; lanes show once one end is own. A selected own planet can send to every known planet (click, as before) or, by **dragging** from the planet into empty space, to a point (flight time = distance in neighbour distances, rounded up; a point over a planet lands there). The drag line is orange, animated and thick, with a live "N rounds" label that turns red with "supplies run out"; a drop on or right next to a found planet targets that planet. A click on empty space only closes popups (owner feedback 2026-12-16). A queued flight to a point has a handle at its end: dragging it moves the target with live rounds, dropping it on a planet retargets to the planet; point and Fly arrows always show their rounds. The map keeps its full scale from round 1; rings around the selected planet show the 1-round range and the supply range. Own fleets in space are a formation of three ships (the replay's spacecraft) pointing where they fly, with a round badge of their units and ⛽ supplies left; clicking one shows its target, rounds left and supplies; off the lanes they have `supplyRounds` rounds of supplies, then lose `spaceAttrition` % per round (at least 1). A fleet that finds no planet is **stranded** (orange): click it and then a planet, or drag it onto a planet or a point, to queue a `FLY` order (free unless `strandedOrderCostsAction`). **Enemy fleets** in open space show up as ship formations in their owner's colour (grey when unknown) when they are within a Scan (with units; owner colour only if the scan shows owners), a Survey or an own fleet's vision (both "?", no owner) at the end of a round (owner Q20). **Max Flight** (`maxFlightRounds`, default 1, 0 = no limit, owner Q30): a Send or Fly order may fly at most that many rounds; beyond it the drag label turns red with "too far (max 1 round)", the drop is refused and far planets are not offered; longer trips go in steps via points ([DDR-010 §4.1](../decisions/domain/DDR-010-deep-space-mode.md#4-flights)). **Fleets meeting in space** (owner 2026-12-16): with Crossing Fleets = skirmish, enemy fleets whose paths come within `contactRadius` (default 0.2 units) at the same moment of a round fight there too, flying or stranded, pair by pair in the order they meet; the replay shows the 💥 at the meeting point ([DDR-010 §4.6](../decisions/domain/DDR-010-deep-space-mode.md#4-flights)). The hit radius is a lobby setting (`hitRadius`, default 0.15). All ranges (`fleetVision`, `hitRadius`, `surveyRange`, `scanRange`) are in distance units (1 unit = 1 round of flight); a ruler of 1 unit at the map's bottom left scales with the zoom; the lobby toggle **Show Ruler** (`showRuler`, off by default since owner decision 2026-12-18, display only) shows it. The ⚙ option **Show hit and vision ranges** (always on in the DEV view) draws every found planet's hit circle (yellow, dashed) and, per own fleet, the band its vision sweeps next round (blue). The lobby toggle **Range Hints** (`rangeHints`, on by default, display only; owner Q24) shows the hit circles automatically while a flight or a point target is dragged and the vision band of a clicked fleet; turn it off once the settings feel right. The round replay shows a departure only up to where the fleet gets that round, and an attack after a multi-round flight from the start of its last leg, never from its home planet; a point order that lands on a planet plays one flight, to that planet ([DDR-010 §4.7](../decisions/domain/DDR-010-deep-space-mode.md#4-flights)). A Survey plays the other variant of the scan sound and shows three wide dashed waves with "SURVEYED · N new planets" in the round replay. **Assault on fleets** ([DDR-010 §7](../decisions/domain/DDR-010-deep-space-mode.md#7-assault-on-fleets-owner-q21-2026-12-16), owner Q21): in Deep Space a Strike / Assault card is dropped (or clicked, then the target clicked) on an own fleet's ships or on a queued flight arrow (its number disc or end), never on a planet; the valid fleets and arrows get the green drop ring. The fleet carries it and destroys that many defenders before its battle where it lands; wasted on an own or empty planet, lost with the fleet. The fleet badge and the arrow show "⚔−N" (carried plus queued, combos included), the queued card chip names the fleet ("Assault fleet → Sector 1-2" or "→ deep space"); undo as usual. DEV and spectator views see the whole map: every planet with its real owner and units (no "?"), and every other player's fleet in space as it is now, with a faint dashed line in its owner's colour to its target; a normal player view never gets these. The DEV history shows past rounds the same way: the whole map and every fleet in space, own fleets included, with its target ([3.7](#37-dev-view-and-game-history)). Bots survey when no target is in reach (each round from another planet), only fly to known planets, go in steps (a Send to a point, then Fly orders) to a known target farther than Max Flight allows but within their supplies, fly every stranded fleet on, and put Assault on the fleet of their biggest attack.
- **Presets:** Command Deck, King of the Hill, Limited Moves, Deck + Hill, Sectors (sector bonus on), Deep Space (Command Deck + Deep Space + Decoder), each on top of the New rules.
- **Bots** play Produce on the own planet nearest an enemy, Assault where they attack, equip cards on their most threatened border planet, buy the dearest affordable offer (Produce first with few planets), and weight the Hill high and planets of sub-sectors with a bonus (the last missing one most).

- **Lobby settings:** the settings sit in the lobby page itself (owner feedback: use the space, keep the galaxy map preview in view). Wide screens (≥ 1400 px) show three columns: seats and start, the settings, the map preview with an "At a glance" summary (rule preset, players, planets, rounds, timer, modes) that stays in view while scrolling; medium screens put the map under the seats next to the settings; phones stack everything. The settings are section cards side by side with a jump bar on top: Presets (full width), Game (seed, players, map, rounds, timer, neutrals, fog), Combat, Economy & production, Command Deck (with Deck setup and a button to the card gallery), Modes (Hill, Limited Moves, Sectors), and on DEV servers Dev / advanced; each section folds. Apply / Discard stay at the bottom of the screen. The last card, **Advanced (experimental)**, starts folded: rule variants for trying out ([DDR-008](../decisions/domain/DDR-008-experimental-combat-and-deck-parameters.md); duel ratio and ties, Risk dice, die and ties, hand size steps, market offers), each with a tooltip and a "Reset to current rules" button; the "At a glance" summary adds "Experimental rules: on" when one differs from its default. Every field keeps its id, its NEW tag and its behaviour; other players see the same settings read-only.

### 3.9 Map Interface (playtest feedback)
Added after the 2026-12 playtest feedback; client only, nothing changes in the rules or the server.
- **Map area:** the map fills the whole space between the side panels, not a centred square (in card mode the board fits above the floating card bar, [3.8.1](#381-command-deck-and-game-modes)). At zoom 1 the board's shorter side fits the screen and the longer side shows more space around it, so a click anywhere on empty space clears the selection and closes popups. Panning may move the view centre past the board edge by 40 % of the visible size, enough to centre an edge planet, but the board never leaves the screen completely.
- **Planet popup** (Generate / Scan bubbles of a selected own planet): a ✓ closes it, as do a click on empty map, a second click on the planet and Esc. Near an edge of the visible map the bubbles move inwards together (or below the planet near the top) instead of being squeezed.
- **Planned moves** are compact: a thin arrow with the units in a small disc (↩ for a retreat). Tapping the disc expands that one arrow to its pill with − / + / × and a ✓ to fold it; a click on empty map or a planet folds it too. The **E** key (map control button) expands all arrows at once. The DEV history shows the compact arrows without controls.
- **Zoom:** popups, order badges, planned-move arrows with their numbers and buttons, siege rings and replay labels grow and shrink together with the map. Limits keep them readable: an 11-unit label stays between 7 and 17 px on screen, an action bubble between 30 (touch: 44) and 64 px, and arrow buttons keep a 44 px touch target on touch screens. Planet names and unit counts keep their own minimum size.
- **Player options** (⚙ in the status header): personal settings saved in this browser only (`localStorage`), never a lobby setting. **Map icon size** 50–200 % (default 70 %) scales the action popups, order badges, planned-move arrows with their numbers and buttons, and the replay labels. The sound settings of [3.10](#310-sound) live in the same dialog.

- **Ready button** (owner feedback 2026-12-16): in the top bar next to the round, the same place in every game mode. Grey "Ready" with an open padlock while planning; a click locks it (the shackle drops shut, the button turns green); another click unlocks it and the player keeps planning. An eliminated player gets the 👁 Watch switch there instead (if the room allows the spectator view). The sheet layout keeps its button in the dock.
- **Top bar** (owner feedback 2026-12-16): one row of pills with the same height, border and radius, each an icon plus its value (the meaning is in the tooltip): commander, round, Ready, timer, actions left as "used/total" (e.g. `1/5`, no dots), Credits, Hill points, replay, pause, DEV; on the right Cards, ⚙, ?, End match (host) and Quit. Narrower wide screens keep the one row from about 900 px up (owner feedback 2026-12-17): below 1360 px the logo loses its title and Pause, Cards, End match and Quit show only their icons (the tooltip names them); below 1100 px the round reads `R3`, the commander name and the DEV pill are shortened and the gaps shrink.
- **Side drawer** (owner feedback 2026-12-16, 2026-12-17): panels that slide in over the left edge of the map from bookmark tabs on the map's left edge, one at a time (opening one closes the other). **📜 Battle log** ([3.6](#36-battle-log)), also the **L** key: its tab shows a red count of new log entries while it is closed. **📋 Orders**, also the **O** key, on wide screens only: the planet orders ("Orders & Actions"), the mission queue and, in the DEV view, the game history ([3.7](#37-dev-view-and-game-history)); the DEV view opens it by itself, otherwise it starts closed. Planet clicks open only the quick menu on the map, never the drawer. The tabs move along with the open drawer (› becomes ‹). The drawer covers the map without resizing it and remembers in this browser which tab was open. Phones keep the orders in their bottom sheet / side panel, so their drawer has only the log.
- **Ready list** on the map (top right): every player in seat order with ✓ ready, … still planning, 🤖 bot, 💤 away or 💀 out, and "Ready N/M" over the humans still in the game. It uses the public seat list (no hidden data) and is hidden once the game is over.

### 3.10 Sound
Client only. Every sound is synthesized in the browser with the Web Audio API (oscillators, noise, filters, a generated reverb); there are no audio files. The sounds are a deliberately quiet, gentle set (sine and triangle voices, soft attacks, low peaks) with a soft 4500 Hz lowpass on the whole output, after the owner found the first set too loud and harsh. A make-up gain of 3.5 on the effects and interface volumes, before the compressor, brings the quiet set back to a normal listening level.
- **One sound per kind and round** (owner decision, so a busy round stays listenable): when a resolved round replays, the viewer hears at most one production sound (any own Generate, manual or auto), one scan, one fleet launch, one retreat, one space skirmish and one "siege continues", one battle sound for all own battles (attacker or defender) that grows with their number up to 5, then **one result** by priority *captured > defended > lost*, then the round bell. On game over the bell is replaced by the viewer's victory or defeat sting; an eliminated player hears the defeat sting.
- **Timing** follows the replay phases: actions while the ships fly, battles when they arrive, the result when the labels appear.
- **Variants:** every kind has two variants (A, B) from the sound sampler; one table in `src/client/sound/variants.ts` picks the variant per kind (the owner's picks: B for fleet launch, space skirmish, planet lost, siege continues and round resolved, A for the rest) and each variant has its own reverb amount (production, lasers and clicks are dry).
- **When:** live rounds and the ↺ replay button play sounds; page load and rejoin play none (there is no replay then); a DEV history round only sounds when played with "Play round". A quiet interface click sounds when an order is queued or removed and on end turn.
- **Background music** (T102): two generative pieces from the sampler, **A "Deep space drift"** (slow pad chords with sparse bell notes) and **B "Star chart"** (a soft arpeggio over a bass pad), synthesized live by a look-ahead scheduler (a timer every 120 ms schedules the steps up to 0.6 s ahead on the audio clock). The music has its own output with a make-up gain of 2.5 and its own reverb send (0.6), goes through the same compressor and lowpass, and fades out over about a second when stopped. It plays only inside a game or its lobby, starts after the first tap or key press, switches live when the option changes, stops on Off or Mute, and never runs twice at once.
- **Options** (⚙, this browser only): mute (also mutes the music), master, game sounds and interface volumes (defaults 80 / 65 / 80 %), **Music** Off / A / B (default Off) and music volume (default 15 %), applied live. Audio starts on the first tap or key press, as browsers require; without Web Audio the game is simply silent.

## 4. Map

- Fixed planet count per game (`planetCount`), generated from `seed`. The lobby sets **Planets per player** (2–20, shown with the resulting total, e.g. "= 18 planets"); the config stores the total, `planetCount` = planets per player × `playerCount`. Adding or removing a player keeps the planets per player (owner 2026-12-16).
- **Symmetry:** the map is generated for one player "sector" and replicated for each player by rotation, so every player gets the same planet layout, neutral garrisons, and route structure. `planetCount` must be divisible by `playerCount`.
- Each player starts on one home planet with `startingForces`. All other planets are neutral with `neutralForces`.
- The route graph must be **connected**, and every home planet must have an identical shortest-path profile to every other home.
- `distribution` controls how planets are placed within a sector (the universe is a circle, and the other sectors are rotations of sector 0):
  - `scatter`: evenly spaced, irregular positions. Seeded best-candidate sampling keeps every planet away from all others, including the rotated copies, so the whole disk is filled without overlaps or large holes.
  - `ring`: regular concentric rings, planets spread by circumference, alternate rings offset like a hex pattern.
- **Routes** link natural neighbours only: the **Gabriel graph** of all planets, so routes never cross and have similar lengths, with a connecting backbone so no planet is isolated and every planet can reach every other planet. `extraRoutes` is the share of the remaining short Gabriel edges that are added on top of the backbone. Edges are decided once and rotated to every sector, so the graph is symmetric.
- The generator must expose a **fairness check** (pure function returning pass or fail) so bad maps are detectable by tests and by the simulation runner.
- **Sub-sectors** ([DDR-006](../decisions/domain/DDR-006-sub-sectors.md)): each player's sector is split the same way into named groups of 3–5 planets (the Hill is the "Core"); public in every view and written faintly on the map. With the sector bonus on ([3.8.1](#381-command-deck-and-game-modes)) holding one gives a bonus.

## 5. Game Config (tunable knobs)

All knobs live in a single typed `GameConfig` object with a `DEFAULT_CONFIG`. Defaults are a starting guess to be tuned by playtest.

| Knob | Default | Meaning |
|---|---|---|
| `seed` | `1` | Seeds map generation. Cards, dice and bots of a started game use a fresh private seed drawn by the server at each start (clock in ns mixed with random bits; owner 2026-12-16), so every game shuffles anew; the engine stays deterministic for a given seed ([ADR-001](../decisions/architecture/ADR-001-deterministic-game-engine.md)) |
| `playerCount` | `2` | Players (2–4) |
| `planetCount` | `12` | Total planets, divisible by `playerCount`; the lobby edits it as planets per player (2–20) × `playerCount` |
| `distribution` | `scatter` | `scatter` or `ring` |
| `extraRoutes` | `0.3` | 0–1, share of additional routes beyond a connecting backbone |
| `routeDistance` | `1` | Transit rounds per route (uniform in v1) |
| `roundDurationSeconds` | `60` | Planning window length |
| `maxRounds` | `30` | Round limit for victory |
| `startingForces` | `10` | Forces on each home planet |
| `neutralForces` | `5` | Forces on each neutral planet |
| `passiveProduction` | `0` | Forces per owned planet per round (default 0 since owner decision 2026-12-18: units come from Generate and Produce cards) |
| `generateBonus` | `2` | Extra forces per `GENERATE` action |
| `actionsPerPlanet` | `1` | Action budget per owned planet |
| `scanRadius` | `1` | Route-hops revealed by `SCAN` |
| `scanDuration` | `2` | Number of rounds that scan / combat intel remains active before locking |
| `fogHidesOwnership` | `true` | Whether planets outside own control or active intel hide their true owner |
| `spectatorView` | `"full"` | NEW: whether eliminated players may switch on the spectator view ([3.7.1](#371-spectator-view)) |
| `neutralDistribution` | `uniform` | Strategy for neutral forces: `uniform`, `random`, or `distance` |
| `neutralForcesMin` | `3` | Minimum neutral forces for `random` / `distance` distributions (>= 0) |
| `neutralForcesMax` | `7` | Maximum neutral forces for `random` / `distance` distributions (>= min) |
| `neutralDistanceFocus` | `center` | For `distance` distribution: `center` (closer to center = stronger) or `home` (further from home = stronger) |
| `neutralJitter` | `1` | Max random variance added to distance-scaled garrisons (>= 0) |
| `combatModel` | `duel` | NEW. `duel` or `risk` ([3.8](#38-combat-and-economy-options-new-rules)). Classic: `risk` |
| `dieSides` | `6` | NEW. Die sides in the Duel model (2–100) |
| `exchangesPerRound` | `2` | NEW. Exchanges per battle per round, `0` = fight to the end. Classic: `0` |
| `retreatHitChance` | `0.25` | NEW. Chance per retreat shot to destroy a fleeing unit (0–1) |
| `retreatCostsAction` | `false` | NEW. Whether a retreat uses one action |
| `conquestProductionDelayRounds` | `1` | NEW. Rounds without production after the conquest round. Classic: `0` |
| `maxGeneratePerPlanet` | `1` | NEW. `GENERATE` per planet per round, `0` = unlimited. Classic: `0` |
| `autoGenerate` | `farthestFromHome` | NEW. `off`, `random` or `farthestFromHome`: unused actions become `GENERATE` at resolve time. Classic: `off` |
| `crossingFleets` | `skirmish` | NEW. `pass` or `skirmish`: enemy fleets crossing on one route fight in space first ([3.8](#38-combat-and-economy-options-new-rules)). Classic: `pass` |
| `siegeBlocksPlanet` | `false` | NEW (default `false` since owner decision 2026-12-18). A contested planet's owner gets no production, `GENERATE` or `SCAN` there ([3.8](#38-combat-and-economy-options-new-rules)) |
| `productionTiming` | `beforeBattles` | NEW. `afterBattles` or `beforeBattles`: production before arrivals, so new units defend ([3.8](#38-combat-and-economy-options-new-rules)). Classic: `afterBattles` |
| `cardMode` | `off` | NEW. `off` or `commandDeck` ([3.8.1](#381-command-deck-and-game-modes)) |
| `baseHandSize` | `5` | NEW. Smallest hand; it grows at the `handSizeSteps` planet counts (1–20) |
| `maxHandSize` | `9` | NEW. Largest hand from planets (≥ `baseHandSize`, ≤ 30) |
| `startingDeck` | 10 Supply, 6 Trade, 4 Strike | NEW. Card id → copies in every player's starting deck (0–20 each, at least 5 cards) |
| `marketDeck` | 3 / 2 / 1 of each card costing 2–3 / 4–5 / 6 | NEW. Card id → copies in every player's own market deck (0–20 each) |
| `victoryCondition` | `elimination` | NEW. `elimination` or `hill` (King of the Hill) |
| `hillStartForces` | `10` | NEW. Neutral defenders on the Hill (0–1000) |
| `hillPointsToWin` | `10` | NEW. Hill points to win (1–1000) |
| `actionBudgetMode` | `perPlanet` | NEW. `perPlanet` or `fixed` (Limited Moves) |
| `fixedActions` | `3` | NEW. Actions per round with `fixed` (1–50) |
| `sectorBonus` | `false` | NEW. Sector bonuses ([DDR-006](../decisions/domain/DDR-006-sub-sectors.md)) |
| `sectorBonusPool` | all five | NEW. Any of `credit`, `card` (both Command Deck only), `defence`, `production`, `scan` |
| `sectorBonusRotation` | `announce` | NEW. `announce`, `surprise` or `constant` |
| `sectorBonusEveryRounds` | `2` | NEW. Rounds between reshuffles (1–3), not used with `constant` |
| `duelMaxRatio` | `2` | NEW, experimental ([DDR-008](../decisions/domain/DDR-008-experimental-combat-and-deck-parameters.md)). Duel: most enemy units one unit faces (1–5) |
| `duelTieRule` | `coin` | NEW, experimental. Duel ties in planet battles: `coin`, `defender`, `attacker`, `both`, `none` |
| `riskAttackerDice` | `3` | NEW, experimental. Risk: most attacker dice per roll (1–4) |
| `riskDefenderDice` | `2` | NEW, experimental. Risk: most defender dice per roll (1–3) |
| `riskDieSides` | `6` | NEW, experimental. Risk: die sides (2–20) |
| `riskTieRule` | `defender` | NEW, experimental. Risk: `defender` or `attacker` wins equal dice |
| `handSizeSteps` | `7, 10, 14, 19, 25` | NEW, experimental. Planet counts where the hand grows by one card (increasing) |
| `marketOffers` | `3` | NEW, experimental. Personal market offers per round (1–6) |

## 6. Round Loop

1. **Planning window** opens. Each player gets their **fog-filtered view** and an action budget.
2. Players submit and revise orders until the timer ends or all players mark ready.
3. The window closes. `resolveTurn` runs the phases from [DDR-001](../decisions/domain/DDR-001-turn-structure-and-phases.md).
4. Event log and new views are published. Next round starts, or the game ends per [3.5](#35-victory).

Players who submit nothing simply do nothing that round (planets still produce).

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
- **Seat memory:** a tab keeps its login in `sessionStorage`, so testing with several tabs stays possible. In addition each browser remembers its seat per game in `localStorage` (key `space_game_my_seats`, newest 10 games). A tab without its own login that opens a game in which this browser held a human seat shows **Welcome back · Continue as <name> / Not me** instead of locking the player out. "Not me" forgets the seat. A token the server rejects (kicked, game recreated) logs the tab out and forgets the seat.

## 7. Technical Constraints

- **Pure, deterministic engine** per [ADR-001](../decisions/architecture/ADR-001-deterministic-game-engine.md). No `Math.random()`, no clock, no I/O inside `src/engine`, `src/map`, or `src/utils`.
- Engine and map generation are fully **locally testable** with Vitest and no mocks.
- **Round timer, sessions, and transport live outside the engine**, in a thin server layer (`src/server/`). Visibility filtering is a pure function so the server never leaks hidden state.
- **Play interface for v1: small web server + browser UI** with a real round timer.
- **The browser UI must be playable on phones** (portrait and landscape, touch only): the sidebar collapses so the map gets the screen, the map supports pinch-zoom, and tap targets are finger-sized. Tracked in [TASKS Phase 10](./TASKS-DONE.md#phase-10-mobile-play).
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
- **Multiplayer Lobby & Sessions:**
  - Games start in a `lobby` phase where players choose call-signs, slots are allocated (human or bot), and game parameters can be configured.
  - When started, the match transitions to `in_progress`.
  - Rejoining is supported via stored player tokens in local storage. Players who quit can relinquish their slot to a bot.
  - A game is deleted, whatever its status, once no seated human has made a request for 5 of its rounds (`roundDurationSeconds`), at most 15 minutes (`inactivityRounds` and `maxInactivityTimeoutMs` of `createHttpServer`). With the default 60 s rounds that is 5 minutes. Public lobby polling, resigned seats and bot play do not count. Humans keep a game alive just by having it open, since the client polls with its token.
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
- Dead ends (planets with a single route) still occur, more so at low `extraRoutes`. Whether that is good for the game is a playtest question.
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

## 9. Backlog (explicitly out of scope)

- **Mode: capture "special" planets** for N rounds (with rings of planets around the special planet).
- Energy as a second resource.
- Full fog of war and exploration (Milestone 2).
- Realtime play (rejected for v1: pace comes from the round timer).
- Accounts, persistence, matchmaking, and CPU difficulty levels.
