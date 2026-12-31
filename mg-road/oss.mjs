// Further parts of the city that come whole from Mangalore-OSS mangaluru-3d (MIT, see dist/vendor/MANGALORE-OSS-LICENSE.txt), baked by tools/bake-krr with their own heights and buildings.
// jyoti: Balmatta Road from Bunts Hostel over Jyoti Circle to Kankanady, Light House Hill Road from Hampankatta up to Jyoti Circle, and Balmatta Cross Road.
// kuntikanfly to honnakatte: NH 66 from Kuntikan to Honnakatte junction in pieces of about 1 km; their roads come from highway.mjs, the service roads beside it from NH_SIDE below.
// Every road here has the form that player.mjs and traffic.mjs expect: d is metres from its start, u metres to the right, so u < 0 is the left lane going out.
import { bakedLand, eye, seenFrom } from './krr.mjs';
import { roadLine } from './branch.mjs';
import { json } from './fetch.mjs';
import { highway } from './highway.mjs';
import { PLAN } from './nh66.mjs';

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
  // Kodialguttu Road and Jail Road: the land and houses beside two streets of town.mjs, which keeps their lines and traffic.
  kodialguttu: { belongs: () => true, routes: [] },
  jailroad: { belongs: () => true, routes: [] },
  // ahead: the way from the road before it to the edge of this land; aheadHalf: its half width.
  kapikad: {
    belongs: () => true, later: true, at: [140, -950, 380],
    routes: [{ name: 'kavoor', main: true, from: 2, first: 24, stop: 10, lane: 3, loops: [34, 16], ahead: [[116.5, -547.5], [118, -557], [131, -593], [138, -617], [142, -649], [144.6, -676]], aheadHalf: 7, places: [[0, 'Bejai Kavoor Road', 'ಬಿಜೈ ಕಾವೂರು ರಸ್ತೆ'], [560, 'Kapikad', 'ಕಾಪಿಕಾಡ್']] }],
  },
  anegundi: {
    belongs: () => true, later: true, at: [500, -1060, 330],
    routes: [{ name: 'anegundi', main: true, from: 4, first: 24, stop: 22, loops: [28, 26], lane: 1.6, ahead: [[141, -1082.4], [151.8, -1083.7], [158.6, -1084.4], [169.1, -1085.6], [178.3, -1086.5], [187.4, -1087.4], [198.1, -1088.5], [204.3, -1089.1], [215.3, -1090.3], [224.8, -1091.1], [234, -1091.6], [243.4, -1091.9], [253.8, -1092]], aheadHalf: 3, places: [[0, 'Anegundi Road', 'ಆನೆಗುಂಡಿ ರಸ್ತೆ']] }],
  },
  kapikadnorth: {
    belongs: () => true, later: true, at: [170, -1480, 330],
    routes: [{ name: 'kapikadnorth', main: true, from: 0, first: 14, stop: 10, lane: 3, loops: [16, 16], places: [[0, 'Kapikad', 'ಕಾಪಿಕಾಡ್'], [230, 'Bejai Kavoor Road', 'ಬಿಜೈ ಕಾವೂರು ರಸ್ತೆ']] }],
  },
  kuntikan: {
    belongs: () => true, later: true, at: [270, -1900, 330],
    routes: [{ name: 'kuntikan', main: true, low: true, from: 0, first: 14, stop: 24, lane: 4.6, loops: [16, 30], beyond: [[387, -2022.3], [394, -2023], [399.5, -2025], [405, -2030.5], [412, -2037.5], [419, -2042]], places: [[0, 'Bejai Kavoor Road', 'ಬಿಜೈ ಕಾವೂರು ರಸ್ತೆ'], [100, 'Kuntikan', 'ಕುಂಟಿಕಾನ']] }],
  },
};

