// Mannagudda Road from Ladyhill to Car Street and K S Rao Road, and the cross roads between Bunts Hostel, Ladyhill and Mannagudda, from data.town.
// They are ordinary town streets: one carriageway without a median (Mannagudda Road has two up to Lokayya Shetty Road), a kerb and a narrow footpath on both sides.
// d is metres from the start of the road, u metres to the right, so u < 0 is the left lane going out. Lines, lanes and outlines follow OpenStreetMap; widths and building heights are estimates.
import { roadLine } from './branch.mjs';
import { plateAt } from './ksr.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const PATH = 1.6; // width of a footpath
const BANK = [30, 54];   // where a road climbs to the baked land, the ground is level with it this far out and is back on the plain at the second distance

// via: points that replace the mapped ones between its first and last, where a wall of the imported land stands in the mapped line. stop: where the traffic turns, before a stretch that is too narrow for two lanes. ends: the road is over at the last of these points.
// Bejai New Road goes on as L C Pai Road, which is an imported set of its own (oss.mjs), so only its beginning is a town street.
// via2: the same for a second stretch, before the first.
// half: metres from the middle to the kerb. base: where the pieces of this road are filed. places: name from a world position on.
const ROADS = {
  manna: { base: 24000, half: 4.6, dual: [-700, -35], title: 'Mannagudda', stop: [146, 1216], via: [[144.4, 1216], [151, 1215.5], [157.6, 1215.3], [164.3, 1215.2], [170.9, 1214.8], [177.6, 1213.6]], places: [[-567, -860, 'Mannagudda Road', 'ಮಣ್ಣಗುಡ್ಡ ರಸ್ತೆ'], [-640, -500, 'Urwa', 'ಉರ್ವ'], [-690, -280, 'Mannagudda', 'ಮಣ್ಣಗುಡ್ಡ'], [-735, 310, 'Mannagudda Road', 'ಮಣ್ಣಗುಡ್ಡ ರಸ್ತೆ'], [-700, 650, 'Alake', 'ಅಳಕೆ'], [-600, 985, 'New Chitra', 'ನ್ಯೂ ಚಿತ್ರಾ'], [-300, 1225, 'Car Street', 'ರಥಬೀದಿ'], [70, 1217, 'Ganapathi High School Road', 'ಗಣಪತಿ ಹೈಸ್ಕೂಲ್ ರಸ್ತೆ']], count: 4 },
  nehru: { base: 27200, half: 3.6, title: 'Nehru Avenue', places: [[-120, -350, 'Nehru Avenue', 'ನೆಹರು ಅವೆನ್ಯೂ']] },
  lokayya: { base: 28000, half: 3.8, title: 'Lokayya Shetty Road', places: [[-85, -195, 'M Lokayya Shetty Road', 'ಎಂ. ಲೋಕಯ್ಯ ಶೆಟ್ಟಿ ರಸ್ತೆ']] },
  bsroad: { base: 28960, half: 3.8, title: 'B S Road', places: [[-40, -48, 'B S Road', 'ಬಿ.ಎಸ್. ರಸ್ತೆ']] },
  bhagavathi: { base: 30080, half: 3.5, title: 'Bhagavathi Nagar', places: [[136, 324, 'Bhagavathi Nagar', 'ಭಗವತಿ ನಗರ']] },
  mannacross: { base: 31040, half: 3.4, title: 'Mannagudda Cross Road', places: [[-429, -404, 'Mannagudda Cross Road', 'ಮಣ್ಣಗುಡ್ಡ ಅಡ್ಡರಸ್ತೆ']] },
  kudmul: { base: 31840, half: 3.8, title: 'Kudmul Road', via: [[-56.4, 697.3], [-63.3, 697.7], [-70.2, 697.9], [-77.7, 698.2], [-85.2, 699]], places: [[-20, 706, 'Kudmul Road', 'ಕುದ್ಮಲ್ ರಸ್ತೆ']] },
  jail: { base: 32800, half: 3.6, title: 'Jail Road', stop: [694, 467], ends: true, via2: [[151.4, 325.7], [166.1, 325.8], [182.4, 325.5], [198.9, 326], [215.5, 327.8], [231.6, 330.1], [247.4, 332.9], [259.3, 335.2], [276.3, 336.8], [294.3, 337.1], [309.9, 336.5], [326.3, 335.5], [342.4, 334.6], [353.3, 334.2], [368.4, 333.4], [385, 332.4], [401.3, 331.8], [417.3, 331], [431.1, 326.6], [440.2, 318.9], [448.2, 309.9], [456.1, 300.9], [464.2, 292], [472, 285.5], [482, 282.6], [498, 281.6], [514, 280.6]], via: [[702.3, 480.7], [707, 486.5], [711, 490], [715, 493.5], [719, 497], [722.5, 501], [724.3, 506], [725.6, 511.5], [726.3, 516.5], [726.2, 520.8], [727.8, 523.6], [731, 525.7], [734.6, 529.4], [736.8, 534], [740.6, 537], [746, 535.8], [752, 533]], places: [[136, 324, 'Jail Road', 'ಜೈಲ್ ರಸ್ತೆ']] },
  bejainew: { base: 33920, half: 3.5, title: 'Jail Road', ends: true, via: [[472.1, 283], [481.2, 272.4], [489, 263.2], [496, 253.5], [502.7, 243.6], [510.6, 232], [517.5, 222.1], [522.6, 211.4], [526, 199.8], [529.4, 188.4], [533.9, 177.2], [535.4, 165.4], [536.3, 154.4], [537.6, 144]], places: [[468, 282, 'Jail Road', 'ಜೈಲ್ ರಸ್ತೆ']] },
  oldroad: { base: 44000, half: 3, title: 'Kankanady Old Road', ends: true, via: [[2382.3,1366.2],[2390.8,1363.1],[2399.7,1360.5],[2409.7,1358],[2419.5,1357],[2428.7,1357],[2437.8,1357.2],[2446.9,1358.8],[2455.9,1360.2],[2466.3,1362.5],[2475.5,1365.1],[2485.5,1367.1],[2495.4,1368.2],[2505.2,1367.9],[2515.2,1365.8],[2524.5,1363.5],[2534.8,1360.3],[2543.3,1357.3],[2553.3,1353.4],[2562.1,1349.5],[2572.6,1346.8],[2577.1,1345.8]], places: [[1935, 1510, 'Kankanady Old Road', 'ಕಂಕನಾಡಿ ಹಳೆ ರಸ್ತೆ'], [2500, 1366, 'Pumpwell', 'ಪಂಪ್‌ವೆಲ್']] },
  kodialbail: { base: 35200, half: 2.65, title: 'Kodialguttu Road', via: [[37.2, 98], [51.5, 91.1], [66.2, 84.4], [76, 79.6], [91.1, 72.4], [105.3, 65.8], [119.2, 58.7], [134.5, 48.9], [148.2, 38.7], [161.3, 27.7], [173.2, 19.3], [184.8, 9.9], [198.9, .9], [212.3, -6.1], [226.9, -13.5], [241.2, -21.6], [256.6, -25.9], [271.9, -30.9], [289.7, -37.4], [303.7, -42.8], [318.2, -50.1], [332.1, -57.8], [345.3, -67.3], [359.5, -74.4], [374.5, -76.7], [391.5, -75.3], [403.2, -73.7], [419.9, -71.5], [435.1, -70], [450.4, -69.7], [466.7, -70.2], [483.1, -71.2], [499.5, -72.2], [515.7, -73.3], [531.9, -73.7], [548.4, -72.1], [564.1, -68.5], [573.3, -65.3], [580.9, -63.5], [589.1, -61.6], [596.3, -60], [604.3, -58.2], [610.3, -56.5]], ends: true, places: [[30, 94, 'Kodialguttu Road', 'ಕೊಡಿಯಾಲ್‌ಗುತ್ತು ರಸ್ತೆ']] },
};

