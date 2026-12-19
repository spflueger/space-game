import type { Order, TurnEvent } from "../types.js";
import type { PlayerView } from "../engine/view.js";
import { PLAYER_COLORS } from "./render.js";
import { queuedFleetAssault, sendRef } from "./cards.js";

/**
 * Pure view models for on-map feedback (demo branch `demo/round-feedback`):
 * - planned-order markers: what the player has queued this round (arrows and badges),
 * - round replay: what happened when the last round resolved (ships, effects, result labels).
 * No DOM access.
 */

const FALLBACK_PLAYER_COLOR = "#9b59b6";

export function playerColor(playerId: string | null | undefined): string {
  if (!playerId) return PLAYER_COLORS.neutral!;
  return PLAYER_COLORS[playerId] ?? FALLBACK_PLAYER_COLOR;
}

/** A planet's centre and drawn radius in map units (from the render model). */
export interface PlanetPoint {
  x: number;
  y: number;
  radius: number;
}

// ---------------------------------------------------------------------------
// Planned-order markers
// ---------------------------------------------------------------------------

/** "retreat": a queued RETREAT of the landed units from a siege (DDR-003 §6), no −/+ */
export type OrderArrowKind = "attack" | "reinforce" | "retreat";

export interface OrderArrow {
  key: string;
  fromId: string;
  toId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Where the unit label sits: the middle of the arrow */
  labelX: number;
  labelY: number;
  forces: number;
  kind: OrderArrowKind;
  /** The origin still has a unit that is not queued yet (enables +) */
  canIncrease: boolean;
  /** More than 1 unit on this route (enables −; going to 0 is the × button) */
  canDecrease: boolean;
  /**
   * Deep Space (DDR-012 §7): the card target of this arrow's fleet, `send:<tag>` of its newest
   * tagged send, so an Assault card can be dropped on the arrow
   */
  cardTarget?: string;
  /** Assault queued on this arrow's sends, Ally bonuses included (shown as "⚔−N") */
  assault?: number;
}

/**
 * How planned-order arrows show their controls (T95): `all` = every arrow expanded (the E key),
 * `single` = compact, the player expands one arrow at a time by tapping its number,
 * `readOnly` = compact without any controls (DEV history).
 */
export type ArrowExpandMode = "all" | "single" | "readOnly";

/** Whether an arrow shows its full pill with −/+/× instead of the compact number. */
export function isArrowExpanded(arrowKey: string, mode: ArrowExpandMode, expandedKey: string | null): boolean {
  if (mode === "readOnly") return false;
  return mode === "all" || arrowKey === expandedKey;
}

/** The compact arrow's number: the units, with ↩ for a retreat. */
export function compactArrowLabel(kind: OrderArrowKind, forces: number): string {
  return kind === "retreat" ? `↩${forces}` : `${forces}`;
}

/**
 * The expanded arrow after the orders changed: it stays open while its route still has an order,
 * so −/+ keep working, and closes when the order is gone.
 */
export function keepExpandedArrow(expandedKey: string | null, arrows: readonly Pick<OrderArrow, "key">[]): string | null {
  return expandedKey !== null && arrows.some((a) => a.key === expandedKey) ? expandedKey : null;
}

export type OrderBadgeKind = "generate" | "scan";

export interface OrderBadge {
  key: string;
  planetId: string;
  x: number;
  y: number;
  kind: OrderBadgeKind;
  label: string;
}

export interface OrderMarkers {
  arrows: OrderArrow[];
  badges: OrderBadge[];
}

/** Gap (map units) between a planet's edge and the start or tip of an arrow. */
const ARROW_START_GAP = 4;
const ARROW_END_GAP = 7;
/** Sideways shift of an arrow when the opposite direction is also planned, so both stay visible. */
const ARROW_PAIR_OFFSET = 7;

/**
 * Turns the player's queued orders into map markers.
 * Sends with the same origin and target are merged into one arrow with the summed forces.
 * A send to a planet the player owns is a reinforcement, anything else an attack.
 * Generate orders on one planet are merged into one badge with the total bonus.
 */
