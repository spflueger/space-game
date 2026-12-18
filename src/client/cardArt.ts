import { CARDS, cardDef, type CardColour } from "../engine/cards.js";

/**
 * Card illustrations (DDR-004 card data): one small flat inline SVG per card id, with a fallback
 * per colour group. All share one frame (120 × 72, dark space, a few stars), light from the top
 * left (bright edges up-left, shadows down-right) and few shapes, so they read at hand-card size
 * and scale cleanly to the enlarged card. No ids or gradients: many copies can sit on one page.
 */

const W = 120;
const H = 72;

/** Hull colours: lit side, base, shadow. */
const HULL = { lit: "#f1f5f9", base: "#cbd5e1", dark: "#64748b" };
const ACCENT: Readonly<Record<CardColour, string>> = {
  industry: "#46c38a",
  military: "#ff6b5e",
  commerce: "#f2c14e",
  intel: "#6aa7ff",
};

function frame(inner: string, colour: CardColour): string {
  const stars = [
    [12, 10, 1],
    [30, 58, 0.8],
    [58, 8, 0.9],
    [92, 14, 1.1],
    [108, 52, 0.8],
    [76, 64, 0.7],
  ]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e2e8f0" opacity="0.7"/>`)
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">` +
    `<rect width="${W}" height="${H}" fill="#0c1330"/>` +
    `<circle cx="104" cy="66" r="30" fill="${ACCENT[colour]}" opacity="0.12"/>` +
    stars +
    inner +
    `</svg>`
  );
}

/** A coin with a ◈ mark, lit from the top left. */
function coin(cx: number, cy: number, r: number): string {
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#c8901a"/>` +
    `<circle cx="${cx - r * 0.12}" cy="${cy - r * 0.12}" r="${r * 0.84}" fill="#f2c14e"/>` +
    `<path d="M${cx} ${cy - r * 0.45} L${cx + r * 0.45} ${cy} L${cx} ${cy + r * 0.45} L${cx - r * 0.45} ${cy} Z" fill="#8a5a00"/>` +
    `<path d="M${cx - r * 0.55} ${cy - r * 0.35} A${r * 0.7} ${r * 0.7} 0 0 1 ${cx - r * 0.1} ${cy - r * 0.68}" stroke="#fff3c4" stroke-width="${Math.max(1, r * 0.14)}" fill="none" stroke-linecap="round"/>`
  );
}

/** A small arrow-head fighter pointing right, centred at (x, y), size s. */
function fighter(x: number, y: number, s: number): string {
  return (
    `<path d="M${x + s} ${y} L${x - s * 0.8} ${y - s * 0.7} L${x - s * 0.4} ${y} L${x - s * 0.8} ${y + s * 0.7} Z" fill="${HULL.base}"/>` +
    `<path d="M${x + s} ${y} L${x - s * 0.8} ${y - s * 0.7} L${x - s * 0.4} ${y} Z" fill="${HULL.lit}"/>` +
    `<circle cx="${x - s * 0.55}" cy="${y}" r="${s * 0.18}" fill="#ff9f6b"/>`
  );
}

/** A long capital ship hull pointing right. */
function capital(x: number, y: number, len: number, h: number): string {
  return (
    `<path d="M${x + len / 2} ${y} L${x + len * 0.3} ${y - h / 2} L${x - len / 2} ${y - h / 2} L${x - len / 2} ${y + h / 2} L${x + len * 0.3} ${y + h / 2} Z" fill="${HULL.base}"/>` +
    `<path d="M${x + len / 2} ${y} L${x + len * 0.3} ${y - h / 2} L${x - len / 2} ${y - h / 2} L${x - len / 2} ${y - h * 0.1} Z" fill="${HULL.lit}"/>` +
    `<rect x="${x - len / 2}" y="${y + h * 0.15}" width="${len * 0.75}" height="${h * 0.35}" fill="${HULL.dark}"/>` +
    `<rect x="${x - len / 2 - 4}" y="${y - h * 0.25}" width="4" height="${h * 0.5}" fill="#ff9f6b"/>`
  );
}

