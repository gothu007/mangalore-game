// K S Rao Road from PVS Circle past City Centre to Hampankatta, then Mother Teresa Road to Milagres Church, with Light House Hill Road up to Jos Alukkas.
// d is metres from PVS Circle; u is metres to the right when driving away from it, so u < 0 is the side going out.
// Up to z = SOUTH the street and its buildings come from Mangalore-OSS mangaluru-3d, baked by tools/bake-krr with the option ksr. From there on, the "tail", this
// level's own road builder follows OpenStreetMap. That part is laid flat at the height where the baked land ends. Its building heights and most fronts are estimates.
import { THREE, SECTION, signMaterial, rng } from './core.mjs';
import { glowing } from './fx.mjs';
import { roadLine } from './branch.mjs';
import { bakedLand } from './krr.mjs';
import { json } from './fetch.mjs';
import { Face, drawn, flat, lampPost, lines, outward, roof, weather } from './bejai.mjs';

// Height of this level's own land around Hampankatta: flat, with slopes down to 0 at its edges. road.mjs draws it from the same numbers.
// With the roads to Mangaladevi and Kankanady the same height goes on over the whole south of the city.
const grid = (list, step) => list.flatMap((v, i) => i ? Array.from({ length: Math.ceil((v - list[i - 1]) / step) }, (_, k, n = Math.ceil((v - list[i - 1]) / step)) => list[i - 1] + (v - list[i - 1]) * (k + 1) / n) : [v]);
export const PLATE = more => more ? { x: grid([-760, -680, -160, 20, 600, 680, 800, 860, 2260, 2380, 2460], 60), z: grid([1120, 1200, 1235, 1440, 1520, 1760, 1820, 3720, 3800], 60) } : { x: [-160, 20, 100, 200, 300, 400, 500, 600, 800, 860], z: [1150, 1235, 1290, 1340, 1420, 1500, 1580, 1660, 1760, 1820] };
export const plateAt = (x, z, more) => LEVEL * Math.max(0, Math.min(1, (x + 160) / 180, (860 - x) / 60, more ? (z - 1120) / 80 : (z - 1150) / 85, (1820 - z) / 60), more ? Math.min(1, (x + 760) / 80, (2460 - x) / 80, (z - 1440) / 80, (3800 - z) / 80) : 0, more ? Math.min(1, (x - 600) / 80, (2460 - x) / 80, (z - 1120) / 80, (3800 - z) / 80) : 0);
// Height of open ground and footpaths for modules that are built before the player.
export function groundBefore(ctx, x, z) {
  if (ctx.land?.covered(x, z)) return ctx.land.ground(x, z); const flat = plateAt(x, z, ctx.more.length > 0), s = ctx.spine.locate(x, z), step = (road, d, u) => Math.abs(u) > 8.8 && Math.abs(u) < 10.35 && (road.paths ? road.paths(d, Math.sign(u)) : true) ? .16 : 0;
  if (s.s > 0 && s.s < ctx.spine.length && Math.abs(s.u) < 10) return flat + (Math.abs(s.u) > 8.8 && !ctx.isOpen(s.s, Math.sign(s.u)) ? .16 : 0);
  for (const q of [ctx.bejai, ctx.yey, ctx.ksr?.tail, ...ctx.more]) if (q && (!q.near || q.near(x, z))) { const l = q.locate(x, z); if (Math.abs(l.u) < 10.4 && l.d > 0 && l.d < (q.length ?? q.limit)) return flat + step(q, l.d, l.u); }
  for (const q of ctx.town || []) if (q.near(x, z, 56)) { const l = q.locate(x, z); if (l.d > q.front && l.d < q.back && (l.far < q.half(l.d) + 1.6 || q.climbs.length && l.far < 54)) return q.ground(x, z); }
  return flat;
}
export const BASE = 4200, BACK = 5400, LEVEL = 7.15, SOUTH = 1343.4, TAIL = 462, CIRCLE = { x: -11, z: 710, r: 12.3, island: 6 };
const EDGE = 10.4, LIMIT_BEFORE_END = 52;
const files = new URL('./ksr/', import.meta.url), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inside = (pts, x, z) => { let k = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [c, d] = pts[j]; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) k = !k; } return k; };
function nearestOnLine(pts, x, z, closed) {
  let best = { d: Infinity, x: 0, z: 0 };
  for (let i = closed ? 0 : 1; i < pts.length; i++) { const [ax, az] = pts[(i || pts.length) - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < best.d) best = { d, x: px, z: pz }; }
  return best;
}

