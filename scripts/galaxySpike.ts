/**
 * T184 galaxy spike (throwaway, delete once DDR-014 is implemented).
 *
 * Renders sample maps for a `clusters` distribution as one HTML page of SVGs:
 * planets grouped into galaxies of at most 9, a rotationally symmetric map,
 * 2–3 random routes between neighbouring galaxies, sub-sectors of mixed sizes
 * that are independent of the galaxies, and a bonus strength tier per sub-sector.
 *
 * Run: node --experimental-strip-types scripts/galaxySpike.ts <out.html>
 */
import { writeFileSync } from "node:fs";
import { subSectorTints } from "../src/client/sectorTint.ts";

// ---------- PRNG ----------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const randInt = (rng: () => number, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

// ---------- geometry ----------
interface Pt { x: number; y: number }
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const rot = (p: Pt, ang: number): Pt => ({ x: p.x * Math.cos(ang) - p.y * Math.sin(ang), y: p.x * Math.sin(ang) + p.y * Math.cos(ang) });
function cross(o: Pt, a: Pt, b: Pt): number { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return d1 * d2 < -1e-9 && d3 * d4 < -1e-9;
}
/** Gabriel graph: i–j is an edge when no other point lies inside the circle with diameter ij. */
function gabriel(pts: Pt[]): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const m = { x: (pts[i].x + pts[j].x) / 2, y: (pts[i].y + pts[j].y) / 2 };
    const r = dist(pts[i], pts[j]) / 2 - 1e-9;
    if (pts.every((p, k) => k === i || k === j || dist(p, m) >= r)) edges.push([i, j]);
  }
  return edges;
}

// ---------- model ----------
interface Planet extends Pt { sector: number; local: number; galaxy: number; sub: number }
interface Route { a: number; b: number; inter: boolean }
interface SubSector { letter: string; size: number; galaxies: number; attackPoints: number; score: number; tier: number }
interface MapSample { planets: Planet[]; routes: Route[]; galaxyCentres: Pt[]; galaxyRadius: number[]; subs: SubSector[]; radius: number; unit: number; longestLink: number }

interface Options { players: number; perPlayer: number; maxGalaxy: number; mixedGalaxies: boolean; seed: number; gap: number; linksMin: number; linksMax: number }

const TIER_1 = 9;
const TIER_2 = 18;
const SPACING = 1;
/** Longest link between galaxies, in median route lengths: a one-round Deep Space flight (DDR-012 §2.3). */
const MAX_LINK_UNITS = 2.1; // fixed planet spacing inside a galaxy

function galaxySizes(n: number, max: number, mixed: boolean, rng: () => number): number[] {
  const k = Math.ceil(n / max);
  if (!mixed) {
    const base = Math.floor(n / k);
    return Array.from({ length: k }, (_, i) => base + (i < n % k ? 1 : 0));
  }
  // mixed: random sizes 4..max that sum to n (falls back to even if it cannot)
  for (let attempt = 0; attempt < 200; attempt++) {
    const sizes: number[] = [];
    let left = n;
    while (left > max) { const s = randInt(rng, 4, max); if (left - s < 4 && left - s !== 0) continue; sizes.push(s); left -= s; }
    if (left >= 3 || sizes.length === 0) { sizes.push(left); return sizes; }
  }
  return galaxySizes(n, max, false, rng);
}

function placeInDisk(count: number, radius: number, rng: () => number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < count; i++) {
    let best: Pt = { x: 0, y: 0 }, bestScore = -1;
    for (let c = 0; c < 40; c++) {
      const r = radius * Math.sqrt(rng()), a = rng() * 2 * Math.PI;
      const p = { x: r * Math.cos(a), y: r * Math.sin(a) };
      const score = pts.length ? Math.min(...pts.map((q) => dist(p, q))) : radius - r;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    pts.push(best);
  }
  return pts;
}

