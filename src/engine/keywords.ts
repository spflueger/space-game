import type { GameConfig } from "../config.js";
import type { GameState, GenerateOrder, Planet, PlayCardOrder, PlayerCards, TurnEvent } from "../types.js";

/**
 * Card keyword handlers (DDR-004 §4). A card is data: a list of keyword amounts. Each keyword is a
 * handler with explicit timing hooks; the round code only calls the hooks in order and knows no
 * single keyword. A new keyword (a planet passive, a delayed bomb, a colour combo, …) is a new
 * handler in KEYWORDS, not a change of the round code.
 *
 * Timing of the hooks in one round:
 * 1. `check` / `book` while the orders are validated (a play is accepted only if every keyword's
 *    check passes; then every keyword books, e.g. Credits for this round's buys).
 * 2. `onPlay` at the start of resolution, after validation: immediate effects (Credits, Draw, Scrap)
 *    and anything a later hook needs, kept in `ctx.scratch`.
 * 3. `production` before the production step (DDR-003 §8 timing): GENERATE-like orders to apply.
 * 4. `preBattle` before the first exchange of each planet battle, after crossing skirmishes.
 * 5. `endOfRound` after production and card buys, before the victory check and the refill.
 */

/** What a keyword targets; the client and bots pick targets by kind. */
export type TargetKind = "ownPlanet" | "attackPlanet" | "handCard";

/** Validation state of one player's card plays in one round. */
export interface ValidateContext {
  state: Pick<GameState, "planets"> & Partial<Pick<GameState, "round" | "sieges" | "cards">>;
  playerId: string;
  config: Partial<Pick<GameConfig, "maxGeneratePerPlanet" | "siegeBlocksPlanet">>;
  /** GENERATE and production uses per planet so far (shared with GENERATE, DDR-004 §4) */
  generateCount: Record<string, number>;
  /** Cards still in the hand after the plays so far */
  handLeft: Map<string, number>;
  /** Credits for this round's buys: bank plus the Credits of the plays so far */
  credits: number;
}

/** Shared round state the resolution hooks work on. */
export interface RoundContext {
  round: number;
  config: GameConfig;
  /** Next round's cards of every player (mutable) */
  cards: Record<string, PlayerCards>;
  events: TurnEvent[];
  playerName(id: string | null | undefined): string;
  planetName(id: string): string;
  /** Per-keyword storage for this round, keyed by keyword id */
  scratch: Record<string, unknown>;
}

export interface KeywordHandler {
  id: string;
  /** Display name, e.g. "Produce" */
  label: string;
  /** How the keyword works with amount `n`, one sentence for the card gallery */
  how(n: number): string;
  /** The target the keyword needs, if any; stored in `PlayCardOrder.targets[id]` */
  target?: TargetKind;
  /** Why this play cannot be accepted, or null. Pure. */
  check?(ctx: ValidateContext, amount: number, target: string | undefined): string | null;
  /** Books an accepted play in the validation state */
  book?(ctx: ValidateContext, amount: number, target: string | undefined): void;
  /** At the start of resolution, once per accepted play */
  onPlay?(ctx: RoundContext, amount: number, play: PlayCardOrder, target: string | undefined): void;
  /** Orders the production step applies (amount = units) */
  production?(ctx: RoundContext): GenerateOrder[];
  /** Before the first exchange of a battle on `planet` with these attacking colours; may change forces */
  preBattle?(ctx: RoundContext, planet: Planet, colours: readonly string[]): void;
  /** After production and buys */
  endOfRound?(ctx: RoundContext): void;
}

/** Produce N (DDR-004 §4): +N units on an own planet, blocked like production. */
const produce: KeywordHandler = {
  id: "produce",
  label: "Produce",
  how: (n) => `+${n} units on one of your planets, in the production step; not on a contested or just conquered planet.`,
  target: "ownPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t || t.ownerId !== ctx.playerId) return "Produce needs an own planet as target";
    const contested = Object.values(ctx.state.sieges?.[t.id]?.landed ?? {}).some((n) => n > 0);
    if ((ctx.config.siegeBlocksPlanet ?? true) && contested) {
      return `${t.name} is contested and cannot produce`;
    }
    if (t.productionBlockedUntilRound !== undefined && (ctx.state.round ?? 0) <= t.productionBlockedUntilRound) {
      return `${t.name} cannot produce until round ${t.productionBlockedUntilRound + 1} (recently conquered)`;
    }
    const max = ctx.config.maxGeneratePerPlanet ?? 0;
    if (max > 0 && (ctx.generateCount[t.id] ?? 0) >= max) return `at most ${max} production per planet per round`;
    return null;
  },
  book(ctx, _n, target) {
    ctx.generateCount[target!] = (ctx.generateCount[target!] ?? 0) + 1;
  },
  onPlay(ctx, n, play, target) {
    const queued = (ctx.scratch.produce ??= []) as GenerateOrder[];
    queued.push({ type: "GENERATE", playerId: play.playerId, planetId: target!, amount: n, cardId: play.cardId });
  },
  production(ctx) {
    return (ctx.scratch.produce as GenerateOrder[] | undefined) ?? [];
  },
};

interface AssaultScratch {
  /** planet → player → amount */
  byPlanet: Record<string, Record<string, number>>;
  used: Set<string>;
}

