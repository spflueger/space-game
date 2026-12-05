import { useState, useEffect, useCallback, useRef } from "preact/hooks";
import { StatusBar } from "./components/StatusBar.js";
import { PlanetActionPanel } from "./components/PlanetActionPanel.js";
import { PendingOrders } from "./components/PendingOrders.js";
import { BattleLog } from "./components/BattleLog.js";
import { AdminPanel } from "./components/AdminPanel.js";
import { FloatingHud } from "./components/FloatingHud.js";
import {
  toRenderModel,
  calculateActionBubbles,
  getReachablePlanetIds,
} from "./render.js";
import {
  createOrderDraftState,
  addSendForcesOrder,
  removeDraftOrder,
  getPlanetActiveBubbleAction,
  getPlanetGenerateCount,
  toggleOrSwitchBubbleAction,
  incrementGenerateAction,
  decrementBubbleAction,
  type OrderDraftState,
} from "./orders.js";
import { buildEventLog, type LogRound } from "./log.js";
import type { PlayerView } from "../engine/view.js";
import type { TurnEvent } from "../types.js";

interface GameSessionState {
  seat: { id: string; name: string; ready: boolean };
  roundInfo: { round: number; isGameOver: boolean; winnerId: string | null; timeRemainingMs: number };
  view: PlayerView;
  eventLog: TurnEvent[];
}

