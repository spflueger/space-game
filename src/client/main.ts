import {
  toRenderModel,
  calculateForcePresets,
  calculateActionBubbles,
  getReachablePlanetIds,
  getPlanetDisplayName,
  formatOrderDisplay,
} from "./render.js";
import {
  createOrderDraftState,
  addSendForcesOrder,
  addGenerateOrder,
  addScanOrder,
  removeDraftOrder,
  getPlanetActiveBubbleAction,
  getPlanetGenerateCount,
  toggleOrSwitchBubbleAction,
  incrementGenerateAction,
  decrementBubbleAction,
  type OrderDraftState,
} from "./orders.js";
import { buildEventLog, renderEventLogHtml, type LogRound } from "./log.js";
import type { PlayerView } from "../engine/view.js";
import type { TurnEvent, SendForcesOrder } from "../types.js";

let currentGameId = "game-1";
let playerToken = localStorage.getItem("space_game_token") || "token-player-1";
let playerId = "player-1";
let currentView: PlayerView | null = null;
let orderDraft: OrderDraftState | null = null;
let selectedPlanetId: string | null = null;
let revealAllForces = false;
let currentConfig: Record<string, any> | null = null;
let currentSeatReady = false;
let isGameOver = false;

// Battle log state: sections the user opened or closed survive the 2s polling re-render
const logOpenState = new Map<string, boolean>();
let currentLogRounds: LogRound[] = [];
let lastLogHtml: string | null = null;

// Movement interaction state
let activeHudOriginId: string | null = null;
let activeHudTargetId: string | null = null;
let dragOriginId: string | null = null;
let dragMoved = false;
let dragStartPos = { x: 0, y: 0 };
let justFinishedDrag = false;

async function fetchState(): Promise<void> {
  try {
    const url = `/api/games/${currentGameId}/state${revealAllForces ? "?revealAll=true" : ""}`;
    const res = await fetch(url, {
      headers: { "x-player-token": playerToken },
    });
    if (!res.ok) {
      if (res.status === 404 || res.status === 401 || res.status === 403) {
        const createRes = await fetch("/api/games", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ humanPlayerCount: 1 }),
        });
        const created = await createRes.json();
        currentGameId = created.gameId;
        playerToken = created.token;
        localStorage.setItem("space_game_token", playerToken);
        resetEventLog();
        return;
      }
      return;
    }

    const data = await res.json();
    const isNewRound = !currentView || currentView.round !== data.view.round;

    currentView = data.view;
    playerId = data.seat.id;

    if (isNewRound || !orderDraft) {
      orderDraft = createOrderDraftState(currentView!);
    }

    updateUI(data);
    renderMap(data.view);
    renderOrdersList();
  } catch (err) {
    console.error("Failed to fetch state:", err);
  }
}

function updateUI(data: {
  seat: { id: string; name: string; ready: boolean };
  roundInfo: { round: number; isGameOver: boolean; winnerId: string | null; timeRemainingMs: number };
  view: PlayerView;
  eventLog: TurnEvent[];
}): void {
  const seatInfo = document.getElementById("seat-info");
  if (seatInfo) seatInfo.textContent = `${data.seat.name} (${data.seat.id})`;

  const roundInfo = document.getElementById("round-info");
  if (roundInfo) {
    roundInfo.textContent = data.roundInfo.isGameOver
      ? `Game Over: ${data.roundInfo.winnerId ? `Winner ${data.roundInfo.winnerId}` : "Draw"}`
      : `Round ${data.roundInfo.round}`;
  }

  const timerInfo = document.getElementById("timer-info");
  if (timerInfo) {
    const seconds = Math.ceil(data.roundInfo.timeRemainingMs / 1000);
    timerInfo.textContent = `Time: ${seconds}s`;
  }

  const budgetInfo = document.getElementById("budget-info");
  if (budgetInfo && orderDraft) {
    budgetInfo.textContent = `Actions: ${orderDraft.remainingBudget}/${orderDraft.totalBudget}`;
  }

  currentSeatReady = data.seat.ready;
  isGameOver = data.roundInfo.isGameOver;
  updateReadyButton();

  updateEventLog(data.eventLog ?? [], data.view);
}

function updateReadyButton(): void {
  const btnReady = document.getElementById("btn-submit-ready") as HTMLButtonElement | null;
  if (!btnReady) return;

  if (isGameOver) {
    btnReady.disabled = true;
    btnReady.textContent = "Game Over";
    btnReady.classList.remove("btn-ready-active");
    return;
  }

  btnReady.disabled = false;
  if (currentSeatReady) {
    btnReady.textContent = "Ready ✓ (Click to Undo)";
    btnReady.classList.add("btn-ready-active");
  } else {
    btnReady.textContent = "Ready (End Turn Early)";
    btnReady.classList.remove("btn-ready-active");
  }
}