// The last stretch, in the form that road.mjs, buildings.mjs and trees.mjs expect of a side road. Its d starts at z = SOUTH.
function createTail(src, more) {
  const line = roadLine(src.line, TAIL), D = (x, z) => line.locate(x, z).d, way = id => src.lanes.find(w => w.id === id).pts;
  const gate = [D(366, 1476), D(402, 1473)], cross = D(449, 1468), hill = src.hill.map((p, i) => i ? p : [227, 1455]), from = D(204, 1428), to = D(284, 1474);
  const yard = [[362, 1487.1], [402, 1483.4], [421.5, 1481.6], [422, 1492], [414, 1496], [411, 1516], [417, 1523], [398, 1531], [380, 1518], [366, 1505]];
  const tail = {
    ...line, name: 'tail', base: BASE, from: 0, medians: [[1, from - 6], [to, gate[0] + 2], [gate[1] - 4, cross - 7], [cross + 7, TAIL - 14]], yard, buildings: src.buildings, lanes: src.lanes, hill,
    arms: [
      { pts: hill, half: 6.2, width: 11, reach: 236, open: 205 },
      { pts: [[215, 1477], ...way(26205021).slice(0, 2)], half: 5, width: 9, reach: 90, open: 34, built: more },
      { pts: [...way(200101184)].reverse().slice(1, 5), half: 4, width: 7, reach: 90, open: 34 },
      { pts: way(26514954).slice(0, 6), half: 4, width: 7, reach: 110, open: 40 },
      { pts: [...way(132071728)].reverse().slice(0, 2), half: 3.4, width: 6, reach: 90, open: 34 },
    ],
  };
  for (const a of tail.arms) a.d = D(...a.pts[0]);
  // Footpaths stop wherever a side road or the church gate opens.
  const gaps = { '-1': [[from - 4, D(246, 1470) + 6], [cross - 6, cross + 6]], 1: [[D(207, 1440), D(226, 1463)], [more ? D(226, 1463) : D(270, 1474) - 7, D(270, 1474) + 7], [D(324, 1476) - 7, D(324, 1476) + 7], [gate[0] + 6, gate[1] - 6]] };
  tail.ranges = Object.fromEntries([-1, 1].map(side => { const out = []; let a = 1; for (const [g, h] of gaps[side]) { out.push([a, g]); a = h; } out.push([a, TAIL]); return [side, out]; }));
  tail.paths = (d, side) => tail.ranges[side].some(([a, b]) => d > a && d < b);
  tail.mouth = (d, side) => gaps[side].some(([a, b]) => d > a - 1 && d < b + 1);
  tail.grounds = [[yard, 300, .1]]; tail.zebras = [from - 10, to + 2, gate[0] - 6, cross + 10];
  tail.gate = gate; return tail;
}

