# Prototype Tasks

> ⚠️ Temporary document, owned by the `fast-track` skill. Spec: [SPEC.md](./SPEC.md).
>
> Rules: one task = one commit on `main` = 1–3 files + tests. Tasks run in order. Each depends on the ones above it unless noted. Layout follows [Building Blocks](../architecture/05-building-blocks.md).

Legend: `[x]` done, `[ ]` pending. **Next free task ID: T61** (bump it when you add a task; `npm run check:docs` rejects duplicate IDs).

Finished tasks (T1–T56) are archived in [TASKS-DONE.md](./TASKS-DONE.md). Move a task there in the commit that checks it off.

---

## Phase 10: Mobile play

Goal: the browser client is playable on a phone with touch only ([SPEC §7](./SPEC.md#7-technical-constraints)). Planned in a design discussion, findings from reading the client code:

- Layout: `main` is a flex row, the sidebar (`#sidebar` in `style.css`) has `min-width: 330px`, so on a phone it takes the whole width and the map shrinks to `MIN_MAP_VIEWPORT_PX`. The sidebar holds the Ready button, the order queue and the battle log, which are needed every round, so "just hide it" is not enough: a collapsed state needs a slim dock with the queue count and the Ready toggle.
- Map scale: the map is drawn in an 800-unit virtual space. At about 360px wide that is about 0.43x, so planets are about 20px wide, the Generate steppers (radius 10.5 units) about 9px, and text tiny. Bubbles, steppers and planet hit circles live inside `#camera-world-group` and scale with the map and zoom.
- Input: drag, tap and one-finger pan already use pointer events and `touch-action: none` on the map wrapper. Missing: pinch-zoom (zoom is wheel and +/- buttons only; `camera.ts` has `calculateZoom` with a focal point). Right-click and wheel on the Generate bubble have no touch equivalent, but the +/- steppers cover that once they are big enough.
- Other blockers: `body { height: 100vh; overflow: hidden }` (clipped by mobile browser bars, and the stacked lobby probably cannot scroll), the header pills overflow a narrow screen, and `FloatingHud` autofocuses its number input (opens the keyboard) and is a fixed 230-250px popup over the target planet.
- Verification limit: the devcontainer has no browser. Pure logic is unit tested. Layout needs a real phone: `npm run dev -- --host` (Vite on the LAN, API proxied to `npm start` on port 3000) or the CI-built Docker image.

Decisions: one breakpoint (800px wide, coarse pointer extends it to 960px, see T57). Portrait uses a **bottom sheet** for the sidebar. Landscape phones keep the side layout with a narrower sidebar (collapse toggle deferred to the T60 playtest). Keep desktop behaviour unchanged.

- [ ] **T57. Responsive shell: dynamic viewport, compact header, collapsible bottom-sheet sidebar**
  - Files: `src/client/style.css`, `src/client/App.tsx`, `src/client/components/StatusBar.tsx`, `src/client/components/PendingOrders.tsx` (if the dock needs it), `src/client/index.html` (viewport meta), plus a small pure helper and test, e.g. `src/client/layout.ts` and `src/client/layout.test.ts`
  - Build:
    - Replace `100vh` with `100dvh` (keep a `100vh` fallback). Add `viewport-fit=cover` and safe-area padding for notches. Make the lobby scrollable on small screens (the body's `overflow: hidden` currently risks clipping it).
    - Add pure helpers in `layout.ts` (see **Settled design** below) and drive a single `data-layout` attribute from them.
    - Compact header: smaller pills, drop the `COMMANDER:` / `TIME:` / `BUDGET:` labels, no horizontal overflow at 360px wide. Move "Quit" and "End & Return to Lobby" into a small menu or icon buttons.
    - In compact mode the sidebar becomes a bottom sheet: collapsed by default as a dock showing the order count, the budget, and the Ready / Cancel Ready button. A handle or tap on the dock expands the sheet (selected planet panel, mission queue, battle log, up to about 70% of the screen height, scrollable). The map container takes all remaining space. Add a small badge on the dock when new log events arrive while collapsed.
    - The map container must still compute its square size from its real box (`fitMapViewportSize`). Check it follows the dock and sheet size changes (ResizeObserver already observes the container).
    - Desktop (wide) layout is unchanged.
  - **Settled design** (decided while planning, do not re-open):
    - `layout.ts` exports `isCompactLayout(width, coarsePointer)` (`width <= 800`, or coarse pointer and `width <= 960`, so landscape phones count) and `layoutMode(width, height, coarsePointer)` returning `"wide" | "sheet" | "side"`. Compact and `width >= 1.5 * height` is `side` (landscape phone), other compact is `sheet`. The aspect ratio (not `width > height`) keeps an open on-screen keyboard in portrait from flipping the layout.
    - A `useLayoutMode()` hook (`src/client/useLayoutMode.ts`, `matchMedia('(pointer: coarse)')` plus resize and orientation listeners) sets `document.documentElement.dataset.layout`. All compact styling is written against `html[data-layout="sheet" | "side"]`, **not** `@media`, so the breakpoint lives in one place only (the hook must be called before the lobby early return in `App.tsx`).
    - `sheet`: `main` becomes a column. `#sidebar` is a slim in-flow dock (handle and summary button with order count, budget and a new-log badge, plus a short Ready / Undo button). The sheet body (planet panel, mission queue, battle log) is `position: absolute` above the dock inside `main`, `max-height: min(70dvh, 100% - dock)`, so it overlays the map and does not resize it. Hide the Ready button inside `PendingOrders` in this mode (the dock has it). Wide: the dock is hidden and the sheet body is `display: contents`, so desktop is unchanged.
    - `side` (landscape phone): sidebar stays on the right, narrower (about 240–300px), smaller panel padding. **A collapse toggle is deferred**, so T60 judges whether it is needed.
    - Header: `StatusBar` gets a `compact` prop (true for `sheet` and `side`). Compact shows only the logo, then the commander pill (the one flexible item, ellipsis), `R<n>`, timer, budget value (no pips, no labels), and a `⋮` menu holding Quit and End & Return to Lobby.
    - Log badge: pure `nextSeenEventCount` and `newEventBadge` in `layout.ts`. The baseline is the first state received (no badge for history on rejoin), it follows the total while the sidebar is visible (wide, side, or sheet open), and it re-baselines when the log shrinks (restart).
    - Lobby: make `.lobby-container` scroll inside `#root` (`overflow-y: auto`) and give inputs `user-select: text` (the body's `user-select: none` blocks typing on iOS).
  - Tests: unit tests for `isCompactLayout` (width and pointer cases), `layoutMode` (portrait, landscape, keyboard-open portrait stays `sheet`) and the badge helpers. `npm run check`, `npm test`, `npm run build`, `npm run check:docs`. Manual smoke at 360x640 and 640x360 in browser devtools.

- [ ] **T58. Touch map: pinch-zoom, two-finger pan, bottom-sheet send popup**
  - Files: `src/client/camera.ts`, `src/client/camera.test.ts`, `src/client/App.tsx`, `src/client/components/FloatingHud.tsx`, `src/client/style.css`
  - Build:
    - Pure helper in `camera.ts`, e.g. `pinchCamera(start, startPointers, currentPointers, ...)`, that returns the new camera from two pointer positions (zoom by the distance ratio around the midpoint, pan by the midpoint movement), clamped to `MIN_ZOOM` / `MAX_ZOOM`.
    - In `App.tsx`, track active pointers on the overlay (a `Map` by `pointerId`). With two pointers down, cancel any one-finger pan, planet drag or pending tap and run the pinch gesture. A pinch must not select planets or clear the selection on release. Keep one-finger pan and tap behaviour as is.
    - On compact layouts, start at a zoom and pan that make planets finger-sized (e.g. fit the map width so the outer ring is readable), and keep the reset button returning to that view. Keep the desktop default at zoom 1.
    - `FloatingHud`: do not autofocus or select the input on coarse pointers (no on-screen keyboard unless the user taps the input). In compact mode render it as a bottom sheet above the dock instead of a popup placed over the planet (full width, same presets and stepper, large Confirm and Cancel buttons).
  - Tests: unit tests for the pinch helper (zoom around midpoint, clamping, pure pan with equal distance, degenerate zero distance). `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.
  - Depends on: T57 (compact layout and dock).

- [ ] **T59. Finger-sized action bubbles, steppers and hit areas**
  - Files: `src/client/render.ts`, `src/client/render.test.ts`, `src/client/App.tsx`, `src/client/components/ActionBubble.tsx`, `src/client/style.css`
  - Build:
    - Draw the action bubbles with a counter-scale so their on-screen size stays constant at any map size and zoom, with the target at least about 44px for the Generate and Scan discs and about 36px for the +/- steppers (pure helper `bubbleScale(viewportSize, zoom, ...)`, clamped so desktop looks the same as today). The bubble anchor stays at its position in world space and stays inside the map bounds.
    - Enlarge the invisible planet hit circle the same way (minimum on-screen radius about 22px on coarse pointers) without changing what is drawn. Where two hit circles overlap, the closer planet wins.
    - Keep the stepper placement clear of the other bubble when scaled up (adjust `STEPPER_OFFSET` / spacing in `BUBBLE_GEOMETRY` if needed, and keep `calculateActionBubbles` clamping consistent with the scale).
    - Planet name and force text in Pixi (`PixiMap.tsx`) stay legible on small screens: minimum on-screen font size about 11px, without growing on desktop.
  - Tests: unit tests for the scale helper (desktop scale is 1, small viewport scales up, zoom compensates, clamped) and for bubble clamping with the scale applied. `npm run check`, `npm test`, `npm run build`, `npm run check:docs`.
  - Depends on: T57.

- [ ] **T60. Phone playtest and fixes**
  - Files: `docs/prototype/SPEC.md` (findings under §8), plus whatever fixes the playtest needs
  - Build: **needs a human.** Play at least one full game on a real phone in portrait and landscape (join the lobby, select planets, send forces, generate, scan, mark ready, read the log, rotate the device). Record findings in SPEC §8 and fix small issues. Larger ones become new tasks.
  - Tests: findings are written into the spec. `npm run check`, `npm test`, `npm run check:docs`.
  - Depends on: T57, T58, T59. Stop at the human step after the code is done.

## Parking Lot (not scheduled)

- Mode: capture special planets for N rounds (ring-based map generation).
- Variable route distance.
- Energy resource.
- Persist game state so a redeploy doesn't end running games ([SPEC §7.1](./SPEC.md#71-deployment)).
- Host-side auto-pull and restart of `:main` (e.g. Watchtower or a compose and timer setup). It lives outside this repo.
- SSE instead of polling if poll latency hurts playtests.
- Record the container delivery approach as an ADR when the prototype graduates.
- Promote proven prototype rules into DDRs, then delete `docs/prototype/` and the `fast-track` skill.
