// Where the old Kalasha circle at Pumpwell was, before the flyover of today. Numbers only: traffic.mjs and streetlight.mjs read them while the game loads, and nothing here draws.
// From Mangalore OSS (pull request 164, docs/KALASHA.md there names the pictures and says what is estimated), moved into the map of this game: x = east + 521.3, z = 578.4 - north.
export const MID = [2585.3, 1316.9], GARDEN = 23.5, RING = 40.5, REACH = 43.8; // metres from the middle: garden, asphalt of the ring road, end of the remembered ground
export const ASKS = 130, LEAVES = 420; // it can be asked for so near to the middle, and ends by itself beyond the second
export const BRIDGE = { from: 92, to: 728, half: 15 }; // the flyover of today along NH 66, and half its width
// The planted islands of today east of the circle, and houses that no picture from before 2016 shows.
export const ISLANDS = [[2582.3, 1258.4], [2609.3, 1265.4], [2631.3, 1271.4], [2636.3, 1290.4], [2634.3, 1308.4], [2625.3, 1324.4], [2617.3, 1322.4], [2597.3, 1294.4]];
export const LATER = /^(Tall apartment house|Shops before the tall apartment house|Gate house with a wide canopy beside the tall house)/;

// The middle of NH 66 from north to south. s: metres along it, r: metres to the east of it.
const A = [[2106.26, -293.19], [2096.26, -315.01], [2086.59, -336.97], [2077.45, -359.16], [2068.88, -381.58], [2060.91, -404.22], [2053.71, -427.11], [2047.59, -450.31], [2042.72, -473.81], [2039.06, -497.53], [2036.49, -521.39], [2035.02, -545.34], [2034.71, -569.34], [2035.61, -593.32], [2037.74, -617.22], [2041.08, -640.99], [2045.6, -664.55], [2051.25, -687.88], [2058, -710.91], [2065.84, -733.59], [2074.75, -755.87], [2084.61, -777.75], [2095.31, -799.23], [2106.77, -820.31], [2118.95, -840.99], [2131.71, -861.32], [2144.88, -881.38], [2158.24, -901.32], [2171.6, -921.26], [2184.85, -941.27], [2197.94, -961.38], [2210.77, -981.67], [2223.16, -1002.22], [2234.93, -1023.13], [2245.88, -1044.49], [2255.8, -1066.34], [2264.62, -1088.66], [2272.44, -1111.35], [2279.64, -1134.24]].map(([e, n]) => [e + 521.3, 578.4 - n]);
const S = [0]; for (let i = 1; i < A.length; i++) S.push(S[i - 1] + Math.hypot(A[i][0] - A[i - 1][0], A[i][1] - A[i - 1][1]));
const turn = A.map((_, i) => { const a = A[Math.max(0, i - 1)], b = A[Math.min(A.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
export function place(s, r = 0) {
  let i = 1; while (i < A.length - 1 && S[i] < s) i++; const t = (s - S[i - 1]) / (S[i] - S[i - 1]), q = Math.max(0, Math.min(1, t)), a = turn[i - 1], b = turn[i], x = a[0] * (1 - q) + b[0] * q, z = a[1] * (1 - q) + b[1] * q, l = Math.hypot(x, z);
  return [A[i - 1][0] + (A[i][0] - A[i - 1][0]) * t + z / l * r, A[i - 1][1] + (A[i][1] - A[i - 1][1]) * t - x / l * r];
}
export function near(x, z) {
  let best = [Infinity, 0, 0]; for (let i = 1; i < A.length; i++) { const p = A[i - 1], dx = A[i][0] - p[0], dz = A[i][1] - p[1], l = Math.hypot(dx, dz), t = Math.max(0, Math.min(l, ((x - p[0]) * dx + (z - p[1]) * dz) / l)), d = Math.hypot(p[0] + dx * t / l - x, p[1] + dz * t / l - z); if (d < best[0]) best = [d, S[i - 1] + t, ((x - p[0]) * dz - (z - p[1]) * dx) / l]; }
  return [best[1], best[2]];
}
export const away = (x, z) => Math.hypot(x - MID[0], z - MID[1]), HERE = near(...MID)[0];
const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
// Does a lamp, a vehicle or a person that is here belong to today only?
export const today = (x, z) => { if (away(x, z) < REACH || inside(ISLANDS, x, z)) return true; if (x < 2511 || x > 2792 || z < 878 || z > 1639) return false; const [s, r] = near(x, z); return s > BRIDGE.from && s < BRIDGE.to && Math.abs(r) < BRIDGE.half; };
// From the middle: metres to the right and ahead for somebody who looks over the circle from the south-south-east, as the old film does.
const LOOK = 332 * Math.PI / 180;
export const at = (x, y) => [MID[0] + Math.cos(LOOK) * x + Math.sin(LOOK) * y, MID[1] + Math.sin(LOOK) * x - Math.cos(LOOK) * y];
export const POT = at(0, 0), MAST = at(-7.8, -1.6), MAST_TOP = 24.7;
// Three paths lead from the Kalasha to the edge of the garden.
export const PATHS = [[0, -1], [.866, .5], [-.866, .5]];

// The way of the vehicles on the old road: south along the east side, clockwise round the circle, and back north along the west side. It turns at both ends of what is remembered.
const SIDE = 3.1, WIDE = 6.6, FIRST = BRIDGE.from + 12, LAST = BRIDGE.to - 12, ROUND = 31;
function lane(side) {
  const out = []; let ring = 0; for (let s = FIRST; s <= LAST; s += 2) { const end = Math.max(0, 1 - Math.min(s - FIRST, LAST - s) / 30), q = place(s, side * (SIDE + (WIDE - SIDE) * end * end * (3 - 2 * end))); if (away(...q) > 47) out.push(q); else ring ||= out.length; }
  const angle = q => Math.atan2(q[0] - MID[0], MID[1] - q[1]), a = angle(out[ring - 1]), full = Math.PI * 2, b = (side * (angle(out[ring]) - a) % full + full) % full * side, arc = []; // the short way round on its own side
  for (let i = 1; i < 40; i++) { const t = i / 40, w = a + b * t, k = Math.min(1, Math.min(t, 1 - t) * 40 / 6), r = ROUND + 16 * (1 - k * k * (3 - 2 * k)); arc.push([MID[0] + Math.sin(w) * r, MID[1] - Math.cos(w) * r]); }
  out.splice(ring, 0, ...arc); return out;
}
export function loop() {
  const bend = (s, way) => { const [x, z] = place(s), [a, b] = place(s, 1), nx = a - x, nz = b - z; return Array.from({ length: 11 }, (_, i) => { const t = (i + 1) / 12 * Math.PI, c = Math.cos(t) * WIDE * way, d = Math.sin(t) * WIDE * way; return [x + nx * c - nz * d, z + nz * c + nx * d]; }); };
  return [...lane(1), ...bend(LAST, 1), ...lane(-1).reverse(), ...bend(FIRST, -1)];
}
// The same as a road for traffic.mjs. Its vehicles are only there together with the old circle (round.off).
export function oldRoad(ctx) {
  const way = loop(), xs = way.map(p => p[0]), zs = way.map(p => p[1]), box = [Math.min(...xs) - 16, Math.max(...xs) + 16, Math.min(...zs) - 16, Math.max(...zs) + 16];
  const far = (x, z) => { let best = 1e9; for (let i = 0; i < way.length; i++) { const a = way[i], b = way[(i + 1) % way.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)); } return best; };
  return { name: 'kalasha', memory: true, medians: [], half: () => 3.6, near: (x, z) => x > box[0] && x < box[1] && z > box[2] && z < box[3], locate: (x, z) => { const q = far(x, z); return { d: 0, u: q, far: q }; }, ground: (x, z) => ctx.land.ground(x, z), solid() {}, way: () => way };
}