/** A factory block with a chimney and lit windows. */
function factory(x: number, y: number, w: number, h: number, colour: string): string {
  return (
    `<rect x="${x + w * 0.7}" y="${y - h * 0.55}" width="${w * 0.14}" height="${h * 0.6}" fill="${HULL.dark}"/>` +
    `<path d="M${x} ${y + h} L${x} ${y + h * 0.3} L${x + w * 0.25} ${y} L${x + w * 0.25} ${y + h * 0.3} L${x + w * 0.5} ${y} L${x + w * 0.5} ${y + h * 0.3} L${x + w} ${y + h * 0.3} L${x + w} ${y + h} Z" fill="${HULL.base}"/>` +
    `<path d="M${x} ${y + h * 0.3} L${x + w * 0.25} ${y} L${x + w * 0.25} ${y + h * 0.08} L${x} ${y + h * 0.38} Z M${x + w * 0.25} ${y + h * 0.3} L${x + w * 0.5} ${y} L${x + w * 0.5} ${y + h * 0.08} L${x + w * 0.25} ${y + h * 0.38} Z" fill="${HULL.lit}"/>` +
    [0.12, 0.38, 0.64]
      .map((f) => `<rect x="${x + w * f}" y="${y + h * 0.55}" width="${w * 0.16}" height="${h * 0.2}" fill="${colour}"/>`)
      .join("")
  );
}

/** A planet lit from the top left. */
function planet(cx: number, cy: number, r: number, colour: string): string {
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colour}"/>` +
    `<circle cx="${cx + r * 0.3}" cy="${cy + r * 0.3}" r="${r * 0.85}" fill="#0c1330" opacity="0.35"/>` +
    `<circle cx="${cx - r * 0.35}" cy="${cy - r * 0.35}" r="${r * 0.25}" fill="#ffffff" opacity="0.35"/>`
  );
}