// Everything the other modules ask about this road. The heavy files are read later by krr.mjs.
export async function loadKsr(ctx) {
  const src = ctx.data.hampankatta; if (!src) return null;
  const info = await json(new URL('index.json', files)), krr = ctx.krr;
  const seam = (x, z) => (x - 185) * -.894 + (z - 577) * .447;                       // metres past the line where PVS Circle ends
  const land = bakedLand(info, (x, z) => z < SOUTH && seam(x, z) > 0 && !(x > 228.3 && z < 690) && !krr.covered(x, z)); land.edge = `vKrr.z>${SOUTH}||(vKrr.x-185.)*-.894+(vKrr.z-577.)*.447<0.||(vKrr.x>228.3&&vKrr.z<690.)`;
  const more = ctx.more.length > 0, tail = createTail(src, more), C = CIRCLE;
  // One line from the middle of PVS Circle. At Navabharath Circle it goes round the east side of the island, as traffic leaving PVS does.
  const points = [[200, 566]]; for (const r of info.roads.filter(r => r.main >= 0).sort((a, b) => a.main - b.main)) { if (r.id === 'orn-3') for (const t of [-.42, -.1, .22, .56, .88]) points.push([C.x + Math.cos(t) * C.r, C.z + Math.sin(t) * C.r]); for (const p of r.pts) if (Math.hypot(p[0] - points.at(-1)[0], p[1] - points.at(-1)[1]) > .4) points.push(p); }
  points.push(...src.line.slice(1)); let total = 0; for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const line = roadLine(points, total - 30), D = (x, z) => line.locate(x, z).d, join = D(189.7, SOUTH), turnAt = join + TAIL - LIMIT_BEFORE_END, limit = more ? join + TAIL - 1 : turnAt;
  // The half-metre search over 1.5 km is too slow for every question, so look at every twelfth point first.
  const locate = (x, z) => { const P = line.pts; let best = 1e18, at = 0; for (let i = 0; i < P.length; i += 12) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } const lo = Math.max(0, at - 14), hi = Math.min(P.length - 1, at + 14); best = 1e18; for (let i = lo; i <= hi; i++) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } const f = line.frame(line.cum[at]); return { d: line.cum[at], u: (x - f.x) * f.nx + (z - f.z) * f.nz, far: Math.sqrt(best), x: P[at][0], z: P[at][1] }; };
  const sides = info.roads.filter(r => r.main < 0 && r.id !== 'orn-2').map(r => ({ ...r, half: Math.max(r.left, r.right) + 2 }));
  const at = { circle: D(C.x + C.r, C.z), bishop: D(71, 808), ksr: D(189, 866), mall0: D(195, 1000), mall1: D(190, 1112), excel: D(185, 1262), hampan: D(190, 1312), falnir: D(300, 1475), church0: D(352, 1476), church1: D(482, 1468) };
  const road = {
    ...line, locate, name: 'ksr', files, info, land, tail, sides, limit, turnAt, first: 34, lane: 2.3, join, at: line.at, marks: at, church: src.church, porch: src.porch, towers: src.towers, jos: src.jos, hall: src.hall,
    near(x, z) { return x > -130 && x < 640 && z > 540 && z < 1660 && !(x > 230 && z < 690); },
    onTail(x, z) { return z > 1150 && !land.covered(x, z); },
    outside(x, z) {
      if (!road.near(x, z)) return null; if (Math.hypot(x - C.x, z - C.z) < 20) return { d: 0 };
      const q = locate(x, z), wide = q.d < join ? 13.5 : 10.2, side = q.far - wide, end = q.d - limit; if (Math.max(side, end) <= 0) return { d: 0 };
      const f = line.frame(q.d); let best = side > end ? { d: side, nx: (q.x - x) / q.far, nz: (q.z - z) / q.far } : { d: end, nx: -f.tx, nz: -f.tz };
      const lane = (pts, half, open) => { const p = nearestOnLine(pts, x, z), l = p.d - half; if (!open(p)) return false; if (l <= 0) return true; if (l < best.d) best = { d: l, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; return false; };
      for (const r of sides) if (lane(r.pts, r.half, p => locate(p.x, p.z).far < 42)) return { d: 0 };
      if (z > 1200) { for (const a of tail.arms) if (lane(a.pts, a.half, () => Math.hypot(x - a.pts[0][0], z - a.pts[0][1]) < a.open)) return { d: 0 }; if (inside(tail.yard, x, z)) return { d: 0 }; const p = nearestOnLine(tail.yard, x, z, true); if (p.d < best.d) best = { d: p.d, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; }
      return best;
    },
    // On this road rather than on MG Road or KRR Road.
    holds(x, z) { return road.near(x, z) && seam(x, z) > 0 && road.outside(x, z).d <= 0; },
    ground(x, z) {
      if (land.covered(x, z)) return land.ground(x, z); if (z < SOUTH || !road.near(x, z)) return plateAt(x, z, more); const { d, u, far } = tail.locate(x, z), a = Math.abs(u); if (far > 12) return LEVEL;
      return LEVEL + (a < SECTION.median ? tail.medians.some(([p, q]) => d > p && d < q) ? .22 : 0 : a > SECTION.kerb && a < EDGE && tail.paths(d, Math.sign(u)) ? .16 : 0);
    },
    place(x, z) {
      if (!road.holds(x, z)) return null; const { d, far } = locate(x, z);
      if (z > 1240 && x > 232 && far > 13 && z < 1455) return x > 318 ? ['Jos Alukkas', 'ಜೋಸ್ ಆಲುಕ್ಕಾಸ್'] : ['Light House Hill Road', 'ಲೈಟ್ ಹೌಸ್ ಹಿಲ್ ರಸ್ತೆ'];
      if (inside(tail.yard, x, z) || d > at.church0) return d < at.church1 ? ['Milagres Church', 'ಮಿಲಾಗ್ರಿಸ್ ಚರ್ಚ್'] : ['Falnir', 'ಫಳ್ನೀರ್'];
      if (d > at.hampan) return ['Hampankatta', 'ಹಂಪನಕಟ್ಟೆ'];
      if (d > at.mall0 && d < at.mall1) return ['City Centre', 'ಸಿಟಿ ಸೆಂಟರ್'];
      return Math.abs(d - at.circle) < 34 ? ['Navabharath Circle', 'ನವಭಾರತ್ ವೃತ್ತ'] : ['K S Rao Road', 'ಕೆ.ಎಸ್. ರಾವ್ ರಸ್ತೆ'];
    },
    // A closed way for traffic at u metres from the middle: out on the left, round before the far end, back on the right and round again near PVS Circle.
    way(u, d0, d1) {
      const out = []; for (let d = d0; d <= d1; d++) out.push(line.at(d, -u)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d1 + Math.sin(t) * u, -Math.cos(t) * u)); }
      const c0 = at.circle - 26, c1 = at.circle + 20; let round = false; for (let d = d1; d >= d0; d--) { if (d > c1 || d < c0) { out.push(line.at(d, u)); continue; } if (round) continue; round = true; const R = C.r + (u > 4 ? 2.1 : -2); for (let t = 1.35; t < Math.PI * 2 - .75; t += .1) out.push([C.x + Math.cos(t) * R, C.z + Math.sin(t) * R]); } // round the west side of the island
      for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d0 - Math.sin(t) * u, Math.cos(t) * u)); } return out;
    },
  };
  ctx.roads.push(road); // BACK is for the houses this level sets far behind the baked street, on its own flat land.
  ctx.strips.push({ base: BASE, frame: tail.frame, y: LEVEL }, { base: BACK, frame: line.frame, y: 0 }); road.back = BACK; return road;
}