// Pumpwell: NH 66 over the flyover, and the roads below it. pair: the two carriageways, whose middle is the line of the road. low: this road runs below the deck.
// round: metres from the middle at which its traffic drives; wide: how far from its middle a road still counts as this one.
SETS.pumpwell = {
  belongs: () => true, // not later: Kankanady Old Road needs its heights
  routes: [
    { name: 'pumpwell', main: true, roads: ['pumpwell-1'], pair: [['pumpwell-south1', 'pumpwell-south2', 'pumpwell-south3'], ['pumpwell-north1', 'pumpwell-north2', 'pumpwell-north3']], then: ['pumpwell-2'], from: 2, first: 14, stop: 14, lane: 3.8, wide: 9.8, loops: [20, 20], places: [[0, 'NH 66, Pumpwell', 'ರಾ.ಹೆ. 66, ಪಂಪ್‌ವೆಲ್'], [110, 'Pumpwell flyover', 'ಪಂಪ್‌ವೆಲ್ ಮೇಲ್ಸೇತುವೆ'], [720, 'NH 66, Pumpwell', 'ರಾ.ಹೆ. 66, ಪಂಪ್‌ವೆಲ್']] },
    { name: 'pumpwellwest', low: true, roads: ['pumpwell-west1', 'pumpwell-west2', 'pumpwell-west3'], from: 2, first: 14, stop: 14, lane: 1.9, wide: 6, loops: [16, 16], places: [[0, 'Pumpwell service road', 'ಪಂಪ್‌ವೆಲ್ ಸರ್ವಿಸ್ ರಸ್ತೆ'], [325, 'Pumpwell Circle', 'ಪಂಪ್‌ವೆಲ್ ವೃತ್ತ'], [445, 'Pumpwell service road', 'ಪಂಪ್‌ವೆಲ್ ಸರ್ವಿಸ್ ರಸ್ತೆ']] },
    { name: 'pumpwelleast', low: true, roads: ['pumpwell-east1', 'pumpwell-east2', 'pumpwell-east3'], from: 2, first: 14, stop: 14, lane: 1.4, round: 1.4, wide: 5, loops: [16, 16], places: [[0, 'Pumpwell service road', 'ಪಂಪ್‌ವೆಲ್ ಸರ್ವಿಸ್ ರಸ್ತೆ'], [355, 'Pumpwell Circle', 'ಪಂಪ್‌ವೆಲ್ ವೃತ್ತ'], [465, 'Pumpwell service road', 'ಪಂಪ್‌ವೆಲ್ ಸರ್ವಿಸ್ ರಸ್ತೆ']] },
    { name: 'bypass', low: true, roads: ['pumpwell-bypass', 'pumpwellbypass-1'], from: 2, first: 16, stop: 16, lane: 3, loops: [24, 20], places: [[0, 'Kankanady Bypass Road', 'ಕಂಕನಾಡಿ ಬೈಪಾಸ್ ರಸ್ತೆ']] },
    { name: 'capitanio', low: true, roads: ['pumpwell-east', 'pumpwelleast-1'], from: 2, first: 16, stop: 16, lane: 3, loops: [20, 20], places: [[0, 'Capitanio School Road', 'ಕ್ಯಾಪಿಟಾನಿಯೊ ಶಾಲೆ ರಸ್ತೆ']] },
  ],
};
// The sets in the order in which they are asked for the ground. later: far from the start and beside no town street, so its heights and shapes may come after the others.
// at: the middle of a set and how far it reaches. nh: its roads are parts of NH 66.
const NH = { kuntikanfly: [440, -1950, 330], kuntikannorth: [170, -2235, 280], lohithnagar: [50, -2430, 260], nhkottara: [-90, -2690, 300], nhchowki: [-270, -2990, 300], kottara: [-560, -3590, 520], kulur: [-1040, -4490, 560], gurupura: [-1590, -5310, 520], panambur: [-2270, -6110, 580], newport: [-2880, -6950, 520], baikampady: [-3280, -7810, 500], gokulanagar: [-3560, -8610, 420], honnakatte: [-3730, -9410, 480] };
for (const [name, at] of Object.entries(NH)) SETS[name] = { belongs: () => true, routes: [], later: true, at, nh: true };
// The roads beside NH 66. plan: their pieces in driving order; they are taken from the road plan in nh66.mjs, because they run through several sets.
// The one west of the highway at Kuntikan leaves only 2 m between its wall and the flyover, so nobody can pass there and it has no traffic of its own (count: 0). The link to Kuloor Ferry Road is 90 m long, too short for a round of ten vehicles.
// shift: metres to the right from the source's middle line at some distances, so that the way keeps between poles, trees and parked lorries.
const NH_SIDE = {
  kuntikanfly: [
    { name: 'kuntikanwest', low: true, plan: ['kuntikanfly2-west2', 'kuntikanfly2-west1', 'kuntikanfly1-west', 'kuntikan5-east', 'kuntikan5-west', 'kuntikanfly4-west', 'kuntikanfly3-west', 'kuntikanfly5-west', 'kuntikanfly6-west'], from: 2, first: 16, stop: 14, lane: .1, wide: 4.6, loops: [20, 16], count: 0, shift: [[0, -1.75], [4.5, -1.75], [15, 0], [124.5, 0], [126, -.25], [139.5, -.25], [142.5, 0], [147, -.5], [159, 0], [162, -.5], [165, -.25], [172.5, -.5], [181.5, -.25], [183, -.5], [201, -.5], [202.5, -.75], [229.5, -.75], [240, 0], [268.5, 0], [271.5, -.5], [279, -.5], [283.5, -1.25], [291, 0], [312, 0], [321, -1.5], [325.5, -.75], [334.5, -.75], [336, -.5], [375, -.5], [378, 0], [388.5, -.25], [396, .25], [397.5, 0], [400.5, .25], [402, 0], [409.5, 0], [412.5, -1], [424.5, -1], [426, -1.25], [433.5, -1], [438, 0], [442.5, -.5], [454.5, -.5], [459, 0], [534, 0], [540, -.5], [546, -.5], [549, 0], [658.5, 0], [661.5, .5], [669, .75], [673.5, 0], [717, 0], [718.5, .25], [720, 0], [759, 0], [760.5, -.25], [762, 0], [790.5, 0]], places: [[0, 'Kuntikan service road', 'ಕುಂಟಿಕಾನ ಸರ್ವಿಸ್ ರಸ್ತೆ'], [560, 'Lohith Nagar', 'ಲೋಹಿತ್ ನಗರ']] },
    { name: 'kuntikaneast', low: true, plan: ['kuntikanfly2-east2', 'kuntikanfly2-east1', 'kuntikanfly1-east', 'kuntikanfly4-east', 'kuntikanfly3-east', 'kuntikanfly5-east', 'kuntikanfly6-east'], from: 2, first: 16, stop: 14, lane: .5, round: 1, wide: 4.8, loops: [20, 16], shift: [[0, 1.75], [4.5, 1.75], [15, 0], [196.5, 0], [201, .75], [205.5, 0], [228, 0], [229.5, -.25], [235.5, 0], [307.5, 0], [327, 4], [330, 4.6], [336, 4.4], [337.5, 3.6], [357, 0], [501, 0], [507, -1], [513, 0], [660, 0], [663, -.5], [664.5, -.25], [684, -.25], [687, -.75], [693, 0], [723, 0], [724.5, .25], [726, 0], [735, 0], [741, -.75], [744, -.75], [748.5, 0], [777, 0], [780, -1], [786, 0], [795, 0]], places: [[0, 'Kuntikan service road', 'ಕುಂಟಿಕಾನ ಸರ್ವಿಸ್ ರಸ್ತೆ'], [560, 'Lohith Nagar', 'ಲೋಹಿತ್ ನಗರ']] },
  ],
  kottara: [
    { name: 'kottarawest', low: true, plan: ['nhkottara5-west', 'nhkottara6-west', 'kottara-service3', 'kottara-service2', 'fourthmile-service1'], from: 2, first: 16, stop: 14, lane: 1.7, round: 1.7, wide: 5.4, loops: [20, 20], places: [[0, 'Kottara service road', 'ಕೊಟ್ಟಾರ ಸರ್ವಿಸ್ ರಸ್ತೆ'], [210, 'Kottara Chowki', 'ಕೊಟ್ಟಾರ ಚೌಕಿ'], [480, 'Kottara service road', 'ಕೊಟ್ಟಾರ ಸರ್ವಿಸ್ ರಸ್ತೆ']] },
    { name: 'kottaraferry', low: true, plan: ['kottara-ferry'], from: 0, first: 8, stop: 12, lane: 1.9, wide: 6, loops: [12, 14], count: 0, begin: [-435.6, -3134], places: [[0, 'Kottara Chowki', 'ಕೊಟ್ಟಾರ ಚೌಕಿ']] },
  ],
};
export const SET_NAMES = ['jyoti', 'lcpai', 'kodialguttu', 'jailroad', 'kapikad', 'anegundi', 'kapikadnorth', 'kuntikan', 'pumpwell', ...Object.keys(NH), ...(new URLSearchParams(location.search).get('sets')?.split(',') || [])]; // ?sets= adds sets that are not finished
// All plans are asked for at once.
const plans = Object.fromEntries(SET_NAMES.map(n => { const p = json(new URL(`./${n}/index.json`, import.meta.url)); p.catch(() => {}); return [n, p]; }));

