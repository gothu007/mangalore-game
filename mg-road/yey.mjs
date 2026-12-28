// From the KSRTC bus stand in Bejai to Yeyyadi: George Fernandes Road past Bejai New Road and Circuit House to the KPT junction on NH66, then Airport Road past
// Karnataka (Govt.) Polytechnic and Vyasanagara. d is metres from the end of bejai.mjs; u is metres to the right when driving away from it, so u < 0 is the side going out.
// The road, side roads, both circles and the building outlines follow OpenStreetMap. The land is laid flat, and heights and most fronts are estimates.
// Vishwas Anmol is not on that map. Its listings say "behind KPT, Vyasanagar", so it stands on the first lane there; its front follows photographs of the opening in 2016.
import { THREE, SECTION, signMaterial, rng } from './core.mjs';
import { roadLine } from './branch.mjs';
import { Face, drawn, flat, lampPost, lines, outward, roof, weather } from './bejai.mjs';

export const BASE = 8000;
const EDGE = 10.4, APRON = 19, ISLAND = 4.6, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const inside = (pts, x, z) => { let k = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [c, d] = pts[j]; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) k = !k; } return k; };
export function nearestOnLine(pts, x, z, closed) {
  let best = { d: Infinity, x: 0, z: 0 };
  for (let i = closed ? 0 : 1; i < pts.length; i++) { const [ax, az] = pts[(i || pts.length) - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < best.d) best = { d, x: px, z: pz }; }
  return best;
}
// Points every 4 m, evened out so that kerbs and median keep a drivable radius in the bends.
export function even(points) {
  let pts = [points[0]], left = 4; for (let i = 1; i < points.length; i++) { let [ax, az] = points[i - 1]; const [bx, bz] = points[i]; let l = Math.hypot(bx - ax, bz - az); while (l >= left) { ax += (bx - ax) * left / l; az += (bz - az) * left / l; l -= left; left = 4; pts.push([ax, az]); } left -= l; }
  for (let k = 0; k < 14; k++) pts = pts.map((p, i) => i && i < pts.length - 1 ? [(pts[i - 1][0] + p[0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + p[1] * 2 + pts[i + 1][1]) / 4] : p); return pts;
}
// Side roads by map number: [way, lane before it, width, metres open to the player, median gap].
const SIDE = [
  ['585729752', 6], ['132070861', 6], ['1376077973', 5], ['1085504229', 6], ['1428247084', 5], ['132363044', 9, 60, true], ['1376951438', 9, 60, true, '1376951439'], ['1083916341', 6], ['1213593824', 5], ['319977061', 6],
  ['131993103', 9, 60, true], ['1042032482', 6.5, 92, true], ['1085604460', 6], ['1053935155', 6], ['78594910', 10, 60, true], ['1322053855', 6], ['1220230509', 6],
];

export function createYey(data, bejai) {
  const onward = !!data.more?.kadri;
  const src = data.yeyyadi; if (!src || !bejai) return null;
  const start = []; for (let d = bejai.length; d < bejai.length + 14; d += 2) start.push(bejai.at(d, 0));
  const points = [start[0], ...even([...start.slice(1), ...src.line.filter(p => p[0] > start.at(-1)[0] + 6)])]; let total = 0; for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const line = roadLine(points, total - 6), end = line.length;
  const locate = (x, z) => { const P = line.pts; let best = 1e18, at = 0; for (let i = 0; i < P.length; i += 12) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } const lo = Math.max(0, at - 14), hi = Math.min(P.length - 1, at + 14); best = 1e18; for (let i = lo; i <= hi; i++) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } const f = line.frame(line.cum[at]); return { d: line.cum[at], u: (x - f.x) * f.nx + (z - f.z) * f.nz, far: Math.sqrt(best), x: P[at][0], z: P[at][1] }; };
  const D = (x, z) => locate(x, z).d, way = id => src.lanes.find(w => String(w.id) === id)?.pts;
  const circles = src.circles.map((c, i) => { const q = locate(c.x, c.z); return { x: q.x, z: q.z, d: q.d, r: APRON, island: ISLAND, name: i ? 'kpt' : 'circuit' }; }), [circuit, kpt] = circles;
  const arms = [];
  for (const [id, width, open = 34, gap, next] of SIDE) {
    const w = way(id); if (!w) continue; let pts = locate(...w[0]).far < locate(...w.at(-1)).far ? w : [...w].reverse(); const more = next && way(next); if (more) { const q = [more, [...more].reverse()].sort((a, b) => Math.hypot(a[0][0] - pts.at(-1)[0], a[0][1] - pts.at(-1)[1]) - Math.hypot(b[0][0] - pts.at(-1)[0], b[0][1] - pts.at(-1)[1]))[0]; pts = [...pts, ...q.slice(1)]; }
    const m = locate(...pts[0]).d, out = pts.filter(p => locate(...p).far > 9.5); if (!out.length) continue; const side = Math.sign(locate(...out[0]).u);
    arms.push({ id, pts: [line.at(m, side * 6.4), ...out], width, half: width / 2 + .4, reach: Math.max(80, open + 60), open, gap, d: m, side });
    if (onward && id === '131993103') Object.assign(arms.at(-1), { width: 21, half: 10.2, built: true });
  }
  const from = (c, pts) => pts.filter(p => Math.hypot(p[0] - c.x, p[1] - c.z) > 16), park = way('78594930');
  if (park) { const pts = from(circuit, park), a = Math.atan2(pts[0][1] - circuit.z, pts[0][0] - circuit.x); arms.push({ id: 'park', pts: [[circuit.x + Math.cos(a) * 13, circuit.z + Math.sin(a) * 13], ...pts], width: 8, half: 4.4, reach: 110, open: 50, d: circuit.d, side: 0 }); }
  // NH66 on both sides of the KPT junction, midway between its two carriageways.
  const highway = []; for (const [a, b] of [['335305604', '1532150989'], ['321397978', '585612368']]) {
    const one = way(a), two = way(b); if (!one || !two) continue; const pts = from(kpt, one.map(p => { const q = nearestOnLine(two, ...p); return [(p[0] + q.x) / 2, (p[1] + q.z) / 2]; })).filter(p => Math.hypot(p[0] - kpt.x, p[1] - kpt.z) < 420); pts.sort((p, q) => Math.hypot(p[0] - kpt.x, p[1] - kpt.z) - Math.hypot(q[0] - kpt.x, q[1] - kpt.z));
    const t = Math.atan2(pts[0][1] - kpt.z, pts[0][0] - kpt.x), arm = { id: 'nh66', pts: [[kpt.x + Math.cos(t) * 13, kpt.z + Math.sin(t) * 13], ...pts], width: 17, half: 8.6, reach: 270, open: 120, d: kpt.d, side: 0 }; arms.push(arm); highway.push(roadLine(arm.pts, 262));
  }
  // Openings in the footpaths and in the median.
  const gaps = { '-1': [], 1: [] }, holes = [[-9, 12], [end - 26, end - 9]];
  for (const a of arms) if (a.side) { gaps[a.side].push([a.d - a.width / 2 - 2.2, a.d + a.width / 2 + 2.2]); if (a.gap) holes.push([a.d - 9, a.d + 9]); }
  for (const c of circles) { for (const side of [-1, 1]) gaps[side].push([c.d - 23, c.d + 23]); holes.push([c.d - 17, c.d + 17]); }
  const gate = kpt.d + 74, campus = [kpt.d + 34, D(1700, -1211)]; gaps[-1].push([gate - 5.5, gate + 5.5]);
  const rest = (list, a) => { const out = []; for (const [g, h] of [...list].sort((p, q) => p[0] - q[0])) { if (g - a > 5) out.push([a, g]); a = Math.max(a, h); } if (end - a > 5) out.push([a, end]); return out; };
  const ranges = { '-1': rest(gaps[-1], 0), 1: rest(gaps[1], 0) }, medians = rest(holes, 0).filter(([a, b]) => b < end - 5);
  const vyasa = roadLine(arms.find(a => a.id === '1042032482').pts, 235);
  // Vishwas Anmol on the north side of the Vyasanagar lane, with its yard towards the lane.
  const lane = [[1697, -1273], [-.851, -.524]], spot = (a, o) => [lane[0][0] + lane[1][0] * a + .524 * o, lane[0][1] + lane[1][1] * a - .851 * o];
  const anmol = [spot(16, 13), spot(-16, 13), spot(-16, 31), spot(16, 31)], yard = [spot(17.5, 3), spot(-17.5, 3), spot(-17.5, 13), spot(17.5, 13)];
  const mouth = D(1738, -1238), plot = [spot(-18, 7), spot(-18, 31), line.at(mouth + 40, -11.5), line.at(mouth + 6, -11.5)]; // open plot, so the building shows from Airport Road
  const entry = [line.at(gate - 5, -6), line.at(gate + 5, -6), line.at(gate + 5, -19), line.at(gate - 5, -19)];
  const shelters = [[D(712, -487) - 34, -1, 'Bejai New Road', 'ಬಿಜೈ ಹೊಸ ರಸ್ತೆ'], [circuit.d - 60, 1, 'Circuit House', 'ಸರ್ಕ್ಯೂಟ್ ಹೌಸ್'], [kpt.d + 48, 1, 'KPT', 'ಕೆ.ಪಿ.ಟಿ.'], [D(1767, -1260) + 40, -1, 'Vyasanagara', 'ವ್ಯಾಸನಗರ'], [D(1975, -1435) - 44, 1, 'Yeyyadi', 'ಯೆಯ್ಯಾಡಿ']].map(([d, side, en, kn]) => ({ d, side, en, kn, pts: [[-4, 10.6], [4, 10.6], [4, 13.6], [-4, 13.6]].map(([a, u]) => line.at(d + a, side * u)) }));
  const marks = { church: D(712, -487), pai: D(812, -468), kambala: D(1173, -743), circuit: circuit.d, kpt: kpt.d, vyasa: campus[1], industrial: D(1880, -1350), yeyyadi: D(1975, -1435) };
  const paved = (c, n = 28) => Array.from({ length: n }, (_, i) => [c.x + Math.cos(i / n * 6.2832) * c.r, c.z + Math.sin(i / n * 6.2832) * c.r]);
  const isKpt = pts => pts.every(p => p[0] > 1400 && p[0] < 1700 && p[1] < -1160 && p[1] > -1285);
  const road = {
    ...line, locate, name: 'yey', base: BASE, limit: end - 36, first: 6, lane: 2.3, from: 0, medians, ranges, arms, circles, highway, vyasa, lanes: src.lanes, buildings: src.buildings.filter(b => !isKpt(b.pts)), kpt: src.buildings.filter(b => isKpt(b.pts)), anmol, yard, plot, entry, gate, campus, shelters, marks, greens: src.greens,
    paths: (d, side) => ranges[side].some(([a, b]) => d > a && d < b), mouth: (d, side) => gaps[side].some(([a, b]) => d > a - 1 && d < b + 1),
    grounds: [...circles.map(c => [paved(c), c.d, 1]), [yard, D(1738, -1238), 0], [entry, gate, .3]], zebras: [marks.church - 14, marks.kambala + 16, circuit.d - 26, circuit.d + 26, kpt.d - 26, kpt.d + 26, marks.yeyyadi - 14],
    near(x, z) { return x > 340 && x < 2300 && z < -330 && z > -2000; },
    outside(x, z) {
      if (!road.near(x, z)) return null; const q = locate(x, z), side = q.far - 10.2, over = q.d - road.limit; if (Math.max(side, over) <= 0) return { d: 0 };
      const f = line.frame(q.d); let best = side > over ? { d: side, nx: (q.x - x) / q.far, nz: (q.z - z) / q.far } : { d: over, nx: -f.tx, nz: -f.tz }; if (side > 140) return best;
      for (const c of circles) { const l = Math.hypot(x - c.x, z - c.z), d = l - c.r + .8; if (d <= 0) return { d: 0 }; if (d < best.d) best = { d, nx: (c.x - x) / l, nz: (c.z - z) / l }; }
      for (const pts of [yard, entry]) { if (inside(pts, x, z)) return { d: 0 }; const p = nearestOnLine(pts, x, z, true); if (p.d < best.d) best = { d: p.d, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; }
      for (const a of arms) { if (Math.hypot(x - a.pts[0][0], z - a.pts[0][1]) > a.open) continue; const p = nearestOnLine(a.pts, x, z), l = p.d - a.half; if (l <= 0) return { d: 0 }; if (l < best.d) best = { d: l, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; }
      return best;
    },
    holds(x, z) { return road.near(x, z) && locate(x, z).d > .6 && road.outside(x, z).d <= 0; },
    ground(x, z) {
      const { d, u, far } = locate(x, z), a = Math.abs(u); if (far > 12) return 0;
      return a < SECTION.median ? medians.some(([p, q]) => d > p && d < q) ? .22 : 0 : a > SECTION.kerb && a < EDGE && road.paths(d, Math.sign(u)) ? .16 : 0;
    },
    place(x, z) {
      if (!road.holds(x, z)) return null; const { d, u, far } = locate(x, z);
      if (inside(yard, x, z) || u < 0 && far > 40 && Math.hypot(x - 1697, z + 1273) < 30) return ['Vishwas Anmol', 'ವಿಶ್ವಾಸ್ ಅನ್ಮೋಲ್'];
      if (Math.abs(d - kpt.d) < 40) return ['KPT Junction', 'ಕೆ.ಪಿ.ಟಿ. ಜಂಕ್ಷನ್']; if (Math.abs(d - circuit.d) < 40) return ['Circuit House', 'ಸರ್ಕ್ಯೂಟ್ ಹೌಸ್'];
      if (d > marks.yeyyadi - 70) return ['Yeyyadi', 'ಯೆಯ್ಯಾಡಿ']; if (d > marks.vyasa - 10) return ['Vyasanagara', 'ವ್ಯಾಸನಗರ']; if (d > kpt.d) return ['Airport Road', 'ವಿಮಾನ ನಿಲ್ದಾಣ ರಸ್ತೆ'];
      return d > marks.kambala - 90 ? ['Kadri', 'ಕದ್ರಿ'] : ['Bejai', 'ಬಿಜೈ'];
    },
    // No infill where the polytechnic's grounds or a park lie.
    free([x, z]) { const q = locate(x, z); return !(q.u < 0 && q.d > campus[0] - 8 && q.d < campus[1] + 4 && q.far < 240) && !src.greens.some(g => inside(g, x, z)); },
    // A closed way for traffic at u metres from the middle, kept outside both islands.
    way(u, d0, d1) {
      const out = []; for (let d = d0; d <= d1; d++) out.push(line.at(d, -u)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d1 + Math.sin(t) * u, -Math.cos(t) * u)); }
      for (let d = d1; d >= d0; d--) out.push(line.at(d, u)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d0 - Math.sin(t) * u, Math.cos(t) * u)); }
      return out;
    },
    keepOff(x, z, u) { for (const c of circles) { const l = Math.hypot(x - c.x, z - c.z) || 1, R = u > 4 ? 10.6 : 6.9; if (l < R) return [c.x + (x - c.x) / l * R, c.z + (z - c.z) / l * R]; } return [x, z]; },
  };
  return road;
}

