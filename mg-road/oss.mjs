// Further parts of the city that come whole from Mangalore-OSS mangaluru-3d (MIT, see dist/vendor/MANGALORE-OSS-LICENSE.txt), baked by tools/bake-krr with their own heights and buildings.
// jyoti: Balmatta Road from Bunts Hostel over Jyoti Circle to Kankanady, Light House Hill Road from Hampankatta up to Jyoti Circle, and Balmatta Cross Road.
// kottara to honnakatte: NH 66 from Kottara Chowki to Honnakatte junction in pieces of about 1 km; their roads come from highway.mjs.
// Every road here has the form that player.mjs and traffic.mjs expect: d is metres from its start, u metres to the right, so u < 0 is the left lane going out.
import { bakedLand } from './krr.mjs';
import { roadLine } from './branch.mjs';
import { json } from './fetch.mjs';
import { highway } from './highway.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// tar: from, to and half width of a stretch that the imported place leaves as bare earth, so road.mjs lays the carriageway. base: where its pieces are filed.
const SETS = {
  jyoti: {
    belongs: (x, z) => z > 648.4,
    routes: [
      { name: 'balmatta', main: true, from: 30, first: 60, stop: 16, loops: [175, 30], places: [[0, 'Balmatta Road', 'ಬಲ್ಮಠ ರಸ್ತೆ'], [445, 'Jyoti Circle', 'ಜ್ಯೋತಿ ವೃತ್ತ'], [540, 'Balmatta Road', 'ಬಲ್ಮಠ ರಸ್ತೆ'], [880, 'Kankanady', 'ಕಂಕನಾಡಿ']] },
      { name: 'hill', roads: ['line-0', 'jyoti-hill1', 'jyoti-hill2', 'jyoti-hill3'], from: 20, first: 30, stop: 54, loops: [24, 6], lane: 1.9, base: 36400, tar: [106, 160, 4.2], places: [[0, 'Light House Hill Road', 'ಲೈಟ್ ಹೌಸ್ ಹಿಲ್ ರಸ್ತೆ'], [190, 'Light House Hill', 'ಲೈಟ್ ಹೌಸ್ ಹಿಲ್'], [330, 'Light House Hill Road', 'ಲೈಟ್ ಹೌಸ್ ಹಿಲ್ ರಸ್ತೆ']] },
      { name: 'balmattacross', roads: ['jyoti-sw', 'balmattacross-1', 'balmattacross-2', 'balmattacross-3', 'balmattacross-4', 'balmattacross-5'], from: 14, first: 20, stop: 14, loops: [30, 24], lane: 1.9, places: [[0, 'Balmatta Cross Road', 'ಬಲ್ಮಠ ಅಡ್ಡರಸ್ತೆ']] },
    ],
  },
  // beyond: the way from the edge of the imported land to the middle of Bejai's main road.
  lcpai: {
    belongs: () => true,
    routes: [{ name: 'lcpai', main: true, from: 2, first: 14, stop: 26, loops: [24, 40], beyond: [[791.4, -450], [792.2, -458], [792.9, -466]], base: 37000, tar: [-22, -7.5, 7.6], places: [[0, 'L C Pai Road', 'ಎಲ್.ಸಿ. ಪೈ ರಸ್ತೆ']] }],
  },
};

// The sets in the order in which they are asked for the ground. later: far from the start and beside no town street, so its heights and shapes may come after the others.
// at: the middle of a set and how far it reaches. nh: its roads are parts of NH 66.
const NH = { kottara: [-560, -3590, 520], kulur: [-1040, -4490, 560], gurupura: [-1590, -5310, 520], panambur: [-2270, -6110, 580], newport: [-2880, -6950, 520], baikampady: [-3280, -7810, 500], gokulanagar: [-3560, -8610, 420], honnakatte: [-3730, -9410, 480] };
for (const [name, at] of Object.entries(NH)) SETS[name] = { belongs: () => true, routes: [], later: true, at, nh: true };
export const SET_NAMES = ['jyoti', 'lcpai', 'kottara', 'kulur', ...(new URLSearchParams(location.search).get('sets')?.split(',') || [])]; // ?sets= adds sets that are not finished
// All plans are asked for at once.
const plans = Object.fromEntries(SET_NAMES.map(n => { const p = json(new URL(`./${n}/index.json`, import.meta.url)); p.catch(() => {}); return [n, p]; }));

