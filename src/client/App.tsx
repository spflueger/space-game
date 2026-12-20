import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from "preact/hooks";
import { StatusBar } from "./components/StatusBar.js";
import { PlanetActionPanel } from "./components/PlanetActionPanel.js";
import { PendingOrders } from "./components/PendingOrders.js";
import { BattleLog } from "./components/BattleLog.js";
import { SideDrawer } from "./components/SideDrawer.js";
import { TargetBanner } from "./components/TargetBanner.js";
import { isTouchInput } from "./inputMode.js";
import { needsFreeMap, sheetFlowStep, type SheetFlow } from "./phoneCardFlow.js";
import { useInputMode } from "./useInputMode.js";
import { useMediaQuery } from "./useMediaQuery.js";
import { drawerTabForKey, loadDrawerTab, saveDrawerTab, toggleDrawerTab, type DrawerTabId } from "./sideDrawer.js";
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
  boundsOf,
  cameraToFit,
} from "./mapFrame.js";
import { homeCamera, mapDetailAt, nearestPlanetWithin, planetSpacing, startCamera, zoomInLimit } from "./mapDetail.js";
import {
  browserOptionsStorage,
  loadPlayerOptions,
  savePlayerOptions,
  type PlayerOptions,
} from "./playerOptions.js";
import { ActionBubble, ActionPopupClose } from "./components/ActionBubble.js";
import { Lobby, type LobbySeat } from "./components/Lobby.js";
import { SheetDock } from "./components/SheetDock.js";
import { RangeOverlayLayer, UnitRuler } from "./components/RangeOverlayLayer.js";
import {
  DeepSpaceLayer,
  FleetInfoPopup,
  PointOrderHandles,
  deepFleetScale,
  fleetHitRadius,
  ownerBadgePlanets,
  type PointOrderHandle,
} from "./components/DeepSpaceLayer.js";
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
import { HowToPlay } from "./components/HowToPlay.js";
import { CardGallery } from "./components/CardGallery.js";
import { CardZoom, type CardZoomHandlers, type CardZoomState, type ZoomSource } from "./components/CardZoom.js";
import { DEFAULT_CARD_ZOOM_DELAY_MS, longPressHintSeen, markLongPressHintSeen } from "./cardZoom.js";
import { prefersReducedMotion, roundCardMotion } from "./cardMotion.js";
import { gameGalleryTabs, lobbyGalleryTabs } from "./cardGallery.js";
import { DEFAULT_MARKET_DECK, DEFAULT_STARTING_DECK, cardDef } from "../engine/cards.js";
import { useLayoutMode } from "./useLayoutMode.js";
import { COMPACT_HEADER_MAX_PX, NO_CARD_BAR_CLEARANCE, cardBarClearance, compactHeader, nextSeenEventCount, newEventBadge, type CardBarClearance } from "./layout.js";
import {
  CameraState,
  DEFAULT_CAMERA,
  MIN_ZOOM,
  maxZoomFor,
  defaultCameraForLayout,
  calculateZoom,
  wheelZoomFactor,
  pinchCamera,
  PAN_DRAG_THRESHOLD_PX,
} from "./camera.js";
import {
  toRenderModel,
  planetZoomCap,
  withPlanetCap,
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
  addSendForcesOrder,
  removeDraftOrder,
  getPlanetActiveBubbleAction,
  getPlanetGenerateCount,
  hasPlanetScanOrder,
  toggleOrSwitchBubbleAction,
  toggleMusterOrder,
  hasPlanetMusterOrder,
  relocationStatus,
  relocationBlockedReason,
  toggleRelocateCapitalOrder,
  draftedRelocation,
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
import { CardPanel, type CardPanelProps } from "./components/CardPanel.js";
import { MarketView } from "./components/MarketView.js";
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
  changeBid,
  handLeft,
  addPlayCardOrder,
  handCardSelector,
  cardHandTargetError,
  cardMarkers,
  cardTargetError,
  equipmentBadges,
  creditsLeft,
  fleetRef,
  instantPlayOrder,
  isInstantPlay,
  nextCardTarget,
  nextTargetKind,
  sendRef,
  withPlanetTarget,
  type CardTargeting,
} from "./cards.js";
import { hasSecondary } from "../engine/cards.js";
import type { CardPlayMode } from "../types.js";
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
import { apiFetch } from "./playerId.js";
import { SurrenderDialog } from "./components/SurrenderDialog.js";
import { readyRoster } from "./readyState.js";
import { phaseScreen, roundPhase, sheetOpenOnPhaseChange } from "./phaseView.js";
import { FAN_SWIPE_PX, isFanSwipe } from "./handFan.js";
import type { RoundPhase } from "../engine/orders.js";
import { createTabSync, type TabSync } from "./tabSync.js";
import { applyServerPlanning, draftAfterPoll, draftFromOrders, sameOrders } from "./orders.js";
import { createOrderSender, type OrderSender } from "./orderSync.js";
import type { PlayerView } from "../engine/view.js";
import type { Order, TurnEvent } from "../types.js";

interface GameSessionState {
  seat: { id: string; name: string; ready: boolean; surrendered?: boolean };
  /** Out of the game (surrendered or eliminated): may watch, never act (SPEC §3.5) */
  spectator?: boolean;
  /** The server reveals the whole map to this spectator (casual game) */
  spectatorReveal?: boolean;
  /** Watching without a seat (SPEC §3.5 "Watching") */
  watching?: boolean;
  /** This seat's orders queued on the server, shared by every tab of the player */
  pendingOrders?: import("../types.js").Order[];
  /** Every seat with its public ready tick */
  seats?: Record<string, LobbySeat & { surrendered?: boolean }>;
  roundInfo: {
    round: number;
    status?: string;
    isGameOver: boolean;
    winnerId: string | null;
    timeRemainingMs: number;
    paused?: boolean;
    pausedBy?: string;
    /** Command Deck phase of the round (DDR-013 §1) */
    phase?: RoundPhase;
  };
  view: PlayerView;
  eventLog: TurnEvent[];
  creatorSeatId?: string;
  devMode?: boolean;
  /** The game is over: the god view and the whole game's replay are open to every seat (SPEC §3.7) */
  postGameReveal?: boolean;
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
  /** This player's seat in the room, from the player id (SPEC §7.1) */
  mySeatId?: string | null;
  /** Watchers of the room and this player's watcher id (SPEC §3.5 "Watching") */
  spectators?: Array<{ id: string; name: string; resigned?: boolean }>;
  mySpectatorId?: string | null;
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

/** The room this tab shows and the commander name, kept across reloads (identity: playerId.ts) */
function saveStoredAuth(gameId: string | null, name: string) {
  try {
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
  } catch {
    // storage not available
  }
}

function clearStoredAuth() {
  try {
    sessionStorage.removeItem("space_game_game_id");
    localStorage.removeItem("space_game_game_id");
  } catch {
    // storage not available
  }
}

/** The fleet card target (`send:<tag>`) of the newest tagged send on a route (DDR-012 §7). */
function lastSendRef(orders: readonly Order[], from: string, to: string): string | undefined {
  for (let i = orders.length - 1; i >= 0; i--) {
    const o = orders[i]!;
    if (o.type === "SEND_FORCES" && o.planetId === from && o.toPlanetId === to && o.tag) return sendRef(o) ?? undefined;
  }
  return undefined;
}

/** A pointer position in map units (inside the camera world group), or null before the map exists. */
/** The map area before it is measured (T182 waits for the measured one) */
const INITIAL_MAP_AREA: MapFrame = { width: 800, height: 800 };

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

/** Deep Space: the live rounds label next to the pointer while dragging a flight (DDR-012 §4). */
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
  /** When this tab last changed its own order draft; server drafts never overwrite a fresh edit */
  const lastLocalEditRef = useRef(0);
  /** Spectators (SPEC §3.5) never queue orders; read by handleOrdersChanged */
  const spectatorRef = useRef(false);
  /** The market phase (DDR-013 §5): the map is read-only, so map handlers take no order input */
  const marketPhaseRef = useRef(false);
  const tabSyncRef = useRef<TabSync | null>(null);
  const notifyTabs = useCallback((gameId: string | null) => {
    tabSyncRef.current?.post({ type: "refresh", gameId });
  }, []);
  const [surrenderOpen, setSurrenderOpen] = useState(false);
  // Left drawer over the map (SPEC §3.9): the battle log on wide screens, one tab open at a time
  const [drawerTab, setDrawerTab] = useState<DrawerTabId | null>(() =>
    loadDrawerTab(
      typeof localStorage === "undefined" ? null : localStorage,
      typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(`(max-width: ${COMPACT_HEADER_MAX_PX}px)`).matches
    )
  );
  const lastDrawerTabRef = useRef<DrawerTabId>("log");
  const toggleDrawer = useCallback((tab: DrawerTabId) => {
    setDrawerTab((open) => {
      const next = toggleDrawerTab(open, tab);
      saveDrawerTab(typeof localStorage === "undefined" ? null : localStorage, next);
      return next;
    });
  }, []);
  /** This player's seat in the current room, as the server last named it (never stored) */
  const [currentSeatId, setCurrentSeatId] = useState<string | null>(null);
  /** This player watches the current room without a seat (SPEC §3.5 "Watching"), from the server */
  const [isWatching, setIsWatching] = useState(false);
  const [currentCommanderName, setCurrentCommanderName] = useState<string>(
    loadStoredCommanderName
  );