// Nearest point of a line with half-metre points, looked for in two steps.
function finder(line) {
  const P = line.pts;
  return (x, z) => {
    let best = 1e18, at = 0; for (let i = 0; i < P.length; i += 16) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } }
    const lo = Math.max(0, at - 18), hi = Math.min(P.length - 1, at + 18); best = 1e18; for (let i = lo; i <= hi; i++) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } }
    const f = line.frame(line.cum[at]); return { d: line.cum[at], u: (x - f.x) * f.nx + (z - f.z) * f.nz, far: Math.sqrt(best), x: P[at][0], z: P[at][1] };
  };
}

function createRoad(name, src, cfg, ctx) {
  let mapped = src.line; const closest = p => mapped.reduce((best, q, i) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(mapped[best][0] - p[0], mapped[best][1] - p[1]) ? i : best), 0);
  if (cfg.via2) mapped = [...mapped.slice(0, closest(cfg.via2[0])), ...cfg.via2, ...mapped.slice(closest(cfg.via2.at(-1)) + 1)];
  if (cfg.via) mapped = [...mapped.slice(0, closest(cfg.via[0])), ...cfg.via, ...(cfg.ends ? [] : mapped.slice(closest(cfg.via.at(-1)) + 1))];
  let total = 0; for (let i = 1; i < mapped.length; i++) total += Math.hypot(mapped[i][0] - mapped[i - 1][0], mapped[i][1] - mapped[i - 1][1]);
  const line = roadLine(mapped, total - 2), locate = finder(line), length = line.length, P = line.pts, box = P.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
  const wide = cfg.dual ? locate(...cfg.dual).d : 0, half = d => wide ? 7.6 + (cfg.half - 7.6) * ss(wide - 6, wide + 24, d) : cfg.half;
  const places = cfg.places.map(([x, z, ...names], i) => [i ? locate(x, z).d : 0, ...names]).sort((a, b) => a[0] - b[0]), more = ctx.more.length > 0, climbs = [];
  const road = {
    ...line, name, town: true, title: cfg.title, stop: cfg.stop, base: cfg.base, level: 0, locate, half, wide, places, climbs, count: cfg.count || 1, onward: true, lane: Math.min(2.1, cfg.half / 2 + .1), first: 0, front: 0, back: length, limit: length, turnAt: length, circles: [], shelters: [], yards: [], arms: [], medians: [], cuts: { '-1': [], 1: [] }, lanes: src.lanes, greens: src.greens, buildings: src.buildings,
    near: (x, z, r = 60) => x > box[0] - r && x < box[2] + r && z > box[1] - r && z < box[3] + r,
    // Rise of the road towards baked land that lies higher or lower than this level's own.
    lift(d) { let h = 0; for (const c of climbs) { const k = (d - c.d) * c.dir; if (k > -8 && k < c.reach) h += c.by * (1 - ss(0, c.reach, k)); } return h; },
    land(x, z, d, u) { const h = climbs.length ? road.lift(d) : 0; return plateAt(x, z, more) + (h ? h * (1 - ss(...BANK, Math.abs(u))) : 0); },
    ground(x, z) { if (ctx.land?.covered(x, z)) return ctx.land.ground(x, z); const { d, u, far } = locate(x, z), h = half(d); return road.land(x, z, d, far > Math.abs(u) + 1 ? far : u) + (far > h && far < h + PATH && road.paths(d, Math.sign(u)) ? .15 : 0); },
    paths: (d, side) => d > road.front + 1 && d < road.back - 1 && !road.cuts[side].some(([a, b]) => d > a && d < b),
    outside(x, z) { if (!road.near(x, z)) return null; const q = locate(x, z), over = q.far - half(q.d) - PATH - .3; if (over <= 0) return { d: 0 }; let best = { d: over, nx: (q.x - x) / q.far, nz: (q.z - z) / q.far }; return best; },
    holds(x, z) { if (!road.near(x, z, 12)) return false; const q = locate(x, z); return q.d > road.front && q.d < road.back && q.far < half(q.d) + PATH + .3; },
    place(x, z) { if (!road.near(x, z, 14)) return null; const { d, far } = locate(x, z); if (d <= road.front || d >= road.back || far > half(d) + 8) return null; return (places.findLast(p => d >= p[0]) || places[0]).slice(1); },
    free: ([x, z]) => !src.greens.some(g => { let k = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if ((g[i][1] > z) !== (g[j][1] > z) && x < (g[j][0] - g[i][0]) * (z - g[i][1]) / (g[j][1] - g[i][1]) + g[i][0]) k = !k; return k; }),
    way(u, d0, d1) {
      const out = [], a = road.front + d0; for (let d = a; d <= d1; d++) out.push(line.at(d, -u)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d1 + Math.sin(t) * u, -Math.cos(t) * u)); }
      for (let d = d1; d >= a; d--) out.push(line.at(d, u)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(a - Math.sin(t) * u, Math.cos(t) * u)); } return out;
    },
  };
  return road;
}