function generate(o: Options): MapSample {
  const rng = mulberry32(o.seed);
  const step = (2 * Math.PI) / o.players;
  const sizes = galaxySizes(o.perPlayer, o.maxGalaxy, o.mixedGalaxies, rng);
  const gRadius = sizes.map((s) => SPACING * (0.35 + 0.42 * Math.sqrt(s)));
  const k = sizes.length;

  // Galaxy centres for sector 0, packed from the map centre outwards: each galaxy takes the free spot
  // (no overlap with any galaxy, rotated copies included, keeping `gap`) closest to the centre, with jitter.
  const centres0: Pt[] = [];
  const order = sizes.map((_, g) => g);
  for (const g of order) {
    let best: Pt | null = null, bestScore = Infinity;
    for (let reach = 2; !best; reach *= 1.5) {
      for (let c = 0; c < 600; c++) {
        const r = reach * Math.sqrt(rng()), a = rng() * step;
        const p = { x: r * Math.cos(a), y: r * Math.sin(a) };
        let clear = Infinity;
        for (let s = 0; s < o.players; s++) {
          if (s > 0) clear = Math.min(clear, dist(p, rot(p, s * step)) - 2 * gRadius[g] - o.gap);
          centres0.forEach((q, h) => { if (h !== g) clear = Math.min(clear, dist(p, rot(q, s * step)) - gRadius[g] - gRadius[h] - o.gap); });
        }
        if (clear < 0) continue;
        const score = Math.hypot(p.x, p.y) + rng() * 0.6 * SPACING;
        if (score < bestScore) { bestScore = score; best = p; }
      }
    }
    centres0[g] = best;
  }

  // Planets of sector 0, then rotate to every sector.
  const local: { p: Pt; galaxy: number }[] = [];
  sizes.forEach((s, g) => placeInDisk(s, gRadius[g] - 0.25 * SPACING, rng).forEach((p) => local.push({ p: { x: p.x + centres0[g].x, y: p.y + centres0[g].y }, galaxy: g })));
  const n = local.length;
  const planets: Planet[] = [];
  const galaxyCentres: Pt[] = [], galaxyRadius: number[] = [];
  for (let s = 0; s < o.players; s++) {
    centres0.forEach((c, g) => { galaxyCentres.push(rot(c, s * step)); galaxyRadius.push(gRadius[g]); });
    local.forEach((l, i) => planets.push({ ...rot(l.p, s * step), sector: s, local: i, galaxy: s * k + l.galaxy, sub: -1 }));
  }
  const R = Math.max(...planets.map((p) => Math.hypot(p.x, p.y))) + 0.5 * SPACING;
  const pid = (sector: number, localIdx: number): number => ((sector % o.players) + o.players) % o.players * n + localIdx;

  // Routes inside each galaxy: Gabriel graph of its planets (contains the minimum spanning tree, so connected).
  const routes: Route[] = [];
  const key = new Set<string>();
  const add = (a: number, b: number, inter: boolean): boolean => {
    const kk = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (key.has(kk) || a === b) return false;
    key.add(kk); routes.push({ a, b, inter }); return true;
  };
  for (let g = 0; g < k; g++) {
    const idx = local.map((l, i) => (l.galaxy === g ? i : -1)).filter((i) => i >= 0);
    for (const [i, j] of gabriel(idx.map((i) => local[i].p))) for (let s = 0; s < o.players; s++) add(pid(s, idx[i]), pid(s, idx[j]), false);
  }

  // Routes between neighbouring galaxies: Gabriel graph of the galaxy centres, 2–3 random short pairs per edge.
  const intraLens = routes.map((rt) => dist(planets[rt.a], planets[rt.b])).sort((x, y) => x - y);
  const maxLink = MAX_LINK_UNITS * intraLens[Math.floor(intraLens.length / 2)];
  const gEdges = gabriel(galaxyCentres);
  const done = new Set<string>();
  const pending: { a: number; b: number; d: number }[] = []; // galaxy pairs too far apart for a one-round link
  for (const [ga, gb] of gEdges) {
    const orbitKey = (a: number, b: number): string => {
      // canonical key of the edge's rotation orbit
      const keys: string[] = [];
      for (let s = 0; s < o.players; s++) {
        const ra = (Math.floor(a / k) + s) % o.players * k + (a % k), rb = (Math.floor(b / k) + s) % o.players * k + (b % k);
        keys.push(ra < rb ? `${ra}-${rb}` : `${rb}-${ra}`);
      }
      return keys.sort()[0];
    };
    const ok = orbitKey(ga, gb);
    if (done.has(ok)) continue;
    done.add(ok);
    const inA = planets.map((p, i) => (p.galaxy === ga ? i : -1)).filter((i) => i >= 0);
    const inB = planets.map((p, i) => (p.galaxy === gb ? i : -1)).filter((i) => i >= 0);
    const pairs = inA.flatMap((a) => inB.map((b) => ({ a, b, d: dist(planets[a], planets[b]) }))).sort((x, y) => x.d - y.d).filter((x, i) => i === 0 || x.d <= maxLink).slice(0, 7);
    if (pairs[0].d > maxLink) { pending.push(pairs[0]); continue; }
    const want = randInt(rng, o.linksMin, o.linksMax);
    const used = new Set<number>();
    let got = 0;
    while (got < want && pairs.length) {
      const pick = pairs.splice(Math.floor(rng() * rng() * Math.min(pairs.length, 4)), 1)[0];
      if (used.has(pick.a) || used.has(pick.b)) continue;
      const rotated: [number, number][] = [];
      for (let s = 0; s < o.players; s++) rotated.push([pid(planets[pick.a].sector + s, planets[pick.a].local), pid(planets[pick.b].sector + s, planets[pick.b].local)]);
      const others = [...routes, ...rotated.map(([a, b]) => ({ a, b }))];
      const crosses = rotated.some(([a, b]) => others.some((r) => r.a !== a && r.a !== b && r.b !== a && r.b !== b && segmentsCross(planets[a], planets[b], planets[r.a], planets[r.b])));
      if (crosses) continue;
      rotated.forEach(([a, b]) => add(a, b, true));
      used.add(pick.a); used.add(pick.b); got++;
    }
  }

  // Connectivity fallback: join still separate galaxy groups by their shortest too-long link.
  const comp = planets.map((_, i) => i);
  const find = (x: number): number => (comp[x] === x ? x : (comp[x] = find(comp[x])));
  routes.forEach((rt) => { comp[find(rt.a)] = find(rt.b); });
  for (const pr of pending.sort((x, y) => x.d - y.d)) {
    if (find(pr.a) === find(pr.b)) continue;
    for (let s = 0; s < o.players; s++) {
      const a = pid(planets[pr.a].sector + s, planets[pr.a].local), b = pid(planets[pr.b].sector + s, planets[pr.b].local);
      add(a, b, true); comp[find(a)] = find(b);
    }
  }

  // Sub-sectors of mixed sizes (2–6), grown spatially in sector 0 and rotated; independent of galaxies.
  const subSizes: number[] = [];
  let left = n;
  while (left > 0) {
    let s = randInt(rng, 2, 6);
    if (left - s === 1) s += 1;
    if (s > left) s = left;
    subSizes.push(s); left -= s;
  }
  const assign = new Array<number>(n).fill(-1);
  const ang = (p: Pt): number => (Math.atan2(p.y, p.x) + 2 * Math.PI) % (2 * Math.PI);
  subSizes.forEach((size, si) => {
    const free = local.map((_, i) => i).filter((i) => assign[i] < 0);
    let seed = free[0];
    for (const i of free) if (ang(local[i].p) - 0.05 * Math.hypot(local[i].p.x, local[i].p.y) / R < ang(local[seed].p) - 0.05 * Math.hypot(local[seed].p.x, local[seed].p.y) / R) seed = i;
    const members = [seed];
    assign[seed] = si;
    while (members.length < size) {
      const c = { x: members.reduce((t, m) => t + local[m].p.x, 0) / members.length, y: members.reduce((t, m) => t + local[m].p.y, 0) / members.length };
      const cand = local.map((_, i) => i).filter((i) => assign[i] < 0);
      if (!cand.length) break;
      cand.sort((x, y) => dist(local[x].p, c) - dist(local[y].p, c));
      assign[cand[0]] = si; members.push(cand[0]);
    }
  });
  planets.forEach((p) => { p.sub = p.sector * subSizes.length + assign[p.local]; });

  // Bonus strength: size + 2 per extra galaxy spanned + attack points (planets with a route leaving the sub-sector).
  const subs: SubSector[] = subSizes.map((_, si) => {
    const members = planets.filter((p) => p.sector === 0 && p.sub === si).map((p) => planets.indexOf(p));
    const galaxies = new Set(members.map((m) => planets[m].galaxy)).size;
    const attackPoints = members.filter((m) => routes.some((r) => (r.a === m && planets[r.b].sub !== si) || (r.b === m && planets[r.a].sub !== si))).length;
    const score = members.length * galaxies * attackPoints;
    return { letter: String.fromCharCode(65 + si), size: members.length, galaxies, attackPoints, score, tier: 0 };
  });
  subs.forEach((s) => { s.tier = s.score <= TIER_1 ? 1 : s.score <= TIER_2 ? 2 : 3; });

  // Distance unit as in Deep Space (DDR-012 §2): the median route length.
  const lens = routes.map((rt) => dist(planets[rt.a], planets[rt.b])).sort((a, b) => a - b);
  const unit = lens[Math.floor(lens.length / 2)];
  const longestLink = Math.max(0, ...routes.filter((rt) => rt.inter).map((rt) => dist(planets[rt.a], planets[rt.b]))) / unit;
  return { planets, routes, galaxyCentres, galaxyRadius, subs, radius: R, unit, longestLink };
}