export function App() {
  const [currentGameId, setCurrentGameId] = useState("game-1");
  const [playerToken, setPlayerToken] = useState(
    () => localStorage.getItem("space_game_token") || "token-player-1"
  );
  const playerId = "player-1";

  const [sessionState, setSessionState] = useState<GameSessionState | null>(null);
  const [orderDraft, setOrderDraft] = useState<OrderDraftState | null>(null);
  const [selectedPlanetId, setSelectedPlanetId] = useState<string | null>(null);
  const [revealAllForces, setRevealAllForces] = useState(false);
  const [currentConfig, setCurrentConfig] = useState<Record<string, any> | null>(null);
  const [isReady, setIsReady] = useState(false);

  // Floating HUD state
  const [activeHud, setActiveHud] = useState<{
    originId: string;
    targetId: string;
    targetName: string;
    availableForces: number;
    targetNodeRect: DOMRect | null;
    mapContainerRect: DOMRect | null;
  } | null>(null);

  // Battle log open sections
  const [logOpenState] = useState(() => new Map<string, boolean>());
  const [, setLogUpdateCount] = useState(0);

  // Drag state
  const dragOriginIdRef = useRef<string | null>(null);
  const dragMovedRef = useRef(false);
  const dragStartPosRef = useRef({ x: 0, y: 0 });
  const justFinishedDragRef = useRef(false);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  const view = sessionState?.view ?? null;

  const getAvailableForces = useCallback(
    (planetId: string): number => {
      if (!view || !orderDraft) return 0;
      const planet = view.planets[planetId];
      if (!planet || planet.ownerId !== playerId) return 0;
      const allocated = orderDraft.allocatedForcesByPlanet[planetId] || 0;
      return Math.max(0, (planet.forces ?? 0) - allocated);
    },
    [view, orderDraft, playerId]
  );

  const syncOrders = useCallback(
    async (draft: OrderDraftState, gameId: string, token: string) => {
      try {
        const res = await fetch(`/api/games/${gameId}/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-player-token": token,
          },
          body: JSON.stringify({ orders: draft.orders }),
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.ready === "boolean") {
            setIsReady(data.ready);
          }
        }
      } catch (err) {
        console.error("Failed to auto-sync orders:", err);
      }
    },
    []
  );

  const handleOrdersChanged = useCallback(
    (newDraft: OrderDraftState) => {
      setOrderDraft(newDraft);
      setIsReady(false);
      syncOrders(newDraft, currentGameId, playerToken);
    },
    [currentGameId, playerToken, syncOrders]
  );

  const fetchState = useCallback(async () => {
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
          setCurrentGameId(created.gameId);
          setPlayerToken(created.token);
          localStorage.setItem("space_game_token", created.token);
          logOpenState.clear();
          return;
        }
        return;
      }

      const data: GameSessionState = await res.json();
      setSessionState((prev) => {
        // Reset or init draft on round advance or initial load
        if (!prev || prev.roundInfo.round !== data.roundInfo.round) {
          setOrderDraft(createOrderDraftState(data.view));
          setSelectedPlanetId(null);
          setActiveHud(null);
        }
        return data;
      });
      setIsReady(data.seat.ready);
    } catch (err) {
      console.error("Failed to fetch state:", err);
    }
  }, [currentGameId, revealAllForces, playerToken, logOpenState]);

  const loadGameConfig = useCallback(async () => {
    try {
      const res = await fetch(`/api/games/${currentGameId}/config`, {
        headers: { "x-player-token": playerToken },
      });
      if (!res.ok) return;
      const data = await res.json();
      setCurrentConfig(data.config);
    } catch (err) {
      console.error("Failed to load config:", err);
    }
  }, [currentGameId, playerToken]);

  useEffect(() => {
    loadGameConfig().then(() => fetchState());
    const interval = setInterval(fetchState, 2000);
    return () => clearInterval(interval);
  }, [fetchState, loadGameConfig]);

  const clearSelection = useCallback(() => {
    setSelectedPlanetId(null);
    setActiveHud(null);
  }, []);

  const applySendForces = useCallback(
    (originId: string, targetId: string, amount: number): boolean => {
      if (!orderDraft || !view) return false;
      const res = addSendForcesOrder(orderDraft, view, originId, targetId, amount);
      if (res.success) {
        handleOrdersChanged(res.nextState);
        clearSelection();
        return true;
      } else {
        alert(res.error);
        return false;
      }
    },
    [orderDraft, view, handleOrdersChanged, clearSelection]
  );

  const openHud = useCallback(
    (originId: string, targetId: string, available: number) => {
      if (!view || !mapContainerRef.current) return;
      const targetPlanet = view.planets[targetId];
      const targetNode = document.querySelector(`[data-planet-id="${targetId}"]`);
      if (!targetPlanet || !targetNode) return;

      setActiveHud({
        originId,
        targetId,
        targetName: targetPlanet.name,
        availableForces: available,
        targetNodeRect: targetNode.getBoundingClientRect(),
        mapContainerRect: mapContainerRef.current.getBoundingClientRect(),
      });
    },
    [view]
  );

  const dispatchMove = useCallback(
    (originId: string, targetId: string, evt?: MouseEvent | PointerEvent) => {
      if (!view || !orderDraft) return;
      const available = getAvailableForces(originId);
      if (available <= 0) {
        alert("No forces available to move from this planet.");
        return;
      }
      if (orderDraft.remainingBudget <= 0) {
        alert("Action budget reached for this round.");
        return;
      }

      if (evt?.shiftKey) {
        applySendForces(originId, targetId, available);
        return;
      }
      if (evt?.ctrlKey || evt?.altKey || evt?.metaKey) {
        applySendForces(originId, targetId, Math.max(1, Math.floor(available * 0.5)));
        return;
      }

      openHud(originId, targetId, available);
    },
    [view, orderDraft, getAvailableForces, applySendForces, openHud]
  );

  // Planet interactions
  const handlePlanetClick = useCallback(
    (evt: MouseEvent, planetId: string) => {
      if (justFinishedDragRef.current) return;
      if (selectedPlanetId === planetId) {
        clearSelection();
        return;
      }

      if (
        view &&
        selectedPlanetId &&
        view.planets[selectedPlanetId]?.ownerId === playerId &&
        planetId !== selectedPlanetId
      ) {
        const reachable = getReachablePlanetIds(view, selectedPlanetId);
        if (reachable.includes(planetId)) {
          dispatchMove(selectedPlanetId, planetId, evt);
          return;
        }
      }

      setActiveHud(null);
      setSelectedPlanetId(planetId);
    },
    [selectedPlanetId, view, playerId, dispatchMove, clearSelection]
  );

  const handlePlanetPointerDown = useCallback(
    (evt: PointerEvent, planetId: string) => {
      if (!view || view.planets[planetId]?.ownerId !== playerId) return;
      dragOriginIdRef.current = planetId;
      dragMovedRef.current = false;
      dragStartPosRef.current = { x: evt.clientX, y: evt.clientY };
    },
    [view, playerId]
  );

  const handlePointerMove = useCallback(
    (evt: PointerEvent) => {
      if (!dragOriginIdRef.current || !view) return;
      const dist = Math.hypot(
        evt.clientX - dragStartPosRef.current.x,
        evt.clientY - dragStartPosRef.current.y
      );
      if (dist > 6) {
        dragMovedRef.current = true;
        if (selectedPlanetId !== dragOriginIdRef.current) {
          setSelectedPlanetId(dragOriginIdRef.current);
        }

        const model = toRenderModel(view, 800, 800);
        const originPlanet = model.planets.find((p) => p.id === dragOriginIdRef.current);
        const dragLine = document.getElementById("drag-line") as SVGLineElement | null;
        const svg = document.getElementById("game-map") as unknown as SVGSVGElement | null;
        if (originPlanet && dragLine && svg) {
          const pt = svg.createSVGPoint();
          pt.x = evt.clientX;
          pt.y = evt.clientY;
          const ctm = svg.getScreenCTM();
          const svgPt = ctm ? pt.matrixTransform(ctm.inverse()) : { x: evt.clientX, y: evt.clientY };
          dragLine.setAttribute("x1", String(originPlanet.x));
          dragLine.setAttribute("y1", String(originPlanet.y));
          dragLine.setAttribute("x2", String(svgPt.x));
          dragLine.setAttribute("y2", String(svgPt.y));
          dragLine.style.display = "block";
        }
      }
    },
    [view, selectedPlanetId]
  );

  const handlePointerUp = useCallback(
    (evt: PointerEvent) => {
      const dragLine = document.getElementById("drag-line");
      if (dragLine) dragLine.style.display = "none";

      if (dragOriginIdRef.current && dragMovedRef.current && view) {
        justFinishedDragRef.current = true;
        setTimeout(() => {
          justFinishedDragRef.current = false;
        }, 80);

        const targetEl = (document.elementFromPoint(evt.clientX, evt.clientY) as HTMLElement | null)?.closest(
          "[data-planet-id]"
        );
        const dropTargetId = targetEl?.getAttribute("data-planet-id");

        if (dropTargetId && dropTargetId !== dragOriginIdRef.current) {
          const reachable = getReachablePlanetIds(view, dragOriginIdRef.current);
          if (reachable.includes(dropTargetId)) {
            dispatchMove(dragOriginIdRef.current, dropTargetId, evt);
          } else {
            clearSelection();
          }
        } else {
          clearSelection();
        }
      }

      dragOriginIdRef.current = null;
      dragMovedRef.current = false;
    },
    [view, dispatchMove, clearSelection]
  );

  // Quick Action Bubbles
  const handleQuickGenerate = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (!orderDraft || !view) return;
      const res = incrementGenerateAction(orderDraft, view, planetId);
      if (res.success) {
        handleOrdersChanged(res.nextState);
      } else {
        alert(res.error);
      }
    },
    [orderDraft, view, handleOrdersChanged]
  );

  const handleQuickScan = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (!orderDraft || !view) return;
      const res = toggleOrSwitchBubbleAction(orderDraft, view, planetId, "SCAN");
      if (res.success) {
        handleOrdersChanged(res.nextState);
      } else {
        alert(res.error);
      }
    },
    [orderDraft, view, handleOrdersChanged]
  );

  const handleQuickBubbleContextMenu = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.preventDefault();
      evt.stopPropagation();
      if (!orderDraft) return;
      const res = decrementBubbleAction(orderDraft, planetId);
      if (res.success) {
        handleOrdersChanged(res.nextState);
      }
    },
    [orderDraft, handleOrdersChanged]
  );

  const handleQuickBubbleIncrement = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (!orderDraft || !view) return;
      const res = incrementGenerateAction(orderDraft, view, planetId);
      if (res.success) {
        handleOrdersChanged(res.nextState);
      } else {
        alert(res.error);
      }
    },
    [orderDraft, view, handleOrdersChanged]
  );

  const handleQuickBubbleDecrement = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (!orderDraft) return;
      const res = decrementBubbleAction(orderDraft, planetId);
      if (res.success) {
        handleOrdersChanged(res.nextState);
      }
    },
    [orderDraft, handleOrdersChanged]
  );

  const handleQuickBubbleWheel = useCallback(
    (evt: WheelEvent, planetId: string) => {
      evt.preventDefault();
      evt.stopPropagation();
      if (!orderDraft || !view) return;
      if (evt.deltaY < 0) {
        const res = incrementGenerateAction(orderDraft, view, planetId);
        if (res.success) handleOrdersChanged(res.nextState);
      } else if (evt.deltaY > 0) {
        const res = decrementBubbleAction(orderDraft, planetId);
        if (res.success) handleOrdersChanged(res.nextState);
      }
    },
    [orderDraft, view, handleOrdersChanged]
  );

  // Ready toggle
  const handleToggleReady = useCallback(async () => {
    if (!orderDraft || !currentGameId || !playerToken) return;

    if (isReady) {
      try {
        await fetch(`/api/games/${currentGameId}/unready`, {
          method: "POST",
          headers: { "x-player-token": playerToken },
        });
        setIsReady(false);
        await fetchState();
      } catch (err) {
        console.error("Failed to unready:", err);
      }
    } else {
      try {
        await syncOrders(orderDraft, currentGameId, playerToken);
        await fetch(`/api/games/${currentGameId}/ready`, {
          method: "POST",
          headers: { "x-player-token": playerToken },
        });
        setIsReady(true);
        await fetchState();
      } catch (err) {
        console.error("Failed to mark ready:", err);
      }
    }
  }, [orderDraft, currentGameId, playerToken, isReady, syncOrders, fetchState]);

  // Restart game
  const handleRestart = useCallback(
    async (newConfig: Record<string, any>) => {
      try {
        const res = await fetch(`/api/games/${currentGameId}/restart`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-player-token": playerToken,
          },
          body: JSON.stringify({
            config: newConfig,
            humanPlayerCount: 1,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, details: data.details, error: data.error };
        }
        if (data.token) {
          setPlayerToken(data.token);
          localStorage.setItem("space_game_token", data.token);
        }
        clearSelection();
        setOrderDraft(null);
        logOpenState.clear();
        await fetchState();
        await loadGameConfig();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: "Network error while restarting game" };
      }
    },
    [currentGameId, playerToken, clearSelection, logOpenState, fetchState, loadGameConfig]
  );

  const model = view ? toRenderModel(view, 800, 800) : null;
  const reachableIds =
    selectedPlanetId && view?.planets[selectedPlanetId]?.ownerId === playerId
      ? new Set(getReachablePlanetIds(view, selectedPlanetId))
      : new Set<string>();

  const selectedRenderPlanet = model?.planets.find((p) => p.id === selectedPlanetId);
  const actionBubbles =
    selectedRenderPlanet && orderDraft && view?.planets[selectedPlanetId!]?.ownerId === playerId
      ? calculateActionBubbles(
          selectedRenderPlanet.x,
          selectedRenderPlanet.y,
          selectedRenderPlanet.radius,
          currentConfig?.generateBonus ?? 2,
          model!.width,
          model!.height,
          getPlanetActiveBubbleAction(orderDraft, selectedPlanetId!),
          getPlanetGenerateCount(orderDraft, selectedPlanetId!)
        )
      : [];

  const logRounds: LogRound[] = view
    ? buildEventLog(sessionState?.eventLog ?? [], {
        players: view.players,
        dev: revealAllForces,
      })
    : [];

  return (
    <>
      <StatusBar
        seatName={sessionState?.seat.name ?? ""}
        seatId={sessionState?.seat.id ?? ""}
        round={sessionState?.roundInfo.round ?? 1}
        isGameOver={sessionState?.roundInfo.isGameOver ?? false}
        winnerId={sessionState?.roundInfo.winnerId ?? null}
        timeRemainingMs={sessionState?.roundInfo.timeRemainingMs ?? 0}
        remainingBudget={orderDraft?.remainingBudget ?? 0}
        totalBudget={orderDraft?.totalBudget ?? 0}
      />
      <main>
        <div id="map-container" ref={mapContainerRef}>
          <svg
            id="game-map"
            viewBox="0 0 800 800"
            preserveAspectRatio="xMidYMid meet"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onClick={(e) => {
              const tag = (e.target as HTMLElement | SVGElement).tagName;
              if (tag === "svg" || tag === "line") {
                clearSelection();
              }
            }}
          >
            <line
              id="drag-line"
              stroke="#58a6ff"
              strokeWidth="2.5"
              strokeDasharray="6,4"
              x1="0"
              y1="0"
              x2="0"
              y2="0"
              style={{ display: "none", pointerEvents: "none" }}
            />

            {/* Routes */}
            {model?.routes.map((r, idx) => (
              <line
                key={idx}
                x1={r.x1}
                y1={r.y1}
                x2={r.x2}
                y2={r.y2}
                stroke="#30363d"
                strokeWidth="2"
              />
            ))}

            {/* Planets */}
            {model?.planets.map((p) => {
              const isSelected = p.id === selectedPlanetId;
              const isReachable = reachableIds.has(p.id);
              const strokeColor = isSelected
                ? "#f1e05a"
                : isReachable
                ? "#58a6ff"
                : p.isOwned
                ? "#ffffff"
                : "#30363d";
              const strokeWidth = isSelected || isReachable ? "3" : p.isOwned ? "2" : "1";
              const reachableClass = isReachable ? "planet-reachable" : "";

              return (
                <g
                  key={p.id}
                  class={`planet-node ${reachableClass}`}
                  data-planet-id={p.id}
                  onPointerDown={(e) => handlePlanetPointerDown(e, p.id)}
                  onClick={(e) => handlePlanetClick(e, p.id)}
                >
                  <title>
                    {p.name} ({p.id}) - {p.forcesDisplay} forces
                  </title>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={p.radius}
                    fill={p.color}
                    stroke={strokeColor}
                    strokeWidth={strokeWidth}
                  />
                  <text
                    x={p.x}
                    y={p.y + 5}
                    fontSize="13"
                    fontWeight="bold"
                    fill="#ffffff"
                    textAnchor="middle"
                    pointerEvents="none"
                  >
                    {p.forcesDisplay}
                  </text>
                  <text
                    x={p.x}
                    y={p.y + p.radius + 14}
                    fontSize="11"
                    fill="#8b949e"
                    textAnchor="middle"
                    pointerEvents="none"
                  >
                    {p.name}
                  </text>
                </g>
              );
            })}

            {/* Action Bubbles */}
            {actionBubbles.map((b) => {
              const isGen = b.type === "GENERATE";
              const bubbleClass = isGen ? "action-bubble-gen" : "action-bubble-scan";
              const activeClass = b.isActive ? "action-bubble-active" : "";

              return (
                <g
                  key={b.type}
                  class={`action-bubble ${bubbleClass} ${activeClass}`}
                  transform={`translate(${b.x}, ${b.y})`}
                  onClick={(e) =>
                    isGen
                      ? handleQuickGenerate(e, selectedPlanetId!)
                      : handleQuickScan(e, selectedPlanetId!)
                  }
                  onContextMenu={(e) => handleQuickBubbleContextMenu(e, selectedPlanetId!)}
                  onWheel={(e) => isGen && handleQuickBubbleWheel(e, selectedPlanetId!)}
                >
                  <title>{b.tooltip}</title>
                  <circle cx="0" cy="0" r="22" class="bubble-bg" />
                  <text
                    x="0"
                    y="-4"
                    fontSize="13"
                    class="bubble-icon"
                    textAnchor="middle"
                    pointerEvents="none"
                  >
                    {b.icon}
                  </text>
                  <text
                    x="0"
                    y="10"
                    fontSize="11"
                    fontWeight="bold"
                    fill="#ffffff"
                    textAnchor="middle"
                    pointerEvents="none"
                  >
                    {b.label}
                  </text>

                  {/* Active badge */}
                  {b.isActive &&
                    (b.stackCount > 1 ? (
                      <>
                        <circle
                          cx="12"
                          cy="-12"
                          r="7.5"
                          fill="#f1e05a"
                          stroke="#0d1117"
                          strokeWidth="1.5"
                          pointerEvents="none"
                        />
                        <text
                          x="12"
                          y="-9"
                          fontSize="9"
                          fontWeight="bold"
                          fill="#0d1117"
                          textAnchor="middle"
                          pointerEvents="none"
                        >
                          ×{b.stackCount}
                        </text>
                      </>
                    ) : (
                      <>
                        <circle
                          cx="12"
                          cy="-12"
                          r="6.5"
                          fill="#2ea043"
                          stroke="#0d1117"
                          strokeWidth="1.5"
                          pointerEvents="none"
                        />
                        <text
                          x="12"
                          y="-8.5"
                          fontSize="9"
                          fontWeight="bold"
                          fill="#ffffff"
                          textAnchor="middle"
                          pointerEvents="none"
                        >
                          ✓
                        </text>
                      </>
                    ))}

                  {/* Steppers */}
                  {b.steppers.map((s) => (
                    <g
                      key={s.type}
                      class={`bubble-stepper bubble-stepper-${s.type}`}
                      transform={`translate(${s.x}, ${s.y})`}
                      onClick={(e) =>
                        s.type === "decrement"
                          ? handleQuickBubbleDecrement(e, selectedPlanetId!)
                          : handleQuickBubbleIncrement(e, selectedPlanetId!)
                      }
                    >
                      <title>{s.tooltip}</title>
                      <circle cx="0" cy="0" r="8" class="stepper-bg" />
                      <text
                        x="0"
                        y="3"
                        fontSize="11"
                        fontWeight="bold"
                        fill="#ffffff"
                        textAnchor="middle"
                        pointerEvents="none"
                      >
                        {s.label}
                      </text>
                    </g>
                  ))}
                </g>
              );
            })}
          </svg>

          {/* Floating HUD */}
          {activeHud && (
            <FloatingHud
              originId={activeHud.originId}
              targetId={activeHud.targetId}
              targetName={activeHud.targetName}
              availableForces={activeHud.availableForces}
              targetNodeRect={activeHud.targetNodeRect}
              mapContainerRect={activeHud.mapContainerRect}
              onSend={applySendForces}
              onCancel={clearSelection}
            />
          )}
        </div>

        <div id="sidebar">
          <PlanetActionPanel
            selectedPlanetId={selectedPlanetId}
            view={view}
            playerId={playerId}
            availableForces={selectedPlanetId ? getAvailableForces(selectedPlanetId) : 0}
            onGenerate={() => {
              if (orderDraft && view && selectedPlanetId) {
                const res = toggleOrSwitchBubbleAction(
                  orderDraft,
                  view,
                  selectedPlanetId,
                  "GENERATE"
                );
                if (res.success) handleOrdersChanged(res.nextState);
                else alert(res.error);
              }
            }}
            onScan={() => {
              if (orderDraft && view && selectedPlanetId) {
                const res = toggleOrSwitchBubbleAction(orderDraft, view, selectedPlanetId, "SCAN");
                if (res.success) handleOrdersChanged(res.nextState);
                else alert(res.error);
              }
            }}
            onSendForces={(targetId, amount) => {
              if (selectedPlanetId) {
                applySendForces(selectedPlanetId, targetId, amount);
              }
            }}
          />

          <PendingOrders
            orders={orderDraft?.orders ?? []}
            view={view}
            isReady={isReady}
            isGameOver={sessionState?.roundInfo.isGameOver ?? false}
            onRemoveOrder={(idx) => {
              if (orderDraft) {
                const updated = removeDraftOrder(orderDraft, idx);
                handleOrdersChanged(updated);
              }
            }}
            onToggleReady={handleToggleReady}
          />

          <BattleLog
            rounds={logRounds}
            revealAll={revealAllForces}
            openState={logOpenState}
            onToggleSection={(key, open) => {
              logOpenState.set(key, open);
              setLogUpdateCount((c) => c + 1);
            }}
          />

          <AdminPanel
            config={currentConfig}
            revealAll={revealAllForces}
            onToggleFog={() => setRevealAllForces((v) => !v)}
            onRestart={handleRestart}
          />
        </div>
      </main>
    </>
  );
}