// Wall with arched openings cut through it: openings are [middle, width, height].
function arcade(ctx, s, f, material, a0, a1, y1, o, thick, openings) {
  const shape = new THREE.Shape([[a0, 0], [a1, 0], [a1, y1], [a0, y1]].map(p => new THREE.Vector2(...p)));
  for (const [m, w, h] of openings) { const hole = new THREE.Path(), r = w / 2; hole.moveTo(m - r, .02); hole.lineTo(m - r, h - r); hole.absarc(m, h - r, r, Math.PI, 0, true); hole.lineTo(m + r, .02); shape.holes.push(hole); }
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 }); g.rotateY(f.yaw); const [x, z] = f.at(0, o); g.translate(x, 0, z); ctx.add(g, material, s);
}
const archPicture = (wall, glass, trim) => drawn(128, 224, (c, w, h) => { c.fillStyle = wall; c.fillRect(0, 0, w, h); const arch = (m, color) => { c.fillStyle = color; c.beginPath(); c.moveTo(m, h - 6); c.lineTo(m, w / 2); c.arc(w / 2, w / 2, w / 2 - m, Math.PI, 0); c.lineTo(w - m, h - 6); c.fill(); }; arch(8, trim); arch(22, glass); c.strokeStyle = trim; c.lineWidth = 4; for (const x of [w * .36, w * .5, w * .64]) { c.beginPath(); c.moveTo(x, 30); c.lineTo(x, h - 6); c.stroke(); } for (const y of [w / 2, h * .5, h * .74]) { c.beginPath(); c.moveTo(22, y); c.lineTo(w - 22, y); c.stroke(); } });

