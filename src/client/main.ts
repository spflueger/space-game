import { toRenderModel } from "./render.js";
import {
  createOrderDraftState,
  addSendForcesOrder,
  addGenerateOrder,
  addScanOrder,
  removeDraftOrder,
  type OrderDraftState,
} from "./orders.js";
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
  lastEvents: TurnEvent[];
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

  const btnReady = document.getElementById("btn-submit-ready") as HTMLButtonElement | null;
  if (btnReady) {
    btnReady.disabled = data.seat.ready || data.roundInfo.isGameOver;
    btnReady.textContent = data.seat.ready ? "Waiting for Next Round..." : "Submit & Mark Ready";
  }

  const eventLog = document.getElementById("event-log");
  if (eventLog && data.lastEvents) {
    eventLog.innerHTML = data.lastEvents
      .slice(-10)
      .reverse()
      .map((e) => `<div class="log-item">[R${e.round}] ${e.description}</div>`)
      .join("");
  }
}

function renderMap(view: PlayerView): void {
  const svg = document.getElementById("game-map");
  if (!svg) return;

  const model = toRenderModel(view, 600, 600);
  let html = "";

  // Render routes
  for (const r of model.routes) {
    html += `<line x1="${r.x1}" y1="${r.y1}" x2="${r.x2}" y2="${r.y2}" stroke="#30363d" stroke-width="2" />`;
  }

  // Render planets
  for (const p of model.planets) {
    const isSelected = p.id === selectedPlanetId;
    const strokeColor = isSelected ? "#f1e05a" : p.isOwned ? "#ffffff" : "#30363d";
    const strokeWidth = isSelected ? "3" : p.isOwned ? "2" : "1";

    html += `
      <g class="planet-node" data-planet-id="${p.id}" onclick="window.selectPlanet('${p.id}')">
        <circle cx="${p.x}" cy="${p.y}" r="${p.radius}" fill="${p.color}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
        <text x="${p.x}" y="${p.y + 4}" font-size="12" font-weight="bold" fill="#ffffff" text-anchor="middle" pointer-events="none">${p.forcesDisplay}</text>
        <text x="${p.x}" y="${p.y + p.radius + 12}" font-size="10" fill="#8b949e" text-anchor="middle" pointer-events="none">${p.name}</text>
      </g>
    `;
  }

  svg.innerHTML = html;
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
  if (selectedName) selectedName.textContent = `${planet.name} (${planet.forces ?? 0} forces)`;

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

    let displayText: string = order.type;
    if (order.type === "SEND_FORCES") {
      const s = order as SendForcesOrder;
      displayText = `SEND ${s.forces} -> ${s.toPlanetId}`;
    } else if (order.type === "GENERATE") {
      displayText = `GENERATE on ${order.planetId}`;
    } else if (order.type === "SCAN") {
      displayText = `SCAN from ${order.planetId}`;
    }

    li.innerHTML = `<span>${displayText}</span> <button class="btn btn-secondary" style="padding: 2px 6px; font-size: 11px;" onclick="window.removeOrder(${idx})">×</button>`;
    list.appendChild(li);
  });
}

function removeOrder(idx: number): void {
  if (!orderDraft) return;
  orderDraft = removeDraftOrder(orderDraft, idx);
  renderOrdersList();
  if (currentView) {
    const budgetInfo = document.getElementById("budget-info");
    if (budgetInfo) budgetInfo.textContent = `Actions: ${orderDraft.remainingBudget}/${orderDraft.totalBudget}`;
  }
}
(window as any).removeOrder = removeOrder;

// Setup buttons
document.getElementById("btn-generate")?.addEventListener("click", () => {
  if (!orderDraft || !currentView || !selectedPlanetId) return;
  const res = addGenerateOrder(orderDraft, currentView, selectedPlanetId);
  if (res.success) {
    orderDraft = res.nextState;
    renderOrdersList();
  } else {
    alert(res.error);
  }
});

document.getElementById("btn-scan")?.addEventListener("click", () => {
  if (!orderDraft || !currentView || !selectedPlanetId) return;
  const res = addScanOrder(orderDraft, currentView, selectedPlanetId);
  if (res.success) {
    orderDraft = res.nextState;
    renderOrdersList();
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
    renderOrdersList();
  } else {
    alert(res.error);
  }
});

document.getElementById("btn-submit-ready")?.addEventListener("click", async () => {
  if (!orderDraft) return;

  // 1. Submit orders
  await fetch(`/api/games/${currentGameId}/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-player-token": playerToken,
    },
    body: JSON.stringify({ orders: orderDraft.orders }),
  });

  // 2. Mark ready
  await fetch(`/api/games/${currentGameId}/ready`, {
    method: "POST",
    headers: { "x-player-token": playerToken },
  });

  fetchState();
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
    passiveProduction: parseField("passiveProduction", currentConfig?.passiveProduction ?? 1),
    generateBonus: parseField("generateBonus", currentConfig?.generateBonus ?? 2),
    actionsPerPlanet: parseField("actionsPerPlanet", currentConfig?.actionsPerPlanet ?? 1),
    scanRadius: parseField("scanRadius", currentConfig?.scanRadius ?? 1),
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
        errorEl.textContent = data.error || (data.details ? JSON.stringify(data.details) : "Failed to restart game");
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
    await fetchState();
    await loadGameConfig();
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = "Network error while restarting game";
      errorEl.style.display = "block";
    }
  }
});

fetchState().then(() => loadGameConfig());
setInterval(fetchState, 2000);

