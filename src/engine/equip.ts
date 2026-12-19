import type { Equipment, GenerateOrder, Planet, PlayCardOrder, ScanOrder } from "../types.js";
import { createRng } from "../utils/prng.js";
import type { BattleHooks } from "./combat.js";
import { cardDef, type EquipDestroy, type EquipSpec } from "./cards.js";
import type { RoundContext, ValidateContext } from "./keywords.js";

/**
 * Equip cards (DDR-007 §1–§3, DDR-010 §4). An equip card is played onto an own planet and lies
 * there for a number of rounds, then goes to the discard pile. How it is destroyed (out of the game
 * for good) is its destruction type: `lives` take hits on the defender first, `planetLost` falls
 * with the planet, `attacked` falls at the first battle on its planet. What it does besides is an effect
 * handler in EQUIP_EFFECTS with hooks. The round code knows no single effect: the `equip` keyword
 * (keywords.ts) calls the functions of this module from its timing hooks.
 *
 * Every function here works on `ctx.equipment`, the next state's equipment (mutable), and never on
 * the equipment of the state handed to resolveTurn.
 */

export interface EquipEffect {
  /** Effect id, used by `CardDef.equip.effect` */
  id: string;
  /** Short text for the card face, e.g. "Scan +1 range" */
  short: string;
  /** How it works, one sentence for the card gallery */
  how: string;
  /** Route steps added to the own Scan from this planet (DDR-007 §3) */
  scanRadius?: number;
  /** Deep Space (DDR-012 §3): its planet scans by itself each round it lies there, no action needed */
  autoScan?: boolean;
  /** Units it adds in the production step, rolled with the seeded equipment stream; blocked like production */
  production?(rng: { next(): number }): number;
  /** Defender's edge in battles on this planet (BattleHooks.defenderEdge) */
  defenderEdge?: boolean;
  /** Credits to the owner's bank at the end of each round it acts, for the next round (Mining Station) */
  income?: number;
}

/**
 * Long-range Scanner (DDR-007 §3, DDR-012 §3): the own Scan from this planet reaches 1 route step
 * further. Deep Space: Survey and Scan from it reach 1 unit further, and it scans by itself each round.
 */
const scanner: EquipEffect = {
  id: "scanner",
  short: "Scan +1 range",
  how:
    "Your Scan from this planet reaches 1 route step further. Deep Space: your Survey and Scan from it reach 1 unit further, and it scans by itself every round it lies there (owners still need a Decoder).",
  scanRadius: 1,
  autoScan: true,
};

/**
 * Autofactory (DDR-009 §8): +1 unit in every production step while installed, the install round
 * included, every round until the planet is lost (no round limit since DDR-010 §11). Outside the card-production limit.
 */
const autoFactory: EquipEffect = {
  id: "autoFactory",
  short: "+1 unit per round",
  how: "+1 unit on this planet in each production step while installed, the install round included; not while the planet cannot produce. Not counted toward the production-card limit.",
  production: () => 1,
};

/** Laser Tower: ties go to the defender (Duel); the defender rolls one extra die (Risk). */
const laserTower: EquipEffect = {
  id: "laserTower",
  short: "Defender's edge",
  how: "In battles on this planet a tied duel is a defender win (Duel); the defender rolls 1 extra die and drops the lowest (Risk).",
  defenderEdge: true,
};

/** Shipyard (DDR-010 §8): +2 units in every production step while installed, the install round included. */
const shipyard: EquipEffect = {
  id: "shipyard",
  short: "+2 units per round",
  how: "+2 units on this planet in each production step while installed, the install round included; not while the planet cannot produce. Not counted toward the production-card limit.",
  production: () => 2,
};

/** Shield Generator (DDR-010 §8): nothing but its lives, which take the hits on the defenders first. */
const shield: EquipEffect = {
  id: "shield",
  short: "Shield",
  how: "Its lives take the hits on your defenders first.",
};

/**
 * Mining Station (DDR-010 §10): +2 Credits at the end of each round it acts, the install round
 * included, for the next round, so they survive `creditsExpire`. Nothing once the planet is lost.
 */