const locateAt = (road, p) => road.locate(...p).d;
export function createTown(ctx) {
  const src = ctx.data.town; if (!src || !ctx.more.length) return [];
  const town = Object.entries(ROADS).filter(([k]) => src[k]).map(([k, cfg]) => createRoad(k, src[k], cfg, { ...ctx, get land() { return ctx.land; } })), { spine, branch, bejai } = ctx, end = spine.at(spine.length + 12, 0);
  // How far a point lies inside the carriageway of an older road or one of the streets before it in the list.
  const older = (x, z) => { const s = spine.locate(x, z); if (s.s > -10 && s.s < spine.length && Math.abs(s.u) < 8.3 || Math.hypot(x - end.x, z - end.z) < 17.5) return true; if (branch) { const b = branch.locate(x, z); if (b.d < branch.length - 16 && b.far < 6) return true; } return [bejai, ...ctx.more].some(r => { if (!r || !r.near(x, z)) return false; const q = r.locate(x, z); return q.far < 8.3 && q.d > (r.from || 0) && q.d < r.length - 1; }); };
  town.forEach((road, i) => {
    const taken = (x, z) => older(x, z) || town.some((o, j) => j < i && o.near(x, z, 12) && (q => q.far < o.half(q.d) - .4)(o.locate(x, z)));
    let a = 0, b = road.length; while (a < 300 && taken(...road.at(a, 0))) a += .5; while (b > road.length - 120 && taken(...road.at(b, 0))) b -= .5;
    Object.assign(road, { front: a, back: b, first: a + 8, limit: road.stop ? locateAt(road, road.stop) : b - 8, turnAt: b });
  });
  for (const road of town) {
    // Lanes that leave this street, unless they are one of the roads that this level draws anyway.
    const known = (x, z) => older(x, z) || town.some(o => o.near(x, z, 12) && o.locate(x, z).far < 4);
    for (const w of road.lanes) for (const pts of [w.pts, [...w.pts].reverse()]) {
      const q = road.locate(...pts[0]); if (q.far > 2.5 || q.d < road.front + 8 || q.d > road.back - 8) continue; const out = pts.filter(p => road.locate(...p).far > road.half(q.d) + 1); if (!out.length || road.locate(...out.at(-1)).far < 16 || known(...out.at(-1)) && known(...out[0])) continue;
      const side = Math.sign(road.locate(...out[0]).u), width = /secondary|tertiary/.test(w.kind) ? 6.4 : 4.4; if (road.arms.some(o => o.side === side && Math.abs(o.d - q.d) < 9)) continue; road.arms.push({ pts: [road.at(q.d, side * (road.half(q.d) - .6)), ...out], width, half: width / 2 + .4, reach: 46, d: q.d, side });
    }
    for (const a of road.arms) road.cuts[a.side].push([a.d - a.width / 2 - 1.4, a.d + a.width / 2 + 1.4]);
    // No footpath where another road crosses.
    for (const side of [-1, 1]) { let from = null; for (let d = road.front; d <= road.back + 1; d++) { const [x, z] = road.at(d, side * (road.half(d) + .8)), hit = d <= road.back && (older(x, z) || town.some(o => o !== road && o.near(x, z, 12) && (q => q.far < o.half(q.d) + PATH + .6 && q.d > o.front - 2 && q.d < o.back + 2)(o.locate(x, z)))); if (hit && from === null) from = d; if (!hit && from !== null) { road.cuts[side].push([from - 1.5, d + 1.5]); from = null; } } if (from !== null) road.cuts[side].push([from - 1.5, road.back + 2]); }
    if (road.wide) { let from = road.front + 9; const stops = [...road.arms.filter(a => a.width > 6).map(a => a.d), ...town.filter(o => o !== road).flatMap(o => [o.at(o.front, 0), o.at(o.back, 0)]).filter(p => road.locate(...p).far < 14).map(p => road.locate(...p).d)].filter(d => d < road.wide).sort((a, b) => a - b); for (const s of [...stops, road.wide + 6]) { if (s - 8 - from > 6) road.medians.push([from, s - 8]); from = s + 8; } }
    road.ranges = { '-1': [], 1: [] }; for (const side of [-1, 1]) { let a = road.front + 1; for (const [g, h] of [...road.cuts[side], [road.back - 1, 1e9]].sort((p, q) => p[0] - q[0])) { if (g - a > 3) road.ranges[side].push([a, Math.min(g, road.back - 1)]); a = Math.max(a, h); } }
    road.buildings = road.buildings.filter(b => b.pts.every((p, i) => { const q = b.pts[(i + 1) % b.pts.length]; return [0, .25, .5, .75].every(t => [road, ...town].every(o => { const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; if (!o.near(x, z, 12)) return true; const l = o.locate(x, z); return l.far > o.half(l.d) + PATH + .2; })); }));
  }
  // The two halls at Temple Square on Car Street are mapped as Hindu places of worship without a name; more.mjs builds them.
  for (const road of town) { road.temples = road.buildings.filter(b => /923678733|923678734/.test(b.id)); road.buildings = road.buildings.filter(b => !road.temples.includes(b)); }
  const seen = new Set(); for (const road of town) road.buildings = road.buildings.filter(b => !seen.has(b.id) && seen.add(b.id));
  return town;
}

