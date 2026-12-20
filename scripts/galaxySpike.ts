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
interface MapSample { planets: Planet[]; routes: Route[]; galaxyCentres: Pt[]; galaxyRadius: number[]; subs: SubSector[]; radius: number }

interface Options { players: number; perPlayer: number; maxGalaxy: number; mixedGalaxies: boolean; seed: number }

const SPACING = 1; // fixed planet spacing inside a galaxy
const GALAXY_GAP = 2.2; // empty space between two galaxies' rims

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

  // Galaxy centres for sector 0, best-candidate inside the sector wedge, checked against rotated copies.
  let R = Math.sqrt((o.players * k * Math.pow(2 * Math.max(...gRadius) + GALAXY_GAP, 2)) / Math.PI) * 0.8;
  let centres0: Pt[] = [];
  for (;;) {
    centres0 = [];
    let ok = true;
    for (let g = 0; g < k && ok; g++) {
      let best: Pt | null = null, bestScore = -Infinity;
      for (let c = 0; c < 300; c++) {
        const r = (R - gRadius[g]) * Math.sqrt(rng()), a = rng() * step;
        const p = { x: r * Math.cos(a), y: r * Math.sin(a) };
        let score = Infinity;
        for (let s = 0; s < o.players; s++) {
          if (s > 0) score = Math.min(score, dist(p, rot(p, s * step)) - 2 * gRadius[g] - GALAXY_GAP);
          centres0.forEach((q, h) => { score = Math.min(score, dist(p, rot(q, s * step)) - gRadius[g] - gRadius[h] - GALAXY_GAP); });
        }
        if (score > bestScore) { bestScore = score; best = p; }
      }
      if (!best || bestScore < 0) ok = false; else centres0.push(best);
    }
    if (ok) break;
    R *= 1.06;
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
  const gEdges = gabriel(galaxyCentres);
  const done = new Set<string>();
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
    const pairs = inA.flatMap((a) => inB.map((b) => ({ a, b, d: dist(planets[a], planets[b]) }))).sort((x, y) => x.d - y.d).slice(0, 7);
    const want = randInt(rng, 2, 3);
    const used = new Set<number>();
    let got = 0;
    while (got < want && pairs.length) {
      const pick = pairs.splice(Math.floor(rng() * Math.min(pairs.length, 4)), 1)[0];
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
    const score = members.length + 2 * (galaxies - 1) + attackPoints;
    return { letter: String.fromCharCode(65 + si), size: members.length, galaxies, attackPoints, score, tier: 0 };
  });
  subs.forEach((s) => { s.tier = s.score <= 6 ? 1 : s.score <= 10 ? 2 : 3; });

  return { planets, routes, galaxyCentres, galaxyRadius, subs, radius: R };
}

// ---------- render ----------
const SUB_COLOURS = ["#e8a33d", "#4fb3d9", "#8bc34a", "#e26a8d", "#b39ddb", "#4db6ac", "#ffd54f", "#90a4ae", "#f48a5c", "#7986cb"];
const SECTOR_COLOURS = ["#4fc3f7", "#ef5350", "#66bb6a", "#ffca28"];

function svg(m: MapSample, o: Options): string {
  const pad = 1.5, R = m.radius + pad, size = 520, sc = size / (2 * R);
  const X = (p: Pt): number => (p.x + R) * sc, Y = (p: Pt): number => (p.y + R) * sc;
  const subsPerSector = m.subs.length;
  const parts: string[] = [`<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="sample map">`, `<rect width="${size}" height="${size}" fill="#0b1020"/>`];
  m.galaxyCentres.forEach((c, g) => parts.push(`<circle cx="${X(c).toFixed(1)}" cy="${Y(c).toFixed(1)}" r="${((m.galaxyRadius[g] + 0.45) * sc).toFixed(1)}" fill="#1b2546" fill-opacity="0.55" stroke="#3a4a80" stroke-dasharray="3 3"/>`));
  for (const r of m.routes) {
    const a = m.planets[r.a], b = m.planets[r.b];
    parts.push(`<line x1="${X(a).toFixed(1)}" y1="${Y(a).toFixed(1)}" x2="${X(b).toFixed(1)}" y2="${Y(b).toFixed(1)}" stroke="${r.inter ? "#f0b44c" : "#5f6f99"}" stroke-width="${r.inter ? 1.8 : 1.1}"/>`);
  }
  const pr = Math.max(3, Math.min(9, 0.22 * sc));
  m.planets.forEach((p) => {
    const si = p.sub % subsPerSector;
    const col = SUB_COLOURS[si % SUB_COLOURS.length];
    parts.push(`<circle cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="${pr.toFixed(1)}" fill="${col}" stroke="${SECTOR_COLOURS[p.sector]}" stroke-width="1.5"/>`);
    if (sc > 14) parts.push(`<text x="${X(p).toFixed(1)}" y="${(Y(p) + pr + 8).toFixed(1)}" font-size="8" fill="#cfd8ff" text-anchor="middle">${m.subs[si].letter}</text>`);
  });
  parts.push(`<text x="8" y="16" font-size="12" fill="#cfd8ff">${o.players} players × ${o.perPlayer} = ${o.players * o.perPlayer} planets · seed ${o.seed}</text>`);
  parts.push("</svg>");
  return parts.join("");
}

