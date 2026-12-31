// NH 66 from Kuntikan to Honnakatte junction: two carriageways that lie side by side, and far apart at the flyovers and the bridges of Kulur.
// d is metres along the middle between them, going north. u < 0 is the carriageway towards the north and u > 0 the one towards the south: LANE is the middle of each, wherever it lies.
import { NORTH, PLAN, SOUTH } from './nh66.mjs';
import { roadLine } from './branch.mjs';
import { eye, seenFrom } from './krr.mjs';

const START = -1796, HIGH = 1e9, LANE = 2.4, STEP = 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// Each road begins and ends where the divider is open, so its traffic can turn there. home: the baked set it belongs to; needs: every set it runs through; to: z of its north end.
const ROADS = [
  { name: 'kuntikanfly', home: 'kuntikanfly', needs: ['kuntikanfly', 'kuntikannorth', 'lohithnagar', 'nhkottara', 'nhchowki', 'kottara', 'kulur'], to: -4448, first: 10, loops: [16, 10], count: 3, title: 'Kuntikan and Kottara Chowki', places: [[START, 'NH 66, Kuntikan', 'ರಾ.ಹೆ. 66, ಕುಂಟಿಕಾನ'], [-1890, 'Kuntikan flyover', 'ಕುಂಟಿಕಾನ ಮೇಲ್ಸೇತುವೆ'], [-2195, 'NH 66', 'ರಾ.ಹೆ. 66'], [-3010, 'Kottara flyover', 'ಕೊಟ್ಟಾರ ಮೇಲ್ಸೇತುವೆ'], [-3578, 'NH 66, 4th Mile', 'ರಾ.ಹೆ. 66, 4ನೇ ಮೈಲು'], [-4025, 'NH 66, Kulur', 'ರಾ.ಹೆ. 66, ಕೂಳೂರು']] },
  { name: 'kulur', home: 'kulur', needs: ['kulur', 'gurupura', 'panambur'], to: -6140, loops: [8, 10], count: 2, title: 'Kulur', places: [[-4448, 'Kulur', 'ಕೂಳೂರು'], [-4900, 'Kulur bridge', 'ಕೂಳೂರು ಸೇತುವೆ'], [-5180, 'NH 66', 'ರಾ.ಹೆ. 66'], [-5656, 'New Mangalore Port', 'ನವ ಮಂಗಳೂರು ಬಂದರು']] },
  { name: 'panambur', home: 'panambur', needs: ['panambur', 'newport'], to: -6915, loops: [8, 10], count: 1, title: 'Panambur', places: [[-6140, 'Panambur', 'ಪಣಂಬೂರು']] },
  { name: 'baikampady', home: 'baikampady', needs: ['newport', 'baikampady'], to: -7790, loops: [8, 10], count: 1, title: 'Baikampady', places: [[-6915, 'Baikampady, Road No. 3', 'ಬೈಕಂಪಾಡಿ'], [-7688, 'Thokur railway bridge', 'ತೋಕೂರು ರೈಲ್ವೆ ಸೇತುವೆ']] },
  { name: 'honnakatte', home: 'honnakatte', needs: ['baikampady', 'gokulanagar', 'honnakatte'], to: -9617, loops: [8, 16], count: 2, title: 'Honnakatte', places: [[-7790, 'Thokur railway bridge', 'ತೋಕೂರು ರೈಲ್ವೆ ಸೇತುವೆ'], [-8161, 'Baikampady', 'ಬೈಕಂಪಾಡಿ'], [-8651, 'Gokula Nagara', 'ಗೋಕುಲ ನಗರ'], [-9131, 'Kulai', 'ಕುಳಾಯಿ'], [-9540, 'Honnakatte', 'ಹೊನ್ನಕಟ್ಟೆ']] },
];

const boxOf = (pts, r) => pts.reduce((b, p) => [Math.min(b[0], p[0] - r), Math.max(b[1], p[0] + r), Math.min(b[2], p[1] - r), Math.max(b[3], p[1] + r)], [1e9, -1e9, 1e9, -1e9]);
const strip = r => ({ id: r.id, pts: r.pts, left: r.l, right: r.r, half: Math.max(r.l, r.r) + 2.6, box: boxOf(r.pts, 60) });
// The nearest place on a line of [x, z, …] points, looked for from index i on: both lines run the same way.
function follow(P, x, z, i, reach) { let best = Infinity, at = i; for (let k = i; k < Math.min(P.length, i + reach); k++) { const q = (P[k][0] - x) ** 2 + (P[k][1] - z) ** 2; if (q < best) { best = q; at = k; } } return at; }

