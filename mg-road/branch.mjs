// B S Road at Ballalbagh: from MG Road past A1 Logics and Hotel Janatha Deluxe.
// d is metres from MG Road along the road; u is metres to the right when driving away from MG Road, so u < 0 is the left lane going out.
// The positions of the two buildings follow their public map pins. Their outlines, heights and colours are estimates.
import { THREE, signMaterial, rng } from './core.mjs';

export const HALF = 5, LENGTH = 262, LIMIT = 248, FRONT = 7.6;

// A smooth centre line through mapped points, with positions as d along it and u to its right.
export function roadLine(points, length) {
  let pts = [points[0]];
  for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .5); for (let k = 1; k <= n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  for (let k = 0; k < 30; k++) pts = pts.map((p, i) => i && i < pts.length - 1 ? [(pts[i - 1][0] + p[0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + p[1] * 2 + pts[i + 1][1]) / 4] : p);
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const past = cum.findIndex(c => c > length), end = past < 0 ? pts.length - 1 : past; pts.length = cum.length = end + 1;
  const line = {
    pts, cum, length: cum[end],
    frame(d) {
      const k = Math.max(0, Math.min(cum[end], d)); let lo = 1, hi = end; while (lo < hi) { const m = lo + hi >> 1; if (cum[m] < k) lo = m + 1; else hi = m; }
      const a = pts[Math.max(0, lo - 4)], b = pts[Math.min(end, lo + 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, p = pts[lo - 1], q = pts[lo], t = (k - cum[lo - 1]) / (cum[lo] - cum[lo - 1]);
      return { x: p[0] + (q[0] - p[0]) * t + tx * (d - k), z: p[1] + (q[1] - p[1]) * t + tz * (d - k), tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
    },
    at(d, u) { const f = line.frame(d); return [f.x + f.nx * u, f.z + f.nz * u]; },
    locate(x, z) {
      let best = 1e18, at = 0; for (let i = 0; i <= end; i += 1) { const q = (pts[i][0] - x) ** 2 + (pts[i][1] - z) ** 2; if (q < best) { best = q; at = i; } }
      const f = line.frame(cum[at]), u = (x - f.x) * f.nx + (z - f.z) * f.nz; return { d: cum[at], u, far: Math.sqrt(best), x: pts[at][0], z: pts[at][1] };
    },
  };
  return line;
}

export function createBranch(data) {
  const way = data.side.find(w => w.id === data.branch?.road); if (!way) return null;
  const branch = {
    ...roadLine(way.pts, LENGTH), name: 'branch', limit: LIMIT, first: 18, lane: 2.3,
    // On this road rather than on MG Road.
    holds(x, z) { if (x > -52 || x < -330 || z < -80 || z > 130) return false; const q = branch.locate(x, z); return q.d > 16 && q.far < 12; },
    place(x, z) { if (!branch.holds(x, z)) return null; const { d } = branch.locate(x, z); return d > 84 && d < 112 ? ['A1 Logics', 'ಎ1 ಲಾಜಿಕ್ಸ್'] : d >= 112 && d < 142 ? ['Hotel Janatha Deluxe', 'ಹೋಟೆಲ್ ಜನತಾ ಡಿಲಕ್ಸ್'] : ['B S Road', 'ಬಿ.ಎಸ್. ರಸ್ತೆ']; },
    ground: () => 0,
    outside(x, z) {
      const b = branch.locate(x, z), over = Math.max(b.far - 7.1, b.d - LIMIT); if (over <= 0) return { d: 0 };
      if (b.far - 7.1 < b.d - LIMIT) { const f = branch.frame(b.d); return { d: over, nx: -f.tx, nz: -f.tz }; }
      return { d: over, nx: (b.x - x) / b.far, nz: (b.z - z) / b.far };
    },
  };
  // Front edge first, left to right as seen from the road, then the rear.
  const lot = (d0, d1, depth) => [[d1, FRONT], [d0, FRONT], [d0, FRONT + depth], [d1, FRONT + depth]].map(([d, u]) => branch.at(d, u));
  branch.landmarks = [
    { name: 'A1 Logics', pts: lot(88, 104, 12), type: 'office', floors: 4, seed: 61 },
    { name: 'Hotel Janatha Deluxe', pts: lot(118, 136, 13), type: 'plaster', floors: 4, seed: 87 },
  ];
  return branch;
}

const frameMetal = new THREE.MeshStandardMaterial({ color: '#8b8f90', roughness: .5, metalness: .5 });
// A board on a building front. a runs left to right as seen from the road, out is how far it stands off the wall.
export function board(ctx, s, pts, a0, a1, y0, y1, out, sign) {
  const [p, q] = pts, l = Math.hypot(q[0] - p[0], q[1] - p[1]), rx = (q[0] - p[0]) / l, rz = (q[1] - p[1]) / l, nx = -rz, nz = rx, yaw = Math.atan2(nx, nz), a = (a0 + a1) / 2, w = a1 - a0, h = y1 - y0;
  const at = o => [p[0] + rx * a + nx * o, (y0 + y1) / 2, p[1] + rz * a + nz * o], back = new THREE.BoxGeometry(w + .1, h + .1, .16), g = new THREE.PlaneGeometry(w, h);
  back.rotateY(yaw); back.translate(...at(out)); ctx.add(back, frameMetal, s); g.rotateY(yaw); g.translate(...at(out + .09)); ctx.add(g, signMaterial({ ...sign, w, h }), s, { cast: false });
}

export function build(ctx) {
  const { branch, spine } = ctx; if (!branch) return;
  const S = Math.max(0, spine.locate(...branch.pts[0]).s), metal = frameMetal, concrete = new THREE.MeshStandardMaterial({ color: '#a9a498', roughness: .95 }), wire = new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: .8 });
  const box = (material, w, h, l, x, y, z, yaw = 0) => { const g = new THREE.BoxGeometry(w, h, l); g.rotateY(yaw); g.translate(x, y, z); ctx.add(g, material, S); };
  const [a1, janatha] = branch.landmarks, L = b => Math.hypot(b.pts[1][0] - b.pts[0][0], b.pts[1][1] - b.pts[0][1]);
  board(ctx, S, a1.pts, L(a1) / 2 - 4.6, L(a1) / 2 + 4.6, 4.05, 5.75, .85, { en: 'A1 LOGICS', kn: 'ಎ1 ಲಾಜಿಕ್ಸ್', bg: '#f3f4f2', fg: '#173f73', accent: '#4a5560' });
  board(ctx, S, janatha.pts, 1.2, L(janatha) - 1.2, 3.95, 5.85, .85, { en: 'HOTEL JANATHA DELUXE', kn: 'ಹೋಟೆಲ್ ಜನತಾ ಡಿಲಕ್ಸ್', bg: '#1d5a35', fg: '#fff6dc', accent: '#f2c744' });
  board(ctx, S, janatha.pts, L(janatha) / 2 - 3.4, L(janatha) / 2 + 3.4, 13.3, 14.4, .5, { en: 'PATHUMUDI SOUDHA', bg: '#d9cfb4', fg: '#5a2a1c' });

  // Direction sign on MG Road, on the left before the turn.
  { const f = spine.frame(S - 31.5), u = -9.8, x = f.x + f.nx * u, z = f.z + f.nz * u, yaw = Math.atan2(-f.tx, -f.tz);
    for (const o of [-.7, .7]) box(metal, .09, 3.7, .09, x + f.nx * o, 1.85, z + f.nz * o, yaw);
    box(metal, 2.5, 1.2, .06, x, 3.1, z, yaw); const g = new THREE.PlaneGeometry(2.42, 1.12); g.rotateY(yaw); g.translate(x - f.tx * .07, 3.1, z - f.tz * .07);
    ctx.add(g, signMaterial({ kn: '←  B S Road', en: 'A1 Logics · Janatha Deluxe', bg: '#14633d', fg: '#ffffff', accent: '#ffffff', w: 2.42, h: 1.12 }), S, { cast: false }); ctx.colliders.push({ x: x - f.nx * .7, z: z - f.nz * .7, r: .1 }, { x: x + f.nx * .7, z: z + f.nz * .7, r: .1 }); }

  // Power poles on the left side with sagging wires.
  const poles = [], r = rng(515); for (let d = 26; d < LENGTH; d += 29) { const [x, z] = branch.at(d, -6.3), f = branch.frame(d); poles.push([x, z, f]); const g = new THREE.CylinderGeometry(.11, .16, 8, 7); g.translate(x, 4, z); ctx.add(g, concrete, S); box(metal, 1.7, .09, .09, x, 7.5, z, f.yaw + (r() - .5) * .06); ctx.colliders.push({ x, z, r: .2 }); }
  for (let i = 1; i < poles.length; i++) for (const o of [-.75, 0, .75]) { const [ax, az, f] = poles[i - 1], [bx, bz, h] = poles[i], p = k => new THREE.Vector3(ax + f.nx * o + (bx + h.nx * o - ax - f.nx * o) * k, 7.56 - 2.2 * k * (1 - k), az + f.nz * o + (bz + h.nz * o - az - f.nz * o) * k); ctx.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, .25, .5, .75, 1].map(p)), 8, .014, 3).toNonIndexed(), wire, S, { cast: false }); }
}
