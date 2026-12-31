// Player for the MG Road level: driving, walking, collisions, chase camera, input and sound.
// Yaw convention: forward = (sin yaw, cos yaw) in (x, z). Positive yaw change turns left, which is local +x.
import { THREE } from './core.mjs';
import { createVehicle } from './vehicles.mjs';
import { createHud, placeAt } from './hud.mjs';
import { createCrash } from './crash.mjs';
import { createSound } from './sound.mjs';
import { eye, seenFrom } from './krr.mjs';
import { classOf, collide, outcome, pointSpeed, slideFree, specOf, startTip, stepTip } from './physics.mjs';

const LANE = 2.1, EDGE_U = 16, END_MARGIN = 30, STUB_LENGTH = 40, MAX_STEP = .22;
// top and reverse speeds in m/s, engine push and brakes in m/s², tilt < 0 means the vehicle leans into a turn.
const HANDLING = {
  hatchback: { top: 30.6, reverse: 8, push: 5.6, brake: 10, steer: .56, grip: 9, tilt: 1 },
  sedan: { top: 32, reverse: 8, push: 5.4, brake: 10, steer: .54, grip: 9, tilt: 1 },
  suv: { top: 30, reverse: 8, push: 5, brake: 9.5, steer: .52, grip: 8.4, tilt: 1.3 },
  auto: { top: 15.5, reverse: 3, push: 3, brake: 7, steer: .7, grip: 6.5, tilt: 1.4 },
  autoElectric: { top: 14, reverse: 3, push: 3.6, brake: 7, steer: .7, grip: 6.5, tilt: 1.4 },
  bus: { top: 23, reverse: 4, push: 2.4, brake: 7, steer: .62, grip: 6.5, tilt: 1.2 },
  scooter: { top: 21, reverse: 1.5, push: 4.4, brake: 7.5, steer: .55, grip: 8, tilt: -7 },
  motorbike: { top: 30, reverse: 1.5, push: 6.4, brake: 8, steer: .5, grip: 8.5, tilt: -7 },
  minitruck: { top: 24, reverse: 5, push: 3.2, brake: 8, steer: .55, grip: 7, tilt: 1.3 },
};
// What a vehicle carries besides its place and speed. yawRate: turning left over from blows, daze: seconds until the tyres and the driver have it again,
// shock: change of speed of the last moments, over: climbing a kerb, dead: the engine is off, tip: turning over, loose: slides without a driver.
const WHOLE = { yawRate: 0, daze: 0, shock: 0, over: 0, press: 0, downFor: 0, dead: false, tip: null, loose: false, frontY: null };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- geometry helpers
function closestOnPolygon(pts, x, z) {
  let bx = 0, bz = 0, bd = Infinity, inside = false, ex = 0, ez = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j][0], az = pts[j][1], cx = pts[i][0], cz = pts[i][1], dx = cx - ax, dz = cz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < bd) { bd = d; bx = px; bz = pz; ex = dx; ez = dz; }
    if ((az > z) !== (cz > z) && x < ax + (z - az) / (cz - az) * (cx - ax)) inside = !inside;
  }
  return { x: bx, z: bz, d: Math.sqrt(bd), inside, ex, ez };
}
// Fraction along a to b where the segment first meets the polygon, or 1.
function segmentHit(pts, ax, az, bx, bz) {
  let best = 1; const rx = bx - ax, rz = bz - az;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const sx = pts[i][0] - pts[j][0], sz = pts[i][1] - pts[j][1], den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) continue;
    const qx = pts[j][0] - ax, qz = pts[j][1] - az, t = (qx * sz - qz * sx) / den, w = (qx * rz - qz * rx) / den;
    if (t >= 0 && t < best && w >= 0 && w <= 1) best = t;
  }
  return best;
}