const total = pts => pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
function nearest(pts, x, z) {
  let best = { d: Infinity }; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < best.d) best = { d, x: px, z: pz }; }
  return best;
}
const lengthsOf = pts => { let l = 0; return pts.map((p, i) => l += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0); };
const boxOf = (pts, r) => [Math.min(...pts.map(p => p[0])) - r, Math.max(...pts.map(p => p[0])) + r, Math.min(...pts.map(p => p[1])) - r, Math.max(...pts.map(p => p[1])) + r];

// Moves a line sideways by shift: [distance, metres to the right] pairs, straight in between.
function shifted(pts, shift) {
  const cum = lengthsOf(pts), out = [], end = cum.at(-1); let i = 1;
  for (let d = 0; d <= end; d += 2) { while (i < pts.length - 1 && cum[i] < d) i++; const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = cum[i] - cum[i - 1], t = (d - cum[i - 1]) / l, next = shift.findIndex(q => q[0] >= d), k = next < 0 ? shift.length - 1 : Math.max(1, next), [a, u] = shift[k - 1], [b, v] = shift[k], m = u + (v - u) * clamp((d - a) / (b - a), 0, 1); out.push([ax + (bx - ax) * t - (bz - az) / l * m, az + (bz - az) * t + (bx - ax) / l * m]); }
  return out;
}
// The pieces of a road beside NH 66, each turned so that it goes on from the one before it.
function planned({ plan, begin }) {
  let end = begin; const flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), parts = plan.map(id => PLAN.find(r => r.id === id));
  return parts.map((r, i) => { const next = parts[i + 1]?.pts, a = r.pts[0], b = r.pts.at(-1), turn = end ? flat(b, end) < flat(a, end) : next && Math.min(flat(a, next[0]), flat(a, next.at(-1))) < Math.min(flat(b, next[0]), flat(b, next.at(-1))), pts = turn ? [...r.pts].reverse() : r.pts; end = pts.at(-1); return { ...r, pts }; });
}