// Milagres Church after photographs of its west front: twin bell towers, a gabled centre with statues in its arches, and a five-arched porch.
function buildChurch(ctx, road) {
  const s = BASE + road.tail.locate(420, 1500).d, r = rng(1680), wallColour = '#aeb3ab', W = drawn(512, 512, (c, w, h) => { c.fillStyle = wallColour; c.fillRect(0, 0, w, h); weather(c, w, h, r, 46, .1); }, { repeat: true });
  const wall = flat(wallColour, .9), trim = flat('#efeee6', .8), dark = flat('#1c1e1f', .6), tile = flat('#6a4636', .9), red = flat('#a3221d', .5), stone = flat('#d5d3c8', .85), floor = flat('#9a958a', .9), window = archPicture(wallColour, '#39434a', '#efeee6'), louvre = archPicture(wallColour, '#8e938c', '#efeee6');
  const f = new Face(ctx, s, [423.2, 1493], [419, 1521.8]), L = f.len, M = L / 2, T = 5.8;
  const figure = (a, y, o, k = 1) => { const [x, z] = f.at(a, o), body = new THREE.CylinderGeometry(.2 * k, .36 * k, 1.5 * k, 8), head = new THREE.SphereGeometry(.17 * k, 8, 6), base = new THREE.BoxGeometry(.9 * k, .5 * k, .9 * k); base.translate(x, y + .25 * k, z); body.translate(x, y + 1.25 * k, z); head.translate(x, y + 2.15 * k, z); for (const g of [base, body, head]) ctx.add(g, stone, s); };
  const column = (a, y0, y1, o, k = .3) => { const [x, z] = f.at(a, o), g = new THREE.CylinderGeometry(k * .88, k, y1 - y0, 12); g.translate(x, (y0 + y1) / 2, z); ctx.add(g, trim, s); f.box(trim, a - k * 1.35, a + k * 1.35, y1 - .3, y1, o - k * 1.35, o + k * 1.35).box(trim, a - k * 1.3, a + k * 1.3, y0, y0 + .28, o - k * 1.3, o + k * 1.3); };
  const rail = (a0, a1, y, o) => { f.box(trim, a0, a1, y + .78, y + .92, o - .12, o + .12).box(trim, a0, a1, y, y + .12, o - .12, o + .12); for (let a = a0 + .15; a < a1; a += .32) f.box(trim, a - .06, a + .06, y + .1, y + .8, o - .06, o + .06); };
  // Middle of the front, two storeys, then the gable with its two arches.
  f.pic(W, 0, L, 0, 12, .02, 8).box(trim, T, L - T, 11.6, 12, -.2, .4).box(trim, 0, L, 6.7, 7, 0, .3); rail(T, M - 4.6, 12, .1); rail(M + 4.6, L - T, 12, .1);
  f.box(wall, M - 4.3, M + 4.3, 11.9, 18.8, -1.2, .3).box(trim, M - 4.7, M + 4.7, 18.6, 19.1, -1.3, .75);
  { const g = new THREE.ExtrudeGeometry(new THREE.Shape([[M - 4.4, 19.1], [M + 4.4, 19.1], [M, 22.1]].map(p => new THREE.Vector2(...p))), { depth: 1.3, bevelEnabled: false }); g.rotateY(f.yaw); const [x, z] = f.at(0, -1); g.translate(x, 0, z); ctx.add(g, wall, s); }
  for (const k of [-1, 1]) { const n = Math.hypot(4.9, 3.3), g = new THREE.BoxGeometry(n, .34, 1.9); g.rotateZ(-k * Math.atan2(3.3, 4.9)); g.rotateY(f.yaw); const [x, z] = f.at(M + k * 2.4, -.3); g.translate(x, 20.8, z); ctx.add(g, trim, s); }
  f.box(red, M - .11, M + .11, 22.2, 24.7, -.4, -.2).box(red, M - .75, M + .75, 23.6, 23.84, -.4, -.2);
  const niche = archPicture(wallColour, '#c9cbc4', '#f4f3ec'); f.pic(niche, M - 1.75, M + 1.75, 13, 17.9, .34); figure(M, 13.1, .75, 1.35); for (const k of [-1.05, 1.05]) figure(M + k, 13.1, .7, .7); f.pic(niche, M - 1.4, M + 1.4, 19, 20.9, .33); for (const k of [-.55, .55]) figure(M + k, 19.1, .55, .7);
  for (const a of [M - 3.8, M - 2.5, M + 2.5, M + 3.8]) column(a, 12, 18.6, .45, .24); for (const a of [M - 4, M - 2.6, M + 2.6, M + 4]) column(a, 7, 11.6, .35, .26);
  for (const a of [T + 1.7, L - T - 1.7]) f.pic(window, a - .75, a + .75, 7.9, 10.6, .06); f.pic(window, M - 1.5, M + 1.5, 7.7, 11.1, .06);
  for (const k of [-1, 1]) { figure(M + k * 5.1, 12, .2, 1.15); figure(k < 0 ? T - .4 : L - T + .4, 12.6, .55, 1.05); figure(k < 0 ? .3 : L - .3, 12.6, .55, 1.05); }
  // Towers: a square shaft in four stages with white bands, a belfry arch on every side and a parapet.
  for (const a0 of [0, L - T]) {
    const corners = [[a0, .5], [a0 + T, .5], [a0 + T, .5 - T], [a0, .5 - T]].map(([a, o]) => f.at(a, o));
    corners.forEach((p, i) => {
      const t = new Face(ctx, s, p, corners[(i + 1) % 4]); t.pic(W, 0, T, 0, 26, 0, 8);
      for (const [y, h, o] of [[0, .7, .16], [6.7, .4, .3], [11.8, .55, .4], [16.6, .45, .35], [24.2, .5, .45], [25.4, .6, .3]]) t.box(trim, -o * .8, T + o * .8, y, y + h, -.1, o);
      for (const a of [.32, T - .32]) t.box(trim, a - .22, a + .22, .7, 24.2, 0, .14);
      if (i !== 2 || a0 > 0) t.pic(window, T / 2 - .95, T / 2 + .95, 1.6, 4.9, .05).pic(window, T / 2 - .95, T / 2 + .95, 7.7, 10.9, .05);
      t.pic(louvre, T / 2 - 1.05, T / 2 + 1.05, 18, 22.7, .05); const ring = new THREE.TorusGeometry(.72, .09, 6, 20), [x, z] = t.at(T / 2, .06); ring.rotateY(t.yaw); ring.translate(x, 14.4, z); ctx.add(ring, trim, s);
    }); roof(ctx, s, corners, 25.9, tile); ctx.colliders.push({ pts: corners });
  }
  // Porch: five arches between paired columns, a statue-lined balustrade above, open at both ends.
  const p0 = 4.6, p1 = L - 4.6, depth = 7.6, H = 6.5, five = [-2, -1, 0, 1, 2].map(k => [M + k * (p1 - p0) / 5, k ? 2.3 : 2.9, k ? 4.6 : 5.4]);
  arcade(ctx, s, f, wall, p0, p1, H, depth - .5, .5, five); f.box(trim, p0 - .3, p1 + .3, H, H + .5, 0, depth + .35).box(floor, p0 - .4, p1 + .4, 0, .16, 0, depth + .8); rail(p0, p1, H + .5, depth); f.pic(dark, p0, p1, .16, H - .1, .05);
  for (let k = 0; k <= 5; k++) for (const o of k % 5 ? [0] : [-.28, .28]) { const a = p0 + k * (p1 - p0) / 5 + o; column(a, .16, H, depth + .22, .27); const [x, z] = f.at(a, depth); ctx.colliders.push({ x, z, r: .5 }); }
  for (const a of [p0, p1]) { const [q, w] = a === p0 ? [f.at(a, 0), f.at(a, depth)] : [f.at(a, depth), f.at(a, 0)], e = new Face(ctx, s, q, w); arcade(ctx, s, e, wall, 0, depth, H, -.4, .4, [[depth * .28, 2.1, 4.5], [depth * .72, 2.1, 4.5]]); }
  const kn = signMaterial({ kn: 'ಮಿಲಾಗ್ರಿಸ್ ಚರ್ಚ್', en: 'MILAGRES CHURCH · 1680', bg: '#efeee6', fg: '#6a2420', accent: '#6a2420', w: 7, h: 1.1 }); f.pic(kn, M - 3.5, M + 3.5, 5.6, 6.45, depth + .04);
  // Nave and east end on the mapped outline, with arched windows and brown tiled roofs.
  const body = outward(road.church); body.forEach((p, i) => { const e = new Face(ctx, s, p, body[(i + 1) % body.length]); if (e.len < .4) return; e.pic(W, 0, e.len, 0, 11.4, 0, 8).box(trim, 0, e.len, 11, 11.5, -.1, .35).box(trim, 0, e.len, 0, .6, 0, .12); const n = Math.floor(e.len / 4.4); for (let k = 0; k < n; k++) { const a = (k + .5) * e.len / n; e.pic(window, a - .8, a + .8, 1.6, 4.7, .05).pic(window, a - .8, a + .8, 6.7, 9.6, .05).box(trim, (k + 1) * e.len / n - .2, (k + 1) * e.len / n + .2, 0, 11, 0, .2); } }); ctx.colliders.push({ pts: body });
  const gable = (p, q, w, y0, y1) => { const e = new Face(ctx, s, p, q); for (const k of [-1, 1]) e.sheet(tile, -.3, e.len + .3, y0, k * (w / 2 + .5), y1, 0); for (const [a, k] of [[0, 1], [e.len, -1]]) { const v = [[k * w / 2, y0], [0, y1], [-k * w / 2, y0]].flatMap(([o, y]) => { const [x, z] = e.at(a, o); return [x, y, z]; }), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...v, ...v.slice(6), ...v.slice(3, 6), ...v.slice(0, 3)], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2)); g.computeVertexNormals(); ctx.add(g, trim, s); } };
  gable([424, 1508.4], [456, 1511.6], 24, 11.3, 17); gable([463.2, 1488.6], [457.8, 1537], 15.6, 11.3, 16);
}