// Once the baked land is known: where a street runs into it, and how much higher that land lies.
export function joinTown(ctx) {
  for (const road of ctx.town) {
    if (!ctx.land) continue; let was = null; for (let d = road.front; d <= road.back; d += 1) {
      const p = road.at(d, 0), on = ctx.land.covered(...p); if (was !== null && on !== was) { const at = on ? d + 1 : d - 2, q = road.at(at, 0), by = () => ctx.land.ground(...q) - plateAt(...road.at(on ? d - 1 : d, 0), true); road.climbs.push({ d: on ? d - 1 : d, dir: on ? -1 : 1, by: 0, reach: 30, find: by }); } was = on;
    }
  }
}
// The heights are read with the heavy files, so this runs when they are there and before anything is built on the streets.
export function levelTown(ctx, sets) {
  // Height of the baked land before the land itself is drawn, and whether one of its own roads is there already.
  const at = ({ info: { bounds: B }, felt }, x, z) => { const a = clamp(x - B.x0, 0, B.w - 1.001), b = clamp(B.z1 - z, 0, B.h - 1.001), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, h = (p, q) => felt[q * B.w + p]; return ((h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v) / 200; };
  const by = (pts, x, z) => { let d = 1e9; for (let i = 1; i < pts.length; i++) { const [a, c] = pts[i - 1], [e, f] = pts[i], p = e - a, q = f - c, t = clamp(((x - a) * p + (z - c) * q) / (p * p + q * q || 1), 0, 1); d = Math.min(d, Math.hypot(x - a - p * t, z - c - q * t)); } return d; };
  ctx.town.baked = (x, z) => { const s = sets.find(q => q.set.covered(x, z)); return s ? at({ info: s.set.info, felt: s.felt }, x, z) : null; };
  ctx.town.tarred = (x, z) => sets.some(q => q.set.covered(x, z) && q.set.info.roads.some(r => by(r.pts, x, z) < Math.min(r.left || 3, r.right || 3) - .5));
  for (const road of ctx.town || []) for (const c of road.climbs) { c.by = c.find(); c.reach = Math.max(26, Math.abs(c.by) * 14); } }