  const [isViewingLobby, setIsViewingLobby] = useState(false);
  const [lobbyData, setLobbyData] = useState<LobbyData | null>(null);
  const [sessionState, setSessionState] = useState<GameSessionState | null>(null);
  const [orderDraft, setOrderDraft] = useState<OrderDraftState | null>(null);
  const [selectedPlanetId, setSelectedPlanetId] = useState<string | null>(null);
  /** Deep Space: the selected own fleet; a stranded one waits for a new target (DDR-012 §4) */
  const [selectedFleetId, setSelectedFleetId] = useState<string | null>(null);
  /** Deep Space: the end of a queued flight to a point being dragged (map units), so its arrow follows */
  const [pointDrag, setPointDrag] = useState<{ key: string; oldTarget: string; x: number; y: number; target: DeepTarget | null } | null>(null);
  // DEV view (SPEC §3.7): god mode plus the game history. Only offered on a DEV_MODE server.
  const [devView, setDevView] = useState(false);
  // The DEV view opens the orders drawer by itself: its game history lives there (owner feedback
  // 2026-12-17). Not stored: the stored tab stays the player's own choice.
  useEffect(() => {
    if (devView) setDrawerTab("orders");
  }, [devView]);
  const [historyRecord, setHistoryRecord] = useState<GameRecord | null>(null);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [currentConfig, setCurrentConfig] = useState<Record<string, any> | null>(null);
  const [isReady, setIsReady] = useState(false);

  // Responsive layout: published as `html[data-layout]` (wide | sheet | side) for the CSS
  const layout = useLayoutMode();
  // Mouse or touch, independent of the layout: a tablet is the wide layout with touch input
  const inputMode = useInputMode();
  // Tablets and narrow windows get the compact top bar (SPEC §3.9)
  const narrowHeader = useMediaQuery(`(max-width: ${COMPACT_HEADER_MAX_PX}px)`);
  const [sheetOpen, setSheetOpen] = useState(false);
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
  /** Deep Space: a stranded fleet dragged to its new target (DDR-012 §4) */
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
  const [mapArea, setMapArea] = useState<MapFrame>(INITIAL_MAP_AREA);
  // The floating card bar covers the map's bottom on wide screens (SPEC §3.8.1): the board fits
  // above it, and the zoom controls move up when it reaches under them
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
  // The latest server view, for answers that arrive after the callback was made (ADR-002)
  const viewRef = useRef<PlayerView | null>(null);
  viewRef.current = view;
  const phase = roundPhase(sessionState?.roundInfo);
  const screen = phaseScreen(phase, !!view?.cards && sessionState?.spectator !== true);
  marketPhaseRef.current = !screen.mapInput;
  // Phones: the market fills the sheet when the market phase starts (DDR-013 §5)
  const lastPhaseRef = useRef<RoundPhase | null>(null);
  useEffect(() => {
    const prev = lastPhaseRef.current;
    lastPhaseRef.current = phase;
    setSheetOpen((open) => sheetOpenOnPhaseChange(prev, phase, open));
    if (phase === "market") setCardTargeting(null);
  }, [phase]);
  const playerId = sessionState?.seat.id ?? currentSeatId ?? "";