const ART: Readonly<Record<string, string>> = {
  supply: frame(
    // Cargo pods on a small hauler
    `<rect x="30" y="30" width="22" height="18" rx="2" fill="#8a5a2b"/><rect x="30" y="30" width="22" height="5" fill="#c08a4a"/>` +
      `<rect x="54" y="30" width="22" height="18" rx="2" fill="#8a5a2b"/><rect x="54" y="30" width="22" height="5" fill="#c08a4a"/>` +
      `<path d="M78 28 L92 39 L78 50 Z" fill="${HULL.base}"/><path d="M78 28 L92 39 L78 39 Z" fill="${HULL.lit}"/>` +
      `<rect x="24" y="35" width="6" height="8" fill="#ff9f6b"/><path d="M41 36 v8 M65 36 v8" stroke="#46c38a" stroke-width="3"/>`,
    "industry"
  ),
  trade: frame(
    // Two coins changing hands
    coin(44, 36, 14) + coin(76, 36, 14) + `<path d="M56 24 q4 -6 8 0 M64 48 q-4 6 -8 0" stroke="#e2e8f0" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    "commerce"
  ),
  recycle: frame(
    // Three arrows chasing each other round a card
    `<rect x="50" y="24" width="20" height="26" rx="2" fill="${HULL.base}"/><rect x="50" y="24" width="20" height="6" fill="${HULL.lit}"/>` +
      `<path d="M38 36 A22 22 0 0 1 60 14 M82 36 A22 22 0 0 1 60 58 M60 58 A22 22 0 0 1 38 36" stroke="#eab308" stroke-width="3" fill="none" stroke-linecap="round"/>` +
      `<path d="M60 10 L66 14 L60 18 Z M60 54 L54 58 L60 62 Z" fill="#eab308"/>`,
    "commerce"
  ),
  recon: frame(
    // A probe sweeping a planet with a scan cone
    planet(84, 40, 13, "#6aa7ff") +
      `<path d="M30 30 L72 26 L72 54 Z" fill="#6aa7ff" opacity="0.25"/>` +
      `<rect x="22" y="26" width="12" height="8" rx="2" fill="${HULL.base}"/><rect x="22" y="26" width="12" height="3" fill="${HULL.lit}"/>`,
    "intel"
  ),
  stealth: frame(
    // A dim fighter half hidden in a dark cloud
    `<ellipse cx="60" cy="38" rx="40" ry="16" fill="#0c1330" opacity="0.9"/>` +
      `<g opacity="0.45">${fighter(58, 36, 16)}</g>` +
      `<path d="M24 30 H40 M20 38 H38 M26 46 H40" stroke="#6aa7ff" stroke-width="1.5" stroke-linecap="round" opacity="0.5"/>`,
    "intel"
  ),
  fortify: frame(
    // A shield dome over a planet
    planet(60, 46, 12, "#46c38a") +
      `<path d="M34 50 A26 26 0 0 1 86 50" stroke="#ff6b5e" stroke-width="3" fill="none"/>` +
      `<path d="M38 50 A22 22 0 0 1 82 50" stroke="#ffd2c4" stroke-width="1" fill="none" opacity="0.6"/>`,
    "military"
  ),
  productionBeacon: frame(
    // A beacon tower with rings around a planet
    planet(36, 44, 10, "#46c38a") +
      `<rect x="70" y="24" width="6" height="30" fill="${HULL.base}"/><circle cx="73" cy="22" r="4" fill="#46c38a"/>` +
      `<circle cx="73" cy="22" r="12" stroke="#46c38a" stroke-width="1.5" fill="none" opacity="0.6"/>` +
      `<circle cx="73" cy="22" r="20" stroke="#46c38a" stroke-width="1" fill="none" opacity="0.35"/>`,
    "industry"
  ),
  mercenaryContract: frame(
    // Two hired fighters and a coin
    fighter(40, 28, 12) + fighter(40, 46, 12) + coin(84, 37, 13),
    "commerce"
  ),
  strike: frame(
    fighter(46, 36, 16) + `<path d="M64 36 H100" stroke="#ff6b5e" stroke-width="3" stroke-linecap="round"/><circle cx="102" cy="36" r="4" fill="#ffd2c4"/>`,
    "military"
  ),
  assemblyLine: frame(
    factory(18, 20, 50, 30, "#46c38a") +
      `<rect x="70" y="44" width="40" height="6" rx="3" fill="${HULL.dark}"/>` +
      `<rect x="74" y="36" width="9" height="8" fill="${HULL.base}"/><rect x="88" y="36" width="9" height="8" fill="${HULL.base}"/>` +
      `<rect x="74" y="36" width="9" height="2.5" fill="${HULL.lit}"/><rect x="88" y="36" width="9" height="2.5" fill="${HULL.lit}"/>`,
    "industry"
  ),
  courier: frame(
    fighter(56, 34, 14) +
      `<path d="M20 30 H38 M14 36 H36 M22 42 H38" stroke="#6aa7ff" stroke-width="2" stroke-linecap="round" opacity="0.7"/>` +
      coin(86, 40, 10),
    "commerce"
  ),
  logisticsHub: frame(
    // A depot ring with two docked haulers and arrows of extra traffic
    `<circle cx="60" cy="38" r="16" fill="none" stroke="${HULL.base}" stroke-width="5"/><circle cx="60" cy="38" r="6" fill="${HULL.lit}"/>` +
      `<rect x="20" y="33" width="16" height="10" rx="3" fill="${HULL.base}"/><rect x="84" y="33" width="16" height="10" rx="3" fill="${HULL.base}"/>` +
      `<path d="M28 20 l6 -6 l6 6 M80 56 l6 6 l6 -6" stroke="#6aa7ff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
    "commerce"
  ),
  raider: frame(
    fighter(40, 30, 14) + `<path d="M56 30 H84" stroke="#ff6b5e" stroke-width="2.5" stroke-linecap="round"/>` + coin(86, 46, 10),
    "military"
  ),
  foundry: frame(
    // A furnace with a glowing mouth and a crucible
    `<path d="M30 56 L36 20 H66 L72 56 Z" fill="${HULL.base}"/><path d="M36 20 H66 L64 28 H38 Z" fill="${HULL.lit}"/>` +
      `<rect x="42" y="34" width="18" height="14" rx="3" fill="#ff9f3b"/><rect x="45" y="37" width="12" height="8" rx="2" fill="#ffe08a"/>` +
      `<path d="M80 40 H100 L96 54 H84 Z" fill="${HULL.dark}"/><ellipse cx="90" cy="40" rx="10" ry="3" fill="#ff9f3b"/>` +
      coin(100, 22, 7),
    "industry"
  ),
  strikeWing: frame(fighter(40, 22, 11) + fighter(58, 38, 13) + fighter(40, 54, 11), "military"),
  recycler: frame(
    // Recycling arrows around a card
    `<rect x="50" y="22" width="20" height="28" rx="3" fill="${HULL.base}"/><rect x="50" y="22" width="20" height="6" rx="2" fill="${HULL.lit}"/>` +
      `<path d="M40 36 A22 22 0 0 1 76 18" stroke="#46c38a" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M76 12 L82 20 L72 22 Z" fill="#46c38a"/>` +
      `<path d="M80 36 A22 22 0 0 1 44 54" stroke="#46c38a" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M44 60 L38 52 L48 50 Z" fill="#46c38a"/>`,
    "commerce"
  ),
  industrialHub: frame(
    // An orbital station: ring, core, solar arms
    `<rect x="14" y="32" width="26" height="8" fill="#6aa7ff"/><rect x="80" y="32" width="26" height="8" fill="#6aa7ff"/>` +
      `<rect x="14" y="32" width="26" height="2.5" fill="#bcd6ff"/><rect x="80" y="32" width="26" height="2.5" fill="#bcd6ff"/>` +
      `<circle cx="60" cy="36" r="20" fill="none" stroke="${HULL.base}" stroke-width="6"/>` +
      `<path d="M44 26 A20 20 0 0 1 70 18" stroke="${HULL.lit}" stroke-width="3" fill="none"/>` +
      `<circle cx="60" cy="36" r="9" fill="${HULL.dark}"/><circle cx="58" cy="34" r="5" fill="#46c38a"/>`,
    "industry"
  ),
  bombardFrigate: frame(
    capital(36, 26, 40, 12) +
      `<path d="M58 30 L84 48" stroke="#ff6b5e" stroke-width="3" stroke-linecap="round"/>` +
      planet(94, 56, 16, "#5b7bb5") +
      `<circle cx="86" cy="50" r="6" fill="#ffd2a1"/><circle cx="86" cy="50" r="3" fill="#ffffff"/>`,
    "military"
  ),
  surveyDrone: frame(
    `<circle cx="46" cy="38" r="10" fill="${HULL.base}"/><path d="M38 32 A10 10 0 0 1 50 28" stroke="${HULL.lit}" stroke-width="3" fill="none"/>` +
      `<circle cx="46" cy="38" r="4" fill="#6aa7ff"/><path d="M36 38 H24 M56 38 H62" stroke="${HULL.dark}" stroke-width="3"/>` +
      `<path d="M68 26 A16 16 0 0 1 68 50 M76 20 A24 24 0 0 1 76 56 M84 14 A32 32 0 0 1 84 62" stroke="#6aa7ff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
    "intel"
  ),
  battleCruiser: frame(
    capital(52, 34, 64, 18) +
      `<rect x="40" y="22" width="12" height="6" fill="${HULL.dark}"/><rect x="40" y="22" width="12" height="2" fill="${HULL.lit}"/>` +
      `<path d="M84 34 H108" stroke="#ff6b5e" stroke-width="2.5" stroke-linecap="round"/>` +
      `<circle cx="28" cy="52" r="5" fill="#46c38a" opacity="0.8"/><path d="M28 48 v8 M24 52 h8" stroke="#0c1330" stroke-width="2"/>`,
    "military"
  ),
  dreadnought: frame(
    capital(56, 36, 92, 26) +
      `<rect x="30" y="20" width="16" height="6" fill="${HULL.dark}"/><rect x="52" y="20" width="16" height="6" fill="${HULL.dark}"/>` +
      `<rect x="30" y="20" width="16" height="2" fill="${HULL.lit}"/><rect x="52" y="20" width="16" height="2" fill="${HULL.lit}"/>` +
      `<path d="M102 36 H116" stroke="#ff6b5e" stroke-width="3" stroke-linecap="round"/>`,
    "military"
  ),
  megaForge: frame(
    // A huge forge on a planet, sparks flying
    planet(60, 82, 40, "#3a4a6b") +
      `<path d="M38 50 L44 22 H76 L82 50 Z" fill="${HULL.base}"/><path d="M44 22 H76 L74 30 H46 Z" fill="${HULL.lit}"/>` +
      `<rect x="50" y="34" width="20" height="14" rx="3" fill="#ff9f3b"/><rect x="54" y="37" width="12" height="8" rx="2" fill="#ffe08a"/>` +
      `<circle cx="88" cy="20" r="2" fill="#ffe08a"/><circle cx="94" cy="28" r="1.5" fill="#ff9f3b"/><circle cx="30" cy="18" r="1.8" fill="#ffe08a"/><circle cx="24" cy="28" r="1.4" fill="#ff9f3b"/>`,
    "industry"
  ),
  // Equip cards (DDR-007): an installation standing on a planet's surface
  longRangeScanner: frame(
    // A radar dish on the planet's rim, its waves reaching far across the map
    planet(26, 84, 34, "#3a4a6b") +
      `<rect x="25" y="40" width="5" height="12" fill="${HULL.dark}"/>` +
      `<path d="M14 40 Q28 22 44 32 Z" fill="${HULL.base}"/><path d="M14 40 Q22 28 34 26 L30 32 Z" fill="${HULL.lit}"/>` +
      `<circle cx="34" cy="30" r="2.5" fill="#6aa7ff"/>` +
      `<path d="M50 26 A12 12 0 0 1 50 42 M62 18 A22 22 0 0 1 62 48 M76 10 A34 34 0 0 1 76 56 M92 4 A48 48 0 0 1 92 62" stroke="#6aa7ff" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0.9"/>` +
      `<circle cx="104" cy="30" r="2.2" fill="#ff6b5e"/>`,
    "intel"
  ),
  autoFactory: frame(
    // A factory with a robot arm on the planet's surface, a fresh unit coming off the line
    planet(60, 92, 44, "#3a4a6b") +
      factory(30, 30, 40, 22, "#46c38a") +
      `<path d="M78 52 L84 34 L96 28" stroke="${HULL.base}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<circle cx="84" cy="34" r="3" fill="${HULL.lit}"/><circle cx="78" cy="52" r="3.5" fill="${HULL.dark}"/>` +
      `<path d="M96 24 L102 28 L96 32" stroke="#46c38a" stroke-width="2" fill="none"/>` +
      fighter(100, 16, 6),
    "industry"
  ),
  laserTower: frame(
    // A tower on the planet's surface firing a beam at an incoming fighter
    planet(40, 92, 44, "#3a4a6b") +
      `<path d="M30 52 L34 26 H42 L46 52 Z" fill="${HULL.base}"/><path d="M34 26 H38 L36 52 H30 Z" fill="${HULL.lit}"/>` +
      `<rect x="31" y="20" width="14" height="7" rx="2" fill="${HULL.dark}"/><circle cx="41" cy="23" r="2.5" fill="#ff6b5e"/>` +
      `<path d="M43 22 L92 10" stroke="#ff6b5e" stroke-width="2.5" stroke-linecap="round"/>` +
      `<path d="M43 22 L92 10" stroke="#ffd2a1" stroke-width="0.8" stroke-linecap="round"/>` +
      `<circle cx="94" cy="10" r="5" fill="#ffd2a1" opacity="0.8"/>` +
      fighter(100, 14, 7),
    "military"
  ),
};

