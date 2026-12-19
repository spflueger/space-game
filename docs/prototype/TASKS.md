# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md) | Ideas: [IDEAS.md](./IDEAS.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T166** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T99) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase: Deep Space branch port and mobile UI

Owner decisions of 2026-12-19: port the open features of the `feat/deep-space` branch onto main's DDR-010 command deck, and rework the card UI for phones (one layout per screen size, one input type per device). Tasks name the branch commits they port.

- [ ] **T144. Only a siege from the round start voids a scan** (branch `4b7d186`)
  - Files: `src/engine/index.ts`, `src/engine/economy.test.ts`, DDR-003 §4
  - Tests: a scan from a planet contested only in this round's battles still happens
- [ ] **T145. New default rules: no sieges, sieges never block, no passive production** (branch `535bca7`, `cc6031b`)
  - Files: `src/config.ts`, DDR-003, SPEC §5
  - Tests: presets and defaults
- [ ] **T146. Blockade card** (DDR-011, branch `535bca7` without plain/★ versions)
  - Files: `src/engine/cards.ts`, `src/engine/keywords.ts`, `src/bot/greedy-bot.ts`
  - Tests: `blockade.test.ts`
- [ ] **T147. Knocked-out players get the spectator view**
  - Files: `src/server/http.ts`, `src/client/App.tsx`
  - Tests: an eliminated player sees what a surrendered one sees
- [ ] **T148. Select the clicked copy of a card held twice** (branch `76c27b1`)
  - Files: `src/client/cards.ts`, `src/client/components/CardPanel.tsx`, `src/client/App.tsx`
  - Tests: `cards.test.ts`
- [ ] **T149. One playing-card shape** (branch `599aceb`, `cc6031b`)
  - Files: `src/client/cardFit.ts`, `src/client/style.css`, `src/client/components/CardGallery.tsx`
  - Build: 63:88 cards in zoom, gallery and large hand cards; text that does not fit shrinks its font
  - Tests: `cardFit.test.ts`
- [ ] **T150. Planets per player in the lobby** (branch `a1af576`)
  - Files: `src/client/components/AdminPanel.tsx`, `src/client/settingsSummary.ts`
  - Tests: `AdminPanel.test.ts`
- [ ] **T151. Battle log in a left drawer over the map** (branch `04a6a54`)
  - Files: `src/client/sideDrawer.ts`, `src/client/components/SideDrawer.tsx`, `src/client/App.tsx`
  - Build: bookmark tabs (list), L key, unread badge, open state kept; phones keep the sheet
  - Tests: `sideDrawer.test.ts`
- [ ] **T152. Input type next to the layout mode**
  - Files: `src/client/inputMode.ts`, `src/client/useLayoutMode.ts`, `src/client/style.css`
  - Build: `html[data-input]` = `mouse` | `touch` from the hover capability, independent of `data-layout`; touch styles key on it (tablet = wide + touch)
  - Tests: `inputMode.test.ts`
- [ ] **T153. Card target prompt as a banner over the map** (branch `b16f7a2`)
  - Files: `src/client/components/TargetBanner.tsx`, `src/client/components/CardPanel.tsx`, `src/client/App.tsx`
  - Tests: banner text helper
- [ ] **T154. Card zoom by input type** (branch `2c7e793`)
  - Files: `src/client/cardZoom.ts`, `src/client/components/CardZoom.tsx`, `src/client/components/CardPanel.tsx`
  - Build: mouse: hovered card lifts in place; touch: long-press only (no "i"), one-time hint "Long-press a card for details"
  - Tests: `cardZoom.test.ts`
- [ ] **T155. Phone card flow**
  - Files: `src/client/phoneCardFlow.ts`, `src/client/App.tsx`, `src/client/style.css`
  - Build: a card that needs a target closes the sheet and shows the banner; all targets picked, Cancel or a tap on empty space reopens it (if it was open); no-target cards play at once; a drag start closes the sheet; a tap on an invalid planet shakes it; 44 px targets
  - Tests: `phoneCardFlow.test.ts`