export function buildOrderMarkers(
  orders: readonly Order[],
  view: PlayerView,
  points: Record<string, PlanetPoint>,
  generateBonus: number
): OrderMarkers {
  const sends = new Map<string, { fromId: string; toId: string; forces: number; retreat?: boolean; refs?: string[] }>();
  const queuedAssault = queuedFleetAssault(orders);
  const generateCounts = new Map<string, number>();
  const scans = new Set<string>();
  const queuedByOrigin = new Map<string, number>();

  for (const order of orders) {
    if (order.type === "SEND_FORCES") {
      queuedByOrigin.set(order.planetId, (queuedByOrigin.get(order.planetId) ?? 0) + order.forces);
      const key = `${order.planetId}->${order.toPlanetId}`;
      const ref = sendRef(order);
      const entry = sends.get(key);
      if (entry) {
        entry.forces += order.forces;
        if (ref) (entry.refs ??= []).push(ref);
      } else sends.set(key, { fromId: order.planetId, toId: order.toPlanetId, forces: order.forces, ...(ref ? { refs: [ref] } : {}) });
    } else if (order.type === "GENERATE") {
      generateCounts.set(order.planetId, (generateCounts.get(order.planetId) ?? 0) + 1);
    } else if (order.type === "SCAN") {
      scans.add(order.planetId);
    } else if (order.type === "RETREAT") {
      // All landed units leave; a planet has at most one retreat per player
      const forces = view.planets[order.planetId]?.landed?.[view.playerId] ?? 0;
      sends.set(`retreat:${order.planetId}->${order.toPlanetId}`, {
        fromId: order.planetId,
        toId: order.toPlanetId,
        forces,
        retreat: true,
      });
    }
  }

  const arrows: OrderArrow[] = [];
  for (const [key, send] of sends) {
    const from = points[send.fromId];
    const to = points[send.toId];
    if (!from || !to) continue;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 1) continue;
    const ux = dx / length;
    const uy = dy / length;
    // Perpendicular to the right of the direction of travel
    const hasReverse =
      sends.has(`${send.toId}->${send.fromId}`) || sends.has(`retreat:${send.toId}->${send.fromId}`);
    const offset = hasReverse ? ARROW_PAIR_OFFSET : 0;
    const ox = -uy * offset;
    const oy = ux * offset;
    const x1 = from.x + ux * (from.radius + ARROW_START_GAP) + ox;
    const y1 = from.y + uy * (from.radius + ARROW_START_GAP) + oy;
    const x2 = to.x - ux * (to.radius + ARROW_END_GAP) + ox;
    const y2 = to.y - uy * (to.radius + ARROW_END_GAP) + oy;
    const targetOwner = view.planets[send.toId]?.ownerId ?? null;
    arrows.push({
      key,
      fromId: send.fromId,
      toId: send.toId,
      x1,
      y1,
      x2,
      y2,
      labelX: (x1 + x2) / 2,
      labelY: (y1 + y2) / 2,
      forces: send.forces,
      kind: send.retreat ? "retreat" : targetOwner === view.playerId ? "reinforce" : "attack",
      canIncrease:
        !send.retreat && (view.planets[send.fromId]?.forces ?? 0) - (queuedByOrigin.get(send.fromId) ?? 0) > 0,
      canDecrease: !send.retreat && send.forces > 1,
      ...(send.refs && send.refs.length > 0
        ? {
            cardTarget: send.refs[send.refs.length - 1]!,
            assault: send.refs.reduce((n, r) => n + (queuedAssault.get(r) ?? 0), 0),
          }
        : {}),
    });
  }

  const badges: OrderBadge[] = [];
  for (const [planetId, count] of generateCounts) {
    const p = points[planetId];
    if (!p) continue;
    const d = p.radius * 0.85;
    badges.push({
      key: `gen-${planetId}`,
      planetId,
      x: p.x + d,
      y: p.y - d,
      kind: "generate",
      label: `+${count * generateBonus}`,
    });
  }
  for (const planetId of scans) {
    const p = points[planetId];
    if (!p) continue;
    const d = p.radius * 0.85;
    badges.push({ key: `scan-${planetId}`, planetId, x: p.x - d, y: p.y - d, kind: "scan", label: "" });
  }

  return { arrows, badges };
}

/**
 * Smallest scale that keeps a touch target of `hitDiameter` map units at least `minPx` on screen
 * (T98): 0 on mouse pointers (no minimum), and it may be below 1 when zoomed in, so the controls
 * can follow the zoom down to that size instead of growing with it.
 */