/** Assault N (DDR-004 §4): N defenders destroyed before the first exchange; wasted without a battle. */
const assault: KeywordHandler = {
  id: "assault",
  label: "Assault",
  how: (n) => `${n} defenders of a planet you attack this round are destroyed before the first exchange; wasted without a battle there.`,
  target: "attackPlanet",
  check(ctx, _n, target) {
    const t = target ? ctx.state.planets[target] : undefined;
    if (!t) return "Assault needs a target planet";
    const landed = ctx.state.sieges?.[t.id]?.landed[ctx.playerId] ?? 0;
    if (t.ownerId === ctx.playerId && landed <= 0) return "Assault cannot target an own planet";
    return null;
  },
  onPlay(ctx, n, play, target) {
    const s = (ctx.scratch.assault ??= { byPlanet: {}, used: new Set<string>() }) as AssaultScratch;
    const byPlayer = (s.byPlanet[target!] ??= {});
    byPlayer[play.playerId] = (byPlayer[play.playerId] ?? 0) + n;
  },
  preBattle(ctx, planet, colours) {
    const s = ctx.scratch.assault as AssaultScratch | undefined;
    const byPlayer = s?.byPlanet[planet.id];
    if (!s || !byPlayer) return;
    for (const c of [...colours].sort()) {
      const n = byPlayer[c] ?? 0;
      if (n <= 0 || c === planet.ownerId || s.used.has(`${planet.id}|${c}`)) continue;
      s.used.add(`${planet.id}|${c}`);
      const destroyed = Math.min(n, Math.max(0, planet.forces));
      planet.forces -= destroyed;
      ctx.events.push({
        type: "ASSAULT",
        round: ctx.round,
        playerId: c,
        planetId: planet.id,
        description: `${ctx.playerName(c)}'s assault on ${planet.name} destroyed ${destroyed} defending forces before the battle`,
        data: {
          attackerId: c,
          defenderId: planet.ownerId,
          assault: n,
          destroyed,
          visibleTo: [c, ...(planet.ownerId ? [planet.ownerId] : [])],
        },
      });
    }
  },
  endOfRound(ctx) {
    const s = ctx.scratch.assault as AssaultScratch | undefined;
    if (!s) return;
    for (const [planetId, byPlayer] of Object.entries(s.byPlanet)) {
      for (const [pId, n] of Object.entries(byPlayer)) {
        if (n <= 0 || s.used.has(`${planetId}|${pId}`)) continue;
        ctx.events.push({
          type: "ASSAULT_WASTED",
          round: ctx.round,
          playerId: pId,
          planetId,
          description: `${ctx.playerName(pId)}'s assault on ${ctx.planetName(planetId)} was wasted: no battle there this round`,
          data: { assault: n },
        });
      }
    }
  },
};

/** Credits N (DDR-004 §4): to the bank; they pay for buys in the same round. */
const credits: KeywordHandler = {
  id: "credits",
  label: "Credits",
  how: (n) => `+${n} Credits to your bank; they pay for buys this round already.`,
  book(ctx, n) {
    ctx.credits += n;
  },
  onPlay(ctx, n, play) {
    const pc = ctx.cards[play.playerId];
    if (pc) pc.bank += n;
  },
};

/** Draw N (DDR-004 §4): N extra cards at the next refill. */
const draw: KeywordHandler = {
  id: "draw",
  label: "Draw",
  how: (n) => `${n} extra card${n === 1 ? "" : "s"} at the next refill.`,
  onPlay(ctx, n, play) {
    const pc = ctx.cards[play.playerId];
    if (pc) pc.extraDraw += n;
  },
};

/** Scrap 1 (DDR-004 §4): a card of the hand leaves the game. */
const scrap: KeywordHandler = {
  id: "scrap",
  label: "Scrap",
  how: () => "Another card of your hand leaves the game for good (thin your deck).",
  target: "handCard",
  check(ctx, _n, target) {
    if (!target || (ctx.handLeft.get(target) ?? 0) <= 0) return "Scrap needs another card from the hand";
    return null;
  },
  book(ctx, _n, target) {
    ctx.handLeft.set(target!, (ctx.handLeft.get(target!) ?? 0) - 1);
  },
  onPlay(ctx, _n, play, target) {
    const pc = ctx.cards[play.playerId];
    const i = pc?.hand.indexOf(target!) ?? -1;
    if (pc && i >= 0) pc.hand.splice(i, 1);
  },
};

/**
 * Every keyword, in the order a card's targets are picked and its hooks run. The display name of
 * the Credits keyword comes from RESOURCE_NAME (cards.ts).
 */
export const KEYWORDS: readonly KeywordHandler[] = Object.freeze([produce, assault, credits, draw, scrap]);

export function keywordHandler(id: string): KeywordHandler | undefined {
  return KEYWORDS.find((k) => k.id === id);
}

/** The keywords of a card's effects in registry order, with their amounts. */
export function cardKeywords(effects: Readonly<Record<string, number | undefined>>): Array<{ handler: KeywordHandler; amount: number }> {
  const result: Array<{ handler: KeywordHandler; amount: number }> = [];
  for (const handler of KEYWORDS) {
    const amount = effects[handler.id] ?? 0;
    if (amount > 0) result.push({ handler, amount });
  }
  return result;
}