- [ ] **T156. Floating card bar on desktop** (branch `3bc4ce6`, `6f62809`, `4dd27ce`)
  - Files: `src/client/components/CardPanel.tsx`, `src/client/layout.ts`, `src/client/style.css`
  - Build: piles and hand in a centred bar over the map's bottom, at the width of a full hand; map controls move up
  - Tests: `layout.test.ts`
- [ ] **T157. One market, two presentations** (branch `9ca12f0`)
  - Files: `src/client/components/MarketView.tsx`, `src/client/components/CardPanel.tsx`, `src/client/App.tsx`
  - Build: desktop: Market pile in the bar opens a right drawer with full cards; phone: swipe shelf in a Market tab of the sheet
  - Tests: market view helpers
- [ ] **T158. Orders in a second left drawer tab** (branch `63308a4`)
  - Files: `src/client/sideDrawer.ts`, `src/client/App.tsx`
  - Tests: `sideDrawer.test.ts`
- [ ] **T159. Top bar fits tablets** (branch `68cf8c2`)
  - Files: `src/client/components/StatusBar.tsx`, `src/client/style.css`
  - Tests: existing suite green
- [ ] **T160. Deep Space engine** (DDR-012, branch `81fb6e7`, `77d2524`, `262e16c`, `c9fc09c`, `7c56f96`, `116e133`, `9a5c86c`, `fe81bd2`)
  - Files: `src/engine/deepSpace.ts`, `src/engine/index.ts`, `src/config.ts`
  - Build: hidden planets, Survey, free flight to points, supplies and attrition, hit radius and fleet vision in distance units, flight round limit, fleet encounters
  - Tests: `deepSpace.test.ts`, `encounters.test.ts`, `hitRadius.test.ts`, `replayOrigins.test.ts`
- [ ] **T161. Deep Space cards on fleets** (branch `4138092`)
  - Files: `src/engine/deepSpace.ts`, `src/engine/keywords.ts`
  - Build: assault plays ride on a fleet, fitted to DDR-010 action costs
  - Tests: `deepSpace.test.ts`
- [ ] **T162. Deep Space server, view and bots** (branch `c497fd8`, `bfb8799`)
  - Files: `src/engine/view.ts`, `src/server/http.ts`, `src/bot/greedy-bot.ts`
  - Tests: dev view and bot flights
- [ ] **T163. Deep Space on the map** (branch `80ae489`, `880b16f`, `1a31dd1`, `0945e6a`)
  - Files: `src/client/render.ts`, `src/client/components/PixiMap.tsx`, `src/client/App.tsx`
  - Build: known planets only, survey, ship fleets, drag flights to points, spotted enemy fleets, survey waves in the replay
  - Tests: client helpers
- [ ] **T164. Deep Space ranges and lobby** (branch `aeb9904`, `906aa8b`, `26271e5`, `7437d89`, `d8d2b42`)
  - Files: `src/client/components/AdminPanel.tsx`, `src/client/components/PixiMap.tsx`, `src/client/devHistory.ts`
  - Build: Deep Space lobby section and preset, range hints, ruler toggle (off), cards dropped on fleets, unfogged dev history
  - Tests: client helpers
- [ ] **T165. Deep Space docs**
  - Files: DDR-012, SPEC, how to play
  - Tests: `npm run check:docs`

## Phase: Command Deck rebuild ([DDR-010](../decisions/domain/DDR-010-command-deck-rebuild.md))

Owner decisions of 2026-12-18. Each task keeps the tree green; old cards stay playable until T134 swaps the card table.

- [ ] **T137. Balance pass by simulation** ([DDR-010 §8](../decisions/domain/DDR-010-command-deck-rebuild.md#8-cards))
  - Files: `scripts/simulate.ts`, `src/engine/cards.ts`, `docs/prototype/SPEC.md` §8
  - Build: bot games in both market modes; record seat win rate, game length, plays and buys per round; tune prices; findings in SPEC §8
  - Tests: existing suite green

---

## Parking Lot (not scheduled)

- Prototype elevation ideas: see [IDEAS.md](./IDEAS.md).
- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- SSE instead of polling if poll latency hurts playtests.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