function buildAnmol(ctx, road) {
  const s = BASE + road.locate(1738, -1238).d, pts = outward(road.anmol), r = rng(2016), H = 21.6, G = 3.3, F = 3.05;
  const paint = (color, seed) => drawn(512, 512, (c, w, h) => { c.fillStyle = color; c.fillRect(0, 0, w, h); weather(c, w, h, rng(seed), 26, .07); }, { repeat: true }), blue = paint('#93a3dc', 1), pale = paint('#c3cff2', 2), beige = paint('#a89f8f', 3), white = flat('#eeeeea', .8), dark = flat('#24282b', .7), sheet = flat('#5d6468', .6, .35), concrete = flat('#a19c92'), tile = flat('#7a2a1e', .5), black = flat('#17181a', .25, .1), steel = flat('#3a3d40', .5, .5);
  const window = drawn(192, 160, (c, w, h) => { c.fillStyle = '#ecebe4'; c.fillRect(0, 0, w, h); c.fillStyle = '#3c4a47'; c.fillRect(12, 12, w - 24, h - 24); const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(190,210,205,.5)'); g.addColorStop(.5, 'rgba(120,140,136,.1)'); c.fillStyle = g; c.fillRect(12, 12, w - 24, h - 24); c.strokeStyle = '#ecebe4'; c.lineWidth = 7; c.beginPath(); c.moveTo(w / 2, 10); c.lineTo(w / 2, h - 10); c.stroke(); c.strokeStyle = 'rgba(235,235,228,.7)'; c.lineWidth = 2; for (let x = 28; x < w - 14; x += 15) { c.beginPath(); c.moveTo(x, 12); c.lineTo(x, h - 12); c.stroke(); } });
  const k0 = pts.findIndex((p, i) => { const q = pts[(i + 1) % 4], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; return Math.hypot(m[0] - 1697, m[1] + 1273) < 15; });
  pts.forEach((p, i) => {
    const f = new Face(ctx, s, p, pts[(i + 1) % 4]), L = f.len, front = i === k0;
    f.pic(dark, 0, L, 0, G, -5).box(concrete, 0, L, G - .3, G, -.3, .05); for (let a = .2; a <= L; a += (L - .4) / 7) f.box(white, a - .2, a + .2, 0, G, -.42, 0); // cars stand under the building, between its columns
    f.pic(front ? pale : blue, 0, L, G, H, .01, 9);
    const win = (a, y, w = 1.5) => f.pic(window, a - w / 2, a + w / 2, y + .95, y + 2.2, front ? .06 : .05).box(white, a - w / 2 - .15, a + w / 2 + .15, y + 2.28, y + 2.36, 0, .45);
    if (!front) { for (let n = 0; n < 6; n++) for (let a = 2.4; a < L - 1.5; a += 3.7) win(a, G + n * F); return; }
    for (const [a, b] of [[0, 3.2], [L - 3.2, L]]) { f.pic(blue, a, b, G, H, .04, 9); for (let n = 0; n < 6; n++) win((a + b) / 2, G + n * F, 1.3); }
    // Three beige shafts stand forward; pale bays with curved slab edges lie between them.
    for (const m of [5.2, L / 2, L - 5.2]) { f.box(beige, m - 2, m + 2, G - .1, H - .5, 0, 1.15); for (let n = 0; n < 6; n++) f.pic(window, m - .7, m + .7, G + n * F + .95, G + n * F + 2.15, 1.18); }
    for (const [a, b] of [[7.2, L / 2 - 2], [L / 2 + 2, L - 7.2]]) for (let n = 0; n < 6; n++) { const y = G + n * F; for (const t of [.27, .73]) win(a + (b - a) * t, y, 1.7); for (let q = 0; q < 6; q++) f.box(white, a + (b - a) * q / 6, a + (b - a) * (q + 1) / 6, y - .08, y + .12, 0, .3 + .45 * Math.sin((q + .5) / 6 * Math.PI)); }
    f.pic(drawn(512, 256, (c, w, h) => { c.fillStyle = '#a89f8f'; c.fillRect(0, 0, w, h); lines(c, w, [['VISHWAS', 88, 96, '#ffffff', 800], ['ANMOL', 184, 96, '#ffffff', 800]]); }), L / 2 - 1.7, L / 2 + 1.7, G + F - .6, G + F + .85, 1.2);
    f.sheet(sheet, L / 2 - 1, L / 2 + 7, G + .5, 0, G - .3, 3.2);
  });
  roof(ctx, s, pts, H, concrete); const f = new Face(ctx, s, pts[k0], pts[(k0 + 1) % 4]), L = f.len; f.solid(0, L, -18, .6);
  f.sheet(sheet, -1.6, L + 1.6, H + .7, 2.6, H + 3.4, -9).sheet(sheet, -1.6, L + 1.6, H + 3.4, -9, H + .7, -20.4); for (let a = 1; a < L; a += 5) f.box(steel, a - .06, a + .06, H, H + 1.3, -.2, 0).box(steel, a - .06, a + .06, H, H + 3.2, -9, -8.9).box(steel, a - .06, a + .06, H, H + 1.2, -17.8, -17.6);
  // Compound wall along the lane with tiled gate pillars and a wide opening.
  const wall = 9.2, mid = L / 2 + 3; for (const [a, b] of [[-1.5, mid - 5], [mid + 5, L + 1.5]]) f.box(white, a, b, 0, 1.25, wall - .2, wall).box(tile, a, b, 1.25, 1.36, wall - .26, wall + .06).box(steel, a, b, 1.75, 1.82, wall - .14, wall - .06).solid(a, b, wall - .2, wall);
  for (const a of [-1.2, mid - 5.6, mid + 5.6, L + 1.2]) { f.box(tile, a - .6, a + .6, 0, 2.5, wall - .8, wall + .2).box(black, a - .42, a + .42, .35, 2.1, wall + .2, wall + .25).solid(a - .6, a + .6, wall - .8, wall + .2); const [x, z] = f.at(a, wall - .3), g = new THREE.SphereGeometry(.2, 10, 8); g.translate(x, 2.85, z); ctx.add(g, white, s); }
  for (const [a, o] of [[2, 7], [6, 7.4], [L - 2, 7], [L - 5.5, 7.4]]) { const [x, z] = f.at(a, o), g = new THREE.ConeGeometry(.55, 1.5 + r(), 7); g.translate(x, .8, z); ctx.add(g, flat('#3d6a34'), s); }
}

// Circles, lamps, poles, shelters and direction signs, the same on every road of this kind.
export function dress(ctx, road) {
  const steel = flat('#7d8386', .5, .4), pale = flat('#b9b6ac'), head = flat('#d8dadb', .4), kerb = flat('#e8e6dc'), black = flat('#26282a'), grass = flat('#4c6636', .95), cream = flat('#e6dcbd'), concrete = flat('#a8a398'), S = d => road.base + d;
  // Both circles: a kerbed green island with a lamp mast.
  for (const c of road.circles) {
    if (!c.island) continue; const s = S(c.d), n = 28; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, g = new THREE.BoxGeometry(c.island * 6.2832 / n + .06, .34, .3); g.rotateY(-a + Math.PI / 2); g.translate(c.x + Math.cos(a) * c.island, .16, c.z + Math.sin(a) * c.island); ctx.add(g, i % 2 ? kerb : black, s); }
    const bed = new THREE.CylinderGeometry(c.island - .15, c.island - .15, .3, 28), base = new THREE.CylinderGeometry(1.1, 1.3, .9, 16), mast = new THREE.CylinderGeometry(.1, .2, 13, 10); bed.translate(c.x, .14, c.z); base.translate(c.x, .6, c.z); mast.translate(c.x, 7, c.z); ctx.add(bed, grass, s); if (c.name !== 'tower') { ctx.add(base, concrete, s); ctx.add(mast, steel, s); }
    if (c.name !== 'tower') for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832, arm = new THREE.BoxGeometry(1.1, .07, .07), lamp = new THREE.BoxGeometry(.55, .12, .35); arm.rotateY(-a); arm.translate(c.x + Math.cos(a) * .55, 13.3, c.z + Math.sin(a) * .55); lamp.rotateY(-a); lamp.translate(c.x + Math.cos(a) * 1.2, 13.24, c.z + Math.sin(a) * 1.2); ctx.add(arm, steel, s); ctx.add(lamp, head, s); }
    if (c.name !== 'tower') (ctx.lamps ||= []).push({ x: c.x, z: c.z, y: road.level || 0, heads: Array.from({ length: 6 }, (_, i) => [c.x + Math.cos(i / 6 * 6.2832) * 1.2, (road.level || 0) + 13.1, c.z + Math.sin(i / 6 * 6.2832) * 1.2]) });
    ctx.colliders.push({ x: c.x, z: c.z, r: c.island + .1 });
  }
  // The median of NH66 on both sides of the junction.
  for (const h of road.highway || []) for (let d = 16; d < 250; d += 8) { const f = h.frame(d + 4), g = new THREE.BoxGeometry(.9, .24, 8.1), m = new THREE.BoxGeometry(.7, .26, 8.1); g.rotateY(f.yaw); g.translate(f.x, .1, f.z); m.rotateY(f.yaw); m.translate(f.x, .11, f.z); ctx.add(g, kerb, S(road.marks.kpt)); ctx.add(m, grass, S(road.marks.kpt)); if (d < 130) ctx.colliders.push({ pts: [[d, -.45], [d, .45], [d + 8, .45], [d + 8, -.45]].map(q => h.at(...q)), low: true }); }
  // Lamps along the median.
  for (const [a, b] of road.medians) for (let d = a + 8; d < b - 4; d += 31) {
    const s = S(d), f = road.frame(d), pole = new THREE.CylinderGeometry(.06, .11, 8.6, 8), arm = new THREE.BoxGeometry(4.6, .08, .08); pole.translate(f.x, 4.45, f.z); arm.rotateY(f.yaw); arm.translate(f.x, 8.7, f.z); ctx.add(pole, steel, s); ctx.add(arm, steel, s);
    for (const u of [-2.3, 2.3]) { const g = new THREE.BoxGeometry(.8, .09, .28), [x, z] = road.at(d, u); g.rotateY(f.yaw); g.translate(x, 8.72, z); ctx.add(g, head, s); } ctx.colliders.push({ x: f.x, z: f.z, r: .16 }); lampPost(ctx, road, d, road.level || 0);
  }
  // Power poles with sagging wires at the back of the right-hand footpath.
  const wire = flat('#1d1e1f'); let last = null; for (let d = 14; d < road.length - 6; d += 32) { if (!road.paths(d, 1) || road.shelters.some(q => q.side > 0 && Math.abs(q.d - d) < 5)) { last = null; continue; } const [x, z] = road.at(d, 10), f = road.frame(d), g = new THREE.CylinderGeometry(.11, .16, 8.4, 7), bar = new THREE.BoxGeometry(1.8, .09, .09); g.translate(x, 4.2, z); bar.rotateY(f.yaw); bar.translate(x, 7.9, z); ctx.add(g, pale, S(d)); ctx.add(bar, steel, S(d)); ctx.colliders.push({ x, z, r: .2 });
    if (last) for (const o of [-.8, 0, .8]) { const [ax, az, h] = last, p = k => new THREE.Vector3(ax + h.nx * o + (x + f.nx * o - ax - h.nx * o) * k, 7.96 - 2.4 * k * (1 - k), az + h.nz * o + (z + f.nz * o - az - h.nz * o) * k); ctx.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, .25, .5, .75, 1].map(p)), 8, .014, 3).toNonIndexed(), wire, S(d - 15), { cast: false }); } last = [x, z, f]; }
  // Bus shelters.
  for (const q of road.shelters) {
    const P = q.side < 0 ? [road.at(q.d - 3.6, -11), road.at(q.d + 3.6, -11)] : [road.at(q.d + 3.6, 11), road.at(q.d - 3.6, 11)], g = new Face(ctx, S(q.d), ...P), f = g.nx * (road.at(q.d, 0)[0] - P[0][0]) + g.nz * (road.at(q.d, 0)[1] - P[0][1]) > 0 ? g : new Face(ctx, S(q.d), P[1], P[0]), L = f.len;
    f.box(concrete, 0, L, 0, .18, -2.4, .3).box(cream, 0, L, .18, 2.7, -2.4, -2.25).box(steel, -.3, L + .3, 2.72, 2.84, -2.5, .7).box(steel, .4, L - .4, .6, .67, -2, -1.5).solid(0, L, -2.4, -2.2); for (const a of [.15, L - .15]) { f.box(steel, a - .05, a + .05, .1, 2.75, -.1, 0); const [x, z] = f.at(a, 0); ctx.colliders.push({ x, z, r: .1 }); }
    f.pic(signMaterial({ kn: q.kn, en: q.en, bg: '#1f4f8a', fg: '#ffffff', accent: '#ffffff', w: 4.4, h: .8 }), L / 2 - 2.2, L / 2 + 2.2, 2.85, 3.65, .6).box(steel, L / 2 - 2.2, L / 2 + 2.2, 2.85, 3.65, .5, .58);
  }
  // Green direction signs. dir 1 faces drivers going out, -1 those coming back.
  const sign = (d, u, text, dir = 1) => { const f = road.frame(d), s = S(d), x = f.x + f.nx * u, z = f.z + f.nz * u, tx = f.tx * dir, tz = f.tz * dir, yaw = Math.atan2(-tx, -tz), put = (w, h, l, px, y, pz) => { const g = new THREE.BoxGeometry(w, h, l); g.rotateY(yaw); g.translate(px, y, pz); ctx.add(g, steel, s); };
    for (const o of [-1.1, 1.1]) { put(.09, 3.8, .09, x + f.nx * o, 1.9, z + f.nz * o); ctx.colliders.push({ x: x + f.nx * o, z: z + f.nz * o, r: .1 }); } put(3.5, 1.4, .06, x, 3.3, z);
    const g = new THREE.PlaneGeometry(3.42, 1.32); g.rotateY(yaw); g.translate(x - tx * .07, 3.3, z - tz * .07); ctx.add(g, signMaterial({ ...text, bg: '#14633d', fg: '#ffffff', accent: '#ffffff', w: 3.42, h: 1.32 }), s, { cast: false }); };
  for (const [d, u, text, dir] of road.signs || []) sign(d, u, text, dir);
  return sign;
}