// ---------------------------------------------------------------- world: solids, limits and ground height
function createWorld(ctx) {
  const { spine, junctions, krr, land, ksr } = ctx, CELL = 8, grid = new Map();
  let indexed = -1, stamp = 0; const cameraWalls = [], wallGrid = new Map(), WALL_CELL = 40; let inside = null;
  const cellKey = (i, j) => i * 100003 + j;
  const medianOf = new WeakMap(), onMedian = c => { if (!c.pts) return false; if (!medianOf.has(c)) medianOf.set(c, c.pts.every(([x, z]) => Math.abs(spine.locate(x, z).u) < .9)); return medianOf.get(c); };
  function reindex() {
    grid.clear(); wallGrid.clear(); cameraWalls.length = 0; indexed = ctx.colliders.length;
    for (const c of ctx.colliders) {
      let x0, x1, z0, z1;
      if (c.pts) { const xs = c.pts.map(p => p[0]), zs = c.pts.map(p => p[1]); x0 = Math.min(...xs); x1 = Math.max(...xs); z0 = Math.min(...zs); z1 = Math.max(...zs); }
      else { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
      if (![x0, x1, z0, z1].every(Number.isFinite)) continue;
      // Median pieces are kerb high: a car hits them, a person steps over.
      const entry = { pts: c.pts, x: c.x, z: c.z, r: c.r, seen: 0, viewOnly: c.viewOnly, low: c.low || onMedian(c), kerb: false };
      entry.kerb = !!(entry.low && c.pts?.length === 4 && Math.hypot(c.pts[0][0] - c.pts[1][0], c.pts[0][1] - c.pts[1][1]) < 1.2); // a low divider: wheels climb it
      for (let i = Math.floor((x0 - 2) / CELL); i <= Math.floor((x1 + 2) / CELL); i++) for (let j = Math.floor((z0 - 2) / CELL); j <= Math.floor((z1 + 2) / CELL); j++) { const k = cellKey(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(entry); }
      // Only building-sized solids block the camera. Walls, poles and trunks do not.
      let area = 0; if (c.pts) for (let i = 0, j = c.pts.length - 1; i < c.pts.length; j = i++) area += c.pts[j][0] * c.pts[i][1] - c.pts[i][0] * c.pts[j][1];
      if (Math.abs(area / 2) > 24 && !(c.h < 3)) {
        const w = { pts: c.pts, x: (x0 + x1) / 2, z: (z0 + z1) / 2, reach: Math.hypot(x1 - x0, z1 - z0) / 2 }, r = w.reach + 20; cameraWalls.push(w); // 20 m: more than the camera is ever away
        for (let i = Math.floor((w.x - r) / WALL_CELL); i <= Math.floor((w.x + r) / WALL_CELL); i++) for (let j = Math.floor((w.z - r) / WALL_CELL); j <= Math.floor((w.z + r) / WALL_CELL); j++) { const k = cellKey(i, j); if (!wallGrid.has(k)) wallGrid.set(k, []); wallGrid.get(k).push(w); }
      }
    }
  }
  // Closed stretches of the median, as [from, to] in s.
  const median = []; let from = null;
  for (let s = 0; s <= spine.length; s += .25) { const open = ctx.medianOpen(s); if (!open && from === null) from = s; if (open && from !== null) { median.push([from, s]); from = null; } }
  if (from !== null) median.push([from, spine.length]);
  // Side road stubs the player may enter: the first 40 m of each side road.
  const stubs = junctions.map(j => {
    const pts = [j.pts[0]]; let left = STUB_LENGTH;
    for (let i = 1; i < j.pts.length && left > 0; i++) { const [ax, az] = pts.at(-1), [bx, bz] = j.pts[i], l = Math.hypot(bx - ax, bz - az); if (l < .01) continue; const k = Math.min(1, left / l); pts.push([ax + (bx - ax) * k, az + (bz - az) * k]); left -= l; }
    return { pts, half: j.width / 2 + .6, s: j.s, side: j.side };
  });
  // How far outside the playable area a point is (<= 0 inside), and the direction back in.
  function outside(x, z, q) {
    const mg = outsideMg(x, z, q); if (!mg || !krr) return mg; const other = krr.outside(x, z); return !other ? null : other.d < mg.d ? other : mg;
  }
  function outsideMg(x, z, q) {
    let best = outsideRoad(x, z, q); if (!best) return null; if (inside?.outside(x, z)?.d <= 0) return null; // most often still on the same road as before
    for (const road of ctx.roads) { const o = road.outside(x, z); if (!o) continue; if (o.d <= 0) { inside = road; return null; } if (o.d < best.d) best = o; }
    return best;
  }
  function outsideRoad(x, z, q) {
    const du = Math.abs(q.u) - EDGE_U, ds = Math.max(-END_MARGIN - q.s, q.s - spine.length - END_MARGIN);
    if (du <= 0 && ds <= 0) return null;
    const f = spine.frame(q.s), su = du > 0 ? -Math.sign(q.u) * du : 0, ss = ds > 0 ? (q.s < 0 ? ds : -ds) : 0;
    let d = Math.hypot(su, ss), nx = (f.nx * su + f.tx * ss) / d, nz = (f.nz * su + f.tz * ss) / d;
    for (const stub of stubs) {
      if (Math.abs(stub.s - q.s) > 70 || Math.sign(q.u) !== stub.side) continue;
      for (let i = 1; i < stub.pts.length; i++) {
        const [ax, az] = stub.pts[i - 1], [bx, bz] = stub.pts[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
        const px = ax + dx * t - x, pz = az + dz * t - z, l = Math.hypot(px, pz), over = l - stub.half;
        if (over <= 0) return null;
        if (over < d) { d = over; nx = px / l; nz = pz / l; }
      }
    }
    return { d, nx, nz };
  }
  return {
    get cameraWalls() { return cameraWalls; }, median, outside,
    // The large solids that can stand between the camera and a place.
    wallsNear: (x, z) => wallGrid.get(cellKey(Math.floor(x / WALL_CELL), Math.floor(z / WALL_CELL))) || [],
    refresh() { if (ctx.colliders.length !== indexed) reindex(); },
    // Calls hit(nx, nz, depth) for every solid that overlaps the circle.
    statics(x, z, r, hit, onFoot = false) {
      stamp++; land?.solid(x, z, r, hit);
      for (const c of grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
        if (c.viewOnly || c.seen === stamp || (onFoot && c.low)) continue; c.seen = stamp;
        if (c.pts) {
          const p = closestOnPolygon(c.pts, x, z); if (!p.inside && p.d >= r) continue;
          let nx = x - p.x, nz = z - p.z, l = Math.hypot(nx, nz);
          if (l < 1e-5) { nx = -p.ez; nz = p.ex; l = Math.hypot(nx, nz) || 1; } else if (p.inside) { nx = -nx; nz = -nz; }
          hit(nx / l, nz / l, p.inside ? r + p.d : r - p.d, c.kerb);
        } else { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), depth = r + c.r - d; if (depth > 0) d > 1e-5 ? hit(dx / d, dz / d, depth) : hit(1, 0, depth); }
      }
    },
    medianHit(x, z, r, q, hit) {
      if (Math.abs(q.u) > r + .35) return;
      for (const [a, b] of median) {
        if (q.s < a - r || q.s > b + r) continue;
        const cs = clamp(q.s, a, b), cu = clamp(q.u, -.35, .35), ds = q.s - cs, du = q.u - cu, d = Math.hypot(ds, du); if (d >= r) return;
        const f = spine.frame(q.s);
        if (d < 1e-5) { const side = q.u < 0 ? -1 : 1; hit(f.nx * side, f.nz * side, r + .35 - Math.abs(q.u)); } else hit((f.tx * ds + f.nx * du) / d, (f.tz * ds + f.nz * du) / d, r - d);
        return;
      }
    },
    ground(q, x, z) {
      if (land?.covered(x, z)) return land.ground(x, z); q ||= spine.locate(x, z);
      if (Math.abs(q.u) > 9) for (const road of ctx.town) if (road.holds(x, z)) return road.ground(x, z);
      for (const road of ctx.more) if (road.level && road.holds(x, z)) return road.ground(x, z);
      if (ksr?.onTail(x, z)) return ksr.ground(x, z);
      const u = Math.abs(q.u);
      if (u > 10) for (const road of ctx.roads) if (road.holds(x, z)) return road.ground(x, z);
      if (u < .35) return ctx.medianOpen(q.s) ? 0 : .22;
      if (u < 8.6 || ctx.isOpen(q.s, q.u)) return 0;
      return u < 10 ? .16 : u < 10.4 ? .16 - (u - 10) * .15 : .1;
    },
  };
}
// Overlap of a circle with an oriented box { x, z, yaw, length, width }.
function boxHit(b, x, z, r, hit) {
  const dx = x - b.x, dz = z - b.z, hl = b.length / 2, hw = b.width / 2; if (dx * dx + dz * dz > (hl + hw + r) ** 2) return;
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), a = dx * fx + dz * fz, c = dx * fz - dz * fx; // along, left
  const ca = clamp(a, -hl, hl), cc = clamp(c, -hw, hw); let na = a - ca, nc = c - cc, d = Math.hypot(na, nc), depth = r - d; if (depth <= 0) return;
  if (d < 1e-5) { const oa = hl - Math.abs(a), oc = hw - Math.abs(c); if (oa < oc) { na = Math.sign(a) || 1; nc = 0; depth = r + oa; } else { na = 0; nc = Math.sign(c) || 1; depth = r + oc; } } else { na /= d; nc /= d; }
  hit(na * fx + nc * fz, na * fz - nc * fx, depth);
}

// ---------------------------------------------------------------- the person on foot: one skinned mesh, 1.73 m tall
function createPerson() {
  const pos = [], col = [], si = [], sw = [], idx = [], N = 12;
  const names = ['hips', 'spine', 'head', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'], B = Object.fromEntries(names.map((n, i) => [n, i]));
  const joints = { hips: [0, .92, 0], spine: [0, 1.04, 0], head: [0, 1.48, 0], armL: [.185, 1.405, 0], foreL: [.222, 1.13, 0], armR: [-.185, 1.405, 0], foreR: [-.222, 1.13, 0], legL: [.09, .9, 0], shinL: [.095, .49, 0], footL: [.095, .08, 0], legR: [-.09, .9, 0], shinR: [-.095, .49, 0], footR: [-.095, .08, 0] };
  const parents = { spine: 'hips', head: 'spine', armL: 'spine', foreL: 'armL', armR: 'spine', foreR: 'armR', legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR' };
  const tint = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
  const SKIN = tint('#8d5a3c'), SHIRT = tint('#5d7d92'), SHIRT_DARK = tint('#4d6a7d'), JEANS = tint('#2b3444'), CUFF = tint('#222937'), SHOE = tint('#3a2c22'), SOLE = tint('#b7b0a2'), HAIR = tint('#17130f');
  // rings: [x, y, z, rx, rz, colour, bone, bone2?, weight2?]. axis 'y' stacks rings vertically, 'z' front to back (for shoes).
  function loft(rings, axis = 'y') {
    const base = pos.length / 3;
    for (const [x, y, z, a, b, c, b1, b2 = b1, w2 = 0] of rings) for (let i = 0; i < N; i++) {
      const t = i / N * Math.PI * 2, ca = Math.cos(t) * a, sb = Math.sin(t) * b;
      axis === 'y' ? pos.push(x + ca, y, z + sb) : pos.push(x + ca, y + sb, z);
      col.push(...c); si.push(B[b1], B[b2], 0, 0); sw.push(1 - w2, w2, 0, 0);
    }
    const flip = axis === 'y' ? rings[0][1] > rings.at(-1)[1] : rings[0][2] < rings.at(-1)[2];
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < N; i++) { const p = base + r * N + i, q = base + r * N + (i + 1) % N, a = p + N, b = q + N; flip ? idx.push(p, q, a, q, b, a) : idx.push(p, a, q, q, a, b); }
  }
  loft([[0, .83, 0, .02, .02, SHIRT_DARK, 'hips'], [0, .835, 0, .186, .13, SHIRT_DARK, 'hips'], [0, .85, 0, .187, .131, SHIRT, 'hips'], [0, .95, 0, .18, .128, SHIRT, 'hips'], [0, 1.04, 0, .167, .117, SHIRT, 'hips', 'spine', .5], [0, 1.13, .002, .16, .113, SHIRT, 'spine'], [0, 1.24, .006, .174, .121, SHIRT, 'spine'], [0, 1.34, .004, .184, .117, SHIRT, 'spine'], [0, 1.405, -.004, .172, .1, SHIRT, 'spine'], [0, 1.445, -.01, .122, .078, SHIRT, 'spine'], [0, 1.468, -.008, .068, .066, SHIRT_DARK, 'spine'], [0, 1.488, -.004, .064, .063, SHIRT_DARK, 'spine'], [0, 1.482, -.004, .052, .053, SKIN, 'spine'], [0, 1.54, .002, .05, .053, SKIN, 'head']]);
  loft([[0, 1.497, .034, .012, .014, SKIN, 'head'], [0, 1.505, .034, .034, .034, SKIN, 'head'], [0, 1.53, .02, .054, .066, SKIN, 'head'], [0, 1.57, .011, .066, .084, SKIN, 'head'], [0, 1.615, .006, .073, .092, SKIN, 'head'], [0, 1.66, .002, .073, .091, SKIN, 'head'], [0, 1.7, -.004, .06, .075, SKIN, 'head'], [0, 1.722, -.006, .02, .03, SKIN, 'head']]);
  loft([[0, 1.535, -.05, .03, .03, HAIR, 'head'], [0, 1.56, -.036, .064, .066, HAIR, 'head'], [0, 1.61, -.026, .078, .078, HAIR, 'head'], [0, 1.66, -.016, .08, .09, HAIR, 'head'], [0, 1.69, -.004, .074, .096, HAIR, 'head'], [0, 1.72, -.004, .054, .075, HAIR, 'head'], [0, 1.738, -.006, .018, .026, HAIR, 'head']]);
  loft([[0, 1.625, .092, .006, .008, SKIN, 'head'], [0, 1.6, .1, .011, .011, SKIN, 'head'], [0, 1.585, .098, .013, .009, SKIN, 'head'], [0, 1.578, .09, .006, .006, SKIN, 'head']]);
  for (const m of [1, -1]) {
    const S = m > 0 ? 'L' : 'R', arm = 'arm' + S, fore = 'fore' + S, leg = 'leg' + S, shin = 'shin' + S, foot = 'foot' + S;
    loft([[.074 * m, 1.635, -.004, .004, .008, SKIN, 'head'], [.079 * m, 1.62, -.004, .008, .016, SKIN, 'head'], [.077 * m, 1.59, 0, .006, .01, SKIN, 'head']]);
    loft([[.029 * m, 1.638, .088, .013, .005, HAIR, 'head'], [.029 * m, 1.633, .09, .014, .006, HAIR, 'head']]);
    loft([[.028 * m, 1.621, .087, .008, .005, HAIR, 'head'], [.028 * m, 1.613, .088, .008, .005, HAIR, 'head']]);
    loft([[.14 * m, 1.437, -.004, .02, .03, SHIRT, 'spine', arm, .5], [.165 * m, 1.428, -.002, .044, .054, SHIRT, 'spine', arm, .7], [.183 * m, 1.39, 0, .05, .058, SHIRT, arm], [.195 * m, 1.32, 0, .049, .056, SHIRT, arm], [.207 * m, 1.215, 0, .052, .058, SHIRT, arm], [.208 * m, 1.205, 0, .052, .058, SHIRT_DARK, arm], [.209 * m, 1.207, 0, .043, .045, SKIN, arm], [.219 * m, 1.15, 0, .041, .043, SKIN, arm, fore, .25], [.223 * m, 1.115, 0, .04, .042, SKIN, arm, fore, .75], [.228 * m, 1.05, 0, .041, .042, SKIN, fore], [.236 * m, .95, .004, .032, .033, SKIN, fore], [.24 * m, .885, .006, .025, .03, SKIN, fore], [.242 * m, .855, .01, .024, .04, SKIN, fore], [.241 * m, .8, .014, .022, .043, SKIN, fore], [.236 * m, .745, .02, .018, .036, SKIN, fore], [.23 * m, .71, .024, .008, .016, SKIN, fore]]);
    loft([[.07 * m, .95, 0, .072, .09, JEANS, 'hips'], [.08 * m, .88, -.002, .082, .1, JEANS, 'hips', leg, .6], [.092 * m, .8, 0, .085, .098, JEANS, leg], [.095 * m, .67, .002, .074, .083, JEANS, leg], [.095 * m, .54, .004, .062, .069, JEANS, leg, shin, .15], [.095 * m, .49, .004, .06, .067, JEANS, leg, shin, .5], [.095 * m, .44, 0, .059, .065, JEANS, leg, shin, .9], [.095 * m, .34, -.008, .058, .066, JEANS, shin], [.095 * m, .2, -.004, .053, .058, JEANS, shin], [.095 * m, .085, 0, .053, .06, JEANS, shin], [.095 * m, .07, 0, .053, .06, CUFF, shin], [.095 * m, .075, 0, .03, .034, CUFF, shin]]);
    loft([[.095 * m, .04, -.082, .02, .02, SHOE, foot], [.095 * m, .052, -.076, .036, .042, SHOE, foot], [.095 * m, .058, -.04, .041, .05, SHOE, foot], [.096 * m, .058, .02, .043, .05, SHOE, foot], [.099 * m, .047, .08, .047, .039, SHOE, foot], [.1 * m, .038, .135, .046, .028, SHOE, foot], [.099 * m, .032, .17, .03, .02, SHOE, foot], [.098 * m, .03, .18, .01, .01, SHOE, foot]], 'z');
    loft([[.097 * m, .012, -.088, .02, .011, SOLE, foot], [.097 * m, .012, -.08, .04, .012, SOLE, foot], [.097 * m, .012, .02, .045, .012, SOLE, foot], [.1 * m, .012, .11, .051, .012, SOLE, foot], [.099 * m, .012, .176, .03, .011, SOLE, foot], [.099 * m, .012, .186, .008, .008, SOLE, foot]], 'z');
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  const bone = Object.fromEntries(names.map(n => [n, Object.assign(new THREE.Bone(), { name: n })]));
  for (const n of names) { const p = parents[n], o = p ? joints[p] : [0, 0, 0]; bone[n].position.set(joints[n][0] - o[0], joints[n][1] - o[1], joints[n][2] - o[2]); if (p) bone[p].add(bone[n]); }
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, side: THREE.DoubleSide }));
  mesh.add(bone.hips); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(names.map(n => bone[n]))); mesh.castShadow = true; mesh.frustumCulled = false;
  const group = new THREE.Group(); group.add(mesh); group.visible = false;
  let phase = 0, moving = 0, idle = 0;
  return {
    group,
    // Limp limbs of somebody who tumbles. t: seconds since the fall, loose 0..1: how much of it shows, air: arms and legs swing wide.
    tumble(t, loose, air) {
      const w = air ? 1 : .35, a = Math.sin(t * 9), b = Math.cos(t * 7.3), up = Math.sin(Math.min(1, 1 - loose) * Math.PI); // up: knees bend on the way back to the feet
      for (const [S, o, m] of [['L', a, 1], ['R', -b, -1]]) {
        bone['leg' + S].rotation.x = loose * (-.35 + o * .7 * w) - up * 1.1; bone['leg' + S].rotation.z = m * loose * (.16 + .12 * w); bone['shin' + S].rotation.x = loose * (.55 - o * .5 * w) + up * 1.7; bone['foot' + S].rotation.x = loose * .3 - up * .6;
        bone['arm' + S].rotation.x = loose * (-1.1 + b * m * .8 * w); bone['arm' + S].rotation.z = m * (.03 + loose * (.8 + .4 * w * a)); bone['fore' + S].rotation.x = -.14 - loose * (.5 + .4 * w * o);
      }
      bone.hips.position.y = .92 - up * .3; bone.hips.rotation.y = loose * a * .25 * w; bone.spine.rotation.set(.02 + loose * (.22 + b * .15 * w) + up * .5, 0, 0); bone.head.rotation.x = loose * -.2; bone.head.rotation.y = loose * a * .4 * w; moving = 0;
    },
    settle() { for (const n of ['legL', 'legR']) bone[n].rotation.z = 0; },
    // Returns true when a foot lands.
    animate(dt, speed) {
      const run = smooth(2.2, 5, speed); moving += (Math.min(1, speed / .9) - moving) * ease(10, dt); idle += dt;
      const before = phase; phase += speed * dt / (1.42 + run * 1.75) * Math.PI * 2;
      const step = Math.floor(phase / Math.PI + .5) !== Math.floor(before / Math.PI + .5) && moving > .3;
      const swing = (.43 + run * .37) * moving, bend = (.75 + run * .85) * moving;
      let drop = -1;
      for (const [S, o] of [['L', 0], ['R', Math.PI]]) {
        const p = phase + o, thigh = -Math.sin(p) * swing - run * .16 * moving, knee = .04 + run * .22 * moving + bend * Math.max(0, Math.cos(p + .35)) ** 1.4;
        bone['leg' + S].rotation.x = thigh; bone['shin' + S].rotation.x = knee;
        const lift = thigh + knee; bone['foot' + S].rotation.x = -lift * .75 - .12 * Math.max(0, Math.sin(p)) * moving;
        drop = Math.max(drop, Math.cos(thigh) * .41 + Math.cos(lift) * .41);
        bone['arm' + S].rotation.x = Math.sin(p) * (.34 + run * .3) * moving; bone['arm' + S].rotation.z = (S === 'L' ? 1 : -1) * (.03 + run * .1);
        bone['fore' + S].rotation.x = -(.14 + run * 1.35 * moving + .16 * Math.max(0, -Math.sin(p)) * moving);
      }
      bone.hips.position.y = drop + .1 + run * moving * .035 * Math.abs(Math.cos(phase)); // the lower foot stays on the ground
      bone.hips.rotation.y = -Math.sin(phase) * .09 * moving; bone.spine.rotation.y = Math.sin(phase) * .16 * moving;
      bone.spine.rotation.x = .02 + run * .16 * moving + Math.sin(idle * 1.7) * .008; bone.head.rotation.x = -run * .1 * moving; bone.head.rotation.y = -Math.sin(phase) * .07 * moving + Math.sin(idle * .43) * .12 * (1 - moving);
      return step;
    },
  };
}