async function syncDraftOrdersToServer(): Promise<void> {
  if (!orderDraft || !currentGameId || !playerToken) return;
  try {
    const res = await fetch(`/api/games/${currentGameId}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-token": playerToken,
      },
      body: JSON.stringify({ orders: orderDraft.orders }),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.ready === "boolean") {
        currentSeatReady = data.ready;
        updateReadyButton();
      }
    }
  } catch (err) {
    console.error("Failed to auto-sync orders:", err);
  }
}

function onOrdersChanged(): void {
  if (!orderDraft) return;
  renderOrdersList();
  const budgetInfo = document.getElementById("budget-info");
  if (budgetInfo) {
    budgetInfo.textContent = `Actions: ${orderDraft.remainingBudget}/${orderDraft.totalBudget}`;
  }
  if (currentSeatReady) {
    currentSeatReady = false;
    updateReadyButton();
  }
  syncDraftOrdersToServer();
}

/**
 * Battle log (SPEC §3.6). The server already filters by player: own actions only, or everything
 * in dev mode (fog toggle). Dev mode additionally groups each round by acting player.
 */
function updateEventLog(events: TurnEvent[], view: PlayerView): void {
  const container = document.getElementById("event-log");
  if (!container) return;

  const modeHint = document.getElementById("event-log-mode");
  if (modeHint) {
    modeHint.textContent = revealAllForces ? "all players (dev)" : "your actions";
  }

  currentLogRounds = buildEventLog(events, { players: view.players, dev: revealAllForces });
  const html = renderEventLogHtml(currentLogRounds, logOpenState);
  // Skip identical updates so polling does not flicker or reset the user's scroll position
  if (html !== lastLogHtml) {
    container.innerHTML = html;
    lastLogHtml = html;
  }
}

function resetEventLog(): void {
  logOpenState.clear();
  currentLogRounds = [];
  lastLogHtml = null;
}

// Remember manual expand/collapse. Clicking a <summary> flips its <details> after this handler runs.
document.getElementById("event-log")?.addEventListener("click", (evt) => {
  const summary = (evt.target as HTMLElement | null)?.closest("summary");
  const details = summary?.parentElement;
  const key = details?.getAttribute("data-log-key");
  if (!details || !key) return;

  logOpenState.set(key, !(details as HTMLDetailsElement).open);
  // The DOM already shows this state, so only refresh the cached html
  lastLogHtml = renderEventLogHtml(currentLogRounds, logOpenState);
});

function getSvgCoordinates(evt: PointerEvent | MouseEvent): { x: number; y: number } {
  const svg = document.getElementById("game-map") as unknown as SVGSVGElement | null;
  if (!svg) return { x: evt.clientX, y: evt.clientY };
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  const ctm = svg.getScreenCTM();
  if (ctm) {
    const transformed = pt.matrixTransform(ctm.inverse());
    return { x: transformed.x, y: transformed.y };
  }
  return { x: evt.clientX, y: evt.clientY };
}

function getAvailableForces(planetId: string): number {
  if (!currentView || !orderDraft) return 0;
  const planet = currentView.planets[planetId];
  if (!planet || planet.ownerId !== playerId) return 0;
  const allocated = orderDraft.allocatedForcesByPlanet[planetId] || 0;
  return Math.max(0, (planet.forces ?? 0) - allocated);
}

function clearSelection(): void {
  selectedPlanetId = null;
  hideFloatingHud();
  const actionsContainer = document.getElementById("planet-actions");
  const actionHelp = document.getElementById("action-help");
  if (actionsContainer) actionsContainer.style.display = "none";
  if (actionHelp) actionHelp.style.display = "block";
  if (currentView) {
    renderMap(currentView);
  }
}

function applySendForces(originId: string, targetId: string, amount: number): boolean {
  if (!orderDraft || !currentView) return false;
  const res = addSendForcesOrder(orderDraft, currentView, originId, targetId, amount);
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    clearSelection();
    return true;
  } else {
    alert(res.error);
    return false;
  }
}

function openFloatingHud(originId: string, targetId: string, available: number): void {
  if (!currentView) return;
  activeHudOriginId = originId;
  activeHudTargetId = targetId;

  const hud = document.getElementById("floating-hud");
  const targetPlanet = currentView.planets[targetId];
  const mapContainer = document.getElementById("map-container");
  const targetNode = document.querySelector(`[data-planet-id="${targetId}"]`);
  if (!hud || !targetPlanet || !mapContainer || !targetNode) return;

  const titleEl = document.getElementById("hud-target-name");
  const availEl = document.getElementById("hud-avail-forces");
  const inputEl = document.getElementById("hud-amount-input") as HTMLInputElement | null;

  if (titleEl) titleEl.textContent = `→ ${targetPlanet.name}`;
  if (availEl) availEl.textContent = `Avail: ${available}`;

  const defaultAmount = Math.max(1, Math.floor(available * 0.5));
  if (inputEl) {
    inputEl.max = String(available);
    inputEl.value = String(defaultAmount);
  }

  // Position over the target node inside map-container
  const mapRect = mapContainer.getBoundingClientRect();
  const nodeRect = targetNode.getBoundingClientRect();
  const left = nodeRect.left + nodeRect.width / 2 - mapRect.left;
  const top = nodeRect.top - mapRect.top;

  hud.style.left = `${left}px`;
  hud.style.top = `${top}px`;
  hud.style.display = "flex";

  if (inputEl) {
    inputEl.focus();
    inputEl.select();
  }
}

function hideFloatingHud(): void {
  const hud = document.getElementById("floating-hud");
  if (hud) hud.style.display = "none";
  activeHudOriginId = null;
  activeHudTargetId = null;
}

function dispatchMove(originId: string, targetId: string, evt?: MouseEvent | PointerEvent): void {
  if (!currentView || !orderDraft) return;

  const available = getAvailableForces(originId);
  if (available <= 0) {
    alert("No forces available to move from this planet.");
    return;
  }
  if (orderDraft.remainingBudget <= 0) {
    alert("Action budget reached for this round.");
    return;
  }

  // Modifier checks: Shift = 100%, Ctrl/Alt/Meta = 50%
  if (evt?.shiftKey) {
    applySendForces(originId, targetId, available);
    return;
  }
  if (evt?.ctrlKey || evt?.altKey || evt?.metaKey) {
    applySendForces(originId, targetId, Math.max(1, Math.floor(available * 0.5)));
    return;
  }

  // Otherwise, open floating HUD
  openFloatingHud(originId, targetId, available);
}

function renderMap(view: PlayerView): void {
  const svg = document.getElementById("game-map");
  if (!svg) return;

  const model = toRenderModel(view, 800, 800);
  const reachableIds =
    selectedPlanetId && view.planets[selectedPlanetId]?.ownerId === playerId
      ? new Set(getReachablePlanetIds(view, selectedPlanetId))
      : new Set<string>();

  let html = "";

  // Preserved drag line for interactive movement
  html += `<line id="drag-line" stroke="#58a6ff" stroke-width="2.5" stroke-dasharray="6,4" x1="0" y1="0" x2="0" y2="0" style="display:none; pointer-events: none;"></line>`;

  // Render routes
  for (const r of model.routes) {
    html += `<line x1="${r.x1}" y1="${r.y1}" x2="${r.x2}" y2="${r.y2}" stroke="#30363d" stroke-width="2" />`;
  }

  // Render planets
  for (const p of model.planets) {
    const isSelected = p.id === selectedPlanetId;
    const isReachable = reachableIds.has(p.id);
    const strokeColor = isSelected ? "#f1e05a" : isReachable ? "#58a6ff" : p.isOwned ? "#ffffff" : "#30363d";
    const strokeWidth = isSelected || isReachable ? "3" : p.isOwned ? "2" : "1";
    const reachableClass = isReachable ? "planet-reachable" : "";

    html += `
      <g class="planet-node ${reachableClass}" data-planet-id="${p.id}"
         onpointerdown="window.handlePlanetPointerDown(event, '${p.id}')"
         onclick="window.handlePlanetClick(event, '${p.id}')">
        <title>${p.name} (${p.id}) - ${p.forcesDisplay} forces</title>
        <circle cx="${p.x}" cy="${p.y}" r="${p.radius}" fill="${p.color}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
        <text x="${p.x}" y="${p.y + 5}" font-size="13" font-weight="bold" fill="#ffffff" text-anchor="middle" pointer-events="none">${p.forcesDisplay}</text>
        <text x="${p.x}" y="${p.y + p.radius + 14}" font-size="11" fill="#8b949e" text-anchor="middle" pointer-events="none">${p.name}</text>
      </g>
    `;
  }

  // Render on-planet quick action bubbles if an owned planet is selected and budget remains
  if (selectedPlanetId && view.planets[selectedPlanetId]?.ownerId === playerId && orderDraft) {
    const selectedRenderPlanet = model.planets.find((p) => p.id === selectedPlanetId);
    if (selectedRenderPlanet) {
      const bonus = currentConfig?.generateBonus ?? 2;
      const activeAction = getPlanetActiveBubbleAction(orderDraft, selectedPlanetId);
      const generateCount = getPlanetGenerateCount(orderDraft, selectedPlanetId);
      const bubbles = calculateActionBubbles(
        selectedRenderPlanet.x,
        selectedRenderPlanet.y,
        selectedRenderPlanet.radius,
        bonus,
        model.width,
        model.height,
        activeAction,
        generateCount
      );

      for (const b of bubbles) {
        const isGen = b.type === "GENERATE";
        const bubbleClass = isGen ? "action-bubble-gen" : "action-bubble-scan";
        const activeClass = b.isActive ? "action-bubble-active" : "";
        const handler = isGen
          ? `window.handleQuickGenerate(event, '${selectedPlanetId}')`
          : `window.handleQuickScan(event, '${selectedPlanetId}')`;
        const contextHandler = isGen
          ? `window.handleQuickBubbleContextMenu(event, '${selectedPlanetId}')`
          : `window.handleQuickBubbleContextMenu(event, '${selectedPlanetId}')`;

        // Badge: if stacked > 1, show "×N" multiplier badge; if active == 1 or scan, show "✓"
        let badgeHtml = "";
        if (b.isActive) {
          if (b.stackCount > 1) {
            badgeHtml = `
              <circle cx="12" cy="-12" r="7.5" fill="#f1e05a" stroke="#0d1117" stroke-width="1.5" pointer-events="none" />
              <text x="12" y="-9" font-size="7.5" font-weight="900" fill="#0d1117" text-anchor="middle" pointer-events="none">×${b.stackCount}</text>
            `;
          } else {
            badgeHtml = `
              <circle cx="11" cy="-11" r="5" fill="#f1e05a" stroke="#0d1117" stroke-width="1.5" pointer-events="none" />
              <text x="11" y="-8" font-size="7.5" font-weight="bold" fill="#0d1117" text-anchor="middle" pointer-events="none">✓</text>
            `;
          }
        }

        // Stepper buttons for Generate bubble (mini - and + bubbles)
        let steppersHtml = "";
        for (const s of b.steppers) {
          const isDec = s.type === "decrement";
          const stepperClass = isDec ? "mini-stepper-dec" : "mini-stepper-inc";
          const stepHandler = isDec
            ? `window.handleQuickBubbleDecrement(event, '${selectedPlanetId}')`
            : `window.handleQuickBubbleIncrement(event, '${selectedPlanetId}')`;

          steppersHtml += `
            <g class="mini-stepper ${stepperClass}"
               onclick="${stepHandler}"
               onpointerdown="event.stopPropagation()"
               transform="translate(${s.x}, ${s.y})">
              <title>${s.tooltip}</title>
              <!-- Transparent hit circle -->
              <circle cx="0" cy="0" r="14" fill="transparent" stroke="none" />
              <!-- Stepper background bubble -->
              <circle class="mini-stepper-bg" cx="0" cy="0" r="9" pointer-events="none" />
              <!-- Stepper label (+ or -) -->
              <text x="0" y="3.5" font-size="11" font-weight="900" text-anchor="middle" pointer-events="none">${s.label}</text>
            </g>
          `;
        }

        // Action bubble button rendered with stable hit area, icon, active indicator, steppers, and distinct text label
        html += `
          <g class="action-bubble ${bubbleClass} ${activeClass}"
             onclick="${handler}"
             oncontextmenu="${contextHandler}"
             onwheel="window.handleQuickBubbleWheel(event, '${selectedPlanetId}')"
             onpointerdown="event.stopPropagation()"
             transform="translate(${b.x}, ${b.y})"
             data-action-bubble="${b.type}">
            <title>${b.tooltip}</title>
            <!-- Invisible hit target for smooth hover tracking -->
            <circle cx="0" cy="0" r="22" fill="transparent" stroke="none" />
            <!-- Visible background bubble circle -->
            <circle class="bubble-bg" cx="0" cy="0" r="18" pointer-events="none" />
            <!-- Active checkmark or stack count badge -->
            ${badgeHtml}
            <!-- Icon/emoji -->
            <text x="0" y="-3" font-size="11" text-anchor="middle" pointer-events="none">${b.icon}</text>
            <!-- Clear text label ("+N" or "Scan") -->
            <text class="bubble-label" x="0" y="9" font-size="9" font-weight="bold" fill="#ffffff" text-anchor="middle" pointer-events="none">${b.label}</text>
            <!-- Mini steppers (- / + bubbles) -->
            ${steppersHtml}
          </g>
        `;
      }
    }
  }

  svg.innerHTML = html;
}

function handlePlanetPointerDown(evt: PointerEvent, planetId: string): void {
  if (!currentView || !orderDraft) return;
  const planet = currentView.planets[planetId];
  if (!planet || planet.ownerId !== playerId) return;

  if (getAvailableForces(planetId) > 0 && orderDraft.remainingBudget > 0) {
    dragOriginId = planetId;
    dragMoved = false;
    dragStartPos = { x: evt.clientX, y: evt.clientY };
  }
}

function handlePlanetClick(evt: MouseEvent, planetId: string): void {
  if (justFinishedDrag) {
    return;
  }

  // If user clicks the already selected planet -> toggle/deselect it!
  if (selectedPlanetId === planetId) {
    clearSelection();
    return;
  }

  // If we already have an owned origin selected, and clicked a reachable neighbor -> Move!
  if (
    currentView &&
    selectedPlanetId &&
    currentView.planets[selectedPlanetId]?.ownerId === playerId &&
    planetId !== selectedPlanetId
  ) {
    const reachable = getReachablePlanetIds(currentView, selectedPlanetId);
    if (reachable.includes(planetId)) {
      dispatchMove(selectedPlanetId, planetId, evt);
      return;
    }
  }

  hideFloatingHud();
  selectPlanet(planetId);
}

// Global SVG drag listeners
const gameMapSvg = document.getElementById("game-map");
if (gameMapSvg) {
  gameMapSvg.addEventListener("pointermove", (evt: PointerEvent) => {
    if (!dragOriginId || !currentView) return;

    const dist = Math.hypot(evt.clientX - dragStartPos.x, evt.clientY - dragStartPos.y);
    if (dist > 6) {
      dragMoved = true;
      if (selectedPlanetId !== dragOriginId) {
        selectedPlanetId = dragOriginId;
        renderMap(currentView);
      }

      // Draw trajectory line from origin planet
      const model = toRenderModel(currentView, 800, 800);
      const originPlanet = model.planets.find((p) => p.id === dragOriginId);
      const dragLine = document.getElementById("drag-line") as SVGLineElement | null;
      if (originPlanet && dragLine) {
        const svgPt = getSvgCoordinates(evt);
        dragLine.setAttribute("x1", String(originPlanet.x));
        dragLine.setAttribute("y1", String(originPlanet.y));
        dragLine.setAttribute("x2", String(svgPt.x));
        dragLine.setAttribute("y2", String(svgPt.y));
        dragLine.style.display = "block";
      }
    }
  });

  gameMapSvg.addEventListener("pointerup", (evt: PointerEvent) => {
    const dragLine = document.getElementById("drag-line");
    if (dragLine) dragLine.style.display = "none";

    if (dragOriginId && dragMoved && currentView) {
      justFinishedDrag = true;
      setTimeout(() => {
        justFinishedDrag = false;
      }, 80);

      // Identify element underneath pointer
      const targetEl = (document.elementFromPoint(evt.clientX, evt.clientY) as HTMLElement | null)?.closest(
        "[data-planet-id]"
      );
      const dropTargetId = targetEl?.getAttribute("data-planet-id");

      if (dropTargetId && dropTargetId !== dragOriginId) {
        const reachable = getReachablePlanetIds(currentView, dragOriginId);
        if (reachable.includes(dropTargetId)) {
          dispatchMove(dragOriginId, dropTargetId, evt);
        } else {
          // Dropped on invalid/unreachable planet -> cancel selection
          clearSelection();
        }
      } else {
        // Dropped on empty space or same planet -> cancel selection
        clearSelection();
      }
    }

    dragOriginId = null;
    dragMoved = false;
  });

  // Clicking empty map background deselects
  gameMapSvg.addEventListener("click", (evt: MouseEvent) => {
    const target = evt.target as HTMLElement | SVGElement | null;
    if (target?.tagName === "svg" || target?.tagName === "line") {
      clearSelection();
    }
  });
}

function selectPlanet(planetId: string): void {
  if (!currentView) return;
  selectedPlanetId = planetId;
  const planet = currentView.planets[planetId];
  const actionsContainer = document.getElementById("planet-actions");
  const actionHelp = document.getElementById("action-help");
  const selectedName = document.getElementById("selected-planet-name");
  const targetSelect = document.getElementById("target-planet-select") as HTMLSelectElement | null;

  renderMap(currentView);

  if (!planet || planet.ownerId !== playerId) {
    if (actionsContainer) actionsContainer.style.display = "none";
    if (actionHelp) actionHelp.style.display = "block";
    return;
  }

  if (actionsContainer) actionsContainer.style.display = "block";
  if (actionHelp) actionHelp.style.display = "none";
  const available = getAvailableForces(planetId);
  if (selectedName) selectedName.textContent = `${planet.name} (${available}/${planet.forces ?? 0} forces available)`;

  // Populate target planet select with connected planets
  if (targetSelect) {
    targetSelect.innerHTML = "";
    const connected = currentView.routes
      .filter((r) => r.from === planetId)
      .map((r) => currentView!.planets[r.to])
      .filter((p): p is NonNullable<typeof p> => Boolean(p));

    for (const target of connected) {
      const opt = document.createElement("option");
      opt.value = target.id;
      opt.textContent = `${target.name} (${target.ownerId ?? "neutral"})`;
      targetSelect.appendChild(opt);
    }
  }
}

// Attach to window for onclick handlers in SVG
(window as any).selectPlanet = selectPlanet;
(window as any).handlePlanetPointerDown = handlePlanetPointerDown;
(window as any).handlePlanetClick = handlePlanetClick;

function handleQuickGenerate(evt: MouseEvent, planetId: string): void {
  evt.stopPropagation();
  if (!orderDraft || !currentView) return;
  const res = toggleOrSwitchBubbleAction(orderDraft, currentView, planetId, "GENERATE");
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    renderMap(currentView);
  } else {
    alert(res.error);
  }
}

function handleQuickScan(evt: MouseEvent, planetId: string): void {
  evt.stopPropagation();
  if (!orderDraft || !currentView) return;
  const res = toggleOrSwitchBubbleAction(orderDraft, currentView, planetId, "SCAN");
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    renderMap(currentView);
  } else {
    alert(res.error);
  }
}

function handleQuickBubbleContextMenu(evt: MouseEvent, planetId: string): void {
  evt.preventDefault();
  evt.stopPropagation();
  if (!orderDraft || !currentView) return;
  const res = decrementBubbleAction(orderDraft, planetId);
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    renderMap(currentView);
  }
}

function handleQuickBubbleIncrement(evt: MouseEvent, planetId: string): void {
  evt.stopPropagation();
  if (!orderDraft || !currentView) return;
  const res = incrementGenerateAction(orderDraft, currentView, planetId);
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    renderMap(currentView);
  } else {
    alert(res.error);
  }
}

function handleQuickBubbleDecrement(evt: MouseEvent, planetId: string): void {
  evt.stopPropagation();
  if (!orderDraft || !currentView) return;
  const res = decrementBubbleAction(orderDraft, planetId);
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    renderMap(currentView);
  }
}

function handleQuickBubbleWheel(evt: WheelEvent, planetId: string): void {
  evt.preventDefault();
  evt.stopPropagation();
  if (!orderDraft || !currentView) return;

  // deltaY < 0 is scroll up (increment), deltaY > 0 is scroll down (decrement)
  if (evt.deltaY < 0) {
    const res = incrementGenerateAction(orderDraft, currentView, planetId);
    if (res.success) {
      orderDraft = res.nextState;
      onOrdersChanged();
      renderMap(currentView);
    }
  } else if (evt.deltaY > 0) {
    const res = decrementBubbleAction(orderDraft, planetId);
    if (res.success) {
      orderDraft = res.nextState;
      onOrdersChanged();
      renderMap(currentView);
    }
  }
}

(window as any).handleQuickGenerate = handleQuickGenerate;
(window as any).handleQuickScan = handleQuickScan;
(window as any).handleQuickBubbleContextMenu = handleQuickBubbleContextMenu;
(window as any).handleQuickBubbleIncrement = handleQuickBubbleIncrement;
(window as any).handleQuickBubbleDecrement = handleQuickBubbleDecrement;
(window as any).handleQuickBubbleWheel = handleQuickBubbleWheel;

function renderOrdersList(): void {
  const list = document.getElementById("pending-orders-list");
  const count = document.getElementById("pending-count");
  if (!list || !count || !orderDraft) return;

  count.textContent = String(orderDraft.orders.length);
  list.innerHTML = "";

  orderDraft.orders.forEach((order, idx) => {
    const li = document.createElement("li");
    li.style.display = "flex";
    li.style.justifyContent = "space-between";
    li.style.alignItems = "center";
    li.style.marginBottom = "4px";

    const displayText = formatOrderDisplay(currentView, order);

    li.innerHTML = `<span>${displayText}</span> <button class="btn btn-secondary" style="padding: 2px 6px; font-size: 11px;" onclick="window.removeOrder(${idx})">×</button>`;
    list.appendChild(li);
  });
}

function removeOrder(idx: number): void {
  if (!orderDraft) return;
  orderDraft = removeDraftOrder(orderDraft, idx);
  onOrdersChanged();
  if (currentView) {
    renderMap(currentView);
    if (selectedPlanetId) selectPlanet(selectedPlanetId);
  }
}
(window as any).removeOrder = removeOrder;

// Setup floating HUD buttons
document.getElementById("preset-25")?.addEventListener("click", () => {
  if (!activeHudOriginId || !activeHudTargetId) return;
  const avail = getAvailableForces(activeHudOriginId);
  const presets = calculateForcePresets(avail);
  applySendForces(activeHudOriginId, activeHudTargetId, presets.quarter);
});

document.getElementById("preset-50")?.addEventListener("click", () => {
  if (!activeHudOriginId || !activeHudTargetId) return;
  const avail = getAvailableForces(activeHudOriginId);
  const presets = calculateForcePresets(avail);
  applySendForces(activeHudOriginId, activeHudTargetId, presets.half);
});

document.getElementById("preset-all-1")?.addEventListener("click", () => {
  if (!activeHudOriginId || !activeHudTargetId) return;
  const avail = getAvailableForces(activeHudOriginId);
  const presets = calculateForcePresets(avail);
  applySendForces(activeHudOriginId, activeHudTargetId, presets.allMinusOne);
});

document.getElementById("preset-all")?.addEventListener("click", () => {
  if (!activeHudOriginId || !activeHudTargetId) return;
  const avail = getAvailableForces(activeHudOriginId);
  const presets = calculateForcePresets(avail);
  applySendForces(activeHudOriginId, activeHudTargetId, presets.all);
});

document.getElementById("hud-step-down")?.addEventListener("click", () => {
  const inputEl = document.getElementById("hud-amount-input") as HTMLInputElement | null;
  if (!inputEl) return;
  const current = parseInt(inputEl.value, 10) || 1;
  inputEl.value = String(Math.max(1, current - 1));
});

document.getElementById("hud-step-up")?.addEventListener("click", () => {
  if (!activeHudOriginId) return;
  const avail = getAvailableForces(activeHudOriginId);
  const inputEl = document.getElementById("hud-amount-input") as HTMLInputElement | null;
  if (!inputEl) return;
  const current = parseInt(inputEl.value, 10) || 1;
  inputEl.value = String(Math.min(avail, current + 1));
});

document.getElementById("hud-send-btn")?.addEventListener("click", () => {
  if (!activeHudOriginId || !activeHudTargetId) return;
  const inputEl = document.getElementById("hud-amount-input") as HTMLInputElement | null;
  const amount = parseInt(inputEl?.value || "1", 10);
  if (isNaN(amount) || amount <= 0) return;
  applySendForces(activeHudOriginId, activeHudTargetId, amount);
});

document.getElementById("hud-cancel-btn")?.addEventListener("click", () => {
  clearSelection();
});

document.getElementById("hud-amount-input")?.addEventListener("keydown", (evt) => {
  if (evt.key === "Enter") {
    evt.preventDefault();
    document.getElementById("hud-send-btn")?.click();
  } else if (evt.key === "Escape") {
    clearSelection();
  }
});

window.addEventListener("keydown", (evt) => {
  if (evt.key === "Escape") {
    clearSelection();
  }
});

// Setup sidebar buttons
document.getElementById("btn-generate")?.addEventListener("click", () => {
  if (!orderDraft || !currentView || !selectedPlanetId) return;
  const res = toggleOrSwitchBubbleAction(orderDraft, currentView, selectedPlanetId, "GENERATE");
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    renderMap(currentView);
  } else {
    alert(res.error);
  }
});

document.getElementById("btn-scan")?.addEventListener("click", () => {
  if (!orderDraft || !currentView || !selectedPlanetId) return;
  const res = toggleOrSwitchBubbleAction(orderDraft, currentView, selectedPlanetId, "SCAN");
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    renderMap(currentView);
  } else {
    alert(res.error);
  }
});

document.getElementById("btn-send-forces")?.addEventListener("click", () => {
  if (!orderDraft || !currentView || !selectedPlanetId) return;
  const targetSelect = document.getElementById("target-planet-select") as HTMLSelectElement | null;
  const amountInput = document.getElementById("send-amount-input") as HTMLInputElement | null;
  if (!targetSelect || !amountInput) return;

  const targetId = targetSelect.value;
  const amount = parseInt(amountInput.value, 10);
  if (!targetId || isNaN(amount)) return;

  const res = addSendForcesOrder(orderDraft, currentView, selectedPlanetId, targetId, amount);
  if (res.success) {
    orderDraft = res.nextState;
    onOrdersChanged();
    clearSelection();
  } else {
    alert(res.error);
  }
});

document.getElementById("btn-submit-ready")?.addEventListener("click", async () => {
  if (!orderDraft || !currentGameId || !playerToken) return;

  if (currentSeatReady) {
    try {
      await fetch(`/api/games/${currentGameId}/unready`, {
        method: "POST",
        headers: { "x-player-token": playerToken },
      });
      currentSeatReady = false;
      updateReadyButton();
      await fetchState();
    } catch (err) {
      console.error("Failed to unready:", err);
    }
  } else {
    try {
      await syncDraftOrdersToServer();
      await fetch(`/api/games/${currentGameId}/ready`, {
        method: "POST",
        headers: { "x-player-token": playerToken },
      });
      currentSeatReady = true;
      updateReadyButton();
      await fetchState();
    } catch (err) {
      console.error("Failed to mark ready:", err);
    }
  }
});

// Admin / Dev Panel controls
async function loadGameConfig(): Promise<void> {
  try {
    const res = await fetch(`/api/games/${currentGameId}/config`, {
      headers: { "x-player-token": playerToken },
    });
    if (!res.ok) return;
    const data = await res.json();
    currentConfig = data.config;
    populateAdminForm(data.config);
  } catch (err) {
    console.error("Failed to load config:", err);
  }
}

function populateAdminForm(cfg: Record<string, any>): void {
  for (const [key, value] of Object.entries(cfg)) {
    const el = document.getElementById(`cfg-${key}`) as HTMLInputElement | HTMLSelectElement | null;
    if (el) {
      el.value = String(value);
    }
  }
}

// Toggle Fog of War
const btnToggleFog = document.getElementById("btn-toggle-fog");
btnToggleFog?.addEventListener("click", () => {
  revealAllForces = !revealAllForces;
  if (btnToggleFog) {
    btnToggleFog.textContent = revealAllForces ? "👁️ Toggle Fog (On)" : "👁️ Toggle Fog (Off)";
  }
  fetchState();
});

// Reroll Seed button
const btnRerollSeed = document.getElementById("btn-reroll-seed");
btnRerollSeed?.addEventListener("click", () => {
  const seedInput = document.getElementById("cfg-seed") as HTMLInputElement | null;
  if (seedInput) {
    seedInput.value = String(Math.floor(Math.random() * 1000000) + 1);
  }
});

// Admin Config Form Submit (Restart Game)
const adminForm = document.getElementById("admin-config-form") as HTMLFormElement | null;
adminForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById("admin-error");
  if (errorEl) errorEl.style.display = "none";

  const formData = new FormData(adminForm);
  const parseField = (name: string, fallback: number, isFloat = false) => {
    const val = formData.get(name) as string;
    if (!val || val.trim() === "") return fallback;
    const parsed = isFloat ? parseFloat(val) : parseInt(val, 10);
    return isNaN(parsed) ? fallback : parsed;
  };

  const updatedConfig: Record<string, any> = {
    seed: parseField("seed", currentConfig?.seed ?? 1),
    playerCount: parseField("playerCount", currentConfig?.playerCount ?? 2),
    planetCount: parseField("planetCount", currentConfig?.planetCount ?? 12),
    distribution: (formData.get("distribution") as string) || currentConfig?.distribution || "scatter",
    extraRoutes: parseField("extraRoutes", currentConfig?.extraRoutes ?? 0.3, true),
    routeDistance: parseField("routeDistance", currentConfig?.routeDistance ?? 1),
    roundDurationSeconds: parseField("roundDurationSeconds", currentConfig?.roundDurationSeconds ?? 60, true),
    maxRounds: parseField("maxRounds", currentConfig?.maxRounds ?? 30),
    startingForces: parseField("startingForces", currentConfig?.startingForces ?? 10),
    neutralForces: parseField("neutralForces", currentConfig?.neutralForces ?? 5),
    neutralDistribution: (formData.get("neutralDistribution") as string) || currentConfig?.neutralDistribution || "uniform",
    neutralForcesMin: parseField("neutralForcesMin", currentConfig?.neutralForcesMin ?? 3),
    neutralForcesMax: parseField("neutralForcesMax", currentConfig?.neutralForcesMax ?? 7),
    neutralDistanceFocus: (formData.get("neutralDistanceFocus") as string) || currentConfig?.neutralDistanceFocus || "center",
    neutralJitter: parseField("neutralJitter", currentConfig?.neutralJitter ?? 1),
    passiveProduction: parseField("passiveProduction", currentConfig?.passiveProduction ?? 1),
    generateBonus: parseField("generateBonus", currentConfig?.generateBonus ?? 2),
    actionsPerPlanet: parseField("actionsPerPlanet", currentConfig?.actionsPerPlanet ?? 1),
    scanRadius: parseField("scanRadius", currentConfig?.scanRadius ?? 1),
    scanDuration: parseField("scanDuration", currentConfig?.scanDuration ?? 2),
    fogHidesOwnership: formData.get("fogHidesOwnership") !== "false",
  };

  try {
    const res = await fetch(`/api/games/${currentGameId}/restart`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-player-token": playerToken,
      },
      body: JSON.stringify({
        config: updatedConfig,
        humanPlayerCount: 1,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      if (errorEl) {
        if (Array.isArray(data.details) && data.details.length > 0) {
          const formatted = data.details.map((d: any) => `• ${d.message || d.field}`).join("\n");
          errorEl.textContent = `Invalid game config:\n${formatted}`;
        } else {
          errorEl.textContent = data.error || "Failed to restart game";
        }
        errorEl.style.display = "block";
      }
      return;
    }

    if (data.token) {
      playerToken = data.token;
      localStorage.setItem("space_game_token", playerToken);
    }
    selectedPlanetId = null;
    orderDraft = null;
    currentView = null;
    resetEventLog();
    await fetchState();
    await loadGameConfig();
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = "Network error while restarting game";
      errorEl.style.display = "block";
    }
  }
});

loadGameConfig().then(() => fetchState());
setInterval(fetchState, 2000);