/** Fallback art per colour group, for cards without an own illustration. */
const FALLBACK: Readonly<Record<CardColour, string>> = {
  industry: frame(
    `<circle cx="60" cy="36" r="16" fill="none" stroke="${HULL.base}" stroke-width="8" stroke-dasharray="6 4"/><circle cx="60" cy="36" r="8" fill="#46c38a"/>`,
    "industry"
  ),
  military: frame(
    `<circle cx="60" cy="36" r="16" fill="none" stroke="#ff6b5e" stroke-width="3"/><path d="M60 14 V58 M38 36 H82" stroke="${HULL.base}" stroke-width="2"/>`,
    "military"
  ),
  commerce: frame(coin(60, 36, 16), "commerce"),
  intel: frame(
    `<path d="M34 36 Q60 14 86 36 Q60 58 34 36 Z" fill="${HULL.base}"/><circle cx="60" cy="36" r="9" fill="#6aa7ff"/><circle cx="57" cy="33" r="3" fill="#ffffff"/>`,
    "intel"
  ),
};

/** The illustration of a card as an SVG string (its own, or its colour's fallback). */
export function cardArt(cardId: string): string {
  const own = ART[cardId];
  if (own) return own;
  const colour = cardDef(cardId)?.colour ?? "industry";
  return FALLBACK[colour];
}