export function touchMinScale(
  viewportSize: number,
  zoom: number,
  coarsePointer: boolean,
  hitDiameter: number,
  minPx = 44
): number {
  if (!coarsePointer) return 0;
  const screenScale = (Math.max(200, viewportSize) / 800) * Math.max(0.2, zoom);
  return minPx / (hitDiameter * screenScale);
}

// ---------------------------------------------------------------------------
// Round replay
// ---------------------------------------------------------------------------

/** Replay timing knobs (ms). Phase 1 shows the actions, phase 2 the results. */
export const REPLAY_TIMING = {
  /** Phase 1: ships fly, battles clash, scans ping, generators sparkle */
  actionMs: 2000,
  /** Phase 2: WON / LOST / DEFENDED labels held on screen for reading */
  resultMs: 5000,
  /** Flight time of one ship along its route */
  flightMs: 500,
  /** Ship count cap per flight; above it one ship stands for several units */
  maxShips: 20,
} as const;

export const REPLAY_TOTAL_MS = REPLAY_TIMING.actionMs + REPLAY_TIMING.resultMs;

/**
 * Launch delays (ms) of the ships of one flight: one ship per unit (capped), spread evenly so the
 * last ship lands at the end of phase 1. Few units launch slowly, many units launch fast.
 */
export function shipLaunchDelays(units: number, timing = REPLAY_TIMING): number[] {
  const count = Math.max(1, Math.min(Math.floor(units), timing.maxShips));
  const window = Math.max(0, timing.actionMs - timing.flightMs);
  const spacing = window / count;
  return Array.from({ length: count }, (_, i) => Math.round(i * spacing));
}

export interface ReplayFlight {
  key: string;
  fromId: string;
  toId: string;
  ownerId: string;
  color: string;
  units: number;
  kind: OrderArrowKind;
}

/** "2 new planets" under SURVEYED, or nothing when the count is unknown. */
function surveySub(found: unknown): string | undefined {
  if (typeof found !== "number") return undefined;
  return found === 0 ? "nothing new" : `${found} new planet${found === 1 ? "" : "s"}`;
}

export type ReplayEffectKind = "clash" | "scan" | "survey" | "generate" | "capture";

export interface ReplayEffect {
  key: string;
  planetId: string;
  kind: ReplayEffectKind;
  color: string;
}

export type ReplayTone = "good" | "bad" | "info";

export interface ReplayResult {
  key: string;
  planetId: string;
  /** Main word: WON, LOST, DEFENDED, CAPTURED, +2, SCANNED, … */
  text: string;
  /** Opponent shown after the main word ("vs Red", "to Red"), if any */
  vs?: { prefix: string; name: string; color: string };
  /** Subnote: the viewer's own losses, e.g. "−3" */
  sub?: string;
  /** Colour of the player whose result this is */
  color: string;
  tone: ReplayTone;
  /** 0 for the first label on a planet, 1 for the next one stacked below, … */
  stack: number;
}

/** A space skirmish of crossing fleets (DDR-003 §10), drawn in the middle of the route. */
export interface ReplaySkirmish {
  key: string;
  /** The route's two planets */
  fromId: string;
  toId: string;
  colors: [string, string];
  /** Deep Space (DDR-012 §4.6): the "@x,y" point where the fleets met in open space */
  atId?: string;
  /** Result label; its `planetId` is empty, the layer places it at the middle of the route */
  result: ReplayResult;
}

export interface RoundReplay {
  round: number;
  flights: ReplayFlight[];
  effects: ReplayEffect[];
  results: ReplayResult[];
  skirmishes: ReplaySkirmish[];
}