function table(m: MapSample): string {
  const rows = m.subs.map((s, i) => `<tr><td><span class="sw" style="background:${SUB_COLOURS[i % SUB_COLOURS.length]}"></span>${s.letter}</td><td>${s.size}</td><td>${s.galaxies}</td><td>${s.attackPoints}</td><td>${s.score}</td><td><b>+${s.tier}</b></td></tr>`);
  return `<table><thead><tr><th>Sub-sector</th><th>Planets</th><th>Galaxies</th><th>Attack points</th><th>Score</th><th>Tier</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

const configs: [number, number][] = [[2, 9], [2, 18], [3, 15], [2, 25], [4, 25], [3, 33]];
const variants: { id: string; title: string; mixed: boolean }[] = [
  { id: "A", title: "Variant A: galaxies as even as possible (≤ 9)", mixed: false },
  { id: "B", title: "Variant B: galaxies of mixed sizes (4–9)", mixed: true },
];
const sections = variants.map((v) => {
  const cards = configs.map(([players, perPlayer], ci) => {
    const o: Options = { players, perPlayer, maxGalaxy: 9, mixedGalaxies: v.mixed, seed: 1000 + ci * 17 };
    const m = generate(o);
    const inter = m.routes.filter((r) => r.inter).length;
    return `<figure><figcaption>${v.id}${ci + 1} · ${m.galaxyCentres.length} galaxies · ${m.routes.length} routes (${inter} between galaxies)</figcaption>${svg(m, o)}${table(m)}</figure>`;
  });
  return `<section><h2>${v.title}</h2><div class="grid">${cards.join("")}</div></section>`;
});

const out = process.argv[2] ?? "galaxy-spike.html";
writeFileSync(out, `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Galaxy spike samples</title><meta name="claude:search" content="Sample star maps for a strategy game prototype, comparing ways to cluster planets into galaxies. Each dark map shows planets as coloured dots grouped in dashed halos, with grey and amber route lines, and a table of region bonus tiers beneath it. A design review sheet of generated map layouts.">
<style>
*{box-sizing:border-box;min-width:0}:root{color-scheme:dark}body{overflow-x:clip;font-family:system-ui,sans-serif;background:#070a14;color:#dde3ff;margin:0;padding:24px;line-height:1.45}
h1{margin:0 0 8px}h2{margin:32px 0 12px}p,li{max-width:820px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,540px),1fr));gap:20px}
figure{margin:0;background:#0f1428;border:1px solid #243058;border-radius:10px;padding:10px}
figcaption{font-size:13px;margin-bottom:6px;color:#aab5e6}svg{max-width:100%;height:auto;display:block}
table{border-collapse:collapse;font-size:12px;margin-top:8px;width:100%}th,td{border-bottom:1px solid #243058;padding:3px 6px;text-align:left}
.sw{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
.key span{display:inline-block;margin-right:16px}
</style></head><body>
<h1>Galaxy spike: sample maps (T184)</h1>
<p>Throwaway samples for a <code>clusters</code> distribution, for the owner to pick from before DDR-014 is written. Every map is one player's slice, rotated to every player.</p>
<ul>
<li><b>Galaxies</b> (dashed halos): at most 9 planets at the fixed spacing, empty space between galaxies.</li>
<li><b>Routes</b>: grey inside a galaxy (natural neighbours), amber between neighbouring galaxies (2–3 random short links per galaxy pair).</li>
<li><b>Sub-sectors</b> (planet fill and letter): 2–6 planets each, grown by distance and independent of the galaxies, so one can span two galaxies. The ring colour shows the player sector.</li>
<li><b>Bonus tier</b>: score = planets + 2 per extra galaxy spanned + attack points (planets with a route out of the sub-sector); score ≤ 6 → +1, ≤ 10 → +2, higher → +3.</li>
</ul>
${sections.join("")}
</body></html>`);
console.log(`wrote ${out}`);

// ---------- self-check (printed, not asserted) ----------
for (const [players, perPlayer] of configs) for (const mixed of [false, true]) for (let seed = 1; seed <= 20; seed++) {
  const m = generate({ players, perPlayer, maxGalaxy: 9, mixedGalaxies: mixed, seed });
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
  if (bad) console.log(`BAD ${players}x${perPlayer} mixed=${mixed} seed=${seed}: connected=${seen.size}/${m.planets.length} crossings=${crossings} minDist=${minD.toFixed(2)}`);
}
console.log("self-check done");