let plan = null;
// The middle of the whole stretch, once: [x, z] every 3 m.
function middle() {
  if (plan) return plan; const back = [...SOUTH].reverse(), out = []; let j = 0; for (const [i, p] of NORTH.entries()) { j = follow(back, p[0], p[1], j, i ? 40 : 60); out.push([(p[0] + back[j][0]) / 2, (p[1] + back[j][1]) / 2]); }
  return plan = { back, line: out.filter((p, i) => !i || dist(p, out[i - 1]) > .6) };
}
function createRoad(cfg, from, ctx) {
  const { back, line: all } = middle(), raw = all.filter(p => p[1] <= from + 4 && p[1] >= cfg.to - 4); let total = 0; raw.forEach((p, i) => { total += i ? dist(p, raw[i - 1]) : 0; });
  const line = roadLine(raw, total), P = line.pts, box = boxOf(P, 90), strips = PLAN.filter(r => { const z = r.pts[r.pts.length >> 1][1]; return z <= from && z > cfg.to; }).map(strip);
  // The southern end of Kuloor Ferry Road and the place where the way under the flyover meets it stand open.
  if (from > -3134 && cfg.to < -3134) strips.push(...[[[[-437, -3186], [-438, -3214]], 5], [[[-435.6, -3128], [-436, -3140]], 9.6], [[[-436, -3140], [-437, -3154]], 8]].map(([pts, half], i) => ({ id: 'join', pts, left: half - 2.6, right: half - 2.6, half, box: boxOf(pts, 60), i })));
  const find = (x, z) => { let best = 1e18, at = 0; for (let i = 0; i < P.length; i += 16) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } const lo = Math.max(0, at - 18), hi = Math.min(P.length - 1, at + 18); best = 1e18; for (let i = lo; i <= hi; i++) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } return at; };
  // How far each carriageway lies from the middle, and half its width, every STEP metres.
  const N = Math.ceil(line.length / STEP) + 1, side = list => { const w = new Float32Array(N), h = new Float32Array(N); for (let i = 0; i < N; i++) { const f = line.frame(Math.min(line.length, i * STEP)); let best = Infinity, q = null; for (let k = 1; k < list.length; k++) { const a = list[k - 1], b = list[k], ax = (a[0] - f.x) * f.tx + (a[1] - f.z) * f.tz, bx = (b[0] - f.x) * f.tx + (b[1] - f.z) * f.tz; if (ax > 0 === bx > 0) continue; const t = ax / (ax - bx), u = (a[0] + (b[0] - a[0]) * t - f.x) * f.nx + (a[1] + (b[1] - a[1]) * t - f.z) * f.nz; if (Math.abs(u) < best) { best = Math.abs(u); q = [u, a[2]]; } } w[i] = q && best < 70 ? q[0] : i ? w[i - 1] : 2; h[i] = q ? q[1] : i ? h[i - 1] : 2; }
    for (let k = 0; k < 3; k++) for (let i = 1; i < N - 1; i++) w[i] = (w[i - 1] + w[i] * 2 + w[i + 1]) / 4; return (d, a = w) => { const k = clamp(d / STEP, 0, N - 1.001), i = Math.floor(k); return [w[i] + (w[i + 1] - w[i]) * (k - i), h[i]]; }; };
  const lanes = { '-1': side(NORTH), 1: side(back) }, length = line.length, places = cfg.places.map(([z, ...names]) => { let d = 0; for (let i = 0; i < P.length; i++) if (P[i][1] > z) d = line.cum[i]; return [z >= from ? 0 : d, ...names]; });
  const limits = (x, z) => { let best = null; for (const r of strips) { if (x < r.box[0] || x > r.box[1] || z < r.box[2] || z > r.box[3]) continue; for (let i = 1; i < r.pts.length; i++) { const [ax, az] = r.pts[i - 1], dx = r.pts[i][0] - ax, dz = r.pts[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t - x, pz = az + dz * t - z, d = Math.hypot(px, pz), over = d - r.half; if (over <= 0) return { d: 0 }; if (!best || over < best.d) best = { d: over, nx: px / d, nz: pz / d }; } } return best; };
  const own = f => seenFrom(HIGH, f); // it always runs on the upper storey
  const road = {
    ...line, name: cfg.name, oss: cfg.home, title: cfg.title, first: cfg.first || 6, limit: length - 4, lane: LANE, fast: 16, loops: cfg.loops, count: cfg.count, onward: true, medians: [[0, length]], strips, circles: [], arms: [], shelters: [], yards: [],
    // u is measured from the middle of the carriageway on that side.
    at(d, u) { const f = line.frame(d), s = Math.sign(u), k = s ? lanes[s](d)[0] + u - s * LANE : 0; return [f.x + f.nx * k, f.z + f.nz * k]; },
    near: (x, z) => x > box[0] && x < box[1] && z > box[2] && z < box[3],
    locate(x, z) { const i = find(x, z), d = line.cum[i], f = line.frame(d), k = (x - f.x) * f.nx + (z - f.z) * f.nz, along = Math.abs((x - f.x) * f.tx + (z - f.z) * f.tz), s = Math.abs(k - lanes[-1](d)[0]) < Math.abs(k - lanes[1](d)[0]) ? -1 : 1, off = k - lanes[s](d)[0]; return { d, u: s * Math.max(.1, LANE + off * s), far: Math.hypot(off, along), x: P[i][0], z: P[i][1] }; },
    outside: limits,
    holds(x, z) { if (!road.near(x, z)) return false; const q = road.locate(x, z); return q.d > .5 && q.far < 11 && !!ctx.land?.covered(x, z) && (eye.y === null || !ctx.land.layered(x, z) || Math.abs(own(() => ctx.land.ground(x, z)) - eye.y) < 3); },
    ground: (x, z) => own(() => ctx.land.ground(x, z)), solid: (x, z, r, hit) => own(() => ctx.land.solid(x, z, r, hit)), own, paths: () => false,
    // beside: the service roads, which name themselves.
    place(x, z) { for (const b of road.beside || []) { const name = b.place(x, z); if (name) return name; } if (!road.near(x, z)) return null; const i = find(x, z), d = line.cum[i]; if (d < .5 || d > length - .5 || Math.hypot(P[i][0] - x, P[i][1] - z) > 60 || ctx.land?.layered(x, z) && !road.holds(x, z)) return null; return places.findLast(p => d >= p[0]).slice(1); },
    // Out on the northbound carriageway, over at the opening, back on the other one. u 3 is the lane beside the divider, 6 the outer one.
    way(u, d0, d1) {
      const out = [], lane = (d, s) => { const [w, h] = lanes[s](d), f = line.frame(d), k = w + s * (u - 4.5) / 1.5 * Math.min(1.9, Math.max(0, h - 1.9)); return [f.x + f.nx * k, f.z + f.nz * k, k]; };
      const turn = (d, s) => { const [a, , p] = [lane(d, s)[0], 0, lane(d, s)[2]], q = lane(d, -s)[2], f = line.frame(d), R = Math.min(9, Math.abs(p - q) / 2); void a; for (let k = 1; k < 10; k++) { const t = k / 10 * Math.PI, m = (p + q) / 2 + (p - q) / 2 * Math.cos(t), o = -s * Math.sin(t) * R; out.push([f.x + f.nx * m + f.tx * o, f.z + f.nz * m + f.tz * o]); } };
      for (let d = d0; d <= d1; d++) out.push(lane(d, -1).slice(0, 2)); turn(d1, -1); for (let d = d1; d >= d0; d--) out.push(lane(d, 1).slice(0, 2)); turn(d0, 1); return out;
    },
  };
  return road;
}
// The roads whose home is this set, if every set they need is there.
export function highway(ctx, set, names) { let from = START; const out = []; for (const cfg of ROADS) { if (cfg.home === set && cfg.needs.every(n => names.includes(n))) out.push(createRoad(cfg, from, ctx)); from = cfg.to; } return out; }