const mine: EquipEffect = {
  id: "mine",
  short: "+2 Credits per round",
  how: "+2 Credits at the end of each round while installed, the install round included; they arrive for the next round, so they never expire. Lost with the planet.",
  income: 2,
};

export const EQUIP_EFFECTS: Readonly<Record<string, EquipEffect>> = Object.freeze({ scanner, autoFactory, laserTower, shipyard, shield, mine });

/** The equip data of a card, or undefined for other cards. */
export function equipSpec(cardId: string): EquipSpec | undefined {
  return cardDef(cardId)?.equip;
}

/** The effect handler of an equip card. */
export function equipEffect(cardId: string): EquipEffect | undefined {
  const spec = equipSpec(cardId);
  return spec && Object.prototype.hasOwnProperty.call(EQUIP_EFFECTS, spec.effect) ? EQUIP_EFFECTS[spec.effect] : undefined;
}

/** Short text of a destruction type (DDR-010 §4), e.g. "5 lives" or "lost with the planet". */
export function equipDestroyText(spec: Pick<EquipSpec, "destroy" | "lives">): string {
  const texts: Record<EquipDestroy, string> = {
    lives: `${spec.lives ?? 0} lives`,
    planetLost: "lost with the planet",
    attacked: "destroyed when attacked",
  };
  return texts[spec.destroy];
}

/** Short card text, e.g. "Equip: Defender's edge · 5 lives · 4 rounds"; no rounds part without a limit. */
export function equipText(cardId: string): string {
  const spec = equipSpec(cardId);
  if (!spec) return "";
  return [`Equip: ${equipEffect(cardId)?.short ?? spec.effect}`, equipDestroyText(spec), equipRoundsText(spec)].filter((t) => t !== "").join(" · ");
}

/** How long an equip card acts: "4 rounds", or "" when it stays until destroyed (DDR-010 §4). */
export function equipRoundsText(spec: Pick<EquipSpec, "rounds">): string {
  return spec.rounds === undefined ? "" : `${spec.rounds} rounds`;
}

/** Rounds an equip card on the map still acts, e.g. "3 rounds left", or "no round limit". */
export function roundsLeftText(roundsLeft: number | undefined): string {
  return roundsLeft === undefined ? "no round limit" : `${roundsLeft} ${roundsLeft === 1 ? "round" : "rounds"} left`;
}

/** Why `target` cannot take this equip card now (validation), or null. */
export function equipCheck(ctx: ValidateContext, target: string | undefined): string | null {
  const t = target ? ctx.state.planets[target] : undefined;
  if (!t || t.ownerId !== ctx.playerId) return "Equip needs one of your planets";
  if (ctx.state.equipment?.[t.id] || ctx.equipped.has(t.id)) return `${t.name} already has equipment (at most 1 per planet)`;
  return null;
}

/** Equipment in this round that still acts for the planet's current owner. */
function activeOn(ctx: RoundContext, planet: Pick<Planet, "id" | "ownerId">): Equipment | undefined {
  const eq = ctx.equipment[planet.id];
  if (!eq || eq.ownerId !== planet.ownerId) return undefined;
  return equipSpec(eq.cardId)?.destroy !== "lives" || eq.lives > 0 ? eq : undefined;
}

interface EquipScratch {
  /** planet id → hits taken this round and the attackers that dealt them; `attacked`: destroyed by a battle */
  hits: Record<
    string,
    { cardId: string; ownerId: string; absorbed: number; attackers: Set<string>; destroyed: boolean; attacked?: boolean }
  >;
}

function scratch(ctx: RoundContext): EquipScratch {
  return (ctx.scratch.equip ??= { hits: {} }) as EquipScratch;
}

/**
 * The card leaves the planet (DDR-010 §4): ran out → the owner's discard pile; destroyed → out of
 * the game for good.
 */
function removeEquipment(ctx: RoundContext, planetId: string, destroyed: boolean): Equipment | undefined {
  const eq = ctx.equipment[planetId];
  if (!eq) return undefined;
  delete ctx.equipment[planetId];
  if (!destroyed) ctx.cards[eq.ownerId]?.discard.push(eq.cardId);
  return eq;
}