// Reads the plan of one set and the heights of its land. The heavy shapes follow in krr.mjs, which draws all baked sets.
export async function loadOss(ctx, name) {
  const set = SETS[name], files = new URL(`./${name}/`, import.meta.url), info = await plans[name], land = bakedLand(info, set.belongs), byId = new Map(info.roads.map(r => [r.id, r]));
  const strips = info.roads.map(r => ({ id: r.id, pts: r.pts, left: r.left, right: r.right, half: Math.max(r.left, r.right) + 2.6, box: boxOf(r.pts, 60) }));
  // Hampankatta's own piece of Light House Hill Road ends where this set begins; one line joins the two.
  if (name === 'jyoti' && ctx.ksr) { const pts = ctx.ksr.tail.hill.slice(5); strips.push({ id: 'join', pts, left: 5, right: 5, half: 6.6, box: boxOf(pts, 60) }); }
  for (const cfg of set.routes) if (cfg.ahead) strips.push({ id: 'ahead', pts: cfg.ahead, left: cfg.aheadHalf, right: cfg.aheadHalf, half: cfg.aheadHalf + 1.4, box: boxOf(cfg.ahead, 60) });
  for (const cfg of set.routes) if (cfg.beyond) strips.push({ id: 'beyond', pts: cfg.beyond, left: 7.6, right: 7.6, half: 10.2, box: boxOf(cfg.beyond, 60) });
  const limits = (list, x, z) => { let best = null; for (const r of list) { if (x < r.box[0] || x > r.box[1] || z < r.box[2] || z > r.box[3]) continue; const q = nearest(r.pts, x, z), over = q.d - r.half; if (over <= 0) return { d: 0 }; if (!best || over < best.d) best = { d: over, nx: (q.x - x) / q.d, nz: (q.z - z) / q.d }; } return best; };
  const makeRoad = cfg => {
    const whole = () => cfg.plan || cfg.beyond ? ctx.land : land; // a road through several sets stands on the land of all of them
    const chain = ids => ids.flatMap(id => byId.get(id)?.pts || []), middle = () => { const [go, back] = cfg.pair.map(chain); let at = -9; const sum = lengthsOf(go); return go.filter((p, i) => { if (i && i < go.length - 1 && sum[i] - at < 7) return false; at = sum[i]; return true; }).map(p => { const q = nearest(back, ...p); return [(p[0] + q.x) / 2, (p[1] + q.z) / 2]; }); };
    const parts = cfg.pair ? [...cfg.roads.map(id => byId.get(id)), { pts: middle() }, ...cfg.then.map(id => byId.get(id))] : cfg.main ? info.roads.filter(r => r.main >= 0).sort((a, b) => a.main - b.main) : cfg.plan ? planned(cfg) : cfg.roads.map(id => byId.get(id)).filter(Boolean), raw = [...cfg.ahead || []];
    for (const r of parts) for (const p of r.pts) if (!raw.length || Math.hypot(p[0] - raw.at(-1)[0], p[1] - raw.at(-1)[1]) > 1) raw.push(p); raw.push(...cfg.beyond || []); if (cfg.shift) raw.splice(0, raw.length, ...shifted(raw, cfg.shift));
    const level = cfg.low ? -1e9 : 1e9, own = f => cfg.plan || land.twofold ? seenFrom(level, f) : f(), here = (x, z) => eye.y === null || !whole().layered(x, z) || Math.abs(own(() => whole().ground(x, z)) - eye.y) < 3;
    const line = roadLine(raw, total(raw) - (cfg.beyond ? 2 : 6)), length = line.length, box = boxOf(line.pts, 60);
    const road = {
      ...line, name: cfg.name, oss: name, first: cfg.first, limit: length - cfg.stop, lane: cfg.lane || 2.3, base: cfg.base, tar: cfg.tar?.[0] < 0 ? [length + cfg.tar[0], length + cfg.tar[1], cfg.tar[2]] : cfg.tar, loops: cfg.loops, count: cfg.count ?? 2, onward: false, circles: [], arms: [], shelters: [], yards: [],
      near: (x, z) => x > box[0] && x < box[1] && z > box[2] && z < box[3],
      locate(x, z) { const q = line.locate(x, z); return { ...q, far: q.far ?? Math.abs(q.u) }; },
      outside(x, z) { return cfg.main ? limits(strips, x, z) : null; },
      holds(x, z) { if (!road.near(x, z)) return false; const q = road.locate(x, z); return q.d > cfg.from && q.far < (cfg.wide || 11) && whole().covered(x, z) && here(x, z); },
      ground: (x, z) => own(() => ctx.land.ground(x, z)), solid: (x, z, r, hit) => own(() => ctx.land.solid(x, z, r, hit)), own, paths: () => false,
      place(x, z) { if (!road.holds(x, z)) return null; const { d } = road.locate(x, z); return cfg.places.findLast(p => d >= p[0]).slice(1); },
      // Out on the left, round at the far end, back on the right.
      way(u, d0, d1) {
        const out = [], R = Math.min(u, cfg.round ? cfg.round : cfg.lane < 2 ? 1.9 : 9); for (let d = d0; d <= d1; d++) out.push(line.at(d, -R)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d1 + Math.sin(t) * R, -Math.cos(t) * R)); }
        for (let d = d1; d >= d0; d--) out.push(line.at(d, R)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d0 - Math.sin(t) * R, Math.cos(t) * R)); } return out;
      },
    };
    return road;
  };
  const roads = [];
  if (set.nh) { roads.push(...highway(ctx, name, SET_NAMES)); if (roads.length) { strips.length = 0; strips.push(...roads.flatMap(r => r.strips)); const beside = (NH_SIDE[name] || []).map(makeRoad); roads[0].beside = beside; roads.push(...beside); } else if (NH_SIDE[name]) roads.push(...NH_SIDE[name].map(makeRoad)); else strips.length = 0; }
  else roads.push(...set.routes.map(makeRoad));
  return { name, info, files, land, roads, strips, later: !!set.later, at: set.at };
}
