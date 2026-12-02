import { toRenderModel } from "./render.js";
import type { PlayerView } from "../engine/view.js";
import type { TurnEvent } from "../types.js";

let currentGameId = "game-1";
let playerToken = localStorage.getItem("space_game_token") || "token-player-1";
let playerId = "player-1";
let currentView: PlayerView | null = null;

async function fetchState(): Promise<void> {
  try {
    const res = await fetch(`/api/games/${currentGameId}/state`, {
      headers: { "x-player-token": playerToken },
    });
    if (!res.ok) {
      if (res.status === 404 || res.status === 401 || res.status === 403) {
        // Automatically create or join default game if session missing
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
    currentView = data.view;
    playerId = data.seat.id;

    updateUI(data);
    renderMap(data.view);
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
  if (budgetInfo) {
    budgetInfo.textContent = `Action Budget: ${data.view.actionBudget}`;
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
    html += `
      <g class="planet-node" data-planet-id="${p.id}">
        <circle cx="${p.x}" cy="${p.y}" r="${p.radius}" fill="${p.color}" stroke="${p.isOwned ? '#ffffff' : '#30363d'}" stroke-width="${p.isOwned ? '2' : '1'}" />
        <text x="${p.x}" y="${p.y + 4}" font-size="12" font-weight="bold" fill="#ffffff" text-anchor="middle">${p.forcesDisplay}</text>
        <text x="${p.x}" y="${p.y + p.radius + 12}" font-size="10" fill="#8b949e" text-anchor="middle">${p.name}</text>
      </g>
    `;
  }

  svg.innerHTML = html;
}

// Polling interval
fetchState();
setInterval(fetchState, 2000);