/** Highest round that has any event, or null when there are none yet. */
export function latestEventRound(events: readonly TurnEvent[]): number | null {
  let latest: number | null = null;
  for (const e of events) {
    if (latest === null || e.round > latest) latest = e.round;
  }
  return latest;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function losses(n: number): string {
  return `−${n}`;
}

export function formatCombatSubtext(incoming: number, enemyLosses: number, ownLosses: number): string {
  const parts: string[] = [];
  if (incoming > 0) parts.push(`⚔ ${incoming} in`);
  parts.push(`${enemyLosses} killed`);
  parts.push(`−${ownLosses} lost`);
  return parts.join(" · ");
}

/**
 * Builds the replay of one resolved round from the events the viewer may see.
 * The server already filtered them (own actions, attacks on own planets, everything in dev mode),
 * so this only decides how to show each event from the viewer's point of view:
 * - viewer attacked: WON / LOST with the viewer's losses,
 * - viewer defended: DEFENDED vs X / LOST to X with the viewer's losses,
 * - someone else's battle (dev mode): WON / LOST from the attacker's side.
 * Passive production is not shown, it would cover the whole map every round.
 */
export function buildRoundReplay(
  events: readonly TurnEvent[],
  round: number,
  viewerId: string,
  players: Record<string, { name: string }>
): RoundReplay {
  const roundEvents = events.filter((e) => e.round === round);
  const nameOf = (id: string | null) => (id ? players[id]?.name ?? id : "Neutral");

  // Planets each player attacked this round (battle or conquest), to tell attacks from reinforcements
  const attacked = new Set<string>();
  for (const e of roundEvents) {
    if ((e.type === "BATTLE_RESOLVED" || e.type === "PLANET_CONQUERED") && e.playerId && e.planetId) {
      attacked.add(`${e.playerId}|${e.planetId}`);
    }
  }

  const flightsByKey = new Map<string, ReplayFlight>();
  const addFlight = (ownerId: string, fromId: string, toId: string, units: number) => {
    const key = `${ownerId}|${fromId}|${toId}`;
    const existing = flightsByKey.get(key);
    if (existing) {
      existing.units += units;
      return;
    }
    flightsByKey.set(key, {
      key,
      fromId,
      toId,
      ownerId,
      color: playerColor(ownerId),
      units,
      kind: attacked.has(`${ownerId}|${toId}`) ? "attack" : "reinforce",
    });
  };

  for (const e of roundEvents) {
    // Deep Space (DDR-012): a flight animates only to where it gets this round ("reach", a planet
    // or an "@x,y" point), and a stranded fleet flies on from its point
    const from = e.planetId || str(e.data?.fromPoint);
    if (!e.playerId || !from) continue;
    const to = str(e.data?.reach) ?? str(e.data?.to);
    if (!to) continue;
    if (e.type === "FLEET_DEPARTED") addFlight(e.playerId, from, to, num(e.data?.forces));
    // Retreat (DDR-003 §6): the survivors leave the besieged planet
    else if (e.type === "RETREAT" && num(e.data?.survivors) > 0) addFlight(e.playerId, from, to, num(e.data?.survivors));
  }
  // Attacks on the viewer: their departures are hidden, the battle event says where they came from
  const departedKeys = new Set(flightsByKey.keys());
  for (const e of roundEvents) {
    if (!e.playerId || !e.planetId) continue;
    if (e.type !== "BATTLE_RESOLVED" && e.type !== "PLANET_CONQUERED") continue;
    const origins = e.data?.origins;
    if (!origins || typeof origins !== "object") continue;
    for (const [fromId, units] of Object.entries(origins as Record<string, unknown>)) {
      if (!departedKeys.has(`${e.playerId}|${fromId}|${e.planetId}`)) {
        addFlight(e.playerId, fromId, e.planetId, num(units));
      }
    }
  }

  const effects: ReplayEffect[] = [];
  const results: ReplayResult[] = [];
  const stackByPlanet = new Map<string, number>();
  const pushResult = (r: Omit<ReplayResult, "key" | "stack">) => {
    const stack = stackByPlanet.get(r.planetId) ?? 0;
    stackByPlanet.set(r.planetId, stack + 1);
    results.push({ ...r, key: `${r.planetId}-${stack}`, stack });
  };
  const battlePlanets = new Set<string>();

  // Space skirmishes (DDR-003 §10): a clash in the middle of the route, and the enemy's surviving
  // ships flying on (the viewer does not see the enemy's departure otherwise)
  const skirmishes: ReplaySkirmish[] = [];
  for (const e of roundEvents) {
    if (e.type !== "SPACE_SKIRMISH") continue;
    const a = skirmishSide(e.data?.a);
    const b = skirmishSide(e.data?.b);
    if (!a || !b) continue;
    for (const side of [a, b]) {
      const survivors = side.forces - side.losses;
      // A waiting fleet in deep space (from = to) does not fly
      if (survivors > 0 && side.from !== side.to && !flightsByKey.has(`${side.playerId}|${side.from}|${side.to}`)) {
        addFlight(side.playerId, side.from, side.to, survivors);
      }
    }
    const own = a.playerId === viewerId ? a : b.playerId === viewerId ? b : null;
    const enemy = own === a ? b : a;
    const sub = own
      ? `${enemy.losses} killed · −${own.losses} lost`
      : `${nameOf(a.playerId)} −${a.losses} · ${nameOf(b.playerId)} −${b.losses}`;
    skirmishes.push({
      key: `skirmish-${a.from}-${a.to}-${skirmishes.length}`,
      fromId: a.from,
      toId: a.to,
      colors: [playerColor(a.playerId), playerColor(b.playerId)],
      ...(str(e.data?.at) ? { atId: str(e.data?.at)! } : {}),
      result: {
        key: `skirmish-result-${skirmishes.length}`,
        planetId: "",
        text: "SKIRMISH",
        vs: own ? { prefix: "vs", name: nameOf(enemy.playerId), color: playerColor(enemy.playerId) } : undefined,
        sub,
        color: playerColor(own ? own.playerId : a.playerId),
        tone: own ? (own.losses < enemy.losses ? "good" : own.losses > enemy.losses ? "bad" : "info") : "info",
        stack: 0,
      },
    });
  }

  for (const e of roundEvents) {
    const planetId = e.planetId;
    if (!planetId) continue;
    const actor = e.playerId ?? null;

    switch (e.type) {
      case "BATTLE_RESOLVED": {
        const attackerId = str(e.data?.attackerId) ?? actor;
        const defenderId = str(e.data?.defenderId);
        const attackerWon = e.data?.winnerSide === "attacker";
        const ongoing = e.data?.winnerSide === "contested";
        const attackingForces = num(e.data?.attackingForces);
        const attackerLosses = num(e.data?.attackerLosses);
        const defenderLosses = num(e.data?.defenderLosses);

        battlePlanets.add(`${attackerId}|${planetId}`);
        effects.push({ key: `clash-${planetId}-${effects.length}`, planetId, kind: "clash", color: playerColor(attackerId) });
        if (ongoing) {
          // Siege (DDR-003 §4): neither side won yet
          pushResult({
            planetId,
            text: "SIEGE",
            vs: { prefix: "", name: nameOf(attackerId === viewerId ? defenderId : attackerId), color: playerColor(attackerId === viewerId ? defenderId : attackerId) },
            sub: formatCombatSubtext(attackingForces, attackerId === viewerId ? defenderLosses : attackerLosses, attackerId === viewerId ? attackerLosses : defenderLosses),
            color: playerColor(viewerId),
            tone: "info",
          });
        } else if (defenderId && defenderId === viewerId && attackerId !== viewerId) {
          pushResult({
            planetId,
            text: attackerWon ? "LOST" : "DEFENDED",
            vs: { prefix: attackerWon ? "to" : "vs", name: nameOf(attackerId), color: playerColor(attackerId) },
            sub: formatCombatSubtext(attackingForces, attackerLosses, defenderLosses),
            color: playerColor(viewerId),
            tone: attackerWon ? "bad" : "good",
          });
        } else {
          const isViewerAttacker = attackerId === viewerId;
          const enemyLosses = defenderLosses;
          const ownLosses = attackerLosses;
          pushResult({
            planetId,
            text: attackerWon ? "WON" : "LOST",
            vs: isViewerAttacker ? (defenderId ? { prefix: "vs", name: nameOf(defenderId), color: playerColor(defenderId) } : undefined) : { prefix: "", name: nameOf(attackerId), color: playerColor(attackerId) },
            sub: formatCombatSubtext(attackingForces, enemyLosses, ownLosses),
            color: playerColor(attackerId),
            tone: attackerWon ? "good" : "bad",
          });
        }
        break;
      }
      case "PLANET_CONQUERED": {
        effects.push({ key: `capture-${planetId}-${effects.length}`, planetId, kind: "capture", color: playerColor(actor) });
        // After a battle the battle label already tells the story
        if (battlePlanets.has(`${actor}|${planetId}`)) break;
        const previousOwnerId = str(e.data?.previousOwnerId);
        const incoming = num(e.data?.forces);
        const inLabel = incoming > 0 ? `⚔ ${incoming} in · ` : "";
        if (previousOwnerId && previousOwnerId === viewerId && actor !== viewerId) {
          pushResult({
            planetId,
            text: "LOST",
            vs: { prefix: "to", name: nameOf(actor), color: playerColor(actor) },
            sub: `${inLabel}undefended`,
            color: playerColor(viewerId),
            tone: "bad",
          });
        } else {
          pushResult({
            planetId,
            text: "CAPTURED",
            vs: actor === viewerId ? undefined : { prefix: "", name: nameOf(actor), color: playerColor(actor) },
            sub: `${inLabel}undefended`,
            color: playerColor(actor),
            tone: "good",
          });
        }
        break;
      }
      case "RETREAT": {
        const lost = num(e.data?.lost);
        pushResult({
          planetId,
          text: "RETREAT",
          sub: `${num(e.data?.forces)} out · −${lost} to retreat fire`,
          color: playerColor(actor),
          tone: lost > 0 ? "bad" : "info",
        });
        break;
      }
      case "PLANET_NEUTRALIZED":
        effects.push({ key: `capture-${planetId}-${effects.length}`, planetId, kind: "capture", color: playerColor(null) });
        pushResult({ planetId, text: "NEUTRAL", sub: "no defenders left", color: playerColor(null), tone: "info" });
        break;
      case "REINFORCEMENTS_ARRIVED":
        pushResult({ planetId, text: `+${num(e.data?.forces)}`, sub: "reinforced", color: playerColor(actor), tone: "info" });
        break;
      case "GENERATE_APPLIED":
        // A planet can have a manual and an auto Generate event (DDR-003 §9): keys stay unique
        effects.push({ key: `gen-${planetId}-${effects.length}`, planetId, kind: "generate", color: playerColor(actor) });
        pushResult({
          planetId,
          text: `+${num(e.data?.forces)}`,
          sub: e.data?.auto === true ? "auto-generated" : "generated",
          color: playerColor(actor),
          tone: "info",
        });
        break;
      case "SCAN_PERFORMED":
        effects.push({ key: `scan-${planetId}-${effects.length}`, planetId, kind: "scan", color: playerColor(actor) });
        pushResult({ planetId, text: "SCANNED", color: playerColor(actor), tone: "info" });
        break;
      case "SURVEY":
        // Deep Space (DDR-012): wider, slower waves than a Scan
        effects.push({ key: `survey-${planetId}-${effects.length}`, planetId, kind: "survey", color: playerColor(actor) });
        pushResult({ planetId, text: "SURVEYED", sub: surveySub(e.data?.found), color: playerColor(actor), tone: "info" });
        break;
      case "GENERATE_VOID":
      case "SCAN_VOID":
        pushResult({ planetId, text: "VOID", sub: e.type === "SCAN_VOID" ? "scan" : "generate", color: playerColor(actor), tone: "bad" });
        break;
      default:
        break;
    }
  }

  return { round, flights: [...flightsByKey.values()], effects, results, skirmishes };
}

interface SkirmishSideData {
  playerId: string;
  from: string;
  to: string;
  forces: number;
  losses: number;
}

function skirmishSide(value: unknown): SkirmishSideData | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const playerId = str(v.playerId);
  const from = str(v.from);
  const to = str(v.to);
  if (!playerId || !from || !to) return null;
  return { playerId, from, to, forces: num(v.forces), losses: num(v.losses) };
}

/** A siege marker on a contested planet the viewer may see (DDR-003 §4). */
export interface SiegeMarker {
  planetId: string;
  x: number;
  y: number;
  radius: number;
  /** Landed attacker units per player, largest first */
  landed: { playerId: string; units: number; color: string }[];
}

/** Siege markers for every contested planet in the view (involved players, or DEV god mode). */
export function siegeMarkers(
  view: Pick<PlayerView, "planets"> | null,
  points: Record<string, PlanetPoint>
): SiegeMarker[] {
  if (!view) return [];
  const markers: SiegeMarker[] = [];
  for (const planet of Object.values(view.planets)) {
    const point = points[planet.id];
    if (!planet.contested || !planet.landed || !point) continue;
    const landed = Object.entries(planet.landed)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([playerId, units]) => ({ playerId, units, color: playerColor(playerId) }));
    if (landed.length === 0) continue;
    markers.push({ planetId: planet.id, x: point.x, y: point.y, radius: point.radius, landed });
  }
  return markers.sort((a, b) => a.planetId.localeCompare(b.planetId));
}