// ---------- render ----------
const SECTOR_COLOURS = ["#4fc3f7", "#ef5350", "#66bb6a", "#ffca28"];

/** Sector tints as the game draws them (src/client/sectorTint.ts): neighbours get different colours. */
function tintsOf(m: MapSample): Record<string, string> {
  const count = Math.max(...m.planets.map((p) => p.sub)) + 1;
  const list = Array.from({ length: count }, (_, id) => ({ id: String(id), name: "", planetIds: m.planets.map((p, i) => (p.sub === id ? String(i) : "")).filter(Boolean) }));
  const pts = Object.fromEntries(m.planets.map((p, i) => [String(i), { x: (p.x / m.unit) * 100, y: (p.y / m.unit) * 100 }]));
  return subSectorTints(list as never, pts);
}

function svg(m: MapSample, o: Options, tints: Record<string, string>): string {
  const pad = 1.5, R = m.radius + pad, size = 520, sc = size / (2 * R);
  const X = (p: Pt): string => ((p.x + R) * sc).toFixed(1), Y = (p: Pt): string => ((p.y + R) * sc).toFixed(1);
  const per = m.subs.length;
  const parts: string[] = [`<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="sample map">`, `<rect width="${size}" height="${size}" fill="#0b1020"/>`];
  // sector areas: a soft disc per planet in its sector's tint, like the game's tint layer
  const bySub = new Map<number, Planet[]>();
  m.planets.forEach((p) => bySub.set(p.sub, [...(bySub.get(p.sub) ?? []), p]));
  for (const [sub, ps] of bySub) parts.push(`<g fill="${tints[String(sub)]}" fill-opacity="0.22">${ps.map((p) => `<circle cx="${X(p)}" cy="${Y(p)}" r="${(0.7 * m.unit * sc).toFixed(1)}"/>`).join("")}</g>`);
  m.galaxyCentres.forEach((c, g) => parts.push(`<circle cx="${X(c)}" cy="${Y(c)}" r="${((m.galaxyRadius[g] + 0.35) * sc).toFixed(1)}" fill="none" stroke="#c8d2ff" stroke-opacity="0.35" stroke-dasharray="3 4"/>`));
  for (const r of m.routes) {
    const a = m.planets[r.a], b = m.planets[r.b];
    parts.push(`<line x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}" stroke="${r.inter ? "#f0b44c" : "#7f8bb3"}" stroke-width="${r.inter ? 1.8 : 1.1}"/>`);
  }
  const pr = Math.max(3, Math.min(9, 0.22 * sc));
  m.planets.forEach((p) => {
    const col = tints[String(p.sub)];
    parts.push(`<circle cx="${X(p)}" cy="${Y(p)}" r="${pr.toFixed(1)}" fill="${col}" stroke="${SECTOR_COLOURS[p.sector]}" stroke-width="1.5"/>`);
    if (sc > 14) parts.push(`<text x="${X(p)}" y="${((p.y + R) * sc + pr + 8).toFixed(1)}" font-size="8" fill="${col}" text-anchor="middle">${m.subs[p.sub % per].letter}</text>`);
  });
  parts.push(`<text x="8" y="16" font-size="12" fill="#cfd8ff">${o.players} players × ${o.perPlayer} = ${o.players * o.perPlayer} planets · seed ${o.seed}</text>`);
  parts.push("</svg>");
  return parts.join("");
}