const total = pts => pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
function nearest(pts, x, z) {
  let best = { d: Infinity }; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < best.d) best = { d, x: px, z: pz }; }
  return best;
}
const boxOf = (pts, r) => [Math.min(...pts.map(p => p[0])) - r, Math.max(...pts.map(p => p[0])) + r, Math.min(...pts.map(p => p[1])) - r, Math.max(...pts.map(p => p[1])) + r];

// Reads the plan of one set and the heights of its land. The heavy shapes follow in krr.mjs, which draws all baked sets.
export async function loadOss(ctx, name) {
  const set = SETS[name], files = new URL(`./${name}/`, import.meta.url), info = await plans[name], land = bakedLand(info, set.belongs), byId = new Map(info.roads.map(r => [r.id, r]));
  if (set.nh) { const roads = highway(ctx, name, SET_NAMES); return { name, info, files, land, roads, strips: roads.flatMap(r => r.strips), later: true, at: set.at }; }
  const strips = info.roads.map(r => ({ id: r.id, pts: r.pts, left: r.left, right: r.right, half: Math.max(r.left, r.right) + 2.6, box: boxOf(r.pts, 60) }));
  // Hampankatta's own piece of Light House Hill Road ends where this set begins; one line joins the two.
  if (name === 'jyoti' && ctx.ksr) { const pts = ctx.ksr.tail.hill.slice(5); strips.push({ id: 'join', pts, left: 5, right: 5, half: 6.6, box: boxOf(pts, 60) }); }
  for (const cfg of set.routes) if (cfg.beyond) strips.push({ id: 'beyond', pts: cfg.beyond, left: 7.6, right: 7.6, half: 10.2, box: boxOf(cfg.beyond, 60) });
  const limits = (list, x, z) => { let best = null; for (const r of list) { if (x < r.box[0] || x > r.box[1] || z < r.box[2] || z > r.box[3]) continue; const q = nearest(r.pts, x, z), over = q.d - r.half; if (over <= 0) return { d: 0 }; if (!best || over < best.d) best = { d: over, nx: (q.x - x) / q.d, nz: (q.z - z) / q.d }; } return best; };
  const roads = set.routes.map(cfg => {
    const parts = cfg.main ? info.roads.filter(r => r.main >= 0).sort((a, b) => a.main - b.main) : cfg.roads.map(id => byId.get(id)).filter(Boolean), raw = [];
    for (const r of parts) for (const p of r.pts) if (!raw.length || Math.hypot(p[0] - raw.at(-1)[0], p[1] - raw.at(-1)[1]) > 1) raw.push(p); raw.push(...cfg.beyond || []);
    const line = roadLine(raw, total(raw) - (cfg.beyond ? 2 : 6)), length = line.length, box = boxOf(line.pts, 60);
    const road = {
      ...line, name: cfg.name, oss: name, first: cfg.first, limit: length - cfg.stop, lane: cfg.lane || 2.3, base: cfg.base, tar: cfg.tar?.[0] < 0 ? [length + cfg.tar[0], length + cfg.tar[1], cfg.tar[2]] : cfg.tar, loops: cfg.loops, count: 2, onward: false, circles: [], arms: [], shelters: [], yards: [],
      near: (x, z) => x > box[0] && x < box[1] && z > box[2] && z < box[3],
      locate(x, z) { const q = line.locate(x, z); return { ...q, far: q.far ?? Math.abs(q.u) }; },
      outside(x, z) { return cfg.main ? limits(strips, x, z) : null; },
      holds(x, z) { if (!road.near(x, z)) return false; const q = road.locate(x, z); return q.d > cfg.from && q.far < 11 && land.covered(x, z); },
      ground: (x, z) => ctx.land.ground(x, z), paths: () => false,
      place(x, z) { if (!road.holds(x, z)) return null; const { d } = road.locate(x, z); return cfg.places.findLast(p => d >= p[0]).slice(1); },
      // Out on the left, round at the far end, back on the right.
      way(u, d0, d1) {
        const out = [], R = Math.min(u, cfg.lane ? 1.9 : 9); for (let d = d0; d <= d1; d++) out.push(line.at(d, -R)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d1 + Math.sin(t) * R, -Math.cos(t) * R)); }
        for (let d = d1; d >= d0; d--) out.push(line.at(d, R)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d0 - Math.sin(t) * R, Math.cos(t) * R)); } return out;
      },
    };
    return road;
  });
  return { name, info, files, land, roads, strips, later: !!set.later, at: set.at };
}
