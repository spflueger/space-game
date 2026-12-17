import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from "preact/hooks";
import { StatusBar } from "./components/StatusBar.js";
import { PlanetActionPanel } from "./components/PlanetActionPanel.js";
import { PendingOrders } from "./components/PendingOrders.js";
import { ReadyRosterPanel } from "./components/ReadyRosterPanel.js";
import { readyRoster } from "./readiness.js";
import { BattleLog } from "./components/BattleLog.js";
import { FloatingHud } from "./components/FloatingHud.js";
import { PixiMap } from "./components/PixiMap.js";
import { PlayerOptionsDialog } from "./components/PlayerOptionsDialog.js";
import { soundEngine } from "./sound/engine.js";
import { buildRoundSoundPlan } from "./sound/plan.js";
import {
  clampCamera,
  frameSide,
  frameViewBox,
  screenToSvg,
  squareOffset,
  unitsPerPx,
  visibleWorldBounds,
  type MapFrame,
} from "./mapFrame.js";
import {
  browserOptionsStorage,
  loadPlayerOptions,
  savePlayerOptions,
  type PlayerOptions,
} from "./playerOptions.js";
import { ActionBubble, ActionPopupClose } from "./components/ActionBubble.js";
import { Lobby, type LobbySeat } from "./components/Lobby.js";
import { SheetDock } from "./components/SheetDock.js";
import { SideDrawer } from "./components/SideDrawer.js";
import { RangeOverlayLayer, UnitRuler } from "./components/RangeOverlayLayer.js";
import { DeepSpaceLayer, FleetInfoPopup, PointOrderHandles, fleetHitRadius, type PointOrderHandle } from "./components/DeepSpaceLayer.js";
import {
  deepTargetAt,
  fleetMarkers,
  fleetPoint,
  flightPreview,
  flightTooFar,
  isLaneFlight,
  spottedMarkers,
  rangeOverlay,
  withPointIds,
  parsePointTarget,
  rangeRings,
  toServerOrders,
  toWorld,
  type DeepTarget,
} from "./deepSpace.js";
import { loadCardBarTall, saveCardBarTall } from "./cardBar.js";
import { drawerTabsFor, loadDrawerTab, saveDrawerTab, toggleDrawerTab, visibleDrawerTab, type DrawerTabId } from "./sideDrawer.js";
import { HowToPlay } from "./components/HowToPlay.js";
import { CardGallery } from "./components/CardGallery.js";
import { CardZoom, type CardZoomHandlers, type CardZoomState, type ZoomSource } from "./components/CardZoom.js";
import { DEFAULT_CARD_ZOOM_DELAY_MS } from "./cardZoom.js";
import { prefersReducedMotion, roundCardMotion } from "./cardMotion.js";
import { gameGalleryTabs, lobbyGalleryTabs } from "./cardGallery.js";
import { DEFAULT_MARKET_DECK, DEFAULT_STARTING_DECK, cardDef } from "../engine/cards.js";
import { useLayoutMode } from "./useLayoutMode.js";
import { NO_CARD_BAR_CLEARANCE, cardBarClearance, nextSeenEventCount, newEventBadge, type CardBarClearance } from "./layout.js";
import {
  CameraState,
  DEFAULT_CAMERA,
  defaultCameraForLayout,
  calculateZoom,
  wheelZoomFactor,
  pinchCamera,
  PAN_DRAG_THRESHOLD_PX,
} from "./camera.js";
import {
  toRenderModel,
  calculateActionBubbles,
  actionPopupCloseAnchor,
  getReachablePlanetIds,
  surveyBubble,
  fitMapArea,
  mapBubbleScale,
  mapLabelScale,
  planetHitRadius,
  findClosestPlanetAtPoint,
  PLAYER_COLORS,
} from "./render.js";
import {
  createOrderDraftState,
  addSendForcesOrder,
  removeDraftOrder,
  getPlanetActiveBubbleAction,
  getPlanetGenerateCount,
  hasPlanetScanOrder,
  toggleOrSwitchBubbleAction,
  generateBlockedReason,
  autoGenerateHint,
  addRetreatOrder,
  isMySiegeOrigin,
  scanBlockedReason,
  incrementGenerateAction,
  decrementGenerateAction,
  decrementBubbleAction,
  adjustSendForces,
  removeSendRoute,
  removeRetreatOrder,
  type OrderDraftState,
  toggleSurveyOrder,
  setFlyOrder,
  retargetSendOrders,
} from "./orders.js";
import { buildEventLog, type LogRound } from "./log.js";
import {
  buildOrderMarkers,
  keepExpandedArrow,
  buildRoundReplay,
  latestEventRound,
  touchMinScale,
  REPLAY_TOTAL_MS,
  type PlanetPoint,
  siegeMarkers,
  type RoundReplay,
  type OrderArrowKind,
} from "./feedback.js";
import { PlannedOrderMarkers, RoundReplayLayer, SiegeMarkers, MARKER_BUTTON_HIT_DIAMETER, COMPACT_R } from "./components/MapFeedback.js";
import { PerfMeter } from "./components/PerfMeter.js";
import { FPS_CAPS, type FpsCap } from "./perf.js";
import { formatTacticalFeedback, getNewEliminationAnnouncements, type TacticalToast } from "./toast.js";
import { canTogglePause, pausedByLabel } from "./pause.js";
import { CardPanel, CardTargetingPrompt, MarketPanel } from "./components/CardPanel.js";
import { SubSectorLabels, subSectorLabels } from "./components/SubSectorLabels.js";
import { CardDropHighlights, CardMarkers, EquipmentBadges, HillMarker } from "./components/CardMarkers.js";
import {
  cardRefAt,
  cardRefSpots,
  dropCardOnMap,
  isDrag,
  lastPlayOnPlanet,
  undoCardOrder,
  validCardTargets,
  type CardRefSpot,
} from "./cardDrag.js";
import {
  addBuyCardOrder,
  addDiscardCardOrder,
  handLeft,
  addPlayCardOrder,
  cardHandTargetError,
  cardMarkers,
  cardTargetError,
  equipmentBadges,
  creditsLeft,
  fleetRef,
  nextCardTarget,
  nextTargetKind,
  sendRef,
  type CardTargeting,
} from "./cards.js";
import {
  buildMoveList,
  devRequestUrls,
  godView,
  historyBoard,
  historyOrderMarkers,
  roundEndState,
  stepHistory,
  HISTORY_ORDERS_PREVIEW_MS,
  type GameRecord,
  type HistoryPhase,
  type HistoryStep,
} from "./devHistory.js";
import { HistoryPanel } from "./components/HistoryPanel.js";
import { devViewerLabels } from "./devViewers.js";
import { forgetSeat, recallSeat, rememberSeat, seatToOffer, type RememberedSeat } from "./seatMemory.js";
import type { PlayerView } from "../engine/view.js";
import type { Order, TurnEvent } from "../types.js";

interface GameSessionState {
  seat: { id: string; name: string; ready: boolean };
  /** The server sent the spectator view (SPEC §3.7.1) */
  spectating?: boolean;
  roundInfo: {
    round: number;
    status?: string;
    isGameOver: boolean;
    winnerId: string | null;
    timeRemainingMs: number;
    paused?: boolean;
    pausedBy?: string;
  };
  view: PlayerView;
  eventLog: TurnEvent[];
  creatorSeatId?: string;
  devMode?: boolean;
}

interface LobbyData {
  gameId: string;
  status: "lobby" | "in_progress" | "game_over";
  seats: Record<string, LobbySeat>;
  config: Record<string, any>;
  creatorSeatId?: string;
  /** Human seats whose client polled recently (SPEC §6) */
  onlineSeatIds?: string[];
  devMode: boolean;
  mapPreview?: import("./components/LobbyMapPreview.js").LobbyMapData;
}

function loadStoredToken(): string {
  try {
    return sessionStorage.getItem("space_game_token") || "";
  } catch {
    return "";
  }
}

function loadStoredSeatId(): string | null {
  try {
    return sessionStorage.getItem("space_game_seat_id") || null;
  } catch {
    return null;
  }
}

function loadStoredGameId(): string | null {
  try {
    return (
      sessionStorage.getItem("space_game_game_id") ||
      localStorage.getItem("space_game_game_id") ||
      null
    );
  } catch {
    return null;
  }
}

function loadStoredCommanderName(): string {
  try {
    return (
      sessionStorage.getItem("space_game_commander_name") ||
      localStorage.getItem("space_game_commander_name") ||
      ""
    );
  } catch {
    return "";
  }
}

function saveStoredAuth(
  gameId: string | null,
  token: string,
  seatId: string | null,
  name: string
) {
  try {
    if (token) sessionStorage.setItem("space_game_token", token);
    else sessionStorage.removeItem("space_game_token");

    if (seatId) sessionStorage.setItem("space_game_seat_id", seatId);
    else sessionStorage.removeItem("space_game_seat_id");

    if (gameId) {
      sessionStorage.setItem("space_game_game_id", gameId);
      localStorage.setItem("space_game_game_id", gameId);
    } else {
      sessionStorage.removeItem("space_game_game_id");
      localStorage.removeItem("space_game_game_id");
    }

    if (name) {
      sessionStorage.setItem("space_game_commander_name", name);
      localStorage.setItem("space_game_commander_name", name);
    }
    // Also per browser, so a closed tab does not lock the player out of their seat (SPEC §6)
    if (gameId && token && seatId) rememberSeat(localStorage, gameId, { token, seatId, name });
  } catch {
    // storage not available
  }
}

function clearStoredAuth() {
  try {
    sessionStorage.removeItem("space_game_token");
    sessionStorage.removeItem("space_game_seat_id");
    sessionStorage.removeItem("space_game_game_id");
    localStorage.removeItem("space_game_token");
    localStorage.removeItem("space_game_seat_id");
    localStorage.removeItem("space_game_game_id");
  } catch {
    // storage not available
  }
}

/** The fleet card target (`send:<tag>`) of the newest tagged send on a route (DDR-010 §7). */
function lastSendRef(orders: readonly Order[], from: string, to: string): string | undefined {
  for (let i = orders.length - 1; i >= 0; i--) {
    const o = orders[i]!;
    if (o.type === "SEND_FORCES" && o.planetId === from && o.toPlanetId === to && o.tag) return sendRef(o) ?? undefined;
  }
  return undefined;
}