export function build(ctx) {
  const road = ctx.yey; if (!road) return;
  const laterite = flat('#8f5038', .95), cream = flat('#e6dcbd'), concrete = flat('#a8a398'), S = d => BASE + d;
  buildAnmol(ctx, road); const sign = dress(ctx, road);
  // Laterite wall and gate of the polytechnic.
  for (const [a, b] of [[road.campus[0], road.gate - 5.6], [road.gate + 5.6, road.campus[1] - 4]]) for (let d = a; d < b - .5; d += 6) { const e = Math.min(b, d + 6), f = new Face(ctx, S(d), road.at(d, -12.2), road.at(e, -12.2)), L = f.len; f.box(laterite, 0, L, 0, 1.7, -.15, .15).box(concrete, -.02, L + .02, 1.7, 1.8, -.22, .22).solid(0, L, -.15, .15); }
  { const f = new Face(ctx, S(road.gate), road.at(road.gate - 5.4, -12.6), road.at(road.gate + 5.4, -12.6)), L = f.len; for (const a of [.35, L - .35]) f.box(cream, a - .45, a + .45, 0, 5.1, -.45, .45).solid(a - .45, a + .45, -.45, .45); f.box(cream, 0, L, 4.9, 6.5, -.3, .3);
    const name = signMaterial({ kn: 'ಕರ್ನಾಟಕ ಸರ್ಕಾರಿ ಪಾಲಿಟೆಕ್ನಿಕ್', en: 'Karnataka (Govt.) Polytechnic, Mangaluru', bg: '#f4eed8', fg: '#7a1d1a', accent: '#7a1d1a', w: L - .4, h: 1.4 }); const front = f.nx * (road.at(road.gate, 0)[0] - f.p[0]) + f.nz * (road.at(road.gate, 0)[1] - f.p[1]) > 0; const h = front ? f : new Face(ctx, S(road.gate), road.at(road.gate + 5.4, -12.6), road.at(road.gate - 5.4, -12.6)); h.pic(name, .2, L - .2, 5, 6.4, .33); }
  const m = road.marks; sign(40, -9.6, { kn: 'ಕೆ.ಪಿ.ಟಿ.  ↑', en: 'Circuit House · KPT' }); sign(m.pai - 36, -9.6, { kn: 'ಬಿಜೈ ಚರ್ಚ್  →', en: 'Bejai Church' }); sign(m.circuit - 44, -9.6, { kn: 'ಕೆ.ಪಿ.ಟಿ.  ↑', en: 'KPT Junction · NH 66' });
  sign(m.kpt - 48, -9.6, { kn: 'ಯೆಯ್ಯಾಡಿ  ↑', en: 'Yeyyadi · Airport' }); sign(m.kpt + 52, 9.6, { kn: 'ಬಿಜೈ  ↑', en: 'Bejai · Lalbagh' }, -1); sign(road.locate(1738, -1238).d - 24, -9.6, { kn: '←  ವ್ಯಾಸನಗರ', en: 'Vyasanagara · Vishwas Anmol' }); sign(m.yeyyadi - 24, -9.6, { kn: 'ವಿಮಾನ ನಿಲ್ದಾಣ  ↑', en: 'Yeyyadi · Bajpe' });
}