// Jos Alukkas on Light House Hill Road: only its place and outline are mapped, so the front is a plain modern jewellery showroom.
function buildJos(ctx, road) {
  const s = BASE + 170, pts = outward(road.jos), H = 19, glass = new THREE.MeshStandardMaterial({ color: '#50636b', roughness: .1, metalness: .35 }), white = flat('#e9e6de', .6), gold = flat('#b98d3c', .35, .6), maroon = flat('#5c1220', .5), dark = flat('#17191b', .3);
  const lit = drawn(1024, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f4dfad'); g.addColorStop(1, '#8a6a35'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { c.fillStyle = '#3a2417'; c.fillRect(20 + i * 84, h * .52, 64, h * .4); c.fillStyle = '#fff4cf'; c.fillRect(26 + i * 84, h * .56, 52, h * .1); c.beginPath(); c.arc(52 + i * 84, h * .16, 7, 0, 7); c.fill(); } });
  const name = signMaterial({ kn: 'ಜೋಸ್ ಆಲುಕ್ಕಾಸ್', en: 'JOS ALUKKAS', bg: '#5c1220', fg: '#f6e3b4', accent: '#f6e3b4', w: 12, h: 2.6 });
  pts.forEach((p, i) => {
    const f = new Face(ctx, s, p, pts[(i + 1) % pts.length]), L = f.len, front = road.tail.hill.some(q => { const [x, z] = f.at(L / 2, 9); return Math.hypot(q[0] - x, q[1] - z) < 12; });
    f.box(white, 0, L, 0, H, -.3, 0).box(white, -.1, L + .1, H, H + .9, -.3, .25); if (!front) { for (let k = 1; k < 5; k++) f.pic(dark, 1.5, L - 1.5, k * 3.7 + .9, k * 3.7 + 2.5, .04); return; }
    f.pic(glowing(lit, 1.1), .8, L - .8, .3, 3.9, .05).box(maroon, .3, L - .3, 4, 4.9, 0, 1.5).pic(glass, 1, L - 1, 5.2, H - 1, .06);
    for (let a = 1; a <= L - .9; a += (L - 2) / 9) f.box(gold, a - .06, a + .06, 5.2, H - 1, .02, .3); for (let y = 5.2; y < H; y += 3.35) f.box(gold, 1, L - 1, y - .06, y + .06, .02, .24);
    f.box(maroon, L / 2 - 6.2, L / 2 + 6.2, 12.2, 15.1, .2, .75).pic(name, L / 2 - 6, L / 2 + 6, 12.35, 14.95, .78).pic(signMaterial({ en: 'JOS ALUKKAS', bg: '#5c1220', fg: '#f6e3b4', w: 6, h: .8 }), L / 2 - 3, L / 2 + 3, 4.05, 4.85, 1.53);
  }); roof(ctx, s, pts, H, white); ctx.colliders.push({ pts });
}

export function build(ctx) {
  const road = ctx.ksr; if (!road) return; const { tail } = road; buildChurch(ctx, road); buildJos(ctx, road);
  const steel = flat('#8d9395', .5, .45), head = flat('#c9ccc6', .4), pale = flat('#a9a498');
  // Zudio's own store list puts it in Mischief Mall. The baked model has the mall but not the sign.
  const front = id => {
    const own = road.info.buildings.find(b => b.id === id); if (!own) return null; const pts = outward(own.pts); let best = null; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), far = road.locate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).far; if (l > 6 && (!best || far < best.far)) best = { far, p, q, l }; });
    return new Face(ctx, BASE - 74, best.p, best.q);
  };
  const mall = front('excelmall'); if (mall) {
    const f = mall, name = drawn(1024, 256, (c, w, h) => { c.fillStyle = '#f2f1ee'; c.fillRect(0, 0, w, h); lines(c, w, [['ZUDIO', h * .54, 200, '#1b1b1c', 800]]); }), m = f.len / 2;
    f.box(steel, m - 4.1, m + 4.1, 5.2, 7.3, 1.5, 1.75).pic(glowing(name, .7), m - 4, m + 4, 5.25, 7.25, 1.78);
  }
  // The Joyalukkas showroom has an empty maroon band over its shutters.
  const joy = front('joyshowroom'); if (joy) { const m = joy.len / 2; joy.pic(glowing(drawn(1024, 160, (c, w, h) => { c.fillStyle = '#5a1626'; c.fillRect(0, 0, w, h); lines(c, w, [['JOYALUKKAS', h * .54, 112, '#f3dfae', 700]]); }), 1.1), m - 4.2, m + 4.2, 3.7, 5, .45); }
  // Lamps along the median, and power poles with sagging wires at the back of the north footpath.
  for (const [a, b] of tail.medians) for (let d = a + 8; d < b - 4; d += 29) {
    const s = BASE + d, f = tail.frame(d), pole = new THREE.CylinderGeometry(.06, .11, 8.6, 8), arm = new THREE.BoxGeometry(4.6, .08, .08); pole.translate(f.x, 4.45, f.z); arm.rotateY(f.yaw); arm.translate(f.x, 8.7, f.z); ctx.add(pole, steel, s); ctx.add(arm, steel, s);
    for (const u of [-2.3, 2.3]) { const g = new THREE.BoxGeometry(.8, .09, .28), [x, z] = tail.at(d, u); g.rotateY(f.yaw); g.translate(x, 8.72, z); ctx.add(g, head, s); } ctx.colliders.push({ x: f.x, z: f.z, r: .16 }); lampPost(ctx, tail, d, LEVEL);
  }
  const wire = flat('#1d1e1f'); let last = null; for (let d = 12; d < TAIL; d += 30) { if (!tail.paths(d, -1)) { last = null; continue; } const [x, z] = tail.at(d, -10), f = tail.frame(d), g = new THREE.CylinderGeometry(.11, .16, 8.4, 7), bar = new THREE.BoxGeometry(1.8, .09, .09); g.translate(x, 4.2, z); bar.rotateY(f.yaw); bar.translate(x, 7.9, z); ctx.add(g, pale, BASE + d); ctx.add(bar, steel, BASE + d); ctx.colliders.push({ x, z, r: .2 });
    if (last) for (const o of [-.8, 0, .8]) { const [ax, az, h] = last, p = k => new THREE.Vector3(ax + h.nx * o + (x + f.nx * o - ax - h.nx * o) * k, 7.96 - 2.4 * k * (1 - k), az + h.nz * o + (z + f.nz * o - az - h.nz * o) * k); ctx.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, .25, .5, .75, 1].map(p)), 8, .014, 3).toNonIndexed(), wire, BASE + d - 15, { cast: false }); } last = [x, z, f]; }
  // Green direction signs. dir 1 faces drivers going up the line, -1 those coming down.
  const sign = (f, u, s, text, dir = 1) => { const x = f.x + f.nx * u, z = f.z + f.nz * u, tx = f.tx * dir, tz = f.tz * dir, yaw = Math.atan2(-tx, -tz), put = (w, h, l, px, y, pz) => { const g = new THREE.BoxGeometry(w, h, l); g.rotateY(yaw); g.translate(px, y, pz); ctx.add(g, steel, s); };
    for (const o of [-.9, .9]) { put(.09, 3.8, .09, x + f.nx * o, 1.9, z + f.nz * o); ctx.colliders.push({ x: x + f.nx * o, z: z + f.nz * o, r: .1 }); } put(3.1, 1.3, .06, x, 3.2, z);
    const g = new THREE.PlaneGeometry(3.02, 1.22); g.rotateY(yaw); g.translate(x - tx * .07, 3.2, z - tz * .07); ctx.add(g, signMaterial({ ...text, bg: '#14633d', fg: '#ffffff', accent: '#ffffff', w: 3.02, h: 1.22 }), s, { cast: false }); };
  sign(ctx.spine.frame(58), 9.6, 58, { kn: 'ಹಂಪನಕಟ್ಟೆ  ↗', en: 'City Centre · Milagres Church' }, -1);
  sign(tail.frame(40), -9.6, BASE + 40, { kn: '←  ಮಿಲಾಗ್ರಿಸ್ ಚರ್ಚ್', en: 'Light House Hill · Falnir' });
}