// ---------------------------------------------------------------- the module
export function build(ctx) {
  const { scene, spine, camera } = ctx, world = createWorld(ctx), person = createPerson(), sound = ctx.sound = createSound(ctx), crash = ctx.crash = createCrash(ctx);
  scene.add(person.group);
  // Road coordinates over both roads: s below -30 is KRR Road, towards Bunts Hostel.
  const { krr } = ctx, FIRST = krr ? krr.end + 22 : -END_MARGIN + 4, START_S = 24;
  const { locate, frame } = ctx.route, groundAt = (x, z) => world.ground(null, x, z);
  const spot = (s, u) => { const f = frame(s); return { x: f.x + f.nx * u, z: f.z + f.nz * u }; };
  const held = new Set(), player = ctx.player = { x: 0, z: 0, yaw: 0, speed: 0, inCar: true, s: START_S, u: -LANE, horn: false };
  const foot = { length: .5, width: .5, down: null, x: 0, z: 0, y: 0, yaw: 0, speed: 0, vx: 0, vz: 0 };
  const parked = ctx.playerVehicles = ctx.leftVehicles = []; // vehicles the player has left on the street
  let started = false, paused = false, time = 0, car = null, unstuck = 0, trapped = 0, saidEnd = 0, waiting = 0, bumps = 0, thumpWait = 0, candidate = null, cameraMode = 0;

  const meshesOf = group => { const list = []; group.traverse(o => { if (o.isMesh) list.push(o); }); return list; };
  // Body leans on its springs while the wheels stay on the road, so the body parts move into their own group.
  function makeCar(kind, options, x, z, yaw) {
    const v = createVehicle(kind, options), meshes = meshesOf(v.group), rig = new THREE.Group(), sprung = new THREE.Group(), wheels = new Set(v.wheels.map(w => w.mesh));
    for (const child of [...v.group.children]) if (!wheels.has(child)) sprung.add(child);
    v.group.add(sprung); rig.add(v.group); rig.rotation.order = 'YXZ'; for (const w of v.wheels) w.mesh.rotation.order = 'YXZ'; scene.add(rig);
    const r = v.width / 2, reach = Math.max(0, v.length / 2 - r), n = reach < .15 ? 1 : Math.ceil(reach * 2 / (r * 1.1)) + 1;
    return { ...v, options, meshes, rig, sprung, handling: HANDLING[kind], base: v.length * .62, radius: r, probes: Array.from({ length: n }, (_, i) => n === 1 ? 0 : -reach + 2 * reach * i / (n - 1)), x, z, yaw, vx: 0, vz: 0, speed: 0, slip: 0, spin: 0, steer: 0, y: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, tiltX: 0, tiltZ: 0, throttle: 0, ...WHOLE };
  }
  // Puts a vehicle back in order: on its wheels, engine running, nothing left of the last blow.
  const mend = c => { if (c.dead || c.tip) crash.repair(c); Object.assign(c, WHOLE, { roll: 0, rollV: 0 }); return c; };
  const start = spot(START_S, -LANE);
  car = makeCar('hatchback', { color: '#a81f1c', seed: 4, rider: true }, start.x, start.z, frame(START_S).yaw);

  const key = (...codes) => codes.some(c => held.has(c)) ? 1 : 0;
  const massOf = b => specOf(b.kind).mass, WALL = {}, KERB = {};
  const near = (t, b, more) => (t.x - b.x) ** 2 + (t.z - b.z) ** 2 < ((t.length + t.width + b.length + b.width) / 2 + more) ** 2 && !(b.y !== undefined && t.y !== undefined && Math.abs(t.y - b.y) > 2.6 && ctx.land?.layered?.(t.x, t.z));
  // The vehicles of the traffic that can lie within r metres, see traffic.mjs.
  const trafficNear = (x, z, r) => ctx.trafficNear ? ctx.trafficNear(x, z, r) : ctx.traffic || [];
  // Vehicles close to a body: { t, q, left }, q the physics body once there is a touch.
  function around(b, more = .5) {
    const out = []; for (const t of trafficNear(b.x, b.z, 25)) if (!t.taken && near(t, b, more)) out.push({ t, q: null }); for (const p of parked) if (p !== b && near(p, b, more)) out.push({ t: p, q: p, left: true });
    if (b !== car && player.inCar && b !== foot && near(car, b, more)) out.push({ t: car, q: car }); return out;
  }
  // Which way a push rolls a body over: 1 lifts its left side.
  const sideOf = (c, nx, nz) => { const left = nx * Math.cos(c.yaw) - nz * Math.sin(c.yaw); return Math.abs(left) > .08 ? -Math.sign(left) : c.yawRate < 0 ? -1 : 1; };
  const rolls = (c, dv, nx, nz) => classOf(c.kind) === classOf('auto') || Math.abs(nx * Math.cos(c.yaw) - nz * Math.sin(c.yaw)) > .4; // a car that runs straight into something does not fall on its side

  // Moves a vehicle out of everything it overlaps, both sides by their weight, then gives one blow for each thing it touches. Returns the deepest overlap that is still left.
  function touch(b, dt) {
    const list = around(b), hits = []; let left = 0, pressed = false; b.over = Math.max(0, b.over - dt);
    const road = spine.locate(b.x, b.z), byMedian = Math.abs(road.u) < b.length + 4 && road.s > -b.length - 4 && road.s < spine.length + b.length + 4;
    const meet = (e, nx, nz, depth, o) => {
      if (depth < 1e-4) return; const px = b.x + Math.sin(b.yaw) * o - nx * b.radius, pz = b.z + Math.cos(b.yaw) * o - nz * b.radius; let share = 1;
      if (e.t && !e.q) e.q = ctx.npc?.body(e.t) || null;
      if (e.q) { const [ax, az] = pointSpeed(b, px, pz), [bx, bz] = pointSpeed(e.q, px, pz), m = massOf(e.q); if ((ax - bx) * nx + (az - bz) * nz < -.02) share = m / (m + massOf(b)); }
      left = Math.max(left, depth); b.x += nx * depth * share; b.z += nz * depth * share; if (share < 1) { e.q.x -= nx * depth * (1 - share); e.q.z -= nz * depth * (1 - share); }
      let h = hits.find(h => h.e === e && (h.nx * nx + h.nz * nz) > .6 * Math.hypot(h.nx, h.nz)); if (!h) hits.push(h = { e, nx: 0, nz: 0, px: 0, pz: 0, w: 0, bx: 0, bz: 0 }); h.bx += nx * depth * (1 - share); h.bz += nz * depth * (1 - share); h.nx += nx * depth; h.nz += nz * depth; h.px += px * depth; h.pz += pz * depth; h.w += depth;
    };
    // Wheels go over a low kerb at a fair angle and lose some speed. At a flat angle the kerb guides them along.
    const kerb = (nx, nz, depth, o) => {
      if (b.over > 0) { b.over = .12; return; } const into = -(b.vx * nx + b.vz * nz), v = Math.hypot(b.vx, b.vz); if (into > .02 && into > v * .45) pressed = true;
      if (into > 1.6 && into > v * .22 || b.press > .3) { b.over = .12; b.press = 0; climb(b, nx, nz, Math.max(into, 0), o); } else meet(KERB, nx, nz, depth, o);
    };
    for (let pass = 0; pass < 4; pass++) {
      left = 0;
      for (const o of b.probes) {
        const fx = Math.sin(b.yaw) * o, fz = Math.cos(b.yaw) * o; // the body itself moves with every touch
        for (const e of list) boxHit(e.q || e.t, b.x + fx, b.z + fz, b.radius, (nx, nz, d) => meet(e, nx, nz, d, o));
        if (byMedian) world.medianHit(b.x + fx, b.z + fz, b.radius, spine.locate(b.x + fx, b.z + fz), (nx, nz, d) => kerb(nx, nz, d, o));
        world.statics(b.x + fx, b.z + fz, b.radius, (nx, nz, d, low) => low ? kerb(nx, nz, d, o) : meet(WALL, nx, nz, d, o));
      }
      if (left < .002) break;
    }
    b.press = pressed ? b.press + dt : 0; for (const h of hits) blow(b, h); return left;
  }
  function blow(b, { e, nx, nz, px, pz, w, bx, bz }) {
    const l = Math.hypot(nx, nz) || 1; let wall = !e.q; nx /= l; nz /= l; px /= w; pz /= w; const vx = b.vx, vz = b.vz; let r;
    if (e.q) { const w = b.yawRate; r = collide(b, e.q, nx, nz, px, pz); if (r && e.t.parked && !e.t.npc && r.dvb < .35) { b.vx = vx; b.vz = vz; b.yawRate = w; b.x += bx; b.z += bz; r = collide(b, null, nx, nz, px, pz, { bounce: 0 }); wall = true; e = { t: e.t }; } } // its brakes hold it: a wall after all
    else { const v = e.t?.speed || 0, mx = Math.sin(e.t?.yaw || 0) * v, mz = Math.cos(e.t?.yaw || 0) * v; b.vx -= mx; b.vz -= mz; r = collide(b, null, nx, nz, px, pz, { bounce: .05, rub: e === KERB ? .1 : .25 }); b.vx += mx; b.vz += mz; } // a vehicle without a body of its own is a wall that moves
    if (!r) return;
    if (e.q === car) hurt(r.dvb, -nx, -nz, px, pz, r.closing, e, car.vx, car.vz); else if (e.left) knock(e.q, r.dvb, -nx, -nz, px, pz); else if (e.q) ctx.npc.struck(e.t, e.q, r.dvb, { px, pz, nx, nz, by: 'player' });
    if (r.closing > 3 && (wall || e.left)) ctx.crashed?.({ x: px, z: pz, v: r.closing, by: 'player' });
    b === car && player.inCar ? hurt(r.dva, nx, nz, px, pz, r.closing, e, vx, vz) : knock(b, r.dva, nx, nz, px, pz);
  }
  function climb(b, nx, nz, into, o) {
    const s = specOf(b.kind), dv = Math.min(into, into * (s.fall ? .42 : { small: .35, medium: .24, heavy: .1 }[s.cls]) + .2, s.fall ? 9 : classOf(b.kind).wreckAt * .9), vx = b.vx, vz = b.vz; b.vx += nx * dv; b.vz += nz * dv;
    if (b === car && player.inCar) { hurt(dv, nx, nz, b.x + Math.sin(b.yaw) * o, b.z + Math.cos(b.yaw) * o, into, KERB, vx, vz); b.pitchV -= clamp(into * .16, .3, 1.5) * Math.sign(o || 1); shake(clamp(into * .05, .05, .4)); }
  }

  // What a blow does to the player's vehicle: a shake, a moment of weak steering, a dead engine, or a fall. (vx, vz) is the speed before it.
  function hurt(dv, nx, nz, px, pz, closing, e, vx, vz) {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), side = nx * fz - nz * fx, v = e === KERB ? closing * .4 : Math.max(dv, closing * .3); car.shock += dv; // one crash is often several blows in a row
    if (v > 1.6 && e !== KERB) crash.hit(car, { x: px, z: pz, nx, nz, v });
    if (closing > 3 && e.t && e.t !== car && !e.left && !e.t.parked) crash.say(e.t.id ?? 0, e.t.x, 2.1 + (e.t.y || 0), e.t.z);
    if (closing > 1.5) { bumps++; if (thumpWait <= 0) { v > 5 ? sound.crunch(v, car.kind) : sound.thump(v); thumpWait = .25; } }
    if (dv > .4 && e !== KERB) { car.pitchV -= (nx * fx + nz * fz) * clamp(dv, 0, 9) * .04; car.rollV -= side * clamp(dv, 0, 9) * (car.handling.tilt < 0 ? .5 : .07); } if (dv > 1.5) shake(clamp(dv / 13, 0, 1));
    if (car.tip) return; const c = classOf(car.kind), hard = car.shock, what = outcome(car.kind, hard); if (what === 'none' || what === 'bump') return;
    car.daze = Math.max(car.daze, clamp(.2 + 1.6 * (hard / c.wreckAt - .5), .2, 1.1)); if (what === 'spin' || car.dead && what === 'wreck') return;
    if (specOf(car.kind).fall) return throwRider(vx, vz, hard, sideOf(car, nx, nz));
    if (what === 'flip' && rolls(car, hard, nx, nz)) { car.tip = startTip(sideOf(car, nx, nz), hard, car.kind); ctx.notice?.('Turned over'); } else if (!car.dead) ctx.notice?.('Engine stopped');
    car.dead = true; car.downFor = 0; car.throttle = 0;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), shake = k => { if (!calm.matches) view.shake = Math.max(view.shake, k); };
  // A blow to a vehicle nobody sits in.
  function knock(c, dv, nx, nz, px, pz) {
    if (!c.loose && dv < .3) { c.vx = c.vz = c.yawRate = 0; poseCar(c, .2); return; } c.loose = true; if (dv > 1.5 && c !== car) sound.at?.('crash', c.x, c.z, Math.min(1, dv / 12), c.kind); if (dv > 1.6 && px !== undefined) crash.hit(c, { x: px, z: pz, nx, nz, v: dv });
    if (!c.tip && (specOf(c.kind).fall ? dv > 1.6 : outcome(c.kind, dv) === 'flip' && rolls(c, dv, nx, nz))) c.tip = startTip(sideOf(c, nx, nz), dv, c.kind);
  }
  ctx.pushLeft = (b, body, dv, { nx, nz, px, pz } = {}) => {
    if (!parked.includes(b)) return; if (body && body !== b) { b.vx = body.vx; b.vz = body.vz; b.yawRate = body.yawRate || 0; b.x = body.x; b.z = body.z; b.yaw = body.yaw; } const v = Math.hypot(b.vx, b.vz) || 1; knock(b, dv, nx ?? b.vx / v, nz ?? b.vz / v, px, pz);
  };
  // Traffic that runs into the player. n points from the traffic body to the player. The caller goes on with its own body.
  ctx.hitPlayer = (body, { nx, nz, px, pz, t }) => {
    if (!started || waiting) return null;
    if (player.inCar) { const vx = car.vx, vz = car.vz, r = collide(car, body, nx, nz, px, pz); if (r) hurt(r.dva, nx, nz, px, pz, r.closing, { t }, vx, vz); return r; }
    if (foot.down) return null; const [bx, bz] = pointSpeed(body, px, pz), closing = (bx - foot.vx) * nx + (bz - foot.vz) * nz; if (closing <= .3) return null;
    if (closing < 2) { foot.vx += nx * closing; foot.vz += nz * closing; } else { const v = Math.min(closing * .7, 6); tumble(nx * v, nz * v, closing); sound.thump(3); }
    body.vx -= nx * closing * .04; body.vz -= nz * closing * .04; return { closing, dva: closing, dvb: closing * .04 };
  };
  // The person is thrown, slides, lies for a moment and gets up again. a: how far the body has turned over forwards, h: height over the ground.
  function tumble(vx, vz, hard, from = null) {
    if (Math.hypot(vx, vz) > .8) foot.yaw = Math.atan2(vx, vz); foot.vx = vx; foot.vz = vz; foot.speed = 0; foot.down = { t: 0, h: .1, up: 1.7 + Math.min(hard, 12) * .14, a: .25, rate: 4 + Math.min(hard, 12) * .25, air: true, stand: 0, goal: 0, from };
  }
  function throwRider(vx, vz, hard, side) {
    const v = Math.hypot(vx, vz), k = v > .1 ? Math.min(v * .75, 8) / v : 0, c = car; Object.assign(c, { tip: startTip(side, hard, c.kind), loose: true, steer: 0, throttle: 0, braking: false, daze: 0 });
    setRider(c, false); parked.push(c); player.inCar = false; person.group.visible = true; Object.assign(foot, { x: c.x, z: c.z, y: c.y, yaw: c.yaw }); tumble(vx * k, vz * k, hard, c); trim(); sound.at?.('fall', c.x, c.z, Math.min(1, hard / 10)); ctx.notice?.('You fell off');
  }
  function fallStep(dt) {
    const d = foot.down; d.t += dt; const vx = foot.vx, vz = foot.vz;
    if (d.air) { d.up -= 9.8 * dt; d.h += d.up * dt; d.a += d.rate * dt; if (d.h <= 0) { d.h = 0; foot.vx *= .72; foot.vz *= .72; sound.thump(1.5); if (d.up < -2) d.up *= -.28; else { d.air = false; d.goal = Math.PI / 2 + Math.PI * Math.round((d.a + d.rate * .08 - Math.PI / 2) / Math.PI); } } }
    else { const v = Math.hypot(vx, vz), k = v > 0 ? Math.max(0, 1 - 6.5 * dt / v) : 0; foot.vx *= k; foot.vz *= k; if (!d.stand) d.a += (d.goal - d.a) * ease(9, dt); if (d.t > 1.7 && v < .3 || d.t > 3.2) { if (!d.stand) d.flat = d.a; d.stand += dt / .9; const upright = Math.PI * 2 * Math.round(d.flat / (Math.PI * 2)); d.a = d.flat + (upright - d.flat) * smooth(0, 1, d.stand); } }
    foot.x += foot.vx * dt; foot.z += foot.vz * dt; contain(foot, dt); pushOut(foot, .28 + .17 * (1 - Math.min(1, d.stand)), d.from);
    if ((vx - foot.vx) ** 2 + (vz - foot.vz) ** 2 > 4 && d.air && d.rate > 0) { d.rate *= -.5; foot.vx -= vx * .15; foot.vz -= vz * .15; } // stopped by a wall: falls back from it
    foot.speed = 0;
    if (d.stand >= 1) { foot.down = null; foot.vx = foot.vz = 0; rise(); if (d.from && parked.includes(d.from)) ctx.notice?.(ctx.touching ? 'Get back on with the door button, or tap the lane button' : 'Press E beside it to get back on, or R to go to the road', { time: 4 }); }
  }
  const rise = () => { person.settle(); person.group.rotation.x = 0; };

  // Pushes the person on foot out of whatever they stand in. except: the bike they just fell from.
  function pushOut(body, radius, except = null) {
    const boxes = around(body, 1); let left = 0;
    const hit = (nx, nz, depth) => { left = Math.max(left, depth); body.x += nx * depth; body.z += nz * depth; const into = body.vx * nx + body.vz * nz; if (into < 0) { body.vx -= nx * into; body.vz -= nz * into; } };
    for (let pass = 0; pass < 4; pass++) { left = 0; for (const { t } of boxes) if (t !== except) boxHit(t, body.x, body.z, radius, hit); world.statics(body.x, body.z, radius, hit, true); if (left < .002) break; }
    return left;
  }
  // A vehicle that slides without anybody in control.
  function slide(c, dt) { const moves = slideFree(c, dt), turns = c.tip ? stepTip(c.tip, dt) : false; c.shock *= Math.exp(-7 * dt); contain(c, dt); touch(c, dt); c.speed = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw); c.slip = Math.abs(c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw)); c.spin += c.speed * dt; return moves || turns; }
  function moveLeft(dt) {
    for (const c of [...parked]) if (c.loose) { const n = Math.max(1, Math.ceil(Math.hypot(c.vx, c.vz) * dt / MAX_STEP)); let on = false; for (let i = 0; i < n; i++) on = slide(c, dt / n); if (!on) { c.loose = false; c.vx = c.vz = c.speed = c.yawRate = 0; } poseCar(c, dt); }
  }
  // Soft limits: outward speed fades and the body is eased back in.
  function contain(body, dt) {
    const o = world.outside(body.x, body.z, spine.locate(body.x, body.z)); if (!o) return;
    // Thick going rather than a wall: it takes about two metres to stop a car.
    const out = -(body.vx * o.nx + body.vz * o.nz), stop = out > 0 ? out * clamp(dt * (2.5 + o.d * 4), 0, 1) : 0, back = o.d > 3 ? o.d - 3 + dt : o.d * ease(1.6, dt);
    if (out > 5 && body === car && player.inCar && time > saidEnd) { saidEnd = time + 8; ctx.notice?.('The road ends here'); }
    body.vx += o.nx * stop; body.vz += o.nz * stop; body.x += o.nx * back; body.z += o.nz * back;
  }

  function driveStep(dt) {
    if (car.dead || car.tip) { slide(car, dt); car.steer *= Math.exp(-4 * dt); car.braking = false; return; }
    car.daze = Math.max(0, car.daze - dt); car.shock *= Math.exp(-7 * dt); const hold = 1 - smooth(0, .5, car.daze); // 0: thrown off line, the driver can do little
    const h = car.handling, gas = key('KeyW', 'ArrowUp'), back = key('KeyS', 'ArrowDown'), hand = key('Space'), steerInput = ctx.touchSteer || key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight');
    let fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), v = car.vx * fx + car.vz * fz, side = car.vx * fz - car.vz * fx; // side > 0 is a slide to the left
    const before = v, lock = h.steer * (.3 + .7 * hold) / (1 + (Math.abs(v) / 9) ** 1.7); car.steer += (steerInput * lock - car.steer) * ease(steerInput ? 7 : 11, dt);
    let push = 0;
    if (gas) push = v < -.3 ? h.brake : h.push * Math.max(0, 1 - (Math.max(0, v) / h.top) ** 1.7);
    if (back) push = v > .4 ? -h.brake : -h.push * .7 * Math.max(0, 1 - Math.max(0, -v) / h.reverse);
    v += push * dt; car.throttle = gas;
    const resist = (gas || back ? .05 : .5 + Math.abs(v) * .045) + hand * 5.5; v -= Math.sign(v) * Math.min(Math.abs(v), resist * dt);
    // Bicycle model, limited by tyre grip. The handbrake frees the back of the car.
    const gripNow = hand ? h.grip * .42 : h.grip, most = (h.grip * (hand ? 1.75 : 1.25)) / Math.max(2, Math.abs(v)), yawRate = clamp(v / car.base * Math.tan(car.steer) * (hand && Math.abs(v) > 4 ? 1.55 : 1), -most, most);
    car.yaw += (yawRate + car.yawRate) * dt; car.yawRate *= Math.exp(-(classOf(car.kind).spinEase + 5 * hold) * dt); const vx = fx * v + fz * side, vz = fz * v - fx * side;
    fx = Math.sin(car.yaw); fz = Math.cos(car.yaw); v = vx * fx + vz * fz; side = vx * fz - vz * fx;
    const settle = Math.min(Math.abs(side) * (hand ? 2 : 11), gripNow * 1.35) * (.3 + .7 * hold) * dt; side -= Math.sign(side) * Math.min(Math.abs(side), settle);
    car.slip = Math.abs(side); car.vx = fx * v + fz * side; car.vz = fz * v - fx * side;
    const ax = car.x, az = car.z; car.x += car.vx * dt; car.z += car.vz * dt;
    contain(car, dt); const left = touch(car, dt); if (!player.inCar) return;
    trapped = left > .12 ? trapped + dt : 0; if (left > .12) { if (trapped > .1) { car.vx *= .5; car.vz *= .5; } if (left < .6) { car.x = ax; car.z = az; } }
    if (trapped > .8) { unstuck++; trapped = 0; toLane(); return; }
    car.speed = car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw); car.spin += car.speed * dt;
    const along = clamp((car.speed - before) / dt, -14, 9), across = clamp(car.speed * yawRate, -12, 12);
    // Springs: nose dips under braking, body leans out of the turn (two wheelers lean in).
    car.pitchV += (-along * .0042 - car.pitch) * 90 * dt - car.pitchV * 11 * dt; car.pitch = clamp(car.pitch + car.pitchV * dt, -.09, .09);
    car.rollV += (across * .0052 * h.tilt - car.roll) * 80 * dt - car.rollV * 11 * dt; car.roll = clamp(car.roll + car.rollV * dt, h.tilt < 0 ? -.6 : -.1, h.tilt < 0 ? .6 : .1);
    car.braking = !!(back && car.speed > .3) || !!(gas && car.speed < -.3) || !!hand;
  }

  function walkStep(dt) {
    if (foot.down) return fallStep(dt);
    const ahead = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown'), left = key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight'), moving = ahead || left, pace = moving ? key('ShiftLeft', 'ShiftRight') ? 5.4 : 1.75 : 0;
    if (moving) { const want = view.yaw + Math.atan2(left, ahead); foot.yaw = turn(foot.yaw + turn(want - foot.yaw) * ease(9, dt)); }
    const k = ease(moving ? 8 : 12, dt); foot.vx += (Math.sin(foot.yaw) * pace - foot.vx) * k; foot.vz += (Math.cos(foot.yaw) * pace - foot.vz) * k;
    const ax = foot.x, az = foot.z; foot.x += foot.vx * dt; foot.z += foot.vz * dt; contain(foot, dt); const over = pushOut(foot, .28);
    if (over > .1) { trapped += dt; if (trapped > .8) { unstuck++; trapped = 0; toLane(); return; } } else trapped = 0;
    foot.speed = Math.min(Math.hypot(foot.vx, foot.vz), Math.hypot(foot.x - ax, foot.z - az) / dt);
  }

  function simulate(dt) {
    const me = player.inCar ? car : foot, n = Math.max(1, Math.ceil(Math.hypot(me.vx, me.vz) * dt / MAX_STEP)), h = dt / n;
    for (let i = 0; i < n; i++) player.inCar ? driveStep(h) : walkStep(h);
    if (![car.x, car.z, car.yaw, car.vx, car.vz, foot.x, foot.z, car.yawRate].every(Number.isFinite)) { unstuck++; for (const k of ['x', 'z', 'yaw', 'vx', 'vz']) for (const b of [car, foot]) if (!Number.isFinite(b[k])) b[k] = 0; toLane(); }
  }

  // Puts the player in the car, in a lane, at the nearest free spot.
  // Back to the lane on a side road, d metres from MG Road.
  function toRoad(b, d, u) {
    const way = u < 0 ? 0 : Math.PI; let at = clamp(d, b.first, b.limit - 6);
    for (const o of [0, 6, -6, 12, -12, 18, -18]) { const [x, z] = b.at(at + o, u); if (at + o > b.first - 2 && at + o < b.limit && !(ctx.traffic || []).some(t => !t.taken && Math.hypot(t.x - x, t.z - z) < (t.length + car.length) / 2 + 1)) { at += o; break; } }
    const f = b.frame(at), [x, z] = b.at(at, u); down = b; Object.assign(car, { x, z, yaw: f.yaw + way, vx: 0, vz: 0, speed: 0, steer: 0, slip: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, braking: false }); settle(); seat();
  }
  // Height of the car on the road it was put on, which may run over or below another one.
  let down = null; const settle = always => { const f = () => { car.y = groundAt(car.x, car.z); car.frontY = null; }; if (down?.own) down.own(f); else if (always) f(); eye.y = car.y; };
  function toLane(s, u) {
    if (s === undefined) { const h = player.inCar ? car : foot; for (const b of ctx.roads) if (b.holds(h.x, h.z)) { const q = b.locate(h.x, h.z); return toRoad(b, q.d, q.u < 0 ? -b.lane : b.lane); } }
    down = null; const here = player.inCar ? car : foot, q = locate(here.x, here.z); s = clamp(s ?? q.s, FIRST, spine.length + END_MARGIN - 4);
    const given = u !== undefined; u ??= q.u < 0 ? -LANE : LANE; const heading = u < 0 ? 0 : Math.PI;
    let at = s;
    if (!given) for (const d of [0, 7, -7, 14, -14, 21, -21, 28]) { const p = spot(s + d, u); if (s + d > FIRST && s + d < spine.length + 20 && !(ctx.traffic || []).some(t => !t.taken && Math.hypot(t.x - p.x, t.z - p.z) < (t.length + car.length) / 2 + 1)) { at = s + d; break; } }
    const f = frame(at); Object.assign(car, { x: f.x + f.nx * u, z: f.z + f.nz * u, yaw: f.yaw + heading, vx: 0, vz: 0, speed: 0, steer: 0, slip: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, braking: false });
    seat();
  }
  function seat() {
    const i = parked.indexOf(car); if (i >= 0) { parked.splice(i, 1); setRider(car, true); }
    player.inCar = true; person.group.visible = false; trapped = 0; view.yaw = car.yaw; view.lookYaw = view.lookPitch = 0; foot.down = null; rise(); mend(car);
  }

  // ---- getting in and out
  function freeSpot(x, z) { let ok = true; const no = () => { ok = false; }; world.statics(x, z, .3, no, true); for (const { t } of around({ x, z, length: .6, width: .6 })) boxHit(t, x, z, .3, no); return ok; }
  function leaveCar() {
    if (Math.abs(car.speed) > 3) return;
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), gap = car.width / 2 + .5;
    // Right-hand drive: try the driver's door first, then the kerb side, then behind and in front.
    const spots = [[-gap, .3], [gap, .3], [0, -car.length / 2 - .6], [0, car.length / 2 + .6]].map(([l, a]) => [car.x + fz * l + fx * a, car.z - fx * l + fz * a]), spot = spots.find(p => freeSpot(...p)) || spots[0];
    Object.assign(foot, { x: spot[0], z: spot[1], y: car.y, yaw: car.yaw, vx: 0, vz: 0, speed: 0 }); Object.assign(car, { vx: 0, vz: 0, speed: 0, steer: 0, throttle: 0, braking: false }); car.setBrake(false);
    car.loose = !!car.tip && !car.tip.done; setRider(car, false); parked.push(car); player.inCar = false; person.group.visible = true; view.yaw = car.yaw; view.lookYaw = view.lookPitch = 0;
  }
  function edgeDistance(b) { const dx = foot.x - b.x, dz = foot.z - b.z, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - b.length / 2), Math.max(0, Math.abs(dx * fz - dz * fx) - b.width / 2)); }
  function findVehicle() {
    let best = null, near = 1.8;
    for (const list of [parked, trafficNear(foot.x, foot.z, 15)]) for (const b of list) { if (b.taken || b.fallen || b.wrecked || Math.abs(b.speed || 0) > .6 || !(parked.includes(b) || kindOf(b))) continue; const d = edgeDistance(b) - (b === car ? .3 : 0); if (d < near) { near = d; best = b; } }
    return best;
  }
  const kindOf = t => HANDLING[t.kind] ? t.kind : null;
  // Two-wheelers show a rider only while ridden. Swapping geometry keeps the object, so its dents stay.
  function setRider(c, rider) {
    if (c.handling.tilt > 0 || c.options.rider === rider) return; c.options = { ...c.options, rider };
    const other = meshesOf(createVehicle(c.kind, c.options).group); if (other.length === c.meshes.length) c.meshes.forEach((m, k) => { m.geometry = other[k].geometry; });
  }
  function enterVehicle(b) {
    const i = parked.indexOf(b);
    if (i >= 0) { parked.splice(i, 1); car = mend(b); setRider(car, true); }
    else { // borrowed from the traffic: the original disappears and the player drives a copy
      car = makeCar(b.kind, { color: b.color, seed: b.seed ?? 1, plate: b.plate, rider: true }, b.x, b.z, b.yaw);
      if (b.parked) {
        b.taken = true; if (b.draw) b.draw = [];
        const own = ctx.colliders.findIndex(c => c.pts && Math.hypot(c.pts.reduce((n, p) => n + p[0], 0) / c.pts.length - b.x, c.pts.reduce((n, p) => n + p[1], 0) / c.pts.length - b.z) < .05); if (own >= 0) ctx.colliders.splice(own, 1);
      } else { b.active = false; b.retry = 12; const at = ctx.traffic.indexOf(b); if (at >= 0) ctx.traffic.splice(at, 1); }
      world.refresh(); let boxedIn = false; world.statics(b.x, b.z, car.radius, () => { boxedIn = true; });
      if (boxedIn) { const stop = nearestStop(b.x, b.z); if (stop.road !== 'route') toRoad(stop.road, stop.d, -stop.road.lane); else { const q = locate(b.x, b.z), side = Math.sign(q.u), f = frame(q.s), u = side * 5.9; Object.assign(car, { x: f.x + f.nx * u, z: f.z + f.nz * u, yaw: f.yaw + (side > 0 ? Math.PI : 0) }); } } // rolled out of a tight row
    }
    player.inCar = true; trapped = 0; person.group.visible = false; view.yaw = car.yaw; view.lookYaw = view.lookPitch = 0;
    trim();
  }
  function trim() { while (parked.length > 6) scene.remove(parked.shift().rig); }

  // ---- camera
  const view = { yaw: car.yaw, lookYaw: 0, lookPitch: 0, sinceDrag: 9, reach: 5.6, fov: camera.fov, intro: 1, shake: 0, low: 0 };
  function clearReach(tx, tz, dx, dz, length) {
    let best = length;
    for (const w of world.wallsNear(tx, tz)) { if ((w.x - tx) ** 2 + (w.z - tz) ** 2 > (w.reach + length + 1) ** 2) continue; const t = segmentHit(w.pts, tx, tz, tx + dx * (length + .5), tz + dz * (length + .5)); if (t < 1) best = Math.min(best, t * (length + .5) - .5); }
    return Math.max(.5, best);
  }
  function aimCamera(dt) {
    if (ctx.testCamera) return; view.shake *= Math.exp(-4.5 * dt); view.low += ((foot.down ? 1 : 0) - view.low) * ease(5, dt);
    view.sinceDrag += dt; const v = Math.abs(car.speed); let wantFov = 60, tx, ty, tz, yaw, pitch, reach, shoulder = 0;
    if (player.inCar) {
      // Follow the way the car travels a little, so slides show the side of the car.
      const travel = car.speed > 5 ? turn(Math.atan2(car.vx, car.vz) - car.yaw) * .35 : 0; view.yaw = turn(view.yaw + turn(car.yaw + travel - view.yaw) * ease(3.2 + v * .1, dt));
      if (view.sinceDrag > 1.6) { const k = ease(v > 2 ? 2.4 : .6, dt); view.lookYaw -= view.lookYaw * k; view.lookPitch -= view.lookPitch * k; }
      wantFov = 61 + smooth(6, 31, v) * 10;
      if (cameraMode === 1 && started && !car.tip) {
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), bike = car.handling.tilt < 0, flatNose = /bus|auto|truck/.test(car.kind), forward = bike ? .34 : flatNose ? car.length / 2 + .08 : car.length * .16, up = car.y + (bike ? 1.52 : car.height * (flatNose ? .7 : .84)); setFov(wantFov, dt);
        camera.position.set(car.x + fx * forward, up, car.z + fz * forward); const a = car.yaw + view.lookYaw, p = -.045 - car.pitch * .5 + view.lookPitch;
        camera.lookAt(car.x + fx * forward + Math.sin(a) * Math.cos(p), up + Math.sin(p), car.z + fz * forward + Math.cos(a) * Math.cos(p)); camera.rotateZ(-car.roll * .4); view.intro = 0; jolt(); return;
      }
      tx = car.x; tz = car.z; ty = car.y + Math.max(1.15, car.height * .8); yaw = view.yaw + view.lookYaw; pitch = .2 + view.lookPitch; reach = 1.7 + car.length * .95 + v * .035;
    } else {
      // On foot the view turns slowly towards the walking direction.
      if (foot.speed > .5 && view.sinceDrag > 1.2) { const d = turn(foot.yaw - view.yaw); if (Math.abs(d) < 2.4) view.yaw = turn(view.yaw + d * ease(.9, dt)); }
      tx = foot.x; tz = foot.z; ty = foot.y + 1.5 - view.low * .5; yaw = view.yaw; pitch = .1 + view.low * .16 + view.lookPitch; reach = 2.7 + view.low * 2.4; shoulder = .42 * (1 - view.low); wantFov = 60 + smooth(2, 5, foot.speed) * 4;
    }
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw); // from the target back to the camera
    if (shoulder) { const side = clearReach(tx, tz, dz, -dx, shoulder + .2) - .2; tx += dz * Math.max(0, side); tz -= dx * Math.max(0, side); }
    const free = clearReach(tx, tz, dx, dz, reach); view.reach += (free - view.reach) * (free < view.reach ? ease(22, dt) : ease(3, dt)); view.reach = Math.min(view.reach, free + .3);
    const flat = view.reach * Math.cos(pitch), squeeze = clamp(1 - view.reach / reach, 0, 1);
    let x = tx + dx * flat, y = Math.max(groundAt(tx + dx * flat, tz + dz * flat) + .45, ty + Math.sin(pitch) * view.reach + squeeze * .7), z = tz + dz * flat, ax = tx - dx * 3, ay = ty + .12 - Math.sin(pitch) * 1.2, az = tz - dz * 3;
    // Before the start the camera waits low beside the car, then glides behind it.
    if (view.intro > 0) {
      if (started) view.intro = Math.max(0, view.intro - dt / 1.3);
      const k = smooth(0, 1, view.intro), f = Math.sin(car.yaw), g = Math.cos(car.yaw), put = (a, b) => a + (b - a) * k; // left of the car is (g, -f)
      x = put(x, car.x - f * 6.4 + g * .7); y = put(y, car.y + 1.35); z = put(z, car.z - g * 6.4 - f * .7); ax = put(ax, car.x + f * 6 + g * 2.3); ay = put(ay, car.y + 1.75); az = put(az, car.z + g * 6 - f * 2.3); wantFov = put(wantFov, 52);
    }
    setFov(wantFov, dt); camera.position.set(x, y, z); camera.lookAt(ax, ay, az); jolt();
  }
  function jolt() { const k = view.shake; if (k < .01) return; camera.position.x += Math.sin(time * 61) * .16 * k; camera.position.y += Math.sin(time * 73 + 1) * .13 * k; camera.rotateZ(Math.sin(time * 47) * .022 * k); }
  function setFov(want, dt) { view.fov += (want - view.fov) * ease(3, dt); if (Math.abs(camera.fov - view.fov) > .01) { camera.fov = view.fov; camera.updateProjectionMatrix(); } }

  // ---- place the meshes
  const poseCar = (c, dt) => seenFrom(c.y, () => poseNow(c, dt));
  function poseNow(c, dt) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), a = c.length * .32, w = c.width * .42, at = (l, f) => { const x = c.x + fz * l + fx * f, z = c.z - fx * l + fz * f; return groundAt(x, z); };
    const fl = at(w, a), fr = at(-w, a), bl = at(w, -a), br = at(-w, -a), k = ease(16, dt), front = (fl + fr) / 2, step = c.frontY === null ? 0 : front - c.frontY; c.frontY = front;
    // The front wheels run up or down a kerb within one frame.
    if (c === car && player.inCar && !c.tip && Math.abs(step) > .07 && Math.abs(step) < .45 && Math.abs(c.speed) > 1.5 && dt < .06) { const v = Math.abs(c.speed); c.pitchV -= Math.sign(step) * clamp(v * .09, .2, 1); shake(clamp(v * .018, .04, .25)); if (thumpWait <= 0) { sound.thump(v * .35); thumpWait = .2; } if (step > 0 && !c.over) { const less = 1 - clamp(step * .55, 0, .14); c.vx *= less; c.vz *= less; } }
    const roll = c.tip?.angle || 0, wide = c.width / 2 * (specOf(c.kind).fall ? .55 : 1), sn = Math.sin(roll), cs = Math.cos(roll), lift = roll ? -Math.min(-Math.abs(sn) * wide, -Math.abs(sn) * wide + cs * c.height) : 0, shift = sn * c.height / 2;
    c.y += ((fl + fr + bl + br) / 4 - c.y) * k; c.tiltX += (Math.atan2(bl + br - fl - fr, 4 * a) - c.tiltX) * k; c.tiltZ += (Math.atan2(fl + bl - fr - br, 4 * w) - c.tiltZ) * k;
    c.rig.position.set(c.x + fz * shift, c.y + lift, c.z - fx * shift); c.rig.rotation.set(c.tiltX, c.yaw, c.tiltZ + roll + (c.handling.tilt < 0 ? c.roll : 0));
    c.sprung.rotation.set(c.pitch, 0, c.handling.tilt < 0 ? 0 : c.roll); c.setBrake(!!c.braking);
    for (const wheel of c.wheels) { wheel.mesh.rotation.x = (c.spin / wheel.radius) % (Math.PI * 2); wheel.mesh.rotation.y = wheel.steer ? c.steer : 0; }
  }
  const mode = () => !player.inCar ? foot.down ? 'thrown' : 'foot' : car.tip ? 'flip' : car.dead ? 'wreck' : car.daze > 0 ? 'spin' : 'drive';
  let named = null; // the name of the place, asked again after every metre
  function publish() {
    const me = player.inCar ? car : foot, q = locate(me.x, me.z);
    if (!named || Math.abs(me.x - named.x) + Math.abs(me.z - named.z) > 1 || Math.abs((me.y || 0) - named.y) > .5) named = { x: me.x, z: me.z, y: me.y || 0, place: ctx.roads.reduce((found, b) => found || b.place(me.x, me.z), null) };
    Object.assign(player, { state: mode(), kind: player.inCar ? car.kind : null, vx: me.vx, vz: me.vz, place: named.place, x: me.x, z: me.z, y: me.y, yaw: turn(me.yaw), speed: me.speed, s: q.s, u: q.u, horn: started && !paused && !!key('KeyH') && player.inCar, length: player.inCar ? car.length : .5, width: player.inCar ? car.width : .5 });
    return q;
  }
  function advance(dt) {
    eye.y = player.inCar ? car.y : foot.y;
    world.refresh(); thumpWait -= dt; crash.update(dt, player.inCar ? car : null);
    if (started && !waiting) { simulate(dt); moveLeft(dt); } const q = publish(); if (!car.loose) poseCar(car, dt);
    // Nobody stays stuck: the way back is offered after two seconds and again later.
    if (player.inCar && (car.dead || car.tip)) { const was = car.downFor; car.downFor += dt; if (Math.floor((was - 2) / 7) !== Math.floor((car.downFor - 2) / 7)) ctx.notice?.(ctx.touching ? 'Tap the lane button to get back on the road' : 'Press R to get back on the road', { time: 5 }); }
    if (!player.inCar) {
      const d = foot.down; foot.y += (groundAt(foot.x, foot.z) - foot.y) * ease(14, dt); person.group.rotation.y = foot.yaw; candidate = d ? null : findVehicle();
      if (d) { // turns about the hips
        const k = Math.min(1, d.stand), hip = d.h + .17 + .75 * Math.abs(Math.cos(d.a)), out = .92 * Math.sin(d.a); person.group.rotation.x = d.a; person.group.position.set(foot.x - Math.sin(foot.yaw) * out, foot.y + hip - .92 * Math.cos(d.a), foot.z - Math.cos(foot.yaw) * out); person.tumble(d.t, 1 - smooth(0, 1, k), d.air);
      } else { person.group.position.set(foot.x, foot.y, foot.z); if (person.animate(dt, foot.speed)) sound.step(); }
    } else candidate = null;
    sound.update(car, player.inCar, car.throttle, car.slip, player.horn);
  }

  // ---- input
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyR', 'KeyC', 'KeyH', 'KeyM', 'KeyT', 'KeyV', 'KeyN', 'Escape']);
  function press(code) {
    if (!started && !hud.atlas.isOpen) return;
    if (hud.atlas.isOpen) { if (code === 'Escape' || code === 'KeyM') setMap(false); return; }
    if (code === 'Escape') return setPaused(!paused);
    if (paused || held.has(code)) return; held.add(code);
    if (code === 'KeyE') { if (player.inCar) leaveCar(); else if (!foot.down) { const b = findVehicle(); if (b) enterVehicle(b); } }
    if (code === 'KeyR') toLane(); if (code === 'KeyC' && player.inCar) cameraMode = 1 - cameraMode; if (code === 'KeyM') return setMap(true); if (code === 'KeyT') ctx.effects?.nextTime(); if (code === 'KeyV') ctx.effects?.toggleRain(); if (code === 'KeyN') ctx.effects?.toggleLights();
  }
  const release = code => held.delete(code);
  // The full map holds the game. Closing it goes back to where it was opened from: the start panel, the pause panel or the road.
  let before = false;
  function setMap(on) { if (on === hud.atlas.isOpen) return; held.clear(); if (on) { before = paused; paused = true; sound.quiet(true); } else { paused = before; sound.quiet(before); } hud.showMap(on, player); }
  // Every place a car can be put, about each 4 m: the roads by d, and KRR Road with MG Road by s.
  let stops = null;
  function nearestStop(x, z) {
    if (!stops) { stops = []; for (let s = FIRST + 4; s <= spine.length + END_MARGIN - 8; s += 4) { const f = frame(s); stops.push([f.x, f.z, 'route', s]); } for (const b of ctx.roads) for (let d = b.first; d <= b.limit - 6; d += 4) stops.push([...b.at(d, 0), b, d]); }
    let far = 1e18, hit = null; for (const p of stops) { const l = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (l < far) { far = l; hit = p; } }
    const [px, pz, road, d] = hit, name = road === 'route' ? placeAt(d) : road.name === 'branch' ? 'B S Road' : road.place(px, pz)?.[0] || road.title || 'Road'; return { x: px, z: pz, road, d, name, far: Math.sqrt(far) };
  }
  // Land that is still on its way: the car is held until it lies there.
  function settleAt(x, z) { if (ctx.ready?.(x, z)) return; const p = ctx.ensure?.(x, z); if (!p?.then) return; const mine = ++trip; waiting = mine; const done = () => { if (waiting !== mine) return; waiting = 0; world.refresh(); settle(true); }; p.then(done, done); }
  let trip = 0;
  // Puts the car on a road, facing away from a dead end close ahead.
  function travel(road, d) {
    const free = p => !(ctx.traffic || []).some(t => !t.taken && Math.hypot(t.x - p.x, t.z - p.z) < (t.length + car.length) / 2 + 2);
    if (road === 'route') { const u = d > spine.length - 40 ? LANE : -LANE; toLane([0, 8, -8, 16, -16, 24, -24].map(o => clamp(d + o, FIRST, spine.length + END_MARGIN - 4)).find(s => free(spot(s, u))) ?? d, u); } else toRoad(road, d, d > road.limit - 60 ? road.lane : -road.lane);
    settle(true); settleAt(car.x, car.z); before = false; setMap(false); if (!started) begin(); else if (paused) setPaused(false); hud.setPaused(false); publish(); view.intro = 0; aimCamera(.016);
  }
  function setPaused(on) { if (!started || paused === on) return; paused = on; held.clear(); hud.setPaused(on); sound.quiet(on); }
  function begin() { if (started) return; started = true; hud.setStarted(true); }
  const hud = createHud(ctx, { start: begin, pause: setPaused, press, release, map: setMap, nearest: nearestStop, travel, sound: on => { const next = on ?? !sound.on; sound.set(next); hud.setSound(next); } });
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !GAME_KEYS.has(e.code)) return;
    if (hud.atlas.isOpen) { if (e.code === 'Escape' || e.code === 'KeyM') { e.preventDefault(); if (!e.repeat) setMap(false); } return; } if (!started) return;
    if (paused && e.code !== 'Escape') return; // leave Tab, Space and Enter to the panel
    e.preventDefault(); if (!e.repeat) press(e.code);
  });
  addEventListener('keyup', e => release(e.code)); addEventListener('blur', () => held.clear());
  document.addEventListener('visibilitychange', () => { if (document.hidden && !hud.atlas.isOpen) setPaused(true); });
  const canvas = ctx.renderer.domElement; let drag = null; canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => { if (!started || paused) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch {} });
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return; const dx = (e.clientX - drag.x) * .0052, dy = (e.clientY - drag.y) * .0036; drag.x = e.clientX; drag.y = e.clientY; view.sinceDrag = 0;
    if (player.inCar) view.lookYaw = turn(view.lookYaw - dx); else view.yaw = turn(view.yaw - dx); view.lookPitch = clamp(view.lookPitch + dy, -.32, .75);
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { drag = null; });

  // Pausing also holds the other modules. The player is built last, so their updaters are all here.
  let heldTime = 0; ctx.updaters.forEach((f, i) => { ctx.updaters[i] = (dt, t, p) => paused ? undefined : f(dt, t - heldTime, p); });
  ctx.updaters.push(dt => {
    if (paused) { heldTime += dt; return; }
    time += dt; if (dt > 0) advance(dt); aimCamera(dt); hud.update(dt, player, { started, canEnter: !!candidate });
  });
  ctx.groundAt = groundAt; world.refresh(); toLane(START_S, -LANE); publish(); aimCamera(.016);

  // Hooks for automated tests. main.mjs sets window.__mg after the first build, so attach once it exists.
  const drive = {
    get car() { return car; }, get foot() { return foot; },
    get running() { return started && !paused; },
    state: () => ({ ...player, kmh: Math.abs(player.speed) * 3.6, place: player.place?.[0] || placeAt(player.s), started, paused, bumps, unstuck, kind: car.kind, slip: car.slip, yawRate: car.yawRate, waiting: !!waiting, pitch: car.pitch, roll: car.roll, steer: car.steer, braking: !!car.braking, canEnter: !!candidate, dents: crash.record(car)?.list.length || 0, dentDepth: crash.record(car)?.sum || 0, cameraMode, camera: camera.position.toArray(), fov: camera.fov, footY: foot.y, carY: car.y, time }),
    teleport(s, u) { toLane(s, u); publish(); },
    teleportOss(name, d, u) { toRoad([...ctx.oss.flatMap(q => q.roads), ...ctx.town].find(r => r.name === name), d, u); publish(); },
    teleportBranch(d, u) { toRoad(ctx.branch, d, u); publish(); },
    teleportKsr(d, u) { toRoad(ctx.ksr, d, u); publish(); },
    teleportMore(name, d, u) { toRoad(ctx.more.find(r => r.name === name), d, u); publish(); },
    teleportYey(d, u) { toRoad(ctx.yey, d, u); publish(); },
    teleportBejai(d, u) { toRoad(ctx.bejai, d, u); publish(); },
    // Moves the walking player without the car.
    walkTo(s, u) { if (player.inCar) leaveCar(); const f = frame(s); Object.assign(foot, { x: f.x + f.nx * u, z: f.z + f.nz * u, yaw: f.yaw, vx: 0, vz: 0 }); view.yaw = f.yaw; publish(); },
    press, release, start: begin,
    // Runs only the player's simulation, n fixed steps without rendering.
    step(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) { advance(dt); aimCamera(dt); } return drive.state(); },
    world, median: world.median,
  };
  ctx.drive = drive; const attach = () => window.__mg ? window.__mg.drive = drive : setTimeout(attach, 10); attach();
}