/** Play: the card lies on the planet from now on, with its full lives and rounds. */
export function placeEquipment(ctx: RoundContext, play: PlayCardOrder, planetId: string): void {
  const spec = equipSpec(play.cardId);
  if (!spec) return;
  const lives = spec.destroy === "lives" ? (spec.lives ?? 0) : 0;
  ctx.equipment[planetId] = { cardId: play.cardId, ownerId: play.playerId, lives, ...(spec.rounds !== undefined ? { roundsLeft: spec.rounds } : {}) };
}

/** Production orders of the equipment (Auto Factory), seeded, in planet id order. */
export function equipmentProduction(ctx: RoundContext): GenerateOrder[] {
  const rng = createRng((ctx.seed + 0x2545f491) >>> 0);
  const orders: GenerateOrder[] = [];
  for (const planetId of Object.keys(ctx.equipment).sort()) {
    const eq = ctx.equipment[planetId]!;
    const effect = equipEffect(eq.cardId);
    if (!effect?.production) continue;
    const units = effect.production(rng);
    if (units > 0) orders.push({ type: "GENERATE", playerId: eq.ownerId, planetId, amount: units, cardId: eq.cardId });
  }
  return orders;
}

/**
 * Deep Space (DDR-012 §3): the Scan orders the equipment gives this round (Long-range Scanner), for
 * the player who played it, in planet id order. The round code drops those on a planet that is not
 * theirs any more and those the player already ordered.
 */
export function equipmentScans(ctx: RoundContext): ScanOrder[] {
  if (ctx.config.deepSpace !== true) return [];
  return Object.keys(ctx.equipment)
    .sort()
    .filter((planetId) => equipEffect(ctx.equipment[planetId]!.cardId)?.autoScan === true)
    .map((planetId) => ({ type: "SCAN", playerId: ctx.equipment[planetId]!.ownerId, planetId }));
}

/** Extra Scan route steps of the equipment on `planetId` for its owner `playerId`. */
export function equipmentScanBonus(ctx: RoundContext, planetId: string, playerId: string): number {
  const eq = ctx.equipment[planetId];
  return eq && eq.ownerId === playerId ? (equipEffect(eq.cardId)?.scanRadius ?? 0) : 0;
}

/**
 * Battle hooks of the equipment on `planet` (DDR-007 §2, DDR-010 §4), only while the planet's
 * current owner is the player who played it. Type `attacked`: destroyed at once, before it acts in
 * this battle. Type `lives`: its lives take the hits on the defender first, one life per hit; at 0
 * lives it is destroyed at once. Type `planetLost`: acts, takes no hits.
 */
export function equipmentBattleHooks(ctx: RoundContext, planet: Planet, colours: readonly string[]): BattleHooks | undefined {
  const eq = activeOn(ctx, planet);
  if (!eq) return undefined;
  const effect = equipEffect(eq.cardId);
  const destroy = equipSpec(eq.cardId)?.destroy;
  const planetId = planet.id;
  if (destroy === "attacked") {
    scratch(ctx).hits[planetId] = {
      cardId: eq.cardId,
      ownerId: eq.ownerId,
      absorbed: 0,
      attackers: new Set(colours),
      destroyed: true,
      attacked: true,
    };
    removeEquipment(ctx, planetId, true);
    return undefined;
  }
  const edge = effect?.defenderEdge ? { defenderEdge: true } : {};
  if (destroy !== "lives") return effect?.defenderEdge ? edge : undefined;
  let live = eq;
  return {
    ...edge,
    absorbDefenderHits(hits: number): number {
      if (ctx.equipment[planetId] !== live || hits <= 0) return hits;
      const taken = Math.min(hits, live.lives);
      // A fresh object: the equipment of the round-start state is never changed
      const next = { ...live, lives: live.lives - taken };
      live = next;
      const log = (scratch(ctx).hits[planetId] ??= {
        cardId: eq.cardId,
        ownerId: eq.ownerId,
        absorbed: 0,
        attackers: new Set<string>(),
        destroyed: false,
      });
      log.absorbed += taken;
      for (const c of colours) log.attackers.add(c);
      ctx.equipment[planetId] = next;
      if (next.lives <= 0) {
        log.destroyed = true;
        removeEquipment(ctx, planetId, true);
      }
      return hits - taken;
    },
  };
}