function table(m: MapSample, tints: Record<string, string>): string {
  const rows = m.subs.map((s, i) => `<tr><td><span class="sw" style="background:${tints[String(i)]}"></span>${s.letter}</td><td>${s.size}</td><td>${s.galaxies}</td><td>${s.attackPoints}</td><td>${s.score}</td><td><b>+${s.tier}</b></td></tr>`);
  return `<table><thead><tr><th>Sector</th><th>Planets</th><th>× Galaxies</th><th>× Attack points</th><th>= Score</th><th>Tier</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

const configs: [number, number][] = [[2, 9], [2, 18], [3, 15], [2, 25], [4, 25], [3, 33]];
const variants: { id: string; title: string; gap: number }[] = [
  { id: "G", title: "Proposed default: gap 0.25, links between galaxies take 1–2 rounds (about 1 in 4 is one round)", gap: 0.25 },
  { id: "T", title: "A bit tighter: gap 0.15 (about 1 in 3 links is one round)", gap: 0.15 },
];
const sections = variants.map((v) => {
  const cards = configs.map(([players, perPlayer], ci) => {
    const o: Options = { players, perPlayer, maxGalaxy: 9, mixedGalaxies: true, seed: 1000 + ci * 17, gap: v.gap, linksMin: 2, linksMax: 3 };
    const m = generate(o);
    const tints = tintsOf(m);
    const inter = m.routes.filter((r) => r.inter).length;
    return `<figure><figcaption>${v.id}${ci + 1} · ${m.galaxyCentres.length} galaxies · ${m.routes.length} routes (${inter} between galaxies) · longest link between galaxies ${m.longestLink.toFixed(2)} units</figcaption>${svg(m, o, tints)}${table(m, tints)}</figure>`;
  });
  return `<section><h2>${v.title}</h2><div class="grid">${cards.join("")}</div></section>`;
});

const out = process.argv[2] ?? "galaxy-spike.html";
writeFileSync(out, `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Galaxy spike samples</title><meta name="claude:search" content="Sample star maps for a strategy game prototype, comparing how close clusters of planets (galaxies) sit to each other. Each dark map shows planets on softly tinted sector areas, dashed galaxy outlines, grey and amber route lines, and a table of sector bonus tiers beneath it. A design review sheet of generated map layouts.">
<style>
*{box-sizing:border-box;min-width:0}:root{color-scheme:dark}body{overflow-x:clip;font-family:system-ui,sans-serif;background:#070a14;color:#dde3ff;margin:0;padding:24px;line-height:1.45}
h1{margin:0 0 8px}h2{margin:32px 0 12px}p,li{max-width:820px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,540px),1fr));gap:20px}
figure{margin:0;background:#0f1428;border:1px solid #243058;border-radius:10px;padding:10px}
figcaption{font-size:13px;margin-bottom:6px;color:#aab5e6}svg{max-width:100%;height:auto;display:block}
table{border-collapse:collapse;font-size:12px;margin-top:8px;width:100%}th,td{border-bottom:1px solid #243058;padding:3px 6px;text-align:left}
.sw{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
</style></head><body>
<h1>Galaxy spike: sample maps, round 3 (T184)</h1>
<p>Galaxies of mixed sizes (4–9 planets), as picked. Owner pick of round 2: between the close and the medium sample, with links between galaxies of 1–2 Deep Space rounds (at most 2.1 units). Galaxies are now packed from the centre outwards, so the sectors form one connected space. Every map is one player's slice, rotated to every player (the ring colour of a planet shows the player).</p>
<ul>
<li><b>Galaxies</b> (dashed outlines): 4–9 planets at the fixed spacing. The two sections differ only in the gap between galaxies.</li>
<li><b>Routes</b>: grey inside a galaxy, amber between neighbouring galaxies (2–3 per galaxy pair, a setting). <b>1 unit</b> is the median route length, the Deep Space distance unit: a fleet flies 1 unit per round, and with <code>maxFlightRounds</code> 1 a flight may be at most about 1.15 units. Each caption gives the longest link between galaxies on that map.</li>
<li><b>Sectors</b> (tinted areas, coloured as in the game): 2–6 planets each, grown by distance, so a sector can span two galaxies.</li>
<li><b>Bonus tier</b>: score = planets × galaxies spanned × attack points (planets with a route out of the sector); score ≤ ${TIER_1} → +1, ≤ ${TIER_2} → +2, higher → +3.</li>
</ul>
${sections.join("")}
</body></html>`);
console.log(`wrote ${out}`);

// ---------- self-check (printed, not asserted) ----------
const roundsC = [0, 0, 0], roundsM = [0, 0, 0];
const allScores: number[] = [], linksC: number[] = [], linksM: number[] = [];
for (const [players, perPlayer] of configs) for (const mixed of [false, true]) for (let seed = 1; seed <= 20; seed++) {
  const m = generate({ players, perPlayer, maxGalaxy: 9, mixedGalaxies: true, seed, gap: mixed ? 0.25 : 0.15, linksMin: 2, linksMax: 3 });
  const adj = m.planets.map(() => [] as number[]);
  m.routes.forEach((r) => { adj[r.a].push(r.b); adj[r.b].push(r.a); });
  const seen = new Set([0]); const q = [0];
  while (q.length) for (const v of adj[q.pop()!]) if (!seen.has(v)) { seen.add(v); q.push(v); }
  let crossings = 0;
  for (let i = 0; i < m.routes.length; i++) for (let j = i + 1; j < m.routes.length; j++) {
    const a = m.routes[i], b = m.routes[j];
    if (new Set([a.a, a.b, b.a, b.b]).size === 4 && segmentsCross(m.planets[a.a], m.planets[a.b], m.planets[b.a], m.planets[b.b])) crossings++;
  }
  let minD = Infinity;
  for (let i = 0; i < m.planets.length; i++) for (let j = i + 1; j < m.planets.length; j++) minD = Math.min(minD, dist(m.planets[i], m.planets[j]));
  const bad = seen.size !== m.planets.length || crossings > 0 || minD < 0.6 || m.planets.length !== players * perPlayer;
  allScores.push(...m.subs.map((x) => x.score)); m.routes.filter((r) => r.inter).forEach((r) => { const d = dist(m.planets[r.a], m.planets[r.b]) / m.unit; (mixed ? roundsM : roundsC)[d <= 1.15 ? 0 : d <= 2.15 ? 1 : 2]++; }); (mixed ? linksM : linksC).push(m.longestLink);
  if (bad) console.log(`BAD ${players}x${perPlayer} gap=${mixed ? 0.25 : 0.15} seed=${seed}: connected=${seen.size}/${m.planets.length} crossings=${crossings} minDist=${minD.toFixed(2)}`);
}
const q = (a: number[], f: number): number => [...a].sort((x, y) => x - y)[Math.floor(f * (a.length - 1))];
console.log(`scores: n=${allScores.length} p33=${q(allScores, 0.33)} p50=${q(allScores, 0.5)} p67=${q(allScores, 0.67)} max=${q(allScores, 1)}`);
console.log(`longest link (units) close: median=${q(linksC, 0.5).toFixed(2)} max=${q(linksC, 1).toFixed(2)} · medium: median=${q(linksM, 0.5).toFixed(2)} max=${q(linksM, 1).toFixed(2)}`);
console.log(`links by rounds (1/2/more) gap 0.15: ${roundsC.join("/")} · gap 0.25: ${roundsM.join("/")}`);
console.log("self-check done");