/** Every card's illustration, for export (e.g. into the card review page). */
export function allCardArt(): Record<string, string> {
  return Object.fromEntries(Object.keys(CARDS).map((id) => [id, cardArt(id)]));
}

export const CARD_ART_FALLBACKS = FALLBACK;

/**
 * The card back (portrait 60 × 84): a ringed planet in a starfield inside a double frame, the same
 * light from the top left. Used for the draw pile.
 */
export const CARD_BACK_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 84" role="img" aria-hidden="true">` +
  `<rect width="60" height="84" rx="6" fill="#121b3d"/>` +
  `<rect x="3" y="3" width="54" height="78" rx="4" fill="#0c1330" stroke="#38bdf8" stroke-width="1.2"/>` +
  `<rect x="6.5" y="6.5" width="47" height="71" rx="3" fill="none" stroke="#38bdf8" stroke-width="0.5" opacity="0.6"/>` +
  [
    [12, 14],
    [46, 12],
    [16, 66],
    [44, 70],
    [50, 40],
    [10, 44],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="0.9" fill="#e2e8f0" opacity="0.8"/>`)
    .join("") +
  `<ellipse cx="30" cy="42" rx="19" ry="5.5" fill="none" stroke="#f2c14e" stroke-width="1.6" transform="rotate(-20 30 42)" opacity="0.9"/>` +
  `<circle cx="30" cy="42" r="10" fill="#6aa7ff"/>` +
  `<circle cx="33" cy="45" r="8.5" fill="#0c1330" opacity="0.35"/>` +
  `<circle cx="26.5" cy="38.5" r="2.5" fill="#ffffff" opacity="0.4"/>` +
  `<path d="M11 42 A19 5.5 0 0 0 49 42" stroke="#f2c14e" stroke-width="1.6" fill="none" transform="rotate(-20 30 42)"/>` +
  `<path d="M30 10 l2 4 -2 4 -2 -4 Z M30 66 l2 4 -2 4 -2 -4 Z" fill="#38bdf8" opacity="0.8"/>` +
  `</svg>`;