  // DEV history: the selected past round, shown on the map instead of the live view
  // Offered on a DEV_MODE server, and to everyone once the game is over (SPEC §3.7)
  // and to casual spectators, who browse the rounds played so far (SPEC §3.5)
  const devAvailable =
    sessionState?.devMode === true || sessionState?.postGameReveal === true || sessionState?.spectatorReveal === true;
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
    if (!currentGameId || (!currentSeatId && !isWatching)) return;
    // Never asked for in the USER view: the URL only exists in the DEV view
    const { historyUrl } = devRequestUrls(currentGameId, devView);
    if (!historyUrl) return;
    setHistoryLoading(true);
    try {
      const res = await apiFetch(historyUrl);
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
  }, [currentGameId, currentSeatId, isWatching, devView]);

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

  // A DEV view left on is switched off once it is no longer offered (no DEV_MODE, back in the lobby)
  useEffect(() => {
    if (sessionState && !devAvailable && devView) setDevView(false);
  }, [sessionState, devAvailable, devView]);

  const handleDownloadRecord = useCallback(async () => {
    if (!currentGameId || (!currentSeatId && !isWatching)) return;
    const { downloadUrl } = devRequestUrls(currentGameId, devView);
    if (!downloadUrl) return;
    try {
      const res = await apiFetch(downloadUrl);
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
  }, [currentGameId, currentSeatId, isWatching, devView]);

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

  // ADR-002 §5: only the newest order list goes to the server, Ready together with it
  const gameIdRef = useRef<string | null>(null);
  gameIdRef.current = currentGameId;
  /** Whether orders are on the way to the server (the poll must not put older ones back meanwhile) */
  const syncingRef = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const senderRef = useRef<OrderSender<{ ok: boolean; ready: boolean }> | null>(null);
  if (!senderRef.current) {
    senderRef.current = createOrderSender(
      async (orders, ready) => {
        const gameId = gameIdRef.current;
        if (!gameId) return { ok: false, ready: false };
        const res = await apiFetch(`/api/games/${gameId}/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orders: toServerOrders([...orders]), ...(ready ? { ready: true } : {}) }),
        });
        const data = await res.json().catch(() => null);
        // A newer order list waits: this answer is already out of date, the next one counts
        if (senderRef.current?.hasWaiting()) return { ok: res.ok, ready: false };
        const latestView = viewRef.current;
        if (res.ok) {
          const isReadyNow = data?.ready === true;
          setIsReady(isReadyNow);
          // ADR-002: the server's numbers replace the preview while the draft is still the one sent
          if (data?.planning && latestView) {
            setOrderDraft((d) => (d && sameOrders(d.orders, orders) ? applyServerPlanning(d, latestView, data.planning) : d));
          }
          notifyTabs(gameId);
          return { ok: true, ready: isReadyNow };
        }
        if (Array.isArray(data?.rejections) && data.rejections.length > 0) {
          // ADR-002: a rejection is shown, and the draft goes back to the orders the server holds
          showTacticalToast(`Order rejected: ${data.rejections[0].reason}`, "error");
          if (Array.isArray(data.pendingOrders) && latestView) {
            const held = draftFromOrders(latestView, data.pendingOrders);
            setOrderDraft(data.planning ? applyServerPlanning(held, latestView, data.planning) : held);
          }
        }
        setIsReady(false);
        return { ok: false, ready: false };
      },
      (busy) => {
        syncingRef.current = busy;
        setSyncing(busy);
      }
    );
  }

  /** Sends the draft's orders (and Ready); resolves with the server's ready flag, false if not confirmed. */
  const syncOrders = useCallback(async (draft: OrderDraftState, ready = false): Promise<boolean> => {
    const answer = await senderRef.current!.send(draft.orders, ready);
    return answer?.ready === true;
  }, []);

  const handleOrdersChanged = useCallback(
    (newDraft: OrderDraftState) => {
      if (viewingPastRef.current) return; // a past round is shown: no order input
      if (spectatorRef.current) return; // spectators never act (SPEC §3.5)
      lastLocalEditRef.current = Date.now();
      soundEngine.click();
      setOrderDraft(newDraft);
      setIsReady(false);
      if (currentGameId && currentSeatId) {
        void syncOrders(newDraft);
      }
    },
    [currentGameId, currentSeatId, syncOrders]
  );

  const fetchLobby = useCallback(async () => {
    try {
      if (!currentGameId) {
        // No room open in this tab: the room list shows every room (no automatic pick, so an
        // idle host's room never keeps anyone from creating their own)
        setLobbyData(null);
        setSessionState(null);
        return;
      }

      const res = await apiFetch(`/api/games/${currentGameId}/lobby`);
      if (res.ok) {
        const data: LobbyData = await res.json();
        setLobbyData(data);
        setCurrentConfig(data.config);
        // The seat comes from the server only (SPEC §7.1)
        setCurrentSeatId(data.mySeatId ?? null);
        setIsWatching(Boolean(data.mySpectatorId));
      } else if (res.status === 404) {
        // The room no longer exists (closed, deleted or the server restarted): back to the room list
        setCurrentGameId(null);
        setLobbyData(null);
        setSessionState(null);
        setCurrentSeatId(null);
        setIsWatching(false);
        clearStoredAuth();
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

    // Neither seated nor watching in this room: the public lobby only
    if (!currentSeatId && !isWatching) {
      await fetchLobby();
      return;
    }

    try {
      const url = devRequestUrls(currentGameId, devView).stateUrl;
      const res = await apiFetch(url);
      if (res.status === 403) {
        // No seat here any more (kicked, resigned, game recreated): the public lobby again
        setCurrentSeatId(null);
        setIsWatching(false);
        setSessionState(null);
        await fetchLobby();
        return;
      }
      if (!res.ok) {
        await fetchLobby();
        return;
      }

      const data: GameSessionState = await res.json();
      setSessionState((prev) => {
        // ADR-002: budget and forces always come from the latest view (new round, game start, Draw plays)
        if (!prev || prev.roundInfo.round !== data.roundInfo.round || prev.roundInfo.status !== data.roundInfo.status) {
          setSelectedPlanetId(null);
          setActiveHud(null);
        }
        setOrderDraft((d) => draftAfterPoll(prev, data, d)?.draft ?? d);
        // Keep the previous view object when the poll brought no change, so the map keeps its scene
        if (prev && JSON.stringify(prev.view) === JSON.stringify(data.view)) {
          return { ...data, view: prev.view };
        }
        return data;
      });
      spectatorRef.current = data.spectator === true;
      // The draft queued on the server wins unless this tab just edited its own (other tabs, reloads)
      const serverOrders = data.spectator ? [] : data.pendingOrders;
      if (serverOrders && !syncingRef.current && Date.now() - lastLocalEditRef.current > 2500) {
        setOrderDraft((prev) =>
          prev && prev.playerId === data.view.playerId && sameOrders(prev.orders, serverOrders)
            ? prev
            : draftFromOrders(data.view, serverOrders)
        );
      }
      if (data.seat.id) setCurrentSeatId(data.seat.id);
      setIsReady(data.seat.ready);
      await fetchLobby();
    } catch (err) {
      console.error("Failed to fetch state:", err);
      await fetchLobby();
    }
  }, [currentGameId, devView, currentSeatId, isWatching, fetchLobby]);

  const loadGameConfig = useCallback(async () => {
    if (!currentGameId) return;
    try {
      const res = await apiFetch(`/api/games/${currentGameId}/config`, {
      });
      if (!res.ok) return;
      const data = await res.json();
      setCurrentConfig(data.config);
    } catch (err) {
      console.error("Failed to load config:", err);
    }
  }, [currentGameId]);

  useEffect(() => {
    loadGameConfig().then(() => fetchState());
    const interval = setInterval(fetchState, 1500);
    return () => clearInterval(interval);
  }, [fetchState, loadGameConfig]);

  // Tabs of this browser (SPEC §7.1): a change in one tab makes the others fetch at once
  const fetchStateRef = useRef(fetchState);
  fetchStateRef.current = fetchState;
  const currentGameIdRef = useRef(currentGameId);
  currentGameIdRef.current = currentGameId;
  useEffect(() => {
    const sync = createTabSync((message) => {
      if (message.type === "refresh" && message.gameId === currentGameIdRef.current) {
        // Another tab changed the draft: take the server's version on this fetch
        lastLocalEditRef.current = 0;
        fetchStateRef.current();
      } else if (message.type === "name") {
        setCurrentCommanderName(message.name);
      }
    });
    tabSyncRef.current = sync;
    return () => {
      sync.close();
      tabSyncRef.current = null;
    };
  }, []);

  // The commander name belongs to the player and is the same in every tab
  useEffect(() => {
    apiFetch("/api/players/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.name === "string" && data.name) setCurrentCommanderName(data.name);
      })
      .catch(() => undefined);
  }, []);

  // Room list (SPEC §7.1): leave the room view of this tab without giving up any seat
  const handleShowRooms = useCallback(() => {
    setCurrentGameId(null);
    setCurrentSeatId(null);
    setIsWatching(false);
    setSessionState(null);
    setLobbyData(null);
    setOrderDraft(null);
    setIsViewingLobby(false);
    clearStoredAuth();
  }, []);

  // Open a room this player is in, or take a free seat in a waiting room
  const handleEnterRoom = useCallback(
    async (gameId: string, _action: "open" | "join") => {
      const name = currentCommanderName.trim();
      const res = await apiFetch(`/api/games/${gameId}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(name ? { name } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Could not enter this room");
        return;
      }
      setCurrentGameId(gameId);
      setCurrentSeatId(data.seatId);
      if (data.name) setCurrentCommanderName(data.name);
      saveStoredAuth(gameId, data.name ?? name);
      setSessionState(null);
      setOrderDraft(null);
      setIsViewingLobby(false);
      notifyTabs(gameId);
    },
    [currentCommanderName, notifyTabs]
  );

  // Watch a casual room without a seat (SPEC §3.5 "Watching")
  const handleWatchRoom = useCallback(
    async (gameId: string) => {
      const res = await apiFetch(`/api/games/${gameId}/watch`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Could not watch this room");
        return;
      }
      setCurrentGameId(gameId);
      setCurrentSeatId(null);
      setIsWatching(true);
      saveStoredAuth(gameId, currentCommanderName.trim());
      setSessionState(null);
      setOrderDraft(null);
      setIsViewingLobby(false);
    },
    [currentCommanderName]
  );

  const handleCloseRoom = useCallback(
    async (gameId: string) => {
      const res = await apiFetch(`/api/games/${gameId}/close`, { method: "POST" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "Could not close the room");
        return;
      }
      notifyTabs(gameId);
      if (gameId === currentGameIdRef.current) handleShowRooms();
    },
    [notifyTabs, handleShowRooms]
  );

  /** Market reroll (DDR-009 §10): new offers at once; queued buys are dropped (their offers may be gone) */
  const handleReroll = useCallback(async () => {
    if (!currentGameId || !currentSeatId || viewingPastRef.current || spectatorRef.current) return;
    try {
      const res = await apiFetch(`/api/games/${currentGameId}/reroll`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showTacticalToast(data.error || "Could not reroll the market", "warning");
        return;
      }
      if (orderDraft) {
        handleOrdersChanged({
          ...orderDraft,
          bank: (orderDraft.bank ?? 0) - (Number(data.cost) || 0),
          orders: orderDraft.orders.filter((o) => o.type !== "BUY_CARD"),
        });
      }
    } catch (err) {
      console.error("Reroll error:", err);
    } finally {
      notifyTabs(currentGameId);
      await fetchState();
    }
  }, [currentGameId, currentSeatId, orderDraft, handleOrdersChanged, fetchState, notifyTabs, showTacticalToast]);

  /**
   * Instant draw (DDR-010 §3): a Draw play goes to the server at once and locks. The drawn cards
   * arrive with the next state; the draft is rebuilt there with the new budget.
   */
  const handleInstantPlay = useCallback(
    async (t: CardTargeting) => {
      if (!currentGameId || !currentSeatId || !orderDraft || !view || viewingPastRef.current || spectatorRef.current) return;
      const check = instantPlayOrder(orderDraft, view, t);
      if (!check.ok) {
        handleOrderError(check.error);
        return;
      }
      try {
        const res = await apiFetch(`/api/games/${currentGameId}/instant-play`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order: check.order }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) showTacticalToast(data.error || "Could not play that card", "warning");
      } catch (err) {
        console.error("Instant play error:", err);
      } finally {
        notifyTabs(currentGameId);
        await fetchState();
      }
    },
    [currentGameId, currentSeatId, orderDraft, view, handleOrderError, fetchState, notifyTabs, showTacticalToast]
  );

  const handleSurrender = useCallback(async () => {
    setSurrenderOpen(false);
    if (!currentGameId || !currentSeatId) return;
    try {
      const res = await apiFetch(`/api/games/${currentGameId}/surrender`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showTacticalToast(err.error || "Could not surrender", "warning");
      }
    } catch (err) {
      console.error("Surrender error:", err);
    } finally {
      notifyTabs(currentGameId);
      await fetchState();
    }
  }, [currentGameId, currentSeatId, fetchState, notifyTabs, showTacticalToast]);

  // Create game when none exists
  const handleCreateGame = useCallback(
    async (name: string) => {
      const res = await apiFetch("/api/games", {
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
      setCurrentSeatId(data.seatId);
      setCurrentCommanderName(data.name);
      saveStoredAuth(data.gameId, data.name);
      setIsViewingLobby(false);
      tabSyncRef.current?.post({ type: "name", name: data.name });
      await fetchLobby();
    },
    [fetchLobby]
  );

  // Lobby actions
  const handleLobbyJoin = useCallback(
    async (name: string) => {
      if (!currentGameId) return;
      const res = await apiFetch(`/api/games/${currentGameId}/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to join game");
      }
      const data = await res.json();
      setCurrentSeatId(data.seatId);
      setCurrentCommanderName(data.name);
      saveStoredAuth(currentGameId, data.name);
      await fetchLobby();
    },
    [currentGameId, currentSeatId, fetchLobby]
  );

  const handleClaimSlot = useCallback(
    async (seatId: string) => {
      if (!currentGameId) return;
      const name = currentCommanderName.trim() || "Commander";
      // If already seated, call /claim-slot to switch seats
      if (currentSeatId) {
        try {
          const res = await apiFetch(`/api/games/${currentGameId}/claim-slot`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ seatId, name }),
          });
          if (!res.ok) {
            const err = await res.json();
            alert(err.error || "Cannot switch to this slot");
            return;
          }
          const data = await res.json();
          setCurrentSeatId(data.seatId);
          saveStoredAuth(currentGameId, name);
          await fetchLobby();
        } catch (err: any) {
          console.error("Failed to switch slot:", err);
        }
      } else {
        // Not seated: call /join with seatId
        try {
          const res = await apiFetch(`/api/games/${currentGameId}/join`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, seatId }),
          });
          if (!res.ok) {
            const err = await res.json();
            alert(err.error || "Failed to take seat");
            return;
          }
          const data = await res.json();
          setCurrentSeatId(data.seatId);
          setCurrentCommanderName(data.name);
          saveStoredAuth(currentGameId, data.name);
          await fetchLobby();
        } catch (err: any) {
          console.error("Failed to take slot:", err);
        }
      }
    },
    [currentGameId, currentSeatId, currentCommanderName, fetchLobby]
  );

  const handleLobbyToggleSlot = useCallback(
    async (seatId: string, isBot: boolean) => {
      if (!currentGameId || !currentSeatId) return;
      const res = await apiFetch(`/api/games/${currentGameId}/slot`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ seatId, isBot }),
      });
      if (res.ok) {
        await fetchLobby();
      }
    },
    [currentGameId, currentSeatId, fetchLobby]
  );

  const handleKickPlayer = useCallback(
    async (seatId: string) => {
      if (!currentGameId || !currentSeatId) return;
      const res = await apiFetch(`/api/games/${currentGameId}/kick`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ seatId }),
      });
      if (res.ok) {
        await fetchLobby();
      }
    },
    [currentGameId, currentSeatId, fetchLobby]
  );

  const handleBotAction = useCallback(
    async (action: "add" | "remove") => {
      if (!currentGameId || !currentSeatId) return;
      const res = await apiFetch(`/api/games/${currentGameId}/bots`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await fetchLobby();
      }
    },
    [currentGameId, currentSeatId, fetchLobby]
  );

  const handleToggleLobbyReady = useCallback(
    async (ready: boolean) => {
      if (!currentGameId || !currentSeatId) return;
      const res = await apiFetch(`/api/games/${currentGameId}/lobby/ready`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ready }),
      });
      if (res.ok) {
        notifyTabs(currentGameId);
        await fetchLobby();
      }
    },
    [currentGameId, currentSeatId, fetchLobby, notifyTabs]
  );

  const handleLobbyUpdateConfig = useCallback(
    async (newConfig: Record<string, any>) => {
      if (!currentGameId || !currentSeatId) {
        return { ok: false, error: "Must join fleet before modifying configuration" };
      }
      const res = await apiFetch(`/api/games/${currentGameId}/config`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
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
    [currentGameId, currentSeatId, fetchLobby]
  );

  const handleLobbyStartGame = useCallback(async () => {
    if (!currentGameId || !currentSeatId) {
      throw new Error("Must join fleet before launching game");
    }
    const res = await apiFetch(`/api/games/${currentGameId}/start`, {
      method: "POST",
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Failed to start game");
    }
    setIsViewingLobby(false);
    await fetchState();
  }, [currentGameId, currentSeatId, fetchState]);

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
  /** Counts taps on planets that are no valid target, so the target banner shakes each time */
  const [targetMiss, setTargetMiss] = useState(0);
  useEffect(() => {
    if (!cardTargeting) setTargetMiss(0);
  }, [cardTargeting]);
  /** Adds the play when every target is picked, else keeps targeting */
  const advanceCardPlay = useCallback(
    (t: CardTargeting) => {
      if (!orderDraft || !view) return;
      if (nextCardTarget(t) !== null) {
        setCardTargeting(t);
        return;
      }
      if (isInstantPlay(t.cardId, t.mode) && !t.confirming) {
        // A click is easy to make by mistake: a locking play waits for a confirm (DDR-010 §3)
        setCardTargeting({ ...t, confirming: true });
        return;
      }
      setCardTargeting(null);
      if (isInstantPlay(t.cardId, t.mode)) {
        void handleInstantPlay(t);
        return;
      }
      const res = addPlayCardOrder(orderDraft, view, t);
      if (res.success) {
        handleOrdersChanged(res.nextState);
        animateCardPlay(t.cardId, t.targets, centreOf(handCardSelector(t.cardId, t.slot)));
      } else handleOrderError(res.error || "Card play failed");
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError, animateCardPlay, handleInstantPlay]
  );
  const handleHandCard = useCallback(
    (cardId: string, slot?: number) => {
      if (suppressCardClickRef.current) return;
      if (!orderDraft || !view || viewingPastRef.current) return;
      const need = cardTargeting ? nextCardTarget(cardTargeting) : null;
      if (cardTargeting && need?.target === "handCard") {
        const err = cardHandTargetError(view, orderDraft.orders, cardTargeting, cardId, slot);
        if (err) return handleOrderError(err);
        advanceCardPlay({
          ...cardTargeting,
          targets: { ...cardTargeting.targets, [need.id]: cardId },
          ...(slot !== undefined ? { targetSlots: { ...cardTargeting.targetSlots, [need.id]: slot } } : {}),
        });
        return;
      }
      clearSelection();
      // A card with two effects asks which one first (DDR-009 §1)
      if (hasSecondary(cardId)) {
        setCardTargeting({ cardId, targets: {}, choosing: true, slot });
        return;
      }
      advanceCardPlay({ cardId, targets: {}, slot });
    },
    [orderDraft, view, cardTargeting, advanceCardPlay, handleOrderError, clearSelection]
  );
  /** The effect of a two-effect card was picked: play it (targets next, if it needs any) */
  const handleChooseMode = useCallback(
    (mode: CardPlayMode) => {
      if (!cardTargeting) return;
      advanceCardPlay({ cardId: cardTargeting.cardId, targets: {}, mode, slot: cardTargeting.slot });
    },
    [cardTargeting, advanceCardPlay]
  );

  /**
   * Deep Space (DDR-012 §7): a click on a fleet or a flight arrow while a card waits for a fleet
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
    (cardId: string, slot?: number) => {
      if (!orderDraft || !view || viewingPastRef.current) return;
      const res = addBuyCardOrder(orderDraft, view, cardId, slot);
      if (res.success) {
        handleOrdersChanged(res.nextState);
        // The bought card flies from the market to the discard pile (a trade-row bid may still lose)
        if (slot === undefined) {
          const from = view.tradeRow ? "#card-consumables" : "#card-market";
          launchFlyer(cardId, centreOf(`${from} [data-card="${cardId}"]`), centreOf("#card-discard-drop"), "buy");
        }
      } else handleOrderError(res.error || "Buy failed");
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError, launchFlyer]
  );
  /** Trade row (DDR-010 §7): raise or lower a drafted bid */
  const handleBidChange = useCallback(
    (slot: number, delta: number) => {
      if (!orderDraft || !view || viewingPastRef.current) return;
      const res = changeBid(orderDraft, view, slot, delta);
      if (res.success) handleOrdersChanged(res.nextState);
      else handleOrderError(res.error || "Bid failed");
    },
    [orderDraft, view, handleOrdersChanged, handleOrderError]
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
  /** Deep Space: fleets and flight arrows a card can be dropped on (DDR-012 §7), set while rendering */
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
  // One-time touch hint: shown until the first long-press zoom or its ✕
  const [longPressHintDone, setLongPressHintDone] = useState(() =>
    longPressHintSeen(typeof localStorage === "undefined" ? null : localStorage)
  );
  const dismissLongPressHint = useCallback(() => {
    markLongPressHintSeen(typeof localStorage === "undefined" ? null : localStorage);
    setLongPressHintDone(true);
  }, []);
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
        setCardZoom({ cardId, anchor: box(el), pinned: true, source });
        if (isTouchInput()) dismissLongPressHint();
      },
      infoAlways: zoomDelayMs <= 0,
    };
  }, [zoomDelayMs, dismissLongPressHint]);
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
      const coarse = isTouchInput();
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
      if ((viewingPastRef.current || marketPhaseRef.current) || evt.button > 0) return;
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

      // Long-press detection (~400ms) on touch: opens card zoom modal instead of dragging or playing
      let longPressTimer: number | null = null;
      let didLongPress = false;
      if (mode === "play" && evt.pointerType !== "mouse" && target) {
        longPressTimer = window.setTimeout(() => {
          longPressTimer = null;
          if (dragging) return;
          didLongPress = true;
          suppressCardClickRef.current = true;
          window.setTimeout(() => (suppressCardClickRef.current = false), 50);
          zoomHandlers.info(key, target, "hand");
        }, 400);
      }

      // A large fan scrolls by a sideways swipe (DDR-013 §5): such a press is no drag
      const swipeFan = mode === "play" && !!target?.closest("#hand-fan[data-swipe]");
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        if (!dragging && swipeFan) {
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;
          if (isFanSwipe(dx, dy, true)) {
            if (longPressTimer !== null) window.clearTimeout(longPressTimer);
            longPressTimer = null;
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            return;
          }
          // Mostly sideways but short: not decided yet between a swipe and a drag
          if (Math.abs(dx) < FAN_SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) return;
        }
        if (!dragging && !isDrag(e.clientX - startX, e.clientY - startY)) return;
        if (longPressTimer !== null) {
          window.clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        if (didLongPress) return;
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
        if (longPressTimer !== null) {
          window.clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        if (didLongPress) return;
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
        const hit = planetAtClientPoint(e.clientX, e.clientY);
        if (!hit.onMap) return snapBackCardDrag();
        // Deep Space (DDR-012 §7): an Assault is dropped on a fleet or a flight arrow instead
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
        if (isInstantPlay(key, outcome.targeting.mode)) {
          void handleInstantPlay(outcome.targeting);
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
    [planetAtClientPoint, snapBackCardDrag, handleOrdersChanged, handleOrderError, animateCardPlay, zoomHandlers]
  );

  // One-click quit: immediate view transition to lobby, server informed (seat is temporarily away)
  const handleQuitGame = useCallback(async () => {
    if (confirm("Step out to the lobby? Your fleet will be temporarily managed by a CPU bot until you rejoin.")) {
      setIsViewingLobby(true);
      try {
        if (currentGameId && currentSeatId) {
          await apiFetch(`/api/games/${currentGameId}/quit`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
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
  }, [currentGameId, currentSeatId, fetchLobby]);

  // Pause or resume the round timer for everyone (SPEC §6)
  const handleTogglePause = useCallback(async () => {
    if (!currentGameId || !currentSeatId || !sessionState) return;
    const action = sessionState.roundInfo.paused ? "resume" : "pause";
    try {
      const res = await apiFetch(`/api/games/${currentGameId}/${action}`, {
        method: "POST",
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
  }, [currentGameId, currentSeatId, sessionState, fetchState, showTacticalToast]);

  // Rejoin active match
  const handleRejoinGame = useCallback(async () => {
    if (!currentGameId || !currentSeatId) return;
    try {
      const res = await apiFetch(`/api/games/${currentGameId}/rejoin`, {
        method: "POST",
      });
      if (res.ok) {
        setIsViewingLobby(false);
        await fetchState();
      }
    } catch (err) {
      console.error("Rejoin error:", err);
    }
  }, [currentGameId, currentSeatId, fetchState]);

  // Leave active game permanently
  const handleLeavePermanently = useCallback(async () => {
    if (confirm("Permanently resign from this game? Your fleet will become a full CPU bot.")) {
      let watching = false;
      try {
        if (currentGameId && currentSeatId) {
          const res = await apiFetch(`/api/games/${currentGameId}/quit`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ permanent: true }),
          });
          // In a casual room the resigned player watches on (SPEC §3.5 "Watching")
          watching = (await res.json().catch(() => ({}))).watching === true;
        }
      } catch (err) {
        console.error("Leave permanently error:", err);
      } finally {
        setCurrentSeatId(null);
        setSessionState(null);
        setOrderDraft(null);
        if (watching) {
          setIsWatching(true);
          setIsViewingLobby(false);
        } else {
          clearStoredAuth();
          setCurrentGameId(null);
          setIsViewingLobby(true);
        }
        await fetchLobby();
      }
    }
  }, [currentGameId, currentSeatId, fetchLobby]);

  // Stop watching: back to the room list
  const handleStopWatching = useCallback(async () => {
    if (currentGameId) {
      await apiFetch(`/api/games/${currentGameId}/unwatch`, { method: "POST" }).catch(() => undefined);
    }
    handleShowRooms();
  }, [currentGameId, handleShowRooms]);

  // The host removes a watcher
  const handleKickSpectator = useCallback(
    async (spectatorId: string) => {
      if (!currentGameId) return;
      const res = await apiFetch(`/api/games/${currentGameId}/kick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spectatorId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "Could not remove this spectator");
      }
      await fetchLobby();
    },
    [currentGameId, fetchLobby]
  );

  const handleResetMatchToLobby = useCallback(async () => {
    if (confirm("End this active match and return all players to the lobby to configure a new game?")) {
      try {
        if (currentGameId && currentSeatId) {
          const res = await apiFetch(`/api/games/${currentGameId}/reset`, {
            method: "POST",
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
  }, [currentGameId, currentSeatId, clearSelection, fetchLobby]);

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
      // Deep Space: a point in space has no planet node; the HUD opens at the click (DDR-012 §4)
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
  const baseModel = useMemo(() => (mapView ? toRenderModel(mapView, 800, 800) : null), [mapView]);
  // Zoomed in, planets stop growing on screen past a cap, so fleets and arrows keep room (T186)
  const planetCap = baseModel ? planetZoomCap(baseModel.planetScale ?? 1, unitsPerPx(mapFrame), camera.zoom) : 1;
  const model = useMemo(() => (baseModel ? withPlanetCap(baseModel, planetCap) : null), [baseModel, planetCap]);
  // Level of detail (SPEC §3.9): from the planets' spacing on screen at the current zoom
  const planetSpacingUnits = useMemo(() => (model ? planetSpacing(model.planets) : Infinity), [model]);
  const mapDetail = mapDetailAt(planetSpacingUnits, unitsPerPx(mapFrame), camera.zoom);
  // Dense maps draw smaller planets and zoom further in (T181); a ref for the zoom handlers
  // Zoom in only until a few planets fill the screen (owner 2026-12-20)
  const maxZoom = zoomInLimit(
    baseModel?.spacing,
    mapFrame,
    defaultCameraForLayout(layout !== "wide").zoom,
    maxZoomFor(baseModel?.planetScale)
  );
  const maxZoomRef = useRef(maxZoom);
  maxZoomRef.current = maxZoom;
  // A lower maximum (a new map, a resize) pulls a deeper zoom back, around the view's centre
  useEffect(() => {
    if (camera.zoom <= maxZoom + 1e-6) return;
    const vb = frameViewBox(mapFrame);
    setCamera((c) => calculateZoom(c, vb.x + vb.w / 2, vb.y + vb.h / 2, maxZoom / c.zoom, MIN_ZOOM, maxZoom));
  }, [camera.zoom, maxZoom, mapFrame]);
  // Far out (SPEC §3.9) a tap with nothing selected flies into the tapped sub-sector (T179)
  const flyToSubSectorOf = useCallback(
    (planetId: string): boolean => {
      const ss = mapView?.subSectors?.find((s) => s.planetIds.includes(planetId));
      if (!ss || !model) return false;
      const ps = model.planets.filter((p) => ss.planetIds.includes(p.id));
      const pad = Math.max(...ps.map((p) => p.radius)) + Math.min(80, planetSpacingUnits * 0.6);
      const bounds = boundsOf(ps, pad);
      if (!bounds) return false;
      setActiveHud(null);
      setCamera(clampCamera(cameraToFit(bounds, mapFrame, MIN_ZOOM, maxZoomRef.current), mapFrame));
      return true;
    },
    [mapView, model, planetSpacingUnits, mapFrame]
  );
  cardDragModelRef.current = model;

  // Planet interactions
  const handlePlanetClick = useCallback(
    (evt: MouseEvent, planetId: string) => {
      evt.stopPropagation();
      if (justFinishedPinchRef.current || justFinishedDragRef.current) return;
      if ((viewingPastRef.current || marketPhaseRef.current)) return; // a past round is shown: no order input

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
              isTouchInput();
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
        // Deep Space: the end of a flight arrow lies on the target planet (DDR-012 §7)
        if (nextTargetKind(view, cardTargeting) === "fleet") {
          const world = eventToWorld(evt);
          pickCardFleet(world ? cardRefAt(cardSpotsRef.current, world.x, world.y) : null);
          return;
        }
        if (need && need.target !== "handCard") {
          const err = cardTargetError(view, orderDraft.orders, cardTargeting, resolvedPlanetId);
          if (err) {
            handleOrderError(err);
            // The banner shakes and stays: the play still waits for a valid planet
            setTargetMiss((n) => n + 1);
          } else advanceCardPlay(withPlanetTarget(orderDraft.orders, cardTargeting, resolvedPlanetId));
          return;
        }
      }

      // Deep Space: a stranded fleet waits for its new target (DDR-012 §4); a fleet in flight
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
      if (mapDetail === "far" && !selectedPlanetId && flyToSubSectorOf(resolvedPlanetId)) return;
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
      mapDetail,
      flyToSubSectorOf,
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
      if ((viewingPastRef.current || marketPhaseRef.current)) return; // a past round is shown: no order input
      dragOriginIdRef.current = planetId;
      dragMovedRef.current = false;
      dragStartPosRef.current = { x: evt.clientX, y: evt.clientY };
    },
    [view, playerId, trackPointerDown]
  );

  // Deep Space (DDR-012 §4): a stranded fleet is dragged to its new target
  const handleFleetPointerDown = useCallback(
    (evt: PointerEvent, fleetId: string) => {
      trackPointerDown(evt);
      if (activePointersRef.current.size >= 2 || (viewingPastRef.current || marketPhaseRef.current) || !view?.deepSpace) return;
      fleetDragIdRef.current = fleetId;
      dragMovedRef.current = false;
      dragStartPosRef.current = { x: evt.clientX, y: evt.clientY };
    },
    [view, trackPointerDown]
  );

  // Deep Space (DDR-012 §4): the end handle of a queued flight to a point; key "send:<origin>|<target>" or "fly:<fleet>|<target>"
  const handlePointOrderPointerDown = useCallback(
    (evt: PointerEvent, key: string) => {
      trackPointerDown(evt);
      if (activePointersRef.current.size >= 2 || (viewingPastRef.current || marketPhaseRef.current)) return;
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
            800,
            MIN_ZOOM,
            maxZoomRef.current
          );
          setCamera(next);
        }
        return;
      }

      // Deep Space: the end of a queued flight to a point follows the pointer (DDR-012 §4)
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
            // Deep Space: the target under the pointer and the flight's rounds (DDR-012 §2, §4)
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

      // Deep Space (DDR-012 §4): the end of a queued point flight was moved, or a stranded fleet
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
          // Deep Space (DDR-012 §4): a drop on or right next to a found planet targets it, any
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
                isTouchInput();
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
    setCamera((c) => calculateZoom(c, 400, 400, 1.25, MIN_ZOOM, maxZoomRef.current));
  }, []);

  const handleZoomOut = useCallback(() => {
    setActiveHud(null);
    setCamera((c) => calculateZoom(c, 400, 400, 1 / 1.25, MIN_ZOOM, maxZoomRef.current));
  }, []);

  const handleResetView = useCallback(() => {
    setActiveHud(null);
    setCamera(defaultCameraForLayout(layout !== "wide"));
  }, [layout]);

  // ⌂ / H (T180): the own capital in the middle, zoomed in at least to full planet detail
  const homePlanet = model?.planets.find((p) => p.capital) ?? null;
  const homeInput = {
    home: homePlanet,
    spacingUnits: planetSpacingUnits,
    frame: mapFrame,
    defaultCamera: defaultCameraForLayout(layout !== "wide"),
    maxZoom,
  };
  const homeInputRef = useRef(homeInput);
  homeInputRef.current = homeInput;
  const handleHomeView = useCallback(() => {
    const cam = homeCamera(homeInputRef.current);
    if (!cam) return;
    setActiveHud(null);
    setCamera(cam);
  }, []);

  // Dense maps open at the own capital (T182), once per game, after the map area is measured
  const startCameraGameRef = useRef<string | null>(null);
  useEffect(() => {
    if (!model || !currentGameId || mapArea === INITIAL_MAP_AREA) return;
    if (startCameraGameRef.current === currentGameId) return;
    startCameraGameRef.current = currentGameId;
    setCamera(startCamera(homeInputRef.current));
  }, [model, currentGameId, mapArea]);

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
      setCamera((c) => calculateZoom(c, focalX, focalY, factor, MIN_ZOOM, maxZoomRef.current));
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
      } else if (e.key.toLowerCase() === "h" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleHomeView();
      } else if (e.key.toLowerCase() === "p" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        togglePerf();
      } else if (e.key.toLowerCase() === "e" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleExpandAllArrows();
      } else if (drawerTabForKey(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleDrawer(drawerTabForKey(e.key)!);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setActiveHud(null);
        clearSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleZoomIn, handleZoomOut, handleResetView, handleHomeView, clearSelection, togglePerf, toggleExpandAllArrows, toggleDrawer]);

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

  const handleBackgroundClick = useCallback((evt: MouseEvent) => {
    if (justFinishedPinchRef.current || panMovedRef.current) return;
    // Far out with nothing selected: fly into the sub-sector of the planet next to the tap (T179)
    if (mapDetail === "far" && !selectedPlanetId && !selectedFleetId && !cardTargeting && model) {
      const w = eventToWorld(evt);
      const near = w ? nearestPlanetWithin(model.planets, w.x, w.y, planetSpacingUnits * 1.5) : null;
      if (near && flyToSubSectorOf(near.id)) return;
    }
    clearSelection();
    // A tap on empty space cancels a card that waits for a planet (SPEC §3.8.1, owner 2026-12-19)
    setCardTargeting((t) => {
      const need = t ? nextCardTarget(t) : null;
      return need && need.target !== "handCard" ? null : t;
    });
  }, [clearSelection, mapDetail, selectedPlanetId, selectedFleetId, cardTargeting, model, planetSpacingUnits, flyToSubSectorOf]);

  const handleFleetClick = useCallback(
    (evt: MouseEvent, fleetId: string) => {
      evt.stopPropagation();
      if ((viewingPastRef.current || marketPhaseRef.current) || justFinishedPinchRef.current || justFinishedDragRef.current) return;
      // An Assault card waiting for its fleet (DDR-012 §7)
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

  // Phone card flow (SPEC §3.8.1, owner 2026-12-19): on a portrait phone the sheet gets out of the
  // way while a card waits for a planet or is dragged, and comes back when the play is done
  const sheetFlowRef = useRef<SheetFlow>(null);
  const freeMap = needsFreeMap(layout, cardTargeting, cardDrag?.mode === "play" && !cardDrag.returning);
  useEffect(() => {
    const step = sheetFlowStep(sheetFlowRef.current, freeMap, sheetOpen);
    sheetFlowRef.current = step.flow;
    if (step.sheetOpen !== sheetOpen) setSheetOpen(step.sheetOpen);
    // Only a change of freeMap moves the sheet; the player's own toggles stay as they are
  }, [freeMap]);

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

  // Ready toggle (ADR-002 §5): Ready and its take-back go with the newest orders, in one request
  // (storing orders clears Ready on the server), so neither can overtake an order change
  const [readyPending, setReadyPending] = useState(false);
  /** Counts presses, so only the newest press ends the Sending state */
  const readyPressRef = useRef(0);
  const handleToggleReady = useCallback(async () => {
    if (!orderDraft || !currentGameId || !currentSeatId) return;
    // While Ready is on its way the press cancels it: the same orders follow without Ready
    const markReady = !isReady && !readyPending;
    if (markReady) soundEngine.click();
    const press = ++readyPressRef.current;
    setReadyPending(markReady);
    try {
      // The server's ready flag, not the click, is what the button shows (set by the answer)
      await syncOrders(orderDraft, markReady);
      await fetchState();
    } finally {
      if (readyPressRef.current === press) setReadyPending(false);
    }
  }, [orderDraft, currentGameId, currentSeatId, isReady, readyPending, syncOrders, fetchState]);

  // Restart game
  const handleRestart = useCallback(
    async (newConfig: Record<string, any>) => {
      try {
        const res = await apiFetch(`/api/games/${currentGameId}/restart`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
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
    [currentGameId, currentSeatId, clearSelection, logOpenState, fetchState, loadGameConfig]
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
    isTouchInput();
  const currentBubbleScale = mapBubbleScale(mapViewportSize, camera.zoom, coarsePointer) * iconScale;
  const feedbackLabelScale = mapLabelScale(mapViewportSize, camera.zoom) * iconScale;
  const planetPoints: Record<string, PlanetPoint> = {};
  for (const p of model?.planets ?? []) planetPoints[p.id] = { x: p.x, y: p.y, radius: p.radius };
  // Deep Space: drafted flights to points in space get a point too, so their arrows show (DDR-012 §4)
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
  // Deep Space fleets follow the planets and the zoom (owner 2026-12-20); a finger-sized hit area
  const fleetScale = deepFleetScale(model?.planetScale ?? 1, unitsPerPx(mapFrame), camera.zoom);
  const fleetMinHit = ((isCoarsePointer() ? 22 : 14) * unitsPerPx(mapFrame)) / (camera.zoom || 1);
  const deepFlyTargets = (orderDraft?.orders ?? []).flatMap((o) => {
    if (o.type !== "FLY") return [];
    const to = planetPoints[o.toPlanetId];
    return to ? [{ fleetId: o.fleetId, x: to.x, y: to.y }] : [];
  });
  // Deep Space: the ends of queued flights to points (drag handles) and the rounds of every flight
  // to a point and every Fly order (DDR-012 §4)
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
      const targetId = live ? live.id : o.toPlanetId;
      const preview =
        live && !live.onMap
          ? null
          : flightPreview(view, from, to, toPlanet, fleet ? { supply: fleet.supply ?? 0 } : { onLane: toPlanet && isLaneFlight(view, o.planetId, targetId) });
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
  const deepRings = view && model && selectedPlanetId && view.planets[selectedPlanetId]?.ownerId === playerId ? rangeRings(view, model, selectedPlanetId) : null;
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
    isTouchInput();
  // Deep Space (DDR-012 §7): own fleets and flight arrows (disc and end) take Assault cards
  const cardSpots: CardRefSpot[] =
    view?.deepSpace && !pastRound
      ? cardRefSpots(deepFleets, plannedMarkers.arrows, {
          fleet: fleetHitRadius(fleetScale, fleetMinHit),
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
        dev: devView,
      })
    : [];

  const spectator = sessionState?.spectator === true;
  const isGameOver = sessionState?.roundInfo.isGameOver ?? false;
  const roster = readyRoster(sessionState?.seats, view?.players, sessionState?.seat.id ?? currentSeatId);
  const battleLog = (
    <BattleLog
      rounds={logRounds}
      revealAll={devView || sessionState?.spectatorReveal === true}
      openState={logOpenState}
      onToggleSection={(key, open) => {
        logOpenState.set(key, open);
        setLogUpdateCount((c) => c + 1);
      }}
    />
  );
  // The card panel's props, shared by the card bar (hand, wide screens) and the sidebar or sheet
  const cardPanelProps: CardPanelProps | null =
    view?.cards && orderDraft && !spectator
      ? {
          view,
          orders: orderDraft.orders,
          targeting: cardTargeting,
          onHandCard: handleHandCard,
          onBuy: handleBuyCard,
          onBidChange: handleBidChange,
          onChooseMode: handleChooseMode,
          onConfirmInstant: () => cardTargeting && advanceCardPlay({ ...cardTargeting, confirming: true }),
          onReroll: handleReroll,
          onCancelTargeting: () => setCardTargeting(null),
          readOnly: !!pastRound || (sessionState?.roundInfo.isGameOver ?? false),
          onCardPointerDown: (cardId, evt, slot) => startCardDrag("play", cardId, evt, slot),
          onUndo: (index) => {
            if (orderDraft && !isReady) handleOrdersChanged(undoCardOrder(orderDraft, index));
          },
          locked: isReady,
          zoom: zoomHandlers,
          motion: cardMotion,
          hint: inputMode === "touch" && !longPressHintDone ? { text: "Long-press a card for details", onDismiss: dismissLongPressHint } : null,
        }
      : null;
  // Wide screens (DDR-013 §5): the hand bar in the command phase, the market panel in the market phase
  const cardBarShown = layout === "wide" && cardPanelProps !== null && screen.hand;
  const marketOpen = layout === "wide" && cardPanelProps !== null && screen.market;

  // Where the floating card bar sits in the map container: measured without its slide-in transform
  useLayoutEffect(() => {
    const bar = cardBarEl;
    const column = bar?.parentElement;
    if (!bar || !column) {
      setCardBarRoom(NO_CARD_BAR_CLEARANCE);
      return;
    }
    const measure = () => {
      const bottom = column.clientHeight - (bar.offsetTop + bar.offsetHeight);
      // The open market drawer covers the map's right edge; the zoom controls stand left of it
      const drawer = document.getElementById("market-drawer");
      const next = cardBarClearance(column.clientWidth - (drawer?.offsetWidth ?? 0), {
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
  }, [cardBarEl, drawerTab, marketOpen]);

  // Planet orders, mission queue and the DEV game history: the left drawer's Orders tab on wide
  // screens (owner feedback 2026-12-17), the sheet or side panel on phones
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
        onMuster={() => {
          if (orderDraft && view && selectedPlanetId) {
            const res = toggleMusterOrder(orderDraft, view, selectedPlanetId);
            if (res.success) handleOrdersChanged(res.nextState);
            else handleOrderError(res.error || "Muster failed");
          }
        }}
        musterQueued={!!selectedPlanetId && hasPlanetMusterOrder(orderDraft, selectedPlanetId)}
        onRelocateCapital={() => {
          if (orderDraft && view && selectedPlanetId) {
            const res = toggleRelocateCapitalOrder(orderDraft, view, selectedPlanetId);
            if (res.success) handleOrdersChanged(res.nextState);
            else handleOrderError(res.error || "Capital relocation failed");
          }
        }}
        relocationQueued={!!selectedPlanetId && draftedRelocation(orderDraft) === selectedPlanetId}
        relocationBlocked={selectedPlanetId && view ? relocationBlockedReason(orderDraft, view, selectedPlanetId) : null}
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

      {!spectator && (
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
        />
      )}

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
  if (drawerTab !== null) lastDrawerTabRef.current = drawerTab;
  const drawerContentTab = drawerTab ?? lastDrawerTabRef.current;

  const isLobbyMode =
    isViewingLobby ||
    !sessionState ||
    sessionState.roundInfo?.status === "lobby" ||
    lobbyData?.status === "lobby" ||
    !currentGameId;

  // Badge on the collapsed dock for log events that arrived while the sheet was closed
  const eventTotal = sessionState ? sessionState.eventLog.length : null;
  // Wide screens show the log in the left drawer; landscape phones in the side panel; portrait in the sheet
  const sidebarVisible = isLobbyMode || (layout === "wide" ? drawerTab === "log" : layout !== "sheet" || sheetOpen);
  const seenEvents =
    eventTotal === null ? null : nextSeenEventCount(seenEventCount, eventTotal, sidebarVisible);
  useEffect(() => {
    if (seenEvents !== seenEventCount) setSeenEventCount(seenEvents);
  }, [seenEvents, seenEventCount]);
  const newLogEvents = eventTotal === null ? 0 : newEventBadge(seenEvents, eventTotal);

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
          onShowRooms={handleShowRooms}
          onEnterRoom={handleEnterRoom}
          onWatchRoom={handleWatchRoom}
          spectators={lobbyData?.spectators}
          mySpectatorId={lobbyData?.mySpectatorId ?? null}
          onKickSpectator={handleKickSpectator}
          onStopWatching={handleStopWatching}
          onCloseRoom={handleCloseRoom}
        />
        {helpDialog}
        {galleryDialog}
        {zoomDialog}
        {optionsDialog}
      </>
    );
  }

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
        compact={compactHeader(layout, narrowHeader)}
        isReady={isReady}
        readyPending={readyPending}
        syncing={syncing}
        spectator={spectator}
        roster={roster}
        onToggleReady={handleToggleReady}
        onSurrender={!spectator && !isGameOver ? () => setSurrenderOpen(true) : undefined}
        onQuit={sessionState?.watching ? handleStopWatching : handleQuitGame}
        watching={sessionState?.watching === true}
        onResetMatch={handleResetMatchToLobby}
        onShowHelp={() => setHelpOpen(true)}
        onShowOptions={() => setOptionsOpen(true)}
        onShowCards={view?.cards ? () => setGalleryOpen(true) : undefined}
        onReplayLastRound={handleReplayLastRound}
        canReplay={!!sessionState && latestEventRound(sessionState.eventLog) !== null}
        isReplaying={!!replay}
        lastReplayRound={sessionState ? latestEventRound(sessionState.eventLog) : null}
        budgetAlertTrigger={budgetAlertTrigger}
        isEliminated={sessionState?.view?.players[playerId]?.isAlive === false}
        paused={sessionState?.roundInfo.paused === true}
        pausedBy={pausedByLabel(sessionState?.roundInfo, sessionState?.view?.players, playerId)}
        onTogglePause={!spectator && canTogglePause(sessionState?.roundInfo) ? handleTogglePause : undefined}
        devView={devView}
        postGame={sessionState?.postGameReveal === true && sessionState?.devMode !== true}
        onToggleDevView={devAvailable ? () => setDevView((on) => !on) : undefined}
        devViewers={devViewerLabels(lobbyData?.seats, sessionState?.seat.id ?? currentSeatId)}
        credits={view?.cards ? creditsLeft(view, orderDraft?.orders ?? []) : undefined}
        creditsExpire={view?.creditsExpire === true}
        hillScore={view?.hill ? `${view.hill.points[playerId] ?? 0}/${view.hill.pointsToWin}` : undefined}
        capitalRelocation={relocationStatus(view) ?? undefined}
        phase={screen.label ? phase : undefined}
      />
      {helpDialog}
      {galleryDialog}
      {zoomDialog}
      {optionsDialog}
      {surrenderOpen && (
        <SurrenderDialog
          casual={(currentConfig?.matchType ?? "casual") === "casual"}
          onConfirm={handleSurrender}
          onCancel={() => setSurrenderOpen(false)}
        />
      )}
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
          id="map-container"
          ref={attachMapContainer}
          class={marketOpen ? "market-open" : undefined}
          style={{ "--card-bar-top": `${cardBarRoom.inset > 0 ? cardBarRoom.inset + 8 : 0}px` } as Record<string, string>}
        >
          {/* The battle log slides in over the map's left edge on wide screens; phones keep it in the sheet */}
          {layout === "wide" && (
            <SideDrawer openTab={drawerTab} onToggleTab={toggleDrawer} badges={{ log: newLogEvents, orders: orderDraft?.orders.length ?? 0 }}>
              {drawerContentTab === "orders" ? (
                <div class="drawer-orders" id="drawer-orders">
                  {ordersPanels}
                </div>
              ) : (
                battleLog
              )}
            </SideDrawer>
          )}
          {/* Wide screens: the hand and its piles float in a bar over the map's bottom (SPEC §3.8.1) */}
          {cardBarShown && cardPanelProps && (
            <div
              id="card-bar"
              ref={setCardBarEl}
              class={[drawerTab ? "card-bar-drawer-open" : "", marketOpen ? "card-bar-market-open" : ""].join(" ").trim() || undefined}
            >
              <CardPanel {...cardPanelProps} part="hand" />
            </div>
          )}
          {/* Wide screens, market phase: the market is a large panel next to the map (DDR-013 §5) */}
          {cardPanelProps && marketOpen && (
            <aside class="market-drawer market-drawer-phase" id="market-drawer" aria-label="Market">
              <MarketView
                view={cardPanelProps.view}
                orders={cardPanelProps.orders}
                onBuy={cardPanelProps.onBuy}
                onBidChange={cardPanelProps.onBidChange}
                onReroll={cardPanelProps.onReroll}
                readOnly={cardPanelProps.readOnly}
                locked={cardPanelProps.locked}
                zoom={cardPanelProps.zoom}
                look="drawer"
                onUndo={cardPanelProps.onUndo}
              />
            </aside>
          )}
          {/* Phones, market phase: the map is shown, one tap goes back to the market (DDR-013 §5) */}
          {layout !== "wide" && screen.market && !sheetOpen && (
            <button type="button" class="btn btn-primary market-return" id="market-return" onClick={() => setSheetOpen(true)}>
              ◈ Back to market
            </button>
          )}
          {/* While a card waits for its target, a banner over the map says what to pick (SPEC §3.8.1) */}
          <TargetBanner targeting={cardTargeting} touch={inputMode === "touch"} deepSpace={!!view?.deepSpace} miss={targetMiss} onCancel={() => setCardTargeting(null)} />
          {spectator && (
            <div class="spectator-banner" role="status" id="spectator-banner">
              👁{" "}
              {sessionState?.watching
                ? "You are watching"
                : sessionState?.seat.surrendered
                ? "You surrendered"
                : "You were eliminated"}
              . Spectating
              {sessionState?.spectatorReveal ? " with the whole map revealed." : " with your fog of war (competitive game)."}
              {sessionState?.watching && (
                <>
                  {" "}
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-stop-watching" onClick={handleStopWatching}>
                    Stop watching
                  </button>
                </>
              )}
            </div>
          )}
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
              detail={mapDetail}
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
                  labels={subSectorLabels(
                    mapView?.subSectors,
                    planetPoints,
                    mapView?.sectorBonus,
                    Object.fromEntries((model?.sectorTints ?? []).map((a) => [a.id, a.color])),
                    Object.fromEntries((model?.planets ?? []).map((p) => [p.id, p.ownerUnknown ? null : p.ownerId]))
                  )}
                  scale={feedbackLabelScale}
                  detail={mapDetail}
                  pxScale={unitsPerPx(mapFrame) / (camera.zoom || 1)}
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

                {/* Deep Space (DDR-012): range rings of the selected planet, own fleets in space */}
                {view?.deepSpace && model && (
                  <DeepSpaceLayer
                    fleets={deepFleets}
                    spotted={mapView ? spottedMarkers(mapView, model) : []}
                    rings={deepRings && selectedRenderPlanet ? { x: selectedRenderPlanet.x, y: selectedRenderPlanet.y, ...deepRings } : null}
                    unknownOwners={ownerBadgePlanets(model.planets)}
                    flyTargets={deepFlyTargets}
                    selectedFleetId={selectedFleetId}
                    scale={feedbackLabelScale}
                    fleetScale={fleetScale}
                    fleetMinHit={fleetMinHit}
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
                    // An Assault card waiting for its fleet takes a tap on a flight arrow (DDR-012 §7)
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
                    y={mapViewBox.y + mapViewBox.h - 16 * px}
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
            {homePlanet && (
              <button type="button" class="map-control-btn" title="Home: centre your capital (Key: H)" onClick={handleHomeView}>
                <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M8 1.5 1 7.5h2v7h4v-4h2v4h4v-7h2L8 1.5Z" />
                </svg>
                <span class="control-key-hint">H</span>
              </button>
            )}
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

        {/* Phones only: wide screens keep the orders and the log in the left drawer, the cards in the
            card bar, and Ready, Surrender and the rest in the top bar, so the map gets the full width */}
        {layout !== "wide" && (
          <div id="sidebar">
            <SheetDock
              orderCount={orderDraft?.orders.length ?? 0}
              newEvents={newLogEvents}
              open={sheetOpen}
              onToggleOpen={() => setSheetOpen((o) => !o)}
            />

            <div class="sheet-body" id="sheet-body">
              {cardPanelProps && (screen.hand || screen.market) && (
                <CardPanel
                  {...cardPanelProps}
                  part="all"
                  only={screen.market ? "market" : "hand"}
                  onShowMap={screen.market ? () => setSheetOpen(false) : undefined}
                />
              )}
              {ordersPanels}
              {battleLog}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