/**
 * End of round (DDR-007 §1, DDR-010 §4): the hit and destruction reports of this round, then
 * equipment whose planet changed owner is destroyed (out of the game), then every other piece
 * loses a round and goes to the owner's discard pile at 0. Planets in id order, so the events are
 * deterministic.
 */
export function settleEquipment(ctx: RoundContext, planets: Readonly<Record<string, Planet>>): void {
  const name = (cardId: string) => cardDef(cardId)?.name ?? cardId;
  for (const [planetId, h] of Object.entries(scratch(ctx).hits).sort(([a], [b]) => a.localeCompare(b))) {
    const left = ctx.equipment[planetId]?.lives ?? 0;
    ctx.events.push({
      type: h.destroyed ? "EQUIP_DESTROYED" : "EQUIP_HIT",
      round: ctx.round,
      playerId: h.ownerId,
      planetId,
      description: h.attacked
        ? `${ctx.playerName(h.ownerId)}'s ${name(h.cardId)} on ${ctx.planetName(planetId)} was destroyed by the attack (out of the game)`
        : h.destroyed
        ? `${ctx.playerName(h.ownerId)}'s ${name(h.cardId)} on ${ctx.planetName(planetId)} took ${h.absorbed} hit${h.absorbed === 1 ? "" : "s"} and was destroyed (out of the game)`
        : `${ctx.playerName(h.ownerId)}'s ${name(h.cardId)} on ${ctx.planetName(planetId)} took ${h.absorbed} hit${h.absorbed === 1 ? "" : "s"} (${left} ${left === 1 ? "life" : "lives"} left)`,
      data: { cardId: h.cardId, absorbed: h.absorbed, livesLeft: left, reason: h.attacked ? "attacked" : "lives", visibleTo: [h.ownerId, ...[...h.attackers].sort()] },
    });
  }
  for (const planetId of Object.keys(ctx.equipment).sort()) {
    const eq = ctx.equipment[planetId]!;
    if (planets[planetId]?.ownerId !== eq.ownerId) {
      removeEquipment(ctx, planetId, true);
      ctx.events.push({
        type: "EQUIP_REMOVED",
        round: ctx.round,
        playerId: eq.ownerId,
        planetId,
        description: `${ctx.playerName(eq.ownerId)}'s ${name(eq.cardId)} on ${ctx.planetName(planetId)} was destroyed: the planet changed owner (out of the game)`,
        data: { cardId: eq.cardId, reason: "owner" },
      });
      continue;
    }
    const income = equipEffect(eq.cardId)?.income ?? 0;
    const pc = ctx.cards[eq.ownerId];
    if (income > 0 && pc) {
      pc.bank += income;
      ctx.events.push({
        type: "EQUIP_INCOME",
        round: ctx.round,
        playerId: eq.ownerId,
        planetId,
        description: `${name(eq.cardId)} on ${ctx.planetName(planetId)}: +${income} Credits for ${ctx.playerName(eq.ownerId)} next round`,
        data: { cardId: eq.cardId, credits: income },
      });
    }
    // Without a round limit it stays until it is destroyed (DDR-010 §4)
    if (eq.roundsLeft === undefined) continue;
    const next = { ...eq, roundsLeft: eq.roundsLeft - 1 };
    ctx.equipment[planetId] = next;
    if (next.roundsLeft <= 0) {
      removeEquipment(ctx, planetId, false);
      ctx.events.push({
        type: "EQUIP_REMOVED",
        round: ctx.round,
        playerId: eq.ownerId,
        planetId,
        description: `${ctx.playerName(eq.ownerId)}'s ${name(eq.cardId)} on ${ctx.planetName(planetId)} ran out (to the discard pile)`,
        data: { cardId: eq.cardId, reason: "rounds" },
      });
    }
  }
}