/** A pointer position in map units (inside the camera world group), or null before the map exists. */
function eventToWorld(evt: { clientX: number; clientY: number }): { x: number; y: number } | null {
  const svg = document.getElementById("game-map-overlay") as unknown as SVGSVGElement | null;
  const worldG = document.getElementById("camera-world-group") as unknown as SVGGElement | null;
  const ctm = worldG?.getScreenCTM();
  if (!svg || !ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  const w = pt.matrixTransform(ctm.inverse());
  return { x: w.x, y: w.y };
}

function isCoarsePointer(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

/** Deep Space: the live rounds label next to the pointer while dragging a flight (DDR-010 §4). */
function writeDragLabel(el: HTMLElement, x: number, y: number, text: string | null, warn: boolean, scale: number) {
  if (!text) {
    el.style.display = "none";
    return;
  }
  el.style.display = "";
  el.setAttribute("x", String(x + 14 * scale));
  el.setAttribute("y", String(y - 12 * scale));
  el.setAttribute("font-size", String(12 * scale));
  el.setAttribute("class", warn ? "drag-rounds-label drag-rounds-warn" : "drag-rounds-label");
  el.textContent = text;
}

export function App() {
  const [currentGameId, setCurrentGameId] = useState<string | null>(loadStoredGameId);
  const [playerToken, setPlayerToken] = useState<string>(loadStoredToken);
  const [currentSeatId, setCurrentSeatId] = useState<string | null>(loadStoredSeatId);
  const [currentCommanderName, setCurrentCommanderName] = useState<string>(
    loadStoredCommanderName
  );

  const [isViewingLobby, setIsViewingLobby] = useState(false);
  const [lobbyData, setLobbyData] = useState<LobbyData | null>(null);
  // Spectator view after elimination (SPEC §3.7.1), switched on by the player
  const [spectate, setSpectate] = useState(false);
  const [sessionState, setSessionState] = useState<GameSessionState | null>(null);
  const [orderDraft, setOrderDraft] = useState<OrderDraftState | null>(null);
  const [selectedPlanetId, setSelectedPlanetId] = useState<string | null>(null);
  /** Deep Space: the selected own fleet; a stranded one waits for a new target (DDR-010 §4) */
  const [selectedFleetId, setSelectedFleetId] = useState<string | null>(null);
  /** Deep Space: the end of a queued flight to a point being dragged (map units), so its arrow follows */
  const [pointDrag, setPointDrag] = useState<{ key: string; oldTarget: string; x: number; y: number; target: DeepTarget | null } | null>(null);
  // DEV view (SPEC §3.7): god mode plus the game history. Only offered on a DEV_MODE server.
  const [devView, setDevView] = useState(false);
  const [historyRecord, setHistoryRecord] = useState<GameRecord | null>(null);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [currentConfig, setCurrentConfig] = useState<Record<string, any> | null>(null);
  const [isReady, setIsReady] = useState(false);

  // Responsive layout: published as `html[data-layout]` (wide | sheet | side) for the CSS
  const layout = useLayoutMode();
  const [sheetOpen, setSheetOpen] = useState(false);
  // Card bar size (SPEC §3.8.1): compact or tall cards, remembered in this browser
  const [cardBarTall, setCardBarTall] = useState(() => loadCardBarTall(browserOptionsStorage()));
  const toggleCardBarTall = useCallback(() => {
    setCardBarTall((tall) => {
      saveCardBarTall(browserOptionsStorage(), !tall);
      return !tall;
    });
  }, []);
  // Left drawer with the battle log and the orders (SPEC §3.9), remembered in this browser
  const [drawerTab, setDrawerTab] = useState<DrawerTabId | null>(() => loadDrawerTab(browserOptionsStorage()));
  const lastDrawerTabRef = useRef<DrawerTabId>("log");
  const toggleDrawer = useCallback((tab: DrawerTabId) => {
    setDrawerTab((open) => {
      const next = toggleDrawerTab(open, tab);
      saveDrawerTab(browserOptionsStorage(), next);
      return next;
    });
  }, []);
  const [helpOpen, setHelpOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  // Personal display options (T93): this browser only, never sent to the server
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [playerOptions, setPlayerOptions] = useState<PlayerOptions>(() => loadPlayerOptions(browserOptionsStorage()));
  const updatePlayerOptions = useCallback((next: PlayerOptions) => {
    setPlayerOptions(savePlayerOptions(browserOptionsStorage(), next));
  }, []);
  const closeOptions = useCallback(() => setOptionsOpen(false), []);
  // Game sounds (T101): volumes follow the options live; the first gesture unlocks the audio
  useEffect(() => {
    soundEngine.setVolumes({
      muted: playerOptions.soundMuted,
      master: playerOptions.masterVolume / 100,
      effects: playerOptions.effectsVolume / 100,
      ui: playerOptions.interfaceVolume / 100,
      music: playerOptions.musicVolume / 100,
    });
  }, [playerOptions]);
  // Background music (T102): only inside a game or its lobby; starts after the first gesture
  const musicChoice = currentGameId ? playerOptions.music : "off";
  useEffect(() => {
    soundEngine.setMusic(musicChoice);
  }, [musicChoice]);
  useEffect(() => () => soundEngine.setMusic("off"), []);
  useEffect(() => {
    const unlock = () => soundEngine.unlock();
    window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
    window.addEventListener("keydown", unlock, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", unlock, { capture: true });
      window.removeEventListener("keydown", unlock, { capture: true });
    };
  }, []);

  // Performance meter (key P) and the map frame-rate cap, remembered per browser
  const [perfOpen, setPerfOpen] = useState(() => {
    try {
      return localStorage.getItem("space_game_perf_open") === "1";
    } catch {
      return false;
    }
  });
  const [fpsCap, setFpsCap] = useState<FpsCap>(() => {
    try {
      const stored = Number(localStorage.getItem("space_game_fps_cap"));
      return (FPS_CAPS as readonly number[]).includes(stored) ? (stored as FpsCap) : 0;
    } catch {
      return 0;
    }
  });
  const togglePerf = useCallback(() => {
    setPerfOpen((open) => {
      try {
        localStorage.setItem("space_game_perf_open", open ? "0" : "1");
      } catch {
        // storage unavailable: the toggle still works for this page
      }
      return !open;
    });
  }, []);
  // Planned-order arrows (T95): compact numbers by default, one expanded at a time; the E key
  // expands all of them (saved in this browser)
  const [expandAllArrows, setExpandAllArrows] = useState(() => {
    try {
      return localStorage.getItem("space_game_expand_all_arrows") === "1";
    } catch {
      return false;
    }
  });
  const [expandedArrowKey, setExpandedArrowKey] = useState<string | null>(null);
  const toggleExpandAllArrows = useCallback(() => {
    setExpandAllArrows((all) => {
      try {
        localStorage.setItem("space_game_expand_all_arrows", all ? "0" : "1");
      } catch {
        // storage unavailable
      }
      return !all;
    });
    setExpandedArrowKey(null);
  }, []);

  const changeFpsCap = useCallback((cap: FpsCap) => {
    setFpsCap(cap);
    try {
      localStorage.setItem("space_game_fps_cap", String(cap));
    } catch {
      // storage unavailable
    }
  }, []);
  const [seenEventCount, setSeenEventCount] = useState<number | null>(null);

  // Map camera zoom and pan state
  const isCompact = layout !== "wide";
  const [camera, setCamera] = useState<CameraState>(() => defaultCameraForLayout(isCompact));
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const isPanningRef = useRef(false);
  const panMovedRef = useRef(false);
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });

  // Multi-touch tracking for pinch-zoom and two-finger pan
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    camera: CameraState;
    p1: { x: number; y: number };
    p2: { x: number; y: number };
  } | null>(null);
  const pinchPointerIdsRef = useRef<[number, number] | null>(null);
  const justFinishedPinchRef = useRef(false);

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

  // Non-blocking Tactical Toast Notification & Budget Alert Trigger
  const [tacticalToast, setTacticalToast] = useState<TacticalToast | null>(null);
  const [budgetAlertTrigger, setBudgetAlertTrigger] = useState<number>(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showTacticalToast = useCallback((message: string, type: "error" | "warning" | "elimination" = "warning") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setTacticalToast({ id: Date.now(), message, type });
    toastTimerRef.current = setTimeout(() => {
      setTacticalToast(null);
    }, type === "elimination" ? 5000 : 3500);
  }, []);

  const triggerBudgetAlert = useCallback((message = "Action budget reached for this round.") => {
    setBudgetAlertTrigger((c) => c + 1);
    showTacticalToast(message, "warning");
  }, [showTacticalToast]);

  const handleOrderError = useCallback((rawError: string) => {
    const { message, isBudgetExhausted } = formatTacticalFeedback(rawError);
    if (isBudgetExhausted) {
      triggerBudgetAlert(message);
    } else {
      showTacticalToast(message, "warning");
    }
  }, [triggerBudgetAlert, showTacticalToast]);

  // Drag state
  const dragOriginIdRef = useRef<string | null>(null);
  /** Deep Space: a stranded fleet dragged to its new target (DDR-010 §4) */
  const fleetDragIdRef = useRef<string | null>(null);
  /** Deep Space: the end handle of a queued point flight being dragged */
  const handleDragRef = useRef<{ key: string; kind: "send" | "fly"; originId: string; fleetId: string; oldTarget: string } | null>(null);
  /** Counter-scale of map labels, for the live label of a drag (set every render) */
  const labelScaleRef = useRef(1);
  const dragMovedRef = useRef(false);
  const dragStartPosRef = useRef({ x: 0, y: 0 });
  const justFinishedDragRef = useRef(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  // The map container only exists once the lobby is replaced by the game screen, so the sizing
  // effect below has to follow its mount. A plain `useEffect(..., [])` runs while the lobby is
  // still showing, finds no container, and the map would stay at its default size forever.
  const [mapContainerEl, setMapContainerEl] = useState<HTMLDivElement | null>(null);
  const attachMapContainer = useCallback((el: HTMLDivElement | null) => {
    mapContainerRef.current = el;
    setMapContainerEl(el);
  }, []);
  const viewportWrapperRef = useRef<HTMLDivElement | null>(null);
  // The map fills its whole area (T97). `mapViewportSize` is the shorter side: the 800 board
  // units fit it at zoom 1, and every scale calculation keeps using it.
  const [mapArea, setMapArea] = useState<MapFrame>({ width: 800, height: 800 });
  // The floating card bar covers the map's bottom (owner feedback 2026-12-17): the board fits
  // above it, the ruler and the zoom controls move up when it reaches under them
  const [cardBarEl, setCardBarEl] = useState<HTMLDivElement | null>(null);
  const [cardBarRoom, setCardBarRoom] = useState<CardBarClearance>(NO_CARD_BAR_CLEARANCE);
  const mapFrame = useMemo<MapFrame>(
    () => (cardBarRoom.inset > 0 ? { ...mapArea, insetBottom: cardBarRoom.inset } : mapArea),
    [mapArea, cardBarRoom.inset]
  );
  const mapViewportSize = frameSide(mapFrame);
  const mapFrameRef = useRef(mapFrame);
  mapFrameRef.current = mapFrame;
  // Panning may go past the board edge by a margin, but the board never gets lost (T97)
  useEffect(() => {
    const clamped = clampCamera(camera, mapFrame);
    if (clamped !== camera) setCamera(clamped);
  }, [camera, mapFrame]);

  useEffect(() => {
    if (!mapContainerEl) return;
    const updateSize = () => {
      const style = getComputedStyle(mapContainerEl);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const next = fitMapArea(mapContainerEl.clientWidth, mapContainerEl.clientHeight, padX || 0, padY || 0);
      setMapArea((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(mapContainerEl);
    return () => ro.disconnect();
  }, [mapContainerEl]);

  const view = sessionState?.view ?? null;
  const playerId = currentSeatId || sessionState?.seat.id || "player-1";
  const isEliminated = view?.players[playerId]?.isAlive === false;
  const canSpectate = isEliminated && currentConfig?.spectatorView !== "off";
  const readyList = readyRoster(lobbyData?.seats, view?.players, sessionState?.seat.id ?? currentSeatId);
  useEffect(() => setSpectate(false), [currentGameId]);

  // DEV history: the selected past round, shown on the map instead of the live view
  const devAvailable = sessionState?.devMode === true;
  const pastRound =
    devView && historyRecord && historyIndex !== null ? (historyRecord.rounds[historyIndex] ?? null) : null;
  // Start board with orders, replay without them, then the end board (T96)
  const [historyPhase, setHistoryPhase] = useState<HistoryPhase>("start");
  const pastBoard = useMemo(
    () => (pastRound && historyRecord && historyIndex !== null ? historyBoard(historyRecord, historyIndex, historyPhase) : null),
    [pastRound, historyRecord, historyIndex, historyPhase]
  );
  const pastView = useMemo(
    () => (pastBoard ? godView(pastBoard.state, playerId, historyRecord?.config) : null),
    [pastBoard, playerId, historyRecord]
  );
  const mapView = pastView ?? view;
  // Order input is blocked while a past round is shown (read by the input handlers)
  const viewingPastRef = useRef(false);
  viewingPastRef.current = pastRound !== null;

  useEffect(() => {
    if (historyIndex !== null) {
      setSelectedPlanetId(null);
      setActiveHud(null);
    }
  }, [historyIndex]);

  const liveRoundNumber = sessionState?.roundInfo.round ?? null;
  const fetchHistory = useCallback(async () => {
    if (!currentGameId || !playerToken) return;
    // Never asked for in the USER view: the URL only exists in the DEV view
    const { historyUrl } = devRequestUrls(currentGameId, devView);
    if (!historyUrl) return;
    setHistoryLoading(true);
    try {
      const res = await fetch(historyUrl, { headers: { "x-player-token": playerToken } });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setHistoryError(err.error || `History unavailable (${res.status})`);
        return;
      }
      setHistoryRecord((await res.json()) as GameRecord);
      setHistoryError(null);
    } catch (err) {
      console.error("History error:", err);
      setHistoryError("History unavailable");
    } finally {
      setHistoryLoading(false);
    }
  }, [currentGameId, playerToken, devView]);

  // Load the history when the DEV view opens and after every resolved round; drop it when it closes
  useEffect(() => {
    if (!devView) {
      setHistoryRecord(null);
      setHistoryIndex(null);
      setHistoryError(null);
      return;
    }
    fetchHistory();
  }, [devView, liveRoundNumber, fetchHistory]);

  // A DEV view left on is switched off in a game whose server is not in DEV_MODE
  useEffect(() => {
    if (sessionState && !devAvailable && devView) setDevView(false);
  }, [sessionState, devAvailable, devView]);

  // The DEV view opens the orders drawer by itself: its game history (round back / forward,
  // start / end of round) lives there (owner feedback 2026-12-17). Not remembered: the stored
  // state stays the player's own choice.
  useEffect(() => {
    if (devView) setDrawerTab("orders");
  }, [devView]);

  const handleDownloadRecord = useCallback(async () => {
    if (!currentGameId || !playerToken) return;
    const { downloadUrl } = devRequestUrls(currentGameId, devView);
    if (!downloadUrl) return;
    try {
      const res = await fetch(downloadUrl, { headers: { "x-player-token": playerToken } });
      if (!res.ok) {
        setHistoryError(`Download failed (${res.status})`);
        return;
      }
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filename = disposition.match(/filename="([^"]+)"/)?.[1] ?? `space-game-${currentGameId}.json`;
      const blobUrl = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (err) {
      console.error("Download error:", err);
      setHistoryError("Download failed");
    }
  }, [currentGameId, playerToken, devView]);

  // Round replay: plays once when a newly resolved round shows up in the event log while watching.
  // The first log of a game (page load, rejoin) only sets the baseline, so nothing replays on load.
  const [replay, setReplay] = useState<{ data: RoundReplay; runId: number } | null>(null);
  const lastSeenEventRoundRef = useRef<{ gameId: string | null; round: number | null } | null>(null);
  const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startReplay = useCallback(
    (events: TurnEvent[], round: number, withSound = true) => {
      const players = sessionState?.view.players ?? {};
      const data = buildRoundReplay(events, round, playerId, players);
      // One sound per kind (T101); a DEV history round only sounds when played explicitly
      if (withSound) soundEngine.playPlan(buildRoundSoundPlan(events, round, playerId));
      if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
      setReplay({ data, runId: Date.now() });
      replayTimerRef.current = setTimeout(() => setReplay(null), REPLAY_TOTAL_MS + 500);
    },
    [sessionState, playerId]
  );
  useEffect(() => {
    if (!sessionState) return;
    const latest = latestEventRound(sessionState.eventLog);
    const seen = lastSeenEventRoundRef.current;
    lastSeenEventRoundRef.current = { gameId: currentGameId, round: latest };
    if (!seen || seen.gameId !== currentGameId) return;
    // A past round on the map (DEV history) keeps its own replay; the live one is under ↺ R
    if (viewingPastRef.current) return;
    if (latest !== null && (seen.round === null || latest > seen.round)) {
      startReplay(sessionState.eventLog, latest);
    }
  }, [sessionState, currentGameId, startReplay]);
  useEffect(() => () => {
    if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
  }, []);
  const handleReplayLastRound = useCallback(() => {
    if (!sessionState) return;
    const latest = latestEventRound(sessionState.eventLog);
    if (latest !== null) startReplay(sessionState.eventLog, latest);
  }, [sessionState, startReplay]);

  // DEV history (T96): a selected round shows its start board with every player's orders for a
  // moment, then plays its replay without the order markers, then shows the end board.
  const historyTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearHistoryTimers = useCallback(() => {
    for (const t of historyTimersRef.current) clearTimeout(t);
    historyTimersRef.current = [];
  }, []);
  const stopReplay = useCallback(() => {
    if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
    setReplay(null);
  }, []);
  const pastRoundRef = useRef(pastRound);
  pastRoundRef.current = pastRound;
  const startReplayRef = useRef(startReplay);
  startReplayRef.current = startReplay;
  const runHistorySequence = useCallback((withSound = false) => {
    clearHistoryTimers();
    stopReplay();
    setHistoryPhase("start");
    historyTimersRef.current.push(
      setTimeout(() => {
        const past = pastRoundRef.current;
        if (!past) return;
        setHistoryPhase("playing");
        startReplayRef.current(past.events, past.round, withSound);
        historyTimersRef.current.push(setTimeout(() => setHistoryPhase("end"), REPLAY_TOTAL_MS));
      }, HISTORY_ORDERS_PREVIEW_MS)
    );
  }, [clearHistoryTimers, stopReplay]);
  /** The start / end switch: stops the sequence and holds that board */
  const showHistoryPhase = useCallback(
    (phase: "start" | "end") => {
      clearHistoryTimers();
      stopReplay();
      setHistoryPhase(phase);
    },
    [clearHistoryTimers, stopReplay]
  );
  const handlePlayHistoryRound = useCallback(() => {
    if (pastRoundRef.current) runHistorySequence(true);
  }, [runHistorySequence]);
  // Selecting or stepping to a past round runs the sequence; back to live stops it. Keyed on the
  // round number, so a history refetch does not restart it.
  const pastRoundNumber = pastRound?.round ?? null;
  useEffect(() => {
    if (pastRoundNumber === null) {
      clearHistoryTimers();
      stopReplay();
      setHistoryPhase("start");
      return;
    }
    runHistorySequence();
  }, [pastRoundNumber, runHistorySequence, clearHistoryTimers, stopReplay]);
  useEffect(() => clearHistoryTimers, [clearHistoryTimers]);
  const handleHistoryStep = useCallback(
    (step: HistoryStep) => setHistoryIndex((i) => stepHistory(i, historyRecord?.rounds.length ?? 0, step)),
    [historyRecord]
  );

  // Track announced eliminations so each defeated commander is announced once
  const announcedEliminationsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!sessionState?.eventLog || !sessionState.view?.players) return;
    const newAnnouncements = getNewEliminationAnnouncements(
      sessionState.eventLog,
      announcedEliminationsRef.current,
      sessionState.view.players
    );
    if (newAnnouncements.length > 0) {
      for (const ann of newAnnouncements) {
        announcedEliminationsRef.current.add(ann.playerId);
        showTacticalToast(ann.message, "elimination");
      }
    }
  }, [sessionState?.eventLog, sessionState?.view?.players, showTacticalToast]);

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
          body: JSON.stringify({ orders: toServerOrders(draft.orders) }),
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
      if (viewingPastRef.current) return; // a past round is shown: no order input
      soundEngine.click();
      setOrderDraft(newDraft);
      setIsReady(false);
      if (currentGameId && playerToken) {
        syncOrders(newDraft, currentGameId, playerToken);
      }
    },
    [currentGameId, playerToken, syncOrders]
  );

  const fetchLobby = useCallback(async () => {
    try {
      if (!currentGameId) {
        // Query list of active games
        const listRes = await fetch("/api/games");
        if (listRes.ok) {
          const listData = await listRes.json();
          if (Array.isArray(listData.games) && listData.games.length > 0) {
            const nextId = listData.games[0].id;
            setCurrentGameId(nextId);
            localStorage.setItem("space_game_game_id", nextId);
          } else {
            setLobbyData(null);
            setSessionState(null);
            localStorage.removeItem("space_game_game_id");
          }
        }
        return;
      }

      const res = await fetch(`/api/games/${currentGameId}/lobby`);
      if (res.ok) {
        const data: LobbyData = await res.json();
        setLobbyData(data);
        setCurrentConfig(data.config);
      } else if (res.status === 404) {
        // Game no longer exists on server (e.g. deleted or restarted)
        const listRes = await fetch("/api/games");
        if (listRes.ok) {
          const listData = await listRes.json();
          if (Array.isArray(listData.games) && listData.games.length > 0) {
            const nextId = listData.games[0].id;
            setCurrentGameId(nextId);
            localStorage.setItem("space_game_game_id", nextId);
          } else {
            setCurrentGameId(null);
            setLobbyData(null);
            setSessionState(null);
            clearStoredAuth();
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch lobby:", err);
    }
  }, [currentGameId]);

  const fetchState = useCallback(async () => {
    if (!currentGameId) {
      await fetchLobby();
      return;
    }

    // If not authenticated with a token, fetch public lobby
    if (!playerToken) {
      await fetchLobby();
      return;
    }

    try {
      const devUrl = devRequestUrls(currentGameId, devView).stateUrl;
      // Spectator view (SPEC §3.7.1): the server grants it only to eliminated players
      const url = spectate && !devView ? `${devUrl}?spectate=true` : devUrl;
      const res = await fetch(url, {
        headers: { "x-player-token": playerToken },
      });
      if (res.status === 403) {
        // The token no longer belongs to a seat (kicked, game recreated): log this tab out
        try {
          forgetSeat(localStorage, currentGameId);
          sessionStorage.removeItem("space_game_token");
          sessionStorage.removeItem("space_game_seat_id");
        } catch {
          // storage not available
        }
        setPlayerToken("");
        setCurrentSeatId(null);
        await fetchLobby();
        return;
      }
      if (!res.ok) {
        await fetchLobby();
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
        // Keep the previous view object when the poll brought no change, so the map keeps its scene
        if (prev && JSON.stringify(prev.view) === JSON.stringify(data.view)) {
          return { ...data, view: prev.view };
        }
        return data;
      });
      if (data.seat.id) {
        setCurrentSeatId(data.seat.id);
        saveStoredAuth(currentGameId, playerToken, data.seat.id, currentCommanderName);
      }
      setIsReady(data.seat.ready);
      await fetchLobby();
    } catch (err) {
      console.error("Failed to fetch state:", err);
      await fetchLobby();
    }
  }, [currentGameId, devView, spectate, playerToken, fetchLobby]);

  const loadGameConfig = useCallback(async () => {
    if (!currentGameId) return;
    try {
      const res = await fetch(`/api/games/${currentGameId}/config`, {
        headers: playerToken ? { "x-player-token": playerToken } : undefined,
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
    const interval = setInterval(fetchState, 1500);
    return () => clearInterval(interval);
  }, [fetchState, loadGameConfig]);

  // Create game when none exists
  const handleCreateGame = useCallback(
    async (name: string) => {
      const res = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create game");
      }
      const data = await res.json();
      setCurrentGameId(data.gameId);
      setPlayerToken(data.token);
      setCurrentSeatId(data.seatId);
      setCurrentCommanderName(data.name);
      saveStoredAuth(data.gameId, data.token, data.seatId, data.name);
      setIsViewingLobby(false);
      await fetchLobby();
    },
    [fetchLobby]
  );

  // Lobby actions
  const handleLobbyJoin = useCallback(
    async (name: string) => {
      if (!currentGameId) return;
      const res = await fetch(`/api/games/${currentGameId}/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(playerToken ? { "x-player-token": playerToken } : {}),
        },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to join game");
      }
      const data = await res.json();
      setPlayerToken(data.token);
      setCurrentSeatId(data.seatId);
      setCurrentCommanderName(data.name);
      saveStoredAuth(currentGameId, data.token, data.seatId, data.name);
      await fetchLobby();
    },
    [currentGameId, playerToken, fetchLobby]
  );

  const handleClaimSlot = useCallback(
    async (seatId: string) => {
      if (!currentGameId) return;
      const name = currentCommanderName.trim() || "Commander";
      // If already seated, call /claim-slot to switch seats
      if (playerToken && currentSeatId) {
        try {
          const res = await fetch(`/api/games/${currentGameId}/claim-slot`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-player-token": playerToken,
            },
            body: JSON.stringify({ seatId, name }),
          });
          if (!res.ok) {
            const err = await res.json();
            alert(err.error || "Cannot switch to this slot");
            return;
          }
          const data = await res.json();
          setPlayerToken(data.token);
          setCurrentSeatId(data.seatId);
          saveStoredAuth(currentGameId, data.token, data.seatId, name);
          await fetchLobby();
        } catch (err: any) {
          console.error("Failed to switch slot:", err);
        }
      } else {
        // Not seated: call /join with seatId
        try {
          const res = await fetch(`/api/games/${currentGameId}/join`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, seatId, fresh: true }),
          });
          if (!res.ok) {
            const err = await res.json();
            alert(err.error || "Failed to take seat");
            return;
          }
          const data = await res.json();
          setPlayerToken(data.token);
          setCurrentSeatId(data.seatId);
          setCurrentCommanderName(data.name);
          saveStoredAuth(currentGameId, data.token, data.seatId, data.name);
          await fetchLobby();
        } catch (err: any) {
          console.error("Failed to take slot:", err);
        }
      }
    },
    [currentGameId, playerToken, currentSeatId, currentCommanderName, fetchLobby]
  );

  const handleLobbyToggleSlot = useCallback(
    async (seatId: string, isBot: boolean) => {
      if (!currentGameId || !playerToken) return;
      const res = await fetch(`/api/games/${currentGameId}/slot`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-token": playerToken,
        },
        body: JSON.stringify({ seatId, isBot }),
      });
      if (res.ok) {
        await fetchLobby();
      }
    },
    [currentGameId, playerToken, fetchLobby]
  );

  const handleKickPlayer = useCallback(
    async (seatId: string) => {
      if (!currentGameId || !playerToken) return;
      const res = await fetch(`/api/games/${currentGameId}/kick`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-token": playerToken,
        },
        body: JSON.stringify({ seatId }),
      });
      if (res.ok) {
        await fetchLobby();
      }
    },
    [currentGameId, playerToken, fetchLobby]
  );

  const handleBotAction = useCallback(
    async (action: "add" | "remove") => {
      if (!currentGameId || !playerToken) return;
      const res = await fetch(`/api/games/${currentGameId}/bots`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-token": playerToken,
        },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await fetchLobby();
      }
    },
    [currentGameId, playerToken, fetchLobby]
  );

  const handleToggleLobbyReady = useCallback(
    async (ready: boolean) => {
      if (!currentGameId || !playerToken) return;
      const res = await fetch(`/api/games/${currentGameId}/lobby/ready`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-token": playerToken,
        },
        body: JSON.stringify({ ready }),
      });
      if (res.ok) {
        await fetchLobby();
      }
    },
    [currentGameId, playerToken, fetchLobby]
  );

  const handleLobbyUpdateConfig = useCallback(
    async (newConfig: Record<string, any>) => {
      if (!currentGameId || !playerToken) {
        return { ok: false, error: "Must join fleet before modifying configuration" };
      }
      const res = await fetch(`/api/games/${currentGameId}/config`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-token": playerToken,
        },
        body: JSON.stringify({ config: newConfig }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, details: data.details, error: data.error };
      }
      await fetchLobby();
      return { ok: true };
    },
    [currentGameId, playerToken, fetchLobby]
  );

  const handleLobbyStartGame = useCallback(async () => {
    if (!currentGameId || !playerToken) {
      throw new Error("Must join fleet before launching game");
    }
    const res = await fetch(`/api/games/${currentGameId}/start`, {
      method: "POST",
      headers: {
        "x-player-token": playerToken,
      },
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Failed to start game");
    }
    setIsViewingLobby(false);
    await fetchState();
  }, [currentGameId, playerToken, fetchState]);

  const clearSelection = useCallback(() => {
    setSelectedPlanetId(null);
    setSelectedFleetId(null);
    setActiveHud(null);
    setExpandedArrowKey(null);
  }, []);

  // Card animations (SPEC §3.8.1): short (≤ 400 ms), skipped under prefers-reduced-motion, never
  // blocking input (pointer-events: none). A flyer moves a card between two screen points; a burst
  // marks the planet a card was played on.
  const [cardFlyers, setCardFlyers] = useState<
    Array<{ id: number; cardId: string; x: number; y: number; dx: number; dy: number; kind: "play" | "buy" }>
  >([]);
  const [cardBursts, setCardBursts] = useState<Array<{ id: number; planetId: string }>>([]);
  const animIdRef = useRef(0);
  /** A planet's centre on the screen, or null */
  const planetClientPoint = useCallback((planetId: string): { x: number; y: number } | null => {
    const svg = document.getElementById("game-map-overlay") as unknown as SVGSVGElement | null;
    const worldG = document.getElementById("camera-world-group") as unknown as SVGGElement | null;
    const p = cardDragModelRef.current?.planets.find((pl) => pl.id === planetId);
    const ctm = worldG?.getScreenCTM();
    if (!svg || !ctm || !p) return null;
    const pt = svg.createSVGPoint();
    pt.x = p.x;
    pt.y = p.y;
    const s = pt.matrixTransform(ctm);
    return { x: s.x, y: s.y };
  }, []);
  const centreOf = (selector: string): { x: number; y: number } | null => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const launchFlyer = useCallback(
    (cardId: string, from: { x: number; y: number } | null, to: { x: number; y: number } | null, kind: "play" | "buy") => {
      if (!from || !to || prefersReducedMotion()) return;
      const id = ++animIdRef.current;
      setCardFlyers((f) => [...f, { id, cardId, x: from.x, y: from.y, dx: to.x - from.x, dy: to.y - from.y, kind }]);
      window.setTimeout(() => setCardFlyers((f) => f.filter((x) => x.id !== id)), 380);
    },
    []
  );
  /** A played card: sound, a flight from `from` (the hand card) to its planet and a small burst */
  const animateCardPlay = useCallback(
    (cardId: string, targets: Record<string, string>, from: { x: number; y: number } | null) => {
      soundEngine.card("cardPlay");
      const planetId = Object.values(targets).find((t) => cardDragModelRef.current?.planets.some((p) => p.id === t));
      if (!planetId || prefersReducedMotion()) return;
      launchFlyer(cardId, from, planetClientPoint(planetId), "play");
      const id = ++animIdRef.current;
      window.setTimeout(() => setCardBursts((b) => [...b, { id, planetId }]), from ? 260 : 0);
      window.setTimeout(() => setCardBursts((b) => b.filter((x) => x.id !== id)), (from ? 260 : 0) + 400);
    },
    [launchFlyer, planetClientPoint]
  );

  // Command Deck (DDR-004): a card play waiting for its target(s)
  const [cardTargeting, setCardTargeting] = useState<CardTargeting | null>(null);
  /** Adds the play when every target is picked, else keeps targeting */
  const advanceCardPlay = useCallback(
    (t: CardTargeting) => {
      if (!orderDraft || !view) return;
      if (nextCardTarget(t) !== null) {
        setCardTargeting(t);
        return;
      }
      setCardTargeting(null);
      const res = addPlayCardOrder(orderDraft, view, t);
      if (res.success) {
        handleOrdersChanged(res.nextState);
        // The flight starts at the copy that was clicked (identical copies: owner feedback 2026-12-16)
        const fromSlot = t.slot !== undefined ? `#card-hand [data-slot="${t.slot}"][data-card="${t.cardId}"]` : null;
        animateCardPlay(t.cardId, t.targets, (fromSlot ? centreOf(fromSlot) : null) ?? centreOf(`#card-hand [data-card="${t.cardId}"]`));
      } else handleOrderError(res.error || "Card play failed");
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError, animateCardPlay]
  );
  const handleHandCard = useCallback(
    (cardId: string, slot?: number) => {
      if (suppressCardClickRef.current) return;
      if (!orderDraft || !view || viewingPastRef.current) return;
      const need = cardTargeting ? nextCardTarget(cardTargeting) : null;
      if (cardTargeting && need?.target === "handCard") {
        const err = cardHandTargetError(view, orderDraft.orders, cardTargeting, cardId);
        if (err) return handleOrderError(err);
        advanceCardPlay({
          ...cardTargeting,
          targets: { ...cardTargeting.targets, [need.id]: cardId },
          ...(slot !== undefined ? { targetSlots: { ...cardTargeting.targetSlots, [need.id]: slot } } : {}),
        });
        return;
      }
      clearSelection();
      advanceCardPlay({ cardId, targets: {}, slot });
    },
    [orderDraft, view, cardTargeting, advanceCardPlay, handleOrderError, clearSelection]
  );
  /**
   * The discard pile clicked while a hand card is selected (owner feedback 2026-12-16): discards
   * that card like a drop on the pile (DDR-004 §3), and the card flies there.
   */
  const handleDiscardSelected = useCallback(() => {
    if (!cardTargeting || !orderDraft || !view || viewingPastRef.current) return;
    const t = cardTargeting;
    setCardTargeting(null);
    const res = addDiscardCardOrder(orderDraft, view, t.cardId, t.slot);
    if (!res.success) return handleOrderError(res.error || "Discard failed");
    const from =
      (t.slot !== undefined ? centreOf(`#card-hand [data-slot="${t.slot}"][data-card="${t.cardId}"]`) : null) ??
      centreOf(`#card-hand [data-card="${t.cardId}"]`);
    handleOrdersChanged(res.nextState);
    launchFlyer(t.cardId, from, centreOf("#card-discard-drop"), "play");
  }, [cardTargeting, orderDraft, view, handleOrderError, handleOrdersChanged, launchFlyer]);
  /**
   * Deep Space (DDR-010 §7): a click on a fleet or a flight arrow while a card waits for a fleet
   * target (Assault). True when the click was taken as the target.
   */
  const pickCardFleet = useCallback(
    (ref: string | null | undefined): boolean => {
      if (!cardTargeting || !view || !orderDraft || nextTargetKind(view, cardTargeting) !== "fleet") return false;
      const need = nextCardTarget(cardTargeting)!;
      const err = ref ? cardTargetError(view, orderDraft.orders, cardTargeting, ref) : "Pick one of your fleets or a flight arrow";
      if (err || !ref) handleOrderError(err ?? "");
      else advanceCardPlay({ ...cardTargeting, targets: { ...cardTargeting.targets, [need.id]: ref } });
      return true;
    },
    [cardTargeting, view, orderDraft, advanceCardPlay, handleOrderError]
  );
  const handleBuyCard = useCallback(
    (cardId: string) => {
      if (!orderDraft || !view || viewingPastRef.current) return;
      const res = addBuyCardOrder(orderDraft, view, cardId);
      if (res.success) {
        handleOrdersChanged(res.nextState);
        // The bought card flies from the market to the discard pile
        launchFlyer(cardId, centreOf(`#card-market [data-card="${cardId}"]`), centreOf("#card-discard-drop"), "buy");
      } else handleOrderError(res.error || "Buy failed");
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError, launchFlyer]
  );
  // Refill animation (SPEC §3.8.1): on a new round, the cards the refill drew fly in from the
  // draw pile (and the piles show a reshuffle); a quiet card sound goes with it
  const [cardMotion, setCardMotion] = useState<{ key: number; drawn: number; reshuffled: boolean } | null>(null);
  const motionPrevRef = useRef<{ round: number; cards: NonNullable<PlayerView["cards"]>; kept: number } | null>(null);
  useEffect(() => {
    const prev = motionPrevRef.current;
    if (!view?.cards || !prev || view.round <= prev.round) return;
    const m = roundCardMotion(prev, view, prev.kept);
    if (m.drawn > 0) soundEngine.card("cardDraw", m.drawn);
    if ((m.drawn > 0 || m.reshuffled) && !prefersReducedMotion()) setCardMotion({ key: view.round, ...m });
    else setCardMotion(null);
  }, [view?.round]);
  useEffect(() => {
    motionPrevRef.current = view?.cards
      ? { round: view.round, cards: view.cards, kept: orderDraft ? handLeft(view, orderDraft.orders).length : view.cards.hand.length }
      : null;
  });
  // A new round (new view) drops a half-targeted play
  useEffect(() => setCardTargeting(null), [view?.round]);

  // Drag and drop of cards (SPEC §3.8.1): a hand card onto a planet plays it; a map marker onto
  // the hand bar takes the play back. Window pointer listeners, so mouse and touch both work.
  const [cardDrag, setCardDrag] = useState<{
    mode: "play" | "undo";
    cardId: string;
    label: string;
    x: number;
    y: number;
    originX: number;
    originY: number;
    returning?: boolean;
  } | null>(null);
  /** The map's planets for the drop hit test (the model is built further down) */
  const cardDragModelRef = useRef<ReturnType<typeof toRenderModel> | null>(null);
  /** Deep Space: fleets and flight arrows a card can be dropped on (DDR-010 §7), set while rendering */
  const cardSpotsRef = useRef<CardRefSpot[]>([]);
  /** The click that ends a drag must not also play the card */
  const suppressCardClickRef = useRef(false);
  /** The latest values the window listeners need (they outlive a render) */
  const dragLatestRef = useRef<{ view: PlayerView | null; orderDraft: OrderDraftState | null; isReady: boolean }>({
    view: null,
    orderDraft: null,
    isReady: false,
  });
  dragLatestRef.current = { view, orderDraft, isReady };

  // Card zoom (hover on mouse, "i" on touch): the enlarged card with all details
  const [cardZoom, setCardZoom] = useState<CardZoomState | null>(null);
  const zoomTimerRef = useRef<number | null>(null);
  const cardDragActiveRef = useRef(false);
  cardDragActiveRef.current = cardDrag !== null;
  const zoomDelayMs = playerOptions.cardZoomDelayMs ?? DEFAULT_CARD_ZOOM_DELAY_MS;
  const zoomHandlers = useMemo<CardZoomHandlers>(() => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const clearTimer = () => {
      if (zoomTimerRef.current !== null) window.clearTimeout(zoomTimerRef.current);
      zoomTimerRef.current = null;
    };
    return {
      hover(cardId: string, el: Element, source: ZoomSource) {
        clearTimer();
        if (zoomDelayMs <= 0) return;
        zoomTimerRef.current = window.setTimeout(() => {
          zoomTimerRef.current = null;
          // Dragging never opens the zoom
          if (cardDragActiveRef.current || !el.isConnected) return;
          setCardZoom({ cardId, anchor: box(el), pinned: false, source });
        }, zoomDelayMs);
      },
      unhover() {
        clearTimer();
        setCardZoom((z) => (z && !z.pinned ? null : z));
      },
      info(cardId: string, el: Element, source: ZoomSource) {
        clearTimer();
        // The hand copy, so its Discard takes this very copy (identical copies)
        const slotAttr = (el.closest("[data-slot]") ?? el.querySelector("[data-slot]"))?.getAttribute("data-slot");
        const slot = slotAttr ? Number(slotAttr) : undefined;
        setCardZoom({ cardId, anchor: box(el), pinned: true, source, ...(slot !== undefined ? { slot } : {}) });
      },
      infoAlways: zoomDelayMs <= 0,
    };
  }, [zoomDelayMs]);
  const closeCardZoom = useCallback(() => setCardZoom(null), []);

  /** Whether a screen point is on the map, and the planet there */
  const planetAtClientPoint = useCallback(
    (x: number, y: number): { onMap: boolean; planetId: string | null; world?: { x: number; y: number } } => {
      const container = document.getElementById("map-container");
      const el = document.elementFromPoint(x, y);
      if (!container || !el || !container.contains(el)) return { onMap: false, planetId: null };
      const svg = document.getElementById("game-map-overlay") as unknown as SVGSVGElement | null;
      const worldG = document.getElementById("camera-world-group") as unknown as SVGGElement | null;
      const ctm = worldG?.getScreenCTM();
      const model = cardDragModelRef.current;
      if (!svg || !ctm || !model) return { onMap: true, planetId: null };
      const pt = svg.createSVGPoint();
      pt.x = x;
      pt.y = y;
      const worldPt = pt.matrixTransform(ctm.inverse());
      const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
      const hit = findClosestPlanetAtPoint(model.planets, worldPt.x, worldPt.y, mapViewportSize, camera.zoom, coarse);
      return { onMap: true, planetId: hit?.id ?? null, world: { x: worldPt.x, y: worldPt.y } };
    },
    [mapViewportSize, camera.zoom]
  );

  const snapBackCardDrag = useCallback(() => {
    setCardDrag((d) => (d ? { ...d, returning: true, x: d.originX, y: d.originY } : d));
    window.setTimeout(() => setCardDrag((d) => (d?.returning ? null : d)), 220);
  }, []);

  const startCardDrag = useCallback(
    (mode: "play" | "undo", key: string, evt: PointerEvent, slot?: number) => {
      if (viewingPastRef.current || evt.button > 0) return;
      if (mode === "undo" && dragLatestRef.current.isReady) return;
      const target = evt.currentTarget as Element | null;
      const rect = target?.getBoundingClientRect();
      const originX = rect ? rect.left + rect.width / 2 : evt.clientX;
      const originY = rect ? rect.top + rect.height / 2 : evt.clientY;
      const startX = evt.clientX;
      const startY = evt.clientY;
      const pointerId = evt.pointerId;
      let dragging = false;
      const label =
        mode === "play"
          ? (cardDef(key)?.name ?? key)
          : `↩ ${dragLatestRef.current.view?.planets[key]?.name ?? key}`;
      const cardId = mode === "play" ? key : "";

      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        if (!dragging && !isDrag(e.clientX - startX, e.clientY - startY)) return;
        if (!dragging) {
          dragging = true;
          setCardZoom(null);
          if (mode === "play") setCardTargeting(null);
        }
        e.preventDefault();
        setCardDrag({ mode, cardId, label, x: e.clientX, y: e.clientY, originX, originY });
      };
      const finish = (e: PointerEvent, cancelled: boolean) => {
        if (e.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        if (!dragging) return;
        // The click that follows this pointerup belongs to the drag
        suppressCardClickRef.current = true;
        window.setTimeout(() => (suppressCardClickRef.current = false), 0);
        const { view: v, orderDraft: draft } = dragLatestRef.current;
        if (cancelled || !v || !draft) return snapBackCardDrag();
        if (mode === "undo") {
          const panel = document.getElementById("card-panel");
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const index = lastPlayOnPlanet(draft.orders, key);
          if (!panel || !el || !panel.contains(el) || index < 0 || dragLatestRef.current.isReady) return snapBackCardDrag();
          setCardDrag(null);
          handleOrdersChanged(undoCardOrder(draft, index));
          return;
        }
        // On the discard pile of the hand bar: discard it for free (DDR-004 §3)
        const discardZone = document.getElementById("card-discard-drop");
        const under = document.elementFromPoint(e.clientX, e.clientY);
        if (discardZone && under && discardZone.contains(under)) {
          const res = addDiscardCardOrder(draft, v, key, slot);
          if (!res.success) {
            handleOrderError(res.error || "Discard failed");
            return snapBackCardDrag();
          }
          setCardDrag(null);
          handleOrdersChanged(res.nextState);
          return;
        }
        const hit = planetAtClientPoint(e.clientX, e.clientY);
        if (!hit.onMap) return snapBackCardDrag();
        // Deep Space (DDR-010 §7): an Assault is dropped on a fleet or a flight arrow instead
        const fleetDrop = nextTargetKind(v, { cardId: key, targets: {} }) === "fleet";
        const target = fleetDrop ? (hit.world ? cardRefAt(cardSpotsRef.current, hit.world.x, hit.world.y) : null) : hit.planetId;
        const outcome = dropCardOnMap(v, draft.orders, { cardId: key, targets: {}, slot }, target);
        if (!outcome.ok) {
          handleOrderError(outcome.error);
          return snapBackCardDrag();
        }
        setCardDrag(null);
        if (!outcome.complete) {
          setCardTargeting(outcome.targeting);
          return;
        }
        const res = addPlayCardOrder(draft, v, outcome.targeting);
        if (res.success) {
          handleOrdersChanged(res.nextState);
          // Dropped on the planet already: no flight, just the burst there
          animateCardPlay(key, outcome.targeting.targets, null);
        } else handleOrderError(res.error || "Card play failed");
      };
      const onUp = (e: PointerEvent) => finish(e, false);
      const onCancel = (e: PointerEvent) => finish(e, true);
      window.addEventListener("pointermove", onMove, { passive: false });
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    },
    [planetAtClientPoint, snapBackCardDrag, handleOrdersChanged, handleOrderError, animateCardPlay]
  );

  // One-click quit: immediate view transition to lobby, server informed (seat is temporarily away)
  const handleQuitGame = useCallback(async () => {
    if (confirm("Step out to the lobby? Your fleet will be temporarily managed by a CPU bot until you rejoin.")) {
      setIsViewingLobby(true);
      try {
        if (currentGameId && playerToken) {
          await fetch(`/api/games/${currentGameId}/quit`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-player-token": playerToken,
            },
            body: JSON.stringify({ permanent: false }),
          });
        }
      } catch (err) {
        console.error("Quit error:", err);
      } finally {
        await fetchLobby();
      }
    }
  }, [currentGameId, playerToken, fetchLobby]);

  // Pause or resume the round timer for everyone (SPEC §6)
  const handleTogglePause = useCallback(async () => {
    if (!currentGameId || !playerToken || !sessionState) return;
    const action = sessionState.roundInfo.paused ? "resume" : "pause";
    try {
      const res = await fetch(`/api/games/${currentGameId}/${action}`, {
        method: "POST",
        headers: { "x-player-token": playerToken },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showTacticalToast(err.error || `Could not ${action} the game`, "warning");
      }
    } catch (err) {
      console.error(`${action} error:`, err);
    } finally {
      await fetchState();
    }
  }, [currentGameId, playerToken, sessionState, fetchState, showTacticalToast]);

  // Rejoin active match
  // A seat this browser held in this game, offered to a tab without its own login (SPEC §6)
  const [seatOfferDismissed, setSeatOfferDismissed] = useState(false);
  let rememberedSeat: RememberedSeat | null = null;
  try {
    rememberedSeat = recallSeat(localStorage, currentGameId);
  } catch {
    rememberedSeat = null;
  }
  const offeredSeat = seatOfferDismissed ? null : seatToOffer(rememberedSeat, playerToken, lobbyData?.seats);
  const handleContinueAsSeat = useCallback(() => {
    if (!offeredSeat || !currentGameId) return;
    setPlayerToken(offeredSeat.token);
    setCurrentSeatId(offeredSeat.seatId);
    if (offeredSeat.name) setCurrentCommanderName(offeredSeat.name);
    saveStoredAuth(currentGameId, offeredSeat.token, offeredSeat.seatId, offeredSeat.name);
  }, [offeredSeat, currentGameId]);
  const handleDismissSeatOffer = useCallback(() => {
    try {
      if (currentGameId) forgetSeat(localStorage, currentGameId);
    } catch {
      // storage not available
    }
    setSeatOfferDismissed(true);
  }, [currentGameId]);

  const handleRejoinGame = useCallback(async () => {
    if (!currentGameId || !playerToken) return;
    try {
      const res = await fetch(`/api/games/${currentGameId}/rejoin`, {
        method: "POST",
        headers: { "x-player-token": playerToken },
      });
      if (res.ok) {
        setIsViewingLobby(false);
        await fetchState();
      }
    } catch (err) {
      console.error("Rejoin error:", err);
    }
  }, [currentGameId, playerToken, fetchState]);

  // Leave active game permanently
  const handleLeavePermanently = useCallback(async () => {
    if (confirm("Permanently resign from this game? Your fleet will become a full CPU bot.")) {
      try {
        if (currentGameId && playerToken) {
          await fetch(`/api/games/${currentGameId}/quit`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-player-token": playerToken,
            },
            body: JSON.stringify({ permanent: true }),
          });
        }
      } catch (err) {
        console.error("Leave permanently error:", err);
      } finally {
        clearStoredAuth();
        setPlayerToken("");
        setCurrentSeatId(null);
        setCurrentGameId(null);
        setSessionState(null);
        setIsViewingLobby(true);
        await fetchLobby();
      }
    }
  }, [currentGameId, playerToken, fetchLobby]);

  const handleResetMatchToLobby = useCallback(async () => {
    if (confirm("End this active match and return all players to the lobby to configure a new game?")) {
      try {
        if (currentGameId && playerToken) {
          const res = await fetch(`/api/games/${currentGameId}/reset`, {
            method: "POST",
            headers: { "x-player-token": playerToken },
          });
          if (!res.ok) {
            const err = await res.json();
            alert(err.error || "Failed to reset match to lobby");
            return;
          }
        }
      } catch (err) {
        console.error("Reset error:", err);
      } finally {
        setSessionState(null);
        setOrderDraft(null);
        clearSelection();
        setIsViewingLobby(false);
        await fetchLobby();
      }
    }
  }, [currentGameId, playerToken, clearSelection, fetchLobby]);

  const applySendForces = useCallback(
    (originId: string, targetId: string, amount: number): boolean => {
      if (!orderDraft || !view) return false;
      const res = addSendForcesOrder(orderDraft, view, originId, targetId, amount);
      if (res.success) {
        handleOrdersChanged(res.nextState);
        clearSelection();
        return true;
      } else {
        handleOrderError(res.error || "Order rejected");
        return false;
      }
    },
    [orderDraft, view, handleOrdersChanged, clearSelection, handleOrderError]
  );

  const openHud = useCallback(
    (originId: string, targetId: string, available: number, evt?: MouseEvent | PointerEvent) => {
      if (!view || !mapContainerRef.current) return;
      // Deep Space: a point in space has no planet node; the HUD opens at the click (DDR-010 §4)
      if (parsePointTarget(targetId)) {
        if (!evt) return;
        setActiveHud({
          originId,
          targetId,
          targetName: "deep space",
          availableForces: available,
          targetNodeRect: new DOMRect(evt.clientX - 10, evt.clientY - 10, 20, 20),
          mapContainerRect: mapContainerRef.current.getBoundingClientRect(),
        });
        return;
      }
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
      if (isMySiegeOrigin(view, playerId, originId)) {
        // Our landed force on someone else's planet moves only as a whole RETREAT (DDR-003 §6)
        const res = addRetreatOrder(orderDraft, view, originId, targetId);
        if (res.success) {
          handleOrdersChanged(res.nextState);
          clearSelection();
        } else handleOrderError(res.error || "Retreat failed");
        return;
      }
      const available = getAvailableForces(originId);
      if (available <= 0) {
        showTacticalToast("No forces available to move from this planet.", "warning");
        return;
      }
      if (orderDraft.remainingBudget <= 0) {
        triggerBudgetAlert("Action budget reached for this round.");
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

      openHud(originId, targetId, available, evt);
    },
    [
      view,
      orderDraft,
      playerId,
      getAvailableForces,
      applySendForces,
      openHud,
      showTacticalToast,
      triggerBudgetAlert,
      handleOrdersChanged,
      handleOrderError,
      clearSelection,
    ]
  );

  const cancelDragAndPan = useCallback(() => {
    isPanningRef.current = false;
    dragOriginIdRef.current = null;
    fleetDragIdRef.current = null;
    handleDragRef.current = null;
    setPointDrag(null);
    dragMovedRef.current = false;
    const dragTrajectoryGroup = document.getElementById("drag-trajectory-group");
    if (dragTrajectoryGroup) dragTrajectoryGroup.style.display = "none";
    const dragLine = document.getElementById("drag-line");
    if (dragLine) dragLine.style.display = "none";
  }, []);

  const trackPointerDown = useCallback(
    (evt: PointerEvent) => {
      activePointersRef.current.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
      if (activePointersRef.current.size >= 2) {
        cancelDragAndPan();
        justFinishedPinchRef.current = true;
        const ids = Array.from(activePointersRef.current.keys()).slice(0, 2) as [number, number];
        pinchPointerIdsRef.current = ids;
        const p1 = activePointersRef.current.get(ids[0])!;
        const p2 = activePointersRef.current.get(ids[1])!;
        pinchStartRef.current = {
          camera: { ...cameraRef.current },
          p1: { x: p1.x, y: p1.y },
          p2: { x: p2.x, y: p2.y },
        };
        setActiveHud(null);
      }
    },
    [cancelDragAndPan]
  );

  // Stable between renders while the view is unchanged, so the map does not rebuild its scene
  // on every pointer move or poll
  const model = useMemo(() => (mapView ? toRenderModel(mapView, 800, 800) : null), [mapView]);
  cardDragModelRef.current = model;

  // Planet interactions
  const handlePlanetClick = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (justFinishedPinchRef.current || justFinishedDragRef.current) return;
      if (viewingPastRef.current) return; // a past round is shown: no order input

      // When multiple planet hit areas overlap on coarse pointers, the closer planet to the tap wins
      let resolvedPlanetId = planetId;
      if (model) {
        const svg = document.getElementById("game-map-overlay") as unknown as SVGSVGElement | null;
        const worldG = document.getElementById("camera-world-group") as unknown as SVGGElement | null;
        if (svg && worldG) {
          const pt = svg.createSVGPoint();
          pt.x = evt.clientX;
          pt.y = evt.clientY;
          const ctm = worldG.getScreenCTM();
          if (ctm) {
            const worldPt = pt.matrixTransform(ctm.inverse());
            const isCoarse =
              typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
            const closest = findClosestPlanetAtPoint(
              model.planets,
              worldPt.x,
              worldPt.y,
              mapViewportSize,
              camera.zoom,
              isCoarse
            );
            if (closest) resolvedPlanetId = closest.id;
          }
        }
      }

      // A card play waiting for a planet target takes the click (DDR-004)
      if (cardTargeting && view && orderDraft) {
        const need = nextCardTarget(cardTargeting);
        // Deep Space: the end of a flight arrow lies on the target planet (DDR-010 §7)
        if (nextTargetKind(view, cardTargeting) === "fleet") {
          const world = eventToWorld(evt);
          pickCardFleet(world ? cardRefAt(cardSpotsRef.current, world.x, world.y) : null);
          return;
        }
        if (need && need.target !== "handCard") {
          const err = cardTargetError(view, orderDraft.orders, cardTargeting, resolvedPlanetId);
          if (err) handleOrderError(err);
          else advanceCardPlay({ ...cardTargeting, targets: { ...cardTargeting.targets, [need.id]: resolvedPlanetId } });
          return;
        }
      }

      // Deep Space: a stranded fleet waits for its new target (DDR-010 §4); a fleet in flight
      // only showed its info
      if (selectedFleetId && view && orderDraft) {
        if (view.fleets.find((f) => f.id === selectedFleetId)?.stranded) {
          const res = setFlyOrder(orderDraft, view, selectedFleetId, resolvedPlanetId);
          if (res.success) handleOrdersChanged(res.nextState);
          else handleOrderError(res.error || "Fly order failed");
          clearSelection();
          return;
        }
        setSelectedFleetId(null);
      }

      // A click on a planet also folds an expanded order arrow (T95)
      setExpandedArrowKey(null);
      if (selectedPlanetId === resolvedPlanetId) {
        clearSelection();
        return;
      }

      if (
        view &&
        selectedPlanetId &&
        (view.planets[selectedPlanetId]?.ownerId === playerId || isMySiegeOrigin(view, playerId, selectedPlanetId)) &&
        resolvedPlanetId !== selectedPlanetId
      ) {
        const reachable = getReachablePlanetIds(view, selectedPlanetId);
        if (reachable.includes(resolvedPlanetId)) {
          dispatchMove(selectedPlanetId, resolvedPlanetId, evt);
          return;
        }
      }

      setActiveHud(null);
      setSelectedPlanetId(resolvedPlanetId);
    },
    [
      selectedPlanetId,
      view,
      playerId,
      dispatchMove,
      clearSelection,
      model,
      mapViewportSize,
      camera.zoom,
      cardTargeting,
      orderDraft,
      advanceCardPlay,
      handleOrderError,
      selectedFleetId,
      handleOrdersChanged,
      pickCardFleet,
    ]
  );

  const handlePlanetPointerDown = useCallback(
    (evt: PointerEvent, planetId: string) => {
      trackPointerDown(evt);
      if (activePointersRef.current.size >= 2) {
        return;
      }
      if (!view) return;
      if (view.planets[planetId]?.ownerId !== playerId && !isMySiegeOrigin(view, playerId, planetId)) return;
      if (viewingPastRef.current) return; // a past round is shown: no order input
      dragOriginIdRef.current = planetId;
      dragMovedRef.current = false;
      dragStartPosRef.current = { x: evt.clientX, y: evt.clientY };
    },
    [view, playerId, trackPointerDown]
  );

  // Deep Space (DDR-010 §4): a stranded fleet is dragged to its new target
  const handleFleetPointerDown = useCallback(
    (evt: PointerEvent, fleetId: string) => {
      trackPointerDown(evt);
      if (activePointersRef.current.size >= 2 || viewingPastRef.current || !view?.deepSpace) return;
      fleetDragIdRef.current = fleetId;
      dragMovedRef.current = false;
      dragStartPosRef.current = { x: evt.clientX, y: evt.clientY };
    },
    [view, trackPointerDown]
  );

  // Deep Space (DDR-010 §4): the end handle of a queued flight to a point; key "send:<origin>|<target>" or "fly:<fleet>|<target>"
  const handlePointOrderPointerDown = useCallback(
    (evt: PointerEvent, key: string) => {
      trackPointerDown(evt);
      if (activePointersRef.current.size >= 2 || viewingPastRef.current) return;
      const colon = key.indexOf(":");
      const kind = key.slice(0, colon) === "fly" ? "fly" : "send";
      const [id = "", oldTarget = ""] = key.slice(colon + 1).split("|");
      handleDragRef.current = { key, kind, originId: kind === "send" ? id : "", fleetId: kind === "fly" ? id : "", oldTarget };
      dragMovedRef.current = false;
      dragStartPosRef.current = { x: evt.clientX, y: evt.clientY };
    },
    [trackPointerDown]
  );

  const handlePointerMove = useCallback(
    (evt: PointerEvent) => {
      if (activePointersRef.current.has(evt.pointerId)) {
        activePointersRef.current.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
      }

      // Two-finger pinch gesture (pinch-to-zoom + two-finger pan)
      if (activePointersRef.current.size >= 2 && pinchStartRef.current && pinchPointerIdsRef.current) {
        const [id1, id2] = pinchPointerIdsRef.current;
        const currP1 = activePointersRef.current.get(id1);
        const currP2 = activePointersRef.current.get(id2);
        if (currP1 && currP2) {
          const wrapper = viewportWrapperRef.current;
          const rect = wrapper?.getBoundingClientRect() || { left: 0, top: 0 };
          // pinchCamera works in the centred square (SVG unit 0 at its corner): shift by its offset
          const frame = mapFrameRef.current;
          const off = squareOffset(frame);
          const rel = (p: { x: number; y: number }) => ({ x: p.x - rect.left - off.x, y: p.y - rect.top - off.y });
          const next = pinchCamera(
            pinchStartRef.current.camera,
            rel(pinchStartRef.current.p1),
            rel(pinchStartRef.current.p2),
            rel(currP1),
            rel(currP2),
            frameSide(frame),
            800
          );
          setCamera(next);
        }
        return;
      }

      // Deep Space: the end of a queued flight to a point follows the pointer (DDR-010 §4)
      if (handleDragRef.current && view && model) {
        const moved = Math.hypot(evt.clientX - dragStartPosRef.current.x, evt.clientY - dragStartPosRef.current.y);
        if (!dragMovedRef.current && moved <= 4) return;
        dragMovedRef.current = true;
        const w = eventToWorld(evt);
        if (!w) return;
        const drag = handleDragRef.current;
        const target = deepTargetAt(view, model, w.x, w.y, mapViewportSize, camera.zoom, isCoarsePointer());
        setPointDrag({ key: drag.key, oldTarget: drag.oldTarget, x: w.x, y: w.y, target });
        return;
      }

      if ((dragOriginIdRef.current || fleetDragIdRef.current) && view) {
        const dist = Math.hypot(
          evt.clientX - dragStartPosRef.current.x,
          evt.clientY - dragStartPosRef.current.y
        );
        if (dist > 6) {
          dragMovedRef.current = true;
          const fleetId = fleetDragIdRef.current;
          if (fleetId) {
            if (selectedFleetId !== fleetId) {
              setSelectedPlanetId(null);
              setSelectedFleetId(fleetId);
            }
          } else if (selectedPlanetId !== dragOriginIdRef.current) {
            setSelectedPlanetId(dragOriginIdRef.current);
          }

          const model = toRenderModel(view, 800, 800);
          const fleet = fleetId ? view.fleets.find((f) => f.id === fleetId) : undefined;
          const fleetAt = fleet ? fleetPoint(fleet) : null;
          const originPlanet = fleetAt
            ? toWorld(model, fleetAt)
            : model.planets.find((p) => p.id === dragOriginIdRef.current);
          const dragTrajectoryGroup = document.getElementById("drag-trajectory-group");
          const dragLineGlow = document.getElementById("drag-line-glow") as SVGLineElement | null;
          const dragLine = document.getElementById("drag-line") as SVGLineElement | null;
          const dragTargetIndicator = document.getElementById("drag-target-indicator") as SVGCircleElement | null;
          const svg = document.getElementById("game-map-overlay") as unknown as SVGSVGElement | null;
          const worldG = document.getElementById("camera-world-group") as unknown as SVGGElement | null;
          if (originPlanet && dragLine && svg && worldG) {
            const pt = svg.createSVGPoint();
            pt.x = evt.clientX;
            pt.y = evt.clientY;
            const ctm = worldG.getScreenCTM();
            const worldPt = ctm ? pt.matrixTransform(ctm.inverse()) : { x: evt.clientX, y: evt.clientY };
            if (dragLineGlow) {
              dragLineGlow.setAttribute("x1", String(originPlanet.x));
              dragLineGlow.setAttribute("y1", String(originPlanet.y));
              dragLineGlow.setAttribute("x2", String(worldPt.x));
              dragLineGlow.setAttribute("y2", String(worldPt.y));
            }
            dragLine.setAttribute("x1", String(originPlanet.x));
            dragLine.setAttribute("y1", String(originPlanet.y));
            dragLine.setAttribute("x2", String(worldPt.x));
            dragLine.setAttribute("y2", String(worldPt.y));
            // Deep Space: the target under the pointer and the flight's rounds (DDR-010 §2, §4)
            const deep = view.deepSpace
              ? deepTargetAt(view, model, worldPt.x, worldPt.y, mapViewportSize, camera.zoom, isCoarsePointer())
              : null;
            if (dragTargetIndicator) {
              dragTargetIndicator.setAttribute("cx", String(deep?.toPlanet ? deep.x : worldPt.x));
              dragTargetIndicator.setAttribute("cy", String(deep?.toPlanet ? deep.y : worldPt.y));
            }
            const label = document.getElementById("drag-rounds-label");
            if (label) {
              let text: string | null = null;
              let warn = false;
              if (deep && !deep.onMap) {
                text = "off the map";
                warn = true;
              } else if (deep && deep.id !== dragOriginIdRef.current) {
                const from = fleetAt ?? view.planets[dragOriginIdRef.current ?? ""]?.position;
                const preview = from
                  ? flightPreview(
                      view,
                      from,
                      deep.point,
                      deep.toPlanet,
                      fleet
                        ? { supply: fleet.supply ?? 0 }
                        : { onLane: deep.toPlanet && isLaneFlight(view, dragOriginIdRef.current ?? "", deep.id) }
                    )
                  : null;
                if (preview) {
                  text = preview.label;
                  warn = preview.outOfSupplies || preview.tooFar;
                }
              }
              writeDragLabel(label, worldPt.x, worldPt.y, text, warn, Math.max(1, labelScaleRef.current));
            }
            // The line is hidden when a drag ends; show it again
            dragLine.style.display = "";
            if (dragTrajectoryGroup) {
              dragTrajectoryGroup.style.display = "block";
            }
          }
        }
      } else if (isPanningRef.current) {
        // The button was released somewhere we never heard about (context menu, window
        // blur, ...). Stop instead of letting the map follow a button-less pointer.
        if (evt.buttons === 0) {
          isPanningRef.current = false;
          return;
        }
        const dx = evt.clientX - panStartRef.current.clientX;
        const dy = evt.clientY - panStartRef.current.clientY;
        // Dead zone: a click with a little hand jitter must stay a click and not nudge the map.
        if (!panMovedRef.current && Math.hypot(dx, dy) < PAN_DRAG_THRESHOLD_PX) {
          return;
        }
        panMovedRef.current = true;
        const scale = unitsPerPx(mapFrameRef.current);
        setCamera((prev) => ({
          ...prev,
          panX: panStartRef.current.panX + dx * scale,
          panY: panStartRef.current.panY + dy * scale,
        }));
      }
    },
    [view, model, selectedPlanetId, selectedFleetId, mapViewportSize, camera.zoom]
  );

  const handlePointerUp = useCallback(
    (evt: PointerEvent) => {
      activePointersRef.current.delete(evt.pointerId);
      if (pinchStartRef.current) {
        pinchStartRef.current = null;
        pinchPointerIdsRef.current = null;
        justFinishedPinchRef.current = true;
        setTimeout(() => {
          justFinishedPinchRef.current = false;
        }, 120);
        return;
      }

      if (activePointersRef.current.size > 0) {
        cancelDragAndPan();
        return;
      }

      const dragTrajectoryGroup = document.getElementById("drag-trajectory-group");
      if (dragTrajectoryGroup) dragTrajectoryGroup.style.display = "none";
      const dragLine = document.getElementById("drag-line");
      if (dragLine) dragLine.style.display = "none";

      // Deep Space (DDR-010 §4): the end of a queued point flight was moved, or a stranded fleet
      // was dragged to its new target
      const handleDrag = handleDragRef.current;
      const fleetDrag = fleetDragIdRef.current;
      if (handleDrag || fleetDrag) {
        handleDragRef.current = null;
        fleetDragIdRef.current = null;
        setPointDrag(null);
        if (dragMovedRef.current && view && model && orderDraft) {
          justFinishedDragRef.current = true;
          setTimeout(() => {
            justFinishedDragRef.current = false;
          }, 80);
          const w = eventToWorld(evt);
          const target = w ? deepTargetAt(view, model, w.x, w.y, mapViewportSize, camera.zoom, isCoarsePointer()) : null;
          if (target && !target.onMap) {
            handleOrderError("That point is off the map");
          } else if (target && (!handleDrag || target.id !== handleDrag.originId)) {
            const res =
              handleDrag && handleDrag.kind === "send"
                ? retargetSendOrders(orderDraft, view, handleDrag.originId, handleDrag.oldTarget, target.id)
                : setFlyOrder(orderDraft, view, handleDrag?.fleetId ?? fleetDrag ?? "", target.id);
            if (res.success) handleOrdersChanged(res.nextState);
            else handleOrderError(res.error || "Order failed");
            if (fleetDrag) clearSelection();
          }
        }
        isPanningRef.current = false;
        dragMovedRef.current = false;
        return;
      }

      if (dragOriginIdRef.current && dragMovedRef.current && view) {
        justFinishedDragRef.current = true;
        setTimeout(() => {
          justFinishedDragRef.current = false;
        }, 80);

        const targetEl = (document.elementFromPoint(evt.clientX, evt.clientY) as HTMLElement | null)?.closest(
          "[data-planet-id]"
        );
        let dropTargetId = targetEl?.getAttribute("data-planet-id");

        if (view.deepSpace && model) {
          // Deep Space (DDR-010 §4): a drop on or right next to a found planet targets it, any
          // other drop on the map the point in space there
          const w = eventToWorld(evt);
          const target = w ? deepTargetAt(view, model, w.x, w.y, mapViewportSize, camera.zoom, isCoarsePointer()) : null;
          dropTargetId = target?.onMap ? target.id : null;
        } else if (model && dropTargetId) {
          const svg = document.getElementById("game-map-overlay") as unknown as SVGSVGElement | null;
          const worldG = document.getElementById("camera-world-group") as unknown as SVGGElement | null;
          if (svg && worldG) {
            const pt = svg.createSVGPoint();
            pt.x = evt.clientX;
            pt.y = evt.clientY;
            const ctm = worldG.getScreenCTM();
            if (ctm) {
              const worldPt = pt.matrixTransform(ctm.inverse());
              const isCoarse =
                typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
              const closest = findClosestPlanetAtPoint(
                model.planets,
                worldPt.x,
                worldPt.y,
                mapViewportSize,
                camera.zoom,
                isCoarse
              );
              if (closest) dropTargetId = closest.id;
            }
          }
        }

        // Deep Space: a flight longer than the room allows is refused at the drop (owner Q30)
        const tooFar =
          view.deepSpace && dropTargetId && dropTargetId !== dragOriginIdRef.current
            ? flightTooFar(view, view.planets[dragOriginIdRef.current]?.position, dropTargetId)
            : null;
        if (tooFar) {
          handleOrderError(tooFar);
          clearSelection();
        } else if (dropTargetId && dropTargetId !== dragOriginIdRef.current) {
          const reachable = getReachablePlanetIds(view, dragOriginIdRef.current);
          if (reachable.includes(dropTargetId) || (view.deepSpace && parsePointTarget(dropTargetId))) {
            dispatchMove(dragOriginIdRef.current, dropTargetId, evt);
          } else {
            clearSelection();
          }
        } else {
          clearSelection();
        }
      }

      isPanningRef.current = false;
      dragOriginIdRef.current = null;
      dragMovedRef.current = false;
    },
    [
      view,
      model,
      orderDraft,
      mapViewportSize,
      camera.zoom,
      dispatchMove,
      clearSelection,
      cancelDragAndPan,
      handleOrdersChanged,
      handleOrderError,
    ]
  );

  const handlePointerCancel = useCallback(
    (evt: PointerEvent) => {
      activePointersRef.current.delete(evt.pointerId);
      if (pinchStartRef.current) {
        pinchStartRef.current = null;
        pinchPointerIdsRef.current = null;
        justFinishedPinchRef.current = true;
        setTimeout(() => {
          justFinishedPinchRef.current = false;
        }, 120);
      }
      cancelDragAndPan();
    },
    [cancelDragAndPan]
  );

  // Zoom and Camera Controls
  const handleZoomIn = useCallback(() => {
    setActiveHud(null);
    setCamera((c) => calculateZoom(c, 400, 400, 1.25));
  }, []);

  const handleZoomOut = useCallback(() => {
    setActiveHud(null);
    setCamera((c) => calculateZoom(c, 400, 400, 1 / 1.25));
  }, []);

  const handleResetView = useCallback(() => {
    setActiveHud(null);
    setCamera(defaultCameraForLayout(layout !== "wide"));
  }, [layout]);

  const handleOverlayWheel = useCallback(
    (evt: WheelEvent) => {
      evt.preventDefault();
      if (evt.deltaY === 0) return;
      setActiveHud(null);
      const wrapper = viewportWrapperRef.current;
      const rect = wrapper?.getBoundingClientRect() || { left: 0, top: 0 };
      const { x: focalX, y: focalY } = screenToSvg(mapFrameRef.current, evt.clientX - rect.left, evt.clientY - rect.top);
      // Scale with the wheel delta: a trackpad sends many tiny events and a fixed step per
      // event made it zoom to the limit within a single two-finger swipe.
      const factor = wheelZoomFactor(evt.deltaY, evt.deltaMode, evt.ctrlKey);
      setCamera((c) => calculateZoom(c, focalX, focalY, factor));
    },
    []
  );

  // Keyboard navigation shortcuts (+ / - for zoom, 0 / R for reset, Esc for cancel)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === "0" || e.key.toLowerCase() === "r") {
        e.preventDefault();
        handleResetView();
      } else if (e.key.toLowerCase() === "p" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        togglePerf();
      } else if (e.key.toLowerCase() === "e" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleExpandAllArrows();
      } else if (e.key.toLowerCase() === "l" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleDrawer("log");
      } else if (e.key.toLowerCase() === "o" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleDrawer("orders");
      } else if (e.key === "Escape") {
        e.preventDefault();
        setActiveHud(null);
        clearSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleZoomIn, handleZoomOut, handleResetView, clearSelection, togglePerf, toggleExpandAllArrows, toggleDrawer]);

  const handleBackgroundPointerDown = useCallback(
    (evt: PointerEvent) => {
      trackPointerDown(evt);
      if (activePointersRef.current.size >= 2) {
        return;
      }
      // Left or middle button only. Right-click opens the context menu and its release is
      // never delivered to the page, which used to leave the map stuck to the pointer.
      if (evt.button !== 0 && evt.button !== 1) return;
      setActiveHud(null);
      isPanningRef.current = true;
      panMovedRef.current = false;
      panStartRef.current = {
        clientX: evt.clientX,
        clientY: evt.clientY,
        panX: cameraRef.current.panX,
        panY: cameraRef.current.panY,
      };
      (evt.currentTarget as HTMLElement | SVGElement).setPointerCapture?.(evt.pointerId);
    },
    [trackPointerDown]
  );

  const handleBackgroundClick = useCallback(() => {
    if (justFinishedPinchRef.current || panMovedRef.current) return;
    clearSelection();
  }, [clearSelection]);

  const handleFleetClick = useCallback(
    (evt: MouseEvent, fleetId: string) => {
      evt.stopPropagation();
      if (viewingPastRef.current || justFinishedPinchRef.current || justFinishedDragRef.current) return;
      // An Assault card waiting for its fleet (DDR-010 §7)
      if (pickCardFleet(fleetRef(fleetId))) return;
      setActiveHud(null);
      setSelectedPlanetId(null);
      setSelectedFleetId((prev) => (prev === fleetId ? null : fleetId));
    },
    [pickCardFleet]
  );

  const handleQuickSurvey = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (!orderDraft || !view) return;
      const res = toggleSurveyOrder(orderDraft, view, planetId);
      if (res.success) handleOrdersChanged(res.nextState);
      else handleOrderError(res.error || "Survey order failed");
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError]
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
        handleOrderError(res.error || "Generate order failed");
      }
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError]
  );

  const handleQuickScan = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (!orderDraft || !view) return;
      const res = toggleOrSwitchBubbleAction(orderDraft, view, planetId, "SCAN");
      if (res.success) {
        handleOrdersChanged(res.nextState);
      } else {
        handleOrderError(res.error || "Scan order failed");
      }
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError]
  );

  const handleQuickBubbleContextMenu = useCallback(
    (evt: MouseEvent, planetId: string, type: "GENERATE" | "SCAN") => {
      evt.preventDefault();
      evt.stopPropagation();
      if (!orderDraft) return;
      if (type === "SCAN") {
        const scanIdx = orderDraft.orders.findIndex(
          (o) => o.planetId === planetId && o.type === "SCAN"
        );
        if (scanIdx !== -1) {
          handleOrdersChanged(removeDraftOrder(orderDraft, scanIdx));
        }
      } else {
        const res = decrementGenerateAction(orderDraft, planetId);
        if (res.success) {
          handleOrdersChanged(res.nextState);
        }
      }
    },
    [orderDraft, handleOrdersChanged]
  );

  // −/+/× on a planned-order arrow
  const handleAdjustSend = useCallback(
    (fromId: string, toId: string, delta: 1 | -1, evt: MouseEvent) => {
      evt.stopPropagation();
      if (!orderDraft || !view) return;
      const res = adjustSendForces(orderDraft, view, fromId, toId, delta);
      if (res.success) handleOrdersChanged(res.nextState);
    },
    [orderDraft, view, handleOrdersChanged]
  );
  const handleToggleArrow = useCallback((arrowKey: string | null, evt: MouseEvent) => {
    evt.stopPropagation();
    setActiveHud(null);
    setExpandedArrowKey((current) => (arrowKey === null || current === arrowKey ? null : arrowKey));
  }, []);
  const handleRemoveSend = useCallback(
    (fromId: string, toId: string, evt: MouseEvent, kind: OrderArrowKind) => {
      evt.stopPropagation();
      if (!orderDraft) return;
      handleOrdersChanged(
        kind === "retreat" ? removeRetreatOrder(orderDraft, fromId) : removeSendRoute(orderDraft, fromId, toId)
      );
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
        handleOrderError(res.error || "Generate increment failed");
      }
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError]
  );

  const handleQuickBubbleDecrement = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (!orderDraft) return;
      const res = decrementGenerateAction(orderDraft, planetId);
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
        const res = decrementGenerateAction(orderDraft, planetId);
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
        soundEngine.click();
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

  const reachableIds = useMemo(
    () =>
      selectedPlanetId && view?.planets[selectedPlanetId]?.ownerId === playerId
        ? new Set(getReachablePlanetIds(view, selectedPlanetId))
        : new Set<string>(),
    [selectedPlanetId, view, playerId]
  );

  // The SVG viewBox of the whole map area and the board part on screen, for popups (T97)
  const mapViewBox = frameViewBox(mapFrame);
  const visibleBounds = visibleWorldBounds(mapFrame, camera);
  // The player's icon size option (T93) scales popups, badges, arrows and replay labels
  const iconScale = playerOptions.iconScale;
  // Popups, badges, arrows and labels grow and shrink with the zoom within limits (T98)
  const coarsePointer =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const currentBubbleScale = mapBubbleScale(mapViewportSize, camera.zoom, coarsePointer) * iconScale;
  const feedbackLabelScale = mapLabelScale(mapViewportSize, camera.zoom) * iconScale;
  const planetPoints: Record<string, PlanetPoint> = {};
  for (const p of model?.planets ?? []) planetPoints[p.id] = { x: p.x, y: p.y, radius: p.radius };
  // Deep Space: drafted flights to points in space get a point too, so their arrows show (DDR-010 §4)
  if (model && view?.deepSpace) {
    // A DEV history round (pastRound) shows every player's orders of that round instead
    const shownOrders = pastRound ? Object.values(pastRound.orders).flatMap((list) => list ?? []) : (orderDraft?.orders ?? []);
    for (const o of shownOrders) {
      if (o.type !== "SEND_FORCES" && o.type !== "FLY") continue;
      const point = parsePointTarget(o.toPlanetId);
      if (point) planetPoints[o.toPlanetId] = { ...toWorld(model, point), radius: 4 };
    }
    // The end being dragged follows the pointer, so its arrow does too
    if (pointDrag && planetPoints[pointDrag.oldTarget]) planetPoints[pointDrag.oldTarget] = { x: pointDrag.x, y: pointDrag.y, radius: 4 };
  }
  const deepFleets = view && model && !pastRound ? fleetMarkers(view, model, orderDraft?.orders ?? []) : [];
  const rangeHintOverlay = view?.deepSpace && model && !pastRound ? rangeOverlay(view, model) : null;
  labelScaleRef.current = feedbackLabelScale;
  const deepFlyTargets = (orderDraft?.orders ?? []).flatMap((o) => {
    if (o.type !== "FLY") return [];
    const to = planetPoints[o.toPlanetId];
    return to ? [{ fleetId: o.fleetId, x: to.x, y: to.y }] : [];
  });
  // Deep Space: the ends of queued flights to points (drag handles) and the rounds of every flight
  // to a point and every Fly order (DDR-010 §4)
  const pointHandles: PointOrderHandle[] = [];
  if (view?.deepSpace && model && orderDraft && !pastRound) {
    const seen = new Set<string>();
    for (const o of orderDraft.orders) {
      if (o.type !== "SEND_FORCES" && o.type !== "FLY") continue;
      const fly = o.type === "FLY";
      const key = fly ? `fly:${o.fleetId}|${o.toPlanetId}` : `send:${o.planetId}|${o.toPlanetId}`;
      const point = parsePointTarget(o.toPlanetId);
      if (seen.has(key) || (!point && !fly)) continue;
      seen.add(key);
      const end = planetPoints[o.toPlanetId];
      const fleet = fly ? view.fleets.find((f) => f.id === o.fleetId) : undefined;
      const from = fleet ? fleetPoint(fleet) : view.planets[o.planetId]?.position;
      if (!end || !from) continue;
      // While dragged: the target under the pointer (a planet snaps to its centre)
      const live = pointDrag?.key === key ? pointDrag.target : null;
      const to = live ? live.point : (point ?? view.planets[o.toPlanetId]?.position);
      if (!to) continue;
      const toPlanet = live ? live.toPlanet : !point;
      const preview = live && !live.onMap ? null : flightPreview(view, from, to, toPlanet, fleet ? { supply: fleet.supply ?? 0 } : {});
      pointHandles.push({
        key,
        x: end.x,
        y: end.y,
        radius: point ? 0 : end.radius,
        label: live && !live.onMap ? "off the map" : (preview?.label ?? ""),
        warn: (live ? !live.onMap : false) || (preview?.outOfSupplies ?? false) || (preview?.tooFar ?? false),
        draggable: !!point,
        ...(fly ? {} : { cardTarget: lastSendRef(orderDraft.orders, o.planetId, o.toPlanetId) }),
      });
    }
  }
  const deepRings = view && model && selectedPlanetId && view.planets[selectedPlanetId]?.ownerId === playerId ? rangeRings(view, model) : null;
  // Valid drop / target planets while a card is dragged or waits for a planet (SPEC §3.8.1)
  const highlightTargeting =
    cardDrag?.mode === "play" && !cardDrag.returning
      ? { cardId: cardDrag.cardId, targets: {} }
      : cardTargeting && nextCardTarget(cardTargeting)?.target !== "handCard"
        ? cardTargeting
        : null;
  const dropHighlights =
    highlightTargeting && view && orderDraft && nextCardTarget(highlightTargeting)
      ? validCardTargets(view, orderDraft.orders, highlightTargeting)
      : null;
  const plannedMarkers =
    pastRound && pastView
      ? pastBoard?.showOrders
        ? historyOrderMarkers(pastRound, pastView, planetPoints, historyRecord?.config.generateBonus ?? 2)
        : { arrows: [], badges: [] }
      : view && orderDraft
      ? buildOrderMarkers(orderDraft.orders, view, planetPoints, currentConfig?.generateBonus ?? 2)
      : { arrows: [], badges: [] };
  const isCoarse =
    typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  // Deep Space (DDR-010 §7): own fleets and flight arrows (disc and end) take Assault cards
  const cardSpots: CardRefSpot[] =
    view?.deepSpace && !pastRound
      ? cardRefSpots(deepFleets, plannedMarkers.arrows, {
          fleet: fleetHitRadius(feedbackLabelScale),
          disc: (COMPACT_R + 6) * feedbackLabelScale,
          end: 12 * feedbackLabelScale,
        })
      : [];
  cardSpotsRef.current = cardSpots;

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
          getPlanetGenerateCount(orderDraft, selectedPlanetId!),
          currentBubbleScale,
          hasPlanetScanOrder(orderDraft, selectedPlanetId!),
          visibleBounds
        ).map((bubble) => {
          // Grey out actions the rules forbid on this planet right now (DDR-003)
          const reason =
            bubble.type === "GENERATE"
              ? getPlanetGenerateCount(orderDraft, selectedPlanetId!) > 0
                ? null
                : generateBlockedReason(orderDraft, view!, selectedPlanetId!)
              : scanBlockedReason(view!, selectedPlanetId!);
          return reason ? { ...bubble, disabled: true, tooltip: reason } : bubble;
        })
      : [];
  if (view?.deepSpace && selectedRenderPlanet && orderDraft && actionBubbles.length > 0) {
    const active = orderDraft.orders.some((o) => o.type === "SURVEY" && o.planetId === selectedPlanetId);
    const survey = surveyBubble(actionBubbles, selectedRenderPlanet.y, active, currentBubbleScale);
    const reason = active ? null : scanBlockedReason(view, selectedPlanetId!);
    if (survey) actionBubbles.push(reason ? { ...survey, disabled: true, tooltip: reason.replace("scan", "survey") } : survey);
  }

  const actionPopupClose =
    selectedRenderPlanet && actionBubbles.length > 0
      ? actionPopupCloseAnchor(actionBubbles, selectedRenderPlanet.y, currentBubbleScale)
      : null;

  const logRounds: LogRound[] = view
    ? buildEventLog(sessionState?.eventLog ?? [], {
        players: view.players,
        dev: devView || sessionState?.spectating === true,
      })
    : [];

  const isLobbyMode =
    isViewingLobby ||
    !sessionState ||
    sessionState.roundInfo?.status === "lobby" ||
    lobbyData?.status === "lobby" ||
    !currentGameId;

  // Badge on the log's drawer tab for log events that arrived while the drawer was closed
  const eventTotal = sessionState ? sessionState.eventLog.length : null;
  const openDrawerTab = visibleDrawerTab(drawerTab, layout === "wide");
  const logVisible = isLobbyMode || openDrawerTab === "log";
  const seenEvents =
    eventTotal === null ? null : nextSeenEventCount(seenEventCount, eventTotal, logVisible);
  useEffect(() => {
    if (seenEvents !== seenEventCount) setSeenEventCount(seenEvents);
  }, [seenEvents, seenEventCount]);
  const newLogEvents = eventTotal === null ? 0 : newEventBadge(seenEvents, eventTotal);

  // Where the floating card bar sits in the map column: measured without its slide-in transform
  useLayoutEffect(() => {
    const bar = cardBarEl;
    const column = bar?.parentElement;
    if (!bar || !column) {
      setCardBarRoom(NO_CARD_BAR_CLEARANCE);
      return;
    }
    const measure = () => {
      const bottom = column.clientHeight - (bar.offsetTop + bar.offsetHeight);
      const next = cardBarClearance(column.clientWidth, {
        left: bar.offsetLeft,
        width: bar.offsetWidth,
        height: bar.offsetHeight,
        bottom,
      });
      setCardBarRoom((prev) =>
        prev.inset === next.inset && prev.liftLeft === next.liftLeft && prev.liftRight === next.liftRight ? prev : next
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    ro.observe(column);
    return () => ro.disconnect();
  }, [cardBarEl, openDrawerTab]);

  const closeHelp = useCallback(() => setHelpOpen(false), []);
  const closeGallery = useCallback(() => setGalleryOpen(false), []);
  // Card gallery (DDR-004): the room's decks in the lobby, the own piles in a game
  const galleryDialog = galleryOpen ? (
    <CardGallery
      tabs={
        isLobbyMode || !view?.cards
          ? lobbyGalleryTabs(currentConfig?.startingDeck ?? DEFAULT_STARTING_DECK, currentConfig?.marketDeck ?? DEFAULT_MARKET_DECK)
          : gameGalleryTabs(view)
      }
      onClose={closeGallery}
      zoom={zoomHandlers}
    />
  ) : null;
  const zoomDialog = cardZoom ? (
    <CardZoom
      zoom={cardZoom}
      onClose={closeCardZoom}
      onDiscard={
        !isLobbyMode && view?.cards && orderDraft && !isReady && !pastRound
          ? (cardId, slot) => {
              setCardZoom(null);
              const res = addDiscardCardOrder(orderDraft, view, cardId, slot);
              if (res.success) handleOrdersChanged(res.nextState);
              else handleOrderError(res.error || "Discard failed");
            }
          : undefined
      }
    />
  ) : null;
  const helpDialog = helpOpen ? <HowToPlay config={currentConfig} onClose={closeHelp} /> : null;
  const optionsDialog = optionsOpen ? (
    <PlayerOptionsDialog options={playerOptions} onChange={updatePlayerOptions} onClose={closeOptions} />
  ) : null;

  if (isLobbyMode) {
    return (
      <>
        <Lobby
          gameId={currentGameId}
          currentSeatId={currentSeatId}
          currentName={currentCommanderName}
          creatorSeatId={lobbyData?.creatorSeatId ?? "player-1"}
          matchInProgress={lobbyData?.status === "in_progress"}
          seats={lobbyData?.seats ?? {}}
          config={currentConfig}
          mapPreview={lobbyData?.mapPreview}
          devMode={lobbyData?.devMode ?? false}
          onCreateGame={handleCreateGame}
          onJoin={handleLobbyJoin}
          onClaimSlot={handleClaimSlot}
          onToggleSlot={handleLobbyToggleSlot}
          onKickPlayer={handleKickPlayer}
          onBotAction={handleBotAction}
          onToggleLobbyReady={handleToggleLobbyReady}
          onUpdateConfig={handleLobbyUpdateConfig}
          onStartGame={handleLobbyStartGame}
          onRejoinGame={handleRejoinGame}
          onLeavePermanently={handleLeavePermanently}
          onShowHelp={() => setHelpOpen(true)}
          onShowOptions={() => setOptionsOpen(true)}
          onShowCards={() => setGalleryOpen(true)}
          onlineSeatIds={lobbyData?.onlineSeatIds}
          offeredSeat={offeredSeat ? { seatId: offeredSeat.seatId, name: offeredSeat.name } : null}
          onContinueAsSeat={handleContinueAsSeat}
          onDismissSeatOffer={handleDismissSeatOffer}
        />
        {helpDialog}
        {galleryDialog}
        {zoomDialog}
        {optionsDialog}
      </>
    );
  }

  // Card bar under the map on wide screens (SPEC §3.8.1); phones keep the cards in the sidebar
  const cardBarOn = layout === "wide";
  const cardBarShown = cardBarOn && !!view?.cards && !!orderDraft;
  const marketPanelShown = cardBarShown;
  const cardPanelProps = (v: PlayerView, draft: NonNullable<typeof orderDraft>) => ({
    view: v,
    orders: draft.orders,
    targeting: cardTargeting,
    onHandCard: handleHandCard,
    onBuy: handleBuyCard,
    onCancelTargeting: () => setCardTargeting(null),
    onDiscardSelected: handleDiscardSelected,
    readOnly: !!pastRound || (sessionState?.roundInfo.isGameOver ?? false),
    onCardPointerDown: (cardId: string, slot: number, evt: PointerEvent) => startCardDrag("play", cardId, evt, slot),
    onUndo: (index: number) => {
      if (orderDraft && !isReady) handleOrdersChanged(undoCardOrder(orderDraft, index));
    },
    locked: isReady,
    zoom: zoomHandlers,
    motion: cardMotion,
  });

  // Planet orders, mission queue and the DEV game history: the orders drawer on wide screens
  // (owner feedback 2026-12-17), the bottom sheet / side panel on phones
  const ordersPanels = (
    <>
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
            else handleOrderError(res.error || "Generate failed");
          }
        }}
        onScan={() => {
          if (orderDraft && view && selectedPlanetId) {
            const res = toggleOrSwitchBubbleAction(orderDraft, view, selectedPlanetId, "SCAN");
            if (res.success) handleOrdersChanged(res.nextState);
            else handleOrderError(res.error || "Scan failed");
          }
        }}
        onSendForces={(targetId, amount) => {
          if (selectedPlanetId) {
            applySendForces(selectedPlanetId, targetId, amount);
          }
        }}
        retreatQueued={
          !!selectedPlanetId &&
          !!orderDraft?.orders.some((o) => o.type === "RETREAT" && o.planetId === selectedPlanetId)
        }
        onRetreat={(targetId) => {
          if (orderDraft && view && selectedPlanetId && !viewingPastRef.current) {
            const res = addRetreatOrder(orderDraft, view, selectedPlanetId, targetId);
            if (res.success) handleOrdersChanged(res.nextState);
            else handleOrderError(res.error || "Retreat failed");
          }
        }}
      />

      <PendingOrders
        orders={orderDraft?.orders ?? []}
        view={view}
        onRemoveOrder={(idx) => {
          if (orderDraft) {
            const updated = removeDraftOrder(orderDraft, idx);
            handleOrdersChanged(updated);
          }
        }}
      />

      {devView && (
        <HistoryPanel
          rows={historyRecord ? buildMoveList(historyRecord.rounds, view?.players ?? {}) : []}
          selected={historyIndex}
          liveRound={sessionState?.roundInfo.round ?? 1}
          loading={historyLoading}
          error={historyError}
          onSelect={setHistoryIndex}
          onStep={handleHistoryStep}
          onPlayRound={handlePlayHistoryRound}
          phase={historyPhase}
          hasEnd={historyRecord !== null && historyIndex !== null && roundEndState(historyRecord, historyIndex) !== null}
          onShowPhase={showHistoryPhase}
          onDownload={handleDownloadRecord}
        />
      )}
    </>
  );
  // The drawer keeps showing the last tab while it slides out
  if (openDrawerTab !== null) lastDrawerTabRef.current = openDrawerTab;
  const drawerContentTab = openDrawerTab ?? lastDrawerTabRef.current;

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
        autoGenerateHint={autoGenerateHint(
          view?.autoGenerate,
          orderDraft?.remainingBudget ?? 0,
          sessionState?.roundInfo.isGameOver ?? false
        )}
        isCreator={
          (sessionState?.creatorSeatId && sessionState.seat.id === sessionState.creatorSeatId) ||
          (lobbyData?.creatorSeatId && sessionState?.seat.id === lobbyData.creatorSeatId) ||
          sessionState?.devMode === true
        }
        compact={layout !== "wide"}
        onQuit={handleQuitGame}
        onResetMatch={handleResetMatchToLobby}
        onShowHelp={() => setHelpOpen(true)}
        onShowOptions={() => setOptionsOpen(true)}
        onShowCards={view?.cards ? () => setGalleryOpen(true) : undefined}
        onReplayLastRound={handleReplayLastRound}
        canReplay={!!sessionState && latestEventRound(sessionState.eventLog) !== null}
        isReplaying={!!replay}
        lastReplayRound={sessionState ? latestEventRound(sessionState.eventLog) : null}
        budgetAlertTrigger={budgetAlertTrigger}
        isEliminated={isEliminated}
        spectating={sessionState?.spectating === true}
        paused={sessionState?.roundInfo.paused === true}
        pausedBy={pausedByLabel(sessionState?.roundInfo, sessionState?.view?.players, playerId)}
        onTogglePause={canTogglePause(sessionState?.roundInfo) ? handleTogglePause : undefined}
        devView={devView}
        onToggleDevView={devAvailable ? () => setDevView((on) => !on) : undefined}
        devViewers={devViewerLabels(lobbyData?.seats, sessionState?.seat.id ?? currentSeatId)}
        credits={view?.cards ? creditsLeft(view, orderDraft?.orders ?? []) : undefined}
        hillScore={view?.hill ? `${view.hill.points[playerId] ?? 0}/${view.hill.pointsToWin}` : undefined}
        ready={{
          isReady,
          isGameOver: sessionState?.roundInfo.isGameOver ?? false,
          isEliminated,
          canSpectate,
          spectating: sessionState?.spectating === true,
          onToggleReady: handleToggleReady,
          onToggleSpectate: () => setSpectate((on) => !on),
        }}
      />
      {helpDialog}
      {galleryDialog}
      {zoomDialog}
      {optionsDialog}
      {cardFlyers.map((f) => (
        <div
          key={f.id}
          class={`card-flyer card-flyer-${f.kind}`}
          style={{ left: `${f.x}px`, top: `${f.y}px`, "--dx": `${f.dx}px`, "--dy": `${f.dy}px` } as Record<string, string>}
          aria-hidden="true"
        >
          {cardDef(f.cardId)?.name ?? ""}
        </div>
      ))}
      {cardDrag && (
        <div
          class={`card-drag-ghost${cardDrag.returning ? " card-drag-returning" : ""}${cardDrag.mode === "undo" ? " card-drag-undo" : ""}`}
          style={{ left: `${cardDrag.x}px`, top: `${cardDrag.y}px` }}
          aria-hidden="true"
        >
          {cardDrag.label}
        </div>
      )}
      <main data-sheet={sheetOpen ? "open" : "closed"}>
        <div
          id="map-column"
          class={layout === "wide" && openDrawerTab !== null ? "drawer-open" : undefined}
          style={{ "--card-bar-top": `${cardBarRoom.inset > 0 ? cardBarRoom.inset + 8 : 0}px` } as Record<string, string>}
        >
        <div id="map-container" ref={attachMapContainer}>
          <div
            id="map-viewport-wrapper"
            ref={viewportWrapperRef}
            style={{
              width: `${mapFrame.width}px`,
              height: `${mapFrame.height}px`,
            }}
            class={isPanningRef.current ? "panning" : ""}
          >
            {/* High-performance Pixi.js WebGL canvas for routes, starfield, and planet bodies */}
            <PixiMap
              model={model}
              selectedPlanetId={selectedPlanetId}
              reachablePlanetIds={reachableIds}
              camera={camera}
              maxFps={fpsCap}
              insetBottom={mapFrame.insetBottom ?? 0}
            />

            {/* Interactive SVG overlay for hit-testing, trajectory line, HUD, and action bubbles */}
            <svg
              id="game-map-overlay"
              viewBox={`${mapViewBox.x} ${mapViewBox.y} ${mapViewBox.w} ${mapViewBox.h}`}
              preserveAspectRatio="xMidYMid meet"
              onPointerDown={trackPointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onLostPointerCapture={handlePointerCancel}
              onWheel={handleOverlayWheel}
            >
              {/* Background hit area for map panning and deselection */}
              <rect
                id="map-background-hit"
                x={mapViewBox.x}
                y={mapViewBox.y}
                width={mapViewBox.w}
                height={mapViewBox.h}
                fill="transparent"
                style={{ pointerEvents: "all" }}
                onPointerDown={handleBackgroundPointerDown}
                onClick={handleBackgroundClick}
              />

              {/* Camera world group transforms planets, drag line, and action bubbles in sync with Pixi */}
              <g
                id="camera-world-group"
                transform={`translate(${camera.panX}, ${camera.panY}) scale(${camera.zoom})`}
              >
                {/* Trajectory indicator: glowing corridor + pulsing laser beam + target reticle */}
                <g
                  id="drag-trajectory-group"
                  class={view?.deepSpace ? "drag-deep" : undefined}
                  style={{ display: "none", pointerEvents: "none" }}
                >
                  {/* Range hints (owner Q24): the hit circles show while a flight is dragged */}
                  {rangeHintOverlay && view?.deepSpace?.rangeHints && !(playerOptions.showRanges || devView) && (
                    <RangeOverlayLayer overlay={{ hits: rangeHintOverlay.hits, corridors: [] }} />
                  )}
                  <line
                    id="drag-line-glow"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="0"
                    stroke="#1d4ed8"
                    stroke-width="6"
                    stroke-linecap="round"
                    opacity="0.45"
                  />
                  <line
                    id="drag-line"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="0"
                    stroke="#38bdf8"
                    stroke-width="2.5"
                    stroke-dasharray="6,4"
                    stroke-linecap="round"
                  />
                  <circle
                    id="drag-target-indicator"
                    cx="0"
                    cy="0"
                    r="10"
                    fill="none"
                    stroke="#38bdf8"
                    stroke-width="1.5"
                    stroke-dasharray="3,3"
                  />
                  {view?.deepSpace && <text id="drag-rounds-label" class="drag-rounds-label" style={{ display: "none" }} />}
                </g>

                {/* Sub-sector names and sector bonuses (DDR-006), subtle, under everything else */}
                <SubSectorLabels
                  labels={subSectorLabels(mapView?.subSectors, planetPoints, mapView?.sectorBonus)}
                  scale={feedbackLabelScale}
                  playerName={(id) => mapView?.players[id]?.name ?? id}
                />

                {/* Deep Space ranges (owner Q23): ⚙ option, always on in the DEV view; with the range
                    hints (Q24) the hit circles while a point target is dragged and the vision of a
                    clicked fleet */}
                {rangeHintOverlay && (playerOptions.showRanges || devView) ? (
                  <RangeOverlayLayer overlay={rangeHintOverlay} />
                ) : rangeHintOverlay && view?.deepSpace?.rangeHints ? (
                  <RangeOverlayLayer
                    overlay={{
                      hits: pointDrag ? rangeHintOverlay.hits : [],
                      corridors: rangeHintOverlay.corridors.filter((c) => c.id === selectedFleetId),
                    }}
                  />
                ) : null}

                {/* Deep Space (DDR-010): range rings of the selected planet, own fleets in space */}
                {view?.deepSpace && model && (
                  <DeepSpaceLayer
                    fleets={deepFleets}
                    spotted={mapView ? spottedMarkers(mapView, model) : []}
                    rings={deepRings && selectedRenderPlanet ? { x: selectedRenderPlanet.x, y: selectedRenderPlanet.y, ...deepRings } : null}
                    unknownOwners={model.planets.filter((p) => p.ownerUnknown)}
                    flyTargets={deepFlyTargets}
                    selectedFleetId={selectedFleetId}
                    scale={feedbackLabelScale}
                    ownColor={PLAYER_COLORS[playerId ?? ""] ?? "#38bdf8"}
                    onFleetClick={handleFleetClick}
                    onFleetPointerDown={handleFleetPointerDown}
                  />
                )}

                {/* Interactive hit areas for planets */}
                {model?.planets.map((p) => {
                  const isReachable = reachableIds.has(p.id);
                  const reachableClass = isReachable ? "planet-reachable" : "";

                  return (
                    <g
                      key={p.id}
                      class={`planet-node interactive ${reachableClass}`}
                      data-planet-id={p.id}
                      onPointerDown={(e) => handlePlanetPointerDown(e, p.id)}
                      onClick={(e) => handlePlanetClick(e, p.id)}
                    >
                      <title>
                        {p.name} ({p.id}) - {p.forcesDisplay} forces
                      </title>
                      {/* Generous hit area matching the planet circle (enlarged on coarse pointers) */}
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={planetHitRadius(p.radius, mapViewportSize, camera.zoom, isCoarse)}
                        fill="rgba(0, 0, 0, 0.001)"
                        style={{ pointerEvents: "all", cursor: "pointer" }}
                      />
                    </g>
                  );
                })}

                {/* Queued orders of this round (above the planet hit areas, so −/+/× are clickable),
                    then the replay of the last round on top */}
                <SiegeMarkers markers={siegeMarkers(mapView, planetPoints)} scale={feedbackLabelScale} />
                {mapView?.hill && planetPoints[mapView.hill.planetId] && (
                  <HillMarker point={planetPoints[mapView.hill.planetId]!} scale={feedbackLabelScale} />
                )}
                {mapView && <EquipmentBadges badges={equipmentBadges(mapView, planetPoints)} scale={feedbackLabelScale} />}
                {cardBursts.map((b) =>
                  planetPoints[b.planetId] ? (
                    <circle
                      key={b.id}
                      class="card-burst"
                      cx={planetPoints[b.planetId]!.x}
                      cy={planetPoints[b.planetId]!.y}
                      r={planetPoints[b.planetId]!.radius + 6}
                      style={{ pointerEvents: "none", transformOrigin: `${planetPoints[b.planetId]!.x}px ${planetPoints[b.planetId]!.y}px` }}
                    />
                  ) : null
                )}
                {!pastRound && orderDraft && dropHighlights && (
                  <CardDropHighlights points={planetPoints} valid={dropHighlights} />
                )}
                {!pastRound && dropHighlights && cardSpots.some((sp) => dropHighlights.has(sp.ref)) && (
                  <g class="card-fleet-targets" style={{ pointerEvents: "none" }}>
                    {cardSpots.map((sp, i) =>
                      dropHighlights.has(sp.ref) ? (
                        <circle key={i} class="card-fleet-target" data-drop-target={sp.ref} cx={sp.x} cy={sp.y} r={sp.r} />
                      ) : null
                    )}
                  </g>
                )}
                {!pastRound && orderDraft && (
                  <CardMarkers
                    markers={cardMarkers(orderDraft.orders, planetPoints)}
                    scale={feedbackLabelScale}
                    onMarkerPointerDown={isReady ? undefined : (planetId, evt) => startCardDrag("undo", planetId, evt)}
                  />
                )}
                <PlannedOrderMarkers
                  markers={plannedMarkers}
                  scale={feedbackLabelScale}
                  onAdjust={handleAdjustSend}
                  onRemove={handleRemoveSend}
                  mode={pastRound ? "readOnly" : expandAllArrows ? "all" : "single"}
                  expandedKey={keepExpandedArrow(expandedArrowKey, plannedMarkers.arrows)}
                  onToggleExpand={(key, e) => {
                    // An Assault card waiting for its fleet takes a tap on a flight arrow (DDR-010 §7)
                    if (key && pickCardFleet(plannedMarkers.arrows.find((a) => a.key === key)?.cardTarget)) {
                      e.stopPropagation();
                      return;
                    }
                    handleToggleArrow(key, e);
                  }}
                  controlScale={touchMinScale(
                    mapViewportSize,
                    camera.zoom,
                    isCoarse,
                    MARKER_BUTTON_HIT_DIAMETER
                  )}
                />
                <PointOrderHandles
                  handles={pointHandles}
                  scale={feedbackLabelScale}
                  activeKey={pointDrag?.key ?? null}
                  onHandlePointerDown={handlePointOrderPointerDown}
                  onHandleClick={(h) => pickCardFleet(h.cardTarget)}
                />
                <FleetInfoPopup
                  fleet={deepFleets.find((f) => f.id === selectedFleetId) ?? null}
                  flyTo={deepFlyTargets.find((t) => t.fleetId === selectedFleetId) ?? null}
                  scale={feedbackLabelScale}
                />
                {replay && (
                  <RoundReplayLayer
                    key={replay.runId}
                    replay={replay.data}
                    points={withPointIds(
                      planetPoints,
                      [
                        ...replay.data.flights.flatMap((f) => [f.fromId, f.toId]),
                        ...replay.data.skirmishes.flatMap((sk) => [sk.fromId, sk.toId, ...(sk.atId ? [sk.atId] : [])]),
                      ],
                      model
                    )}
                    scale={feedbackLabelScale}
                  />
                )}

                {/* Action bubbles: each one is a single self-contained SVG group */}
                {actionBubbles.map((b) => (
                  <ActionBubble
                    key={b.type}
                    bubble={b}
                    scale={currentBubbleScale}
                    onActivate={(e) =>
                      b.type === "GENERATE"
                        ? handleQuickGenerate(e, selectedPlanetId!)
                        : b.type === "SURVEY"
                          ? handleQuickSurvey(e, selectedPlanetId!)
                          : handleQuickScan(e, selectedPlanetId!)
                    }
                    onContextMenu={(e) =>
                      b.type === "SURVEY"
                        ? handleQuickSurvey(e, selectedPlanetId!)
                        : handleQuickBubbleContextMenu(e, selectedPlanetId!, b.type)
                    }
                    onWheel={
                      b.type === "GENERATE"
                        ? (e) => handleQuickBubbleWheel(e, selectedPlanetId!)
                        : undefined
                    }
                    onStep={(type, e) =>
                      type === "decrement"
                        ? handleQuickBubbleDecrement(e, selectedPlanetId!)
                        : handleQuickBubbleIncrement(e, selectedPlanetId!)
                    }
                  />
                ))}
                {actionPopupClose && (
                  <ActionPopupClose
                    x={actionPopupClose.x}
                    y={actionPopupClose.y}
                    scale={currentBubbleScale}
                    onClose={(e) => {
                      e.stopPropagation();
                      clearSelection();
                    }}
                  />
                )}
              </g>
              {/* Deep Space ruler (owner 2026-12-16): 1 distance unit at the current zoom, bottom left */}
              {view?.deepSpace && view.deepSpace.showRuler !== false && model?.projection && (() => {
                const px = unitsPerPx(mapFrame);
                return (
                  <UnitRuler
                    x={mapViewBox.x + 22 * px}
                    y={mapViewBox.y + mapViewBox.h - (16 + Math.max(0, cardBarRoom.liftLeft - 8)) * px}
                    length={view.deepSpace.unit * model.projection.scale * camera.zoom}
                    px={px}
                  />
                );
              })()}
            </svg>
          </div>

          {/* Floating on-screen tactical zoom and camera controls dock */}
          <div class="map-controls" style={cardBarRoom.liftRight > 0 ? { bottom: `${cardBarRoom.liftRight}px` } : undefined}>
            <button
              type="button"
              class="map-control-btn"
              title="Zoom In (Key: +)"
              onClick={handleZoomIn}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                <path d="M8 2a.75.75 0 0 1 .75.75v4.5h4.5a.75.75 0 0 1 0 1.5h-4.5v4.5a.75.75 0 0 1-1.5 0v-4.5h-4.5a.75.75 0 0 1 0-1.5h4.5v-4.5A.75.75 0 0 1 8 2Z" />
              </svg>
              <span class="control-key-hint">+</span>
            </button>
            <div class="zoom-level-badge" title="Current Zoom Factor (Key: 0 to reset)">
              {Math.round(camera.zoom * 100)}%
            </div>
            <button
              type="button"
              class="map-control-btn"
              title="Zoom Out (Key: −)"
              onClick={handleZoomOut}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                <path d="M2 8a.75.75 0 0 1 .75-.75h10.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 8Z" />
              </svg>
              <span class="control-key-hint">−</span>
            </button>
            <div class="map-control-divider" />
            <button
              type="button"
              class="map-control-btn"
              title="Reset View (Key: 0 or R)"
              onClick={handleResetView}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                <path fill-rule="evenodd" d="M1.75 8a6.25 6.25 0 1 1 10.66 4.44.75.75 0 0 1-1.06-1.06 4.75 4.75 0 1 0-8.35-3.38H5.5a.75.75 0 0 1 0 1.5H1.75a.75.75 0 0 1-.75-.75V5a.75.75 0 0 1 1.5 0v2.25A6.23 6.23 0 0 1 1.75 8Z" />
              </svg>
              <span class="control-key-hint">⟲</span>
            </button>
            <div class="map-control-divider" />
            <button
              type="button"
              class={`map-control-btn ${replay ? "replay-active" : ""}`}
              title="Replay last round"
              onClick={handleReplayLastRound}
              disabled={!sessionState || latestEventRound(sessionState.eventLog) === null}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                <path d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5Z" />
              </svg>
              <span class="control-key-hint">↻</span>
            </button>
            <button
              type="button"
              class={`map-control-btn ${expandAllArrows ? "replay-active" : ""}`}
              title={
                expandAllArrows
                  ? "All planned moves show their −/+/× buttons. Click: compact numbers, tap one to edit it (Key: E)"
                  : "Planned moves are compact numbers, tap one to edit it. Click: show −/+/× on all of them (Key: E)"
              }
              onClick={toggleExpandAllArrows}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                <path d="M11.01 1.99a1.75 1.75 0 0 1 2.47 0l.53.53a1.75 1.75 0 0 1 0 2.47L6.1 12.9a.75.75 0 0 1-.35.2l-3 .75a.75.75 0 0 1-.91-.91l.75-3a.75.75 0 0 1 .2-.35l8.22-7.6Z" />
              </svg>
              <span class="control-key-hint">{expandAllArrows ? "all" : "one"}</span>
            </button>
            <button
              type="button"
              class={`map-control-btn ${perfOpen ? "replay-active" : ""}`}
              title="Performance meter (Key: P)"
              onClick={togglePerf}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                <path d="M8 2.5a6.5 6.5 0 0 0-5.63 9.75.75.75 0 0 0 1.3-.75A5 5 0 1 1 13 9a4.96 4.96 0 0 1-.67 2.5.75.75 0 0 0 1.3.75A6.5 6.5 0 0 0 8 2.5Zm2.78 3.22a.75.75 0 0 0-1.06 0L7.6 7.84a1.5 1.5 0 1 0 1.06 1.06l2.12-2.12a.75.75 0 0 0 0-1.06Z" />
              </svg>
              <span class="control-key-hint">P</span>
            </button>
          </div>

          {!(sessionState?.roundInfo.isGameOver ?? false) && <ReadyRosterPanel roster={readyList} />}

          <SideDrawer
            openTab={openDrawerTab}
            onToggleTab={toggleDrawer}
            badges={{ log: newLogEvents }}
            tabs={drawerTabsFor(layout === "wide")}
          >
            {drawerContentTab === "orders" ? (
              <div class="drawer-orders" id="drawer-orders">
                {ordersPanels}
              </div>
            ) : (
              <BattleLog
                rounds={logRounds}
                revealAll={devView || sessionState?.spectating === true}
                spectator={!devView && sessionState?.spectating === true}
                openState={logOpenState}
                onToggleSection={(key, open) => {
                  logOpenState.set(key, open);
                  setLogUpdateCount((c) => c + 1);
                }}
              />
            )}
          </SideDrawer>
          {perfOpen && <PerfMeter fpsCap={fpsCap} onFpsCapChange={changeFpsCap} onClose={togglePerf} />}

          {/* DEV history: a past round is on the map, order input is off */}
          {pastRound && (
            <div class="history-banner" role="status">
              <span>
                🕑 Viewing round {pastRound.round} (
                {historyPhase === "playing"
                  ? "replaying"
                  : pastBoard?.shows === "end"
                  ? "end of round"
                  : "start of round, all players' orders"}
                )
              </span>
              <button type="button" class="btn btn-secondary btn-sm" onClick={() => setHistoryIndex(null)}>
                Back to live
              </button>
            </div>
          )}

          {/* A card waiting for its target: a banner at the map's bottom, above the card bar */}
          {cardBarOn && view?.cards && orderDraft && !pastRound && (
            <CardTargetingPrompt view={view} targeting={cardTargeting} onCancel={() => setCardTargeting(null)} banner />
          )}

          {/* Tactical Notification Toast */}
          {tacticalToast && (
            <div class="tactical-toast-container" key={tacticalToast.id}>
              <div class={`tactical-toast tactical-toast-${tacticalToast.type}`} role="status">
                <span class="tactical-toast-icon">
                  {tacticalToast.type === "elimination"
                    ? "💀"
                    : tacticalToast.type === "error"
                    ? "⚠️"
                    : "⚡"}
                </span>
                <span class="tactical-toast-text">{tacticalToast.message}</span>
                <button
                  type="button"
                  class="tactical-toast-close"
                  aria-label="Dismiss notification"
                  onClick={() => setTacticalToast(null)}
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Floating HUD */}
          {activeHud && (
            <FloatingHud
              originId={activeHud.originId}
              targetId={activeHud.targetId}
              targetName={activeHud.targetName}
              availableForces={activeHud.availableForces}
              targetNodeRect={activeHud.targetNodeRect}
              mapContainerRect={activeHud.mapContainerRect}
              compact={layout !== "wide"}
              onSend={applySendForces}
              onCancel={clearSelection}
            />
          )}
        </div>
        {/* The card bar floats over the map's bottom, centred and only as wide as its content
            (owner feedback 2026-12-17; right of an open drawer) */}
        {cardBarShown && view && orderDraft && (
          <div id="card-bar" ref={setCardBarEl}>
            <CardPanel
              {...cardPanelProps(view, orderDraft)}
              part="hand"
              bar={{ tall: cardBarTall, onToggleTall: toggleCardBarTall }}
            />
          </div>
        )}
        </div>

        {/* Wide screens in card mode: the whole right side is the market (owner feedback
            2026-12-17); without card mode there is no right panel and the map gets the width */}
        {marketPanelShown && view && orderDraft && (
          <aside id="market-panel" aria-label="Market">
            <MarketPanel
              view={view}
              orders={orderDraft.orders}
              onBuy={handleBuyCard}
              readOnly={!!pastRound || (sessionState?.roundInfo.isGameOver ?? false)}
              zoom={zoomHandlers}
            />
          </aside>
        )}
        {/* Phones: the bottom sheet (portrait) or side panel (landscape) with cards and orders */}
        {layout !== "wide" && (
        <div id="sidebar">
          <SheetDock
            orderCount={orderDraft?.orders.length ?? 0}
            remainingBudget={orderDraft?.remainingBudget ?? 0}
            totalBudget={orderDraft?.totalBudget ?? 0}
            open={sheetOpen}
            isReady={isReady}
            isGameOver={sessionState?.roundInfo.isGameOver ?? false}
            onToggleOpen={() => setSheetOpen((o) => !o)}
            onToggleReady={handleToggleReady}
            isEliminated={isEliminated}
            spectating={sessionState?.spectating === true}
            onToggleSpectate={canSpectate ? () => setSpectate((on) => !on) : undefined}
          />

          <div class="sheet-body" id="sheet-body">
            {/* Phones: hand and market here; wide screens show both in the card bar */}
            {!cardBarOn && view?.cards && orderDraft && <CardPanel {...cardPanelProps(view, orderDraft)} part="all" />}
            {ordersPanels}
          </div>
        </div>
        )}
      </main>
    </>
  );
}
