// Player for the MG Road level: driving, walking, collisions, chase camera, input and sound.
// Yaw convention: forward = (sin yaw, cos yaw) in (x, z). Positive yaw change turns left, which is local +x.
import { THREE, rng } from './core.mjs';
import { createVehicle } from './vehicles.mjs';
import { createHud, placeAt } from './hud.mjs';
import { createCrash } from './crash.mjs';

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
  let indexed = -1, stamp = 0; const cameraWalls = [];
  const cellKey = (i, j) => i * 100003 + j;
  function reindex() {
    grid.clear(); cameraWalls.length = 0; indexed = ctx.colliders.length;
    for (const c of ctx.colliders) {
      let x0, x1, z0, z1;
      if (c.pts) { const xs = c.pts.map(p => p[0]), zs = c.pts.map(p => p[1]); x0 = Math.min(...xs); x1 = Math.max(...xs); z0 = Math.min(...zs); z1 = Math.max(...zs); }
      else { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
      if (![x0, x1, z0, z1].every(Number.isFinite)) continue;
      // Median pieces are kerb high: a car hits them, a person steps over.
      const entry = { pts: c.pts, x: c.x, z: c.z, r: c.r, seen: 0, viewOnly: c.viewOnly, low: c.low || !!c.pts && c.pts.every(([x, z]) => Math.abs(spine.locate(x, z).u) < .9) };
      for (let i = Math.floor((x0 - 2) / CELL); i <= Math.floor((x1 + 2) / CELL); i++) for (let j = Math.floor((z0 - 2) / CELL); j <= Math.floor((z1 + 2) / CELL); j++) { const k = cellKey(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(entry); }
      // Only building-sized solids block the camera. Walls, poles and trunks do not.
      let area = 0; if (c.pts) for (let i = 0, j = c.pts.length - 1; i < c.pts.length; j = i++) area += c.pts[j][0] * c.pts[i][1] - c.pts[i][0] * c.pts[j][1];
      if (Math.abs(area / 2) > 24 && !(c.h < 3)) cameraWalls.push({ pts: c.pts, x: (x0 + x1) / 2, z: (z0 + z1) / 2, reach: Math.hypot(x1 - x0, z1 - z0) / 2 });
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
    let best = outsideRoad(x, z, q); if (!best) return null;
    for (const road of ctx.roads) { const o = road.outside(x, z); if (!o) continue; if (o.d <= 0) return null; if (o.d < best.d) best = o; }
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
          hit(nx / l, nz / l, p.inside ? r + p.d : r - p.d, c.low);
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
      if (land?.covered(x, z)) return land.ground(x, z);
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

// ---------------------------------------------------------------- sound: nothing is created until the player turns it on
function createSound() {
  let ac, master, on = false, engineA, engineB, engineGain, engineTone, skidGain, windGain, hornGain, noise;
  function setup() {
    ac = new AudioContext(); master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noise.getChannelData(0), r = rng(77); let brown = 0;
    for (let i = 0; i < d.length; i++) { const w = r() * 2 - 1; brown = (brown + .03 * w) / 1.03; d[i] = w * .25 + brown * 2.2; }
    const loop = (type, freq, q, gain) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain; s.connect(f).connect(g).connect(master); s.start(); return g; };
    const tone = (type, freq, out) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(out); o.start(); return o; };
    loop('lowpass', 420, .3, .075); // quiet street
    skidGain = loop('bandpass', 1300, 2.5, 0); windGain = loop('highpass', 900, .3, 0);
    engineTone = ac.createBiquadFilter(); engineTone.type = 'lowpass'; engineTone.frequency.value = 300; engineGain = ac.createGain(); engineGain.gain.value = 0; engineTone.connect(engineGain).connect(master);
    engineA = tone('sawtooth', 40, engineTone); engineB = tone('triangle', 20, engineTone);
    const hornTone = ac.createBiquadFilter(); hornTone.type = 'lowpass'; hornTone.frequency.value = 2200; hornGain = ac.createGain(); hornGain.gain.value = 0; hornTone.connect(hornGain).connect(master);
    tone('sawtooth', 415, hornTone); tone('sawtooth', 494, hornTone);
  }
  const to = (param, v, t = .06) => param.setTargetAtTime(v, ac.currentTime, t);
  function burst(freq, gain, length) { if (!on) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noise; f.type = 'lowpass'; f.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0008, t + length); s.connect(f).connect(g).connect(master); s.start(t, (t * 7.3) % 2); s.stop(t + length); }
  return {
    get on() { return on; },
    set(next) { on = next; if (on && !ac) setup(); if (ac) { if (on) ac.resume(); to(master.gain, on ? .5 : 0, .08); } },
    quiet(q) { if (ac) to(master.gain, on && !q ? .5 : 0, .08); },
    step() { burst(700, .16, .09); }, thump(v) { burst(240, clamp(v * .09, .08, .7), .28); },
    update(car, inCar, throttle, slip, horn) {
      if (!on) return;
      const v = Math.abs(car.speed), gears = [0, 6, 11, 17, 24, 40]; let g = 1; while (v > gears[g] && g < 5) g++;
      const revs = clamp(v < 1 ? .16 + throttle * .25 : .28 + .72 * (v - gears[g - 1] * .55) / (gears[g] - gears[g - 1] * .55), .15, 1), hz = 26 + revs * 105;
      to(engineA.frequency, hz, .05); to(engineB.frequency, hz / 2, .05); to(engineTone.frequency, 180 + revs * 520 + throttle * 420); to(engineGain.gain, inCar ? .05 + revs * .05 + throttle * .05 : 0);
      to(skidGain.gain, inCar && slip > 1.4 ? clamp(slip * .05, 0, .3) : 0, .04); to(windGain.gain, inCar ? clamp(v / 30, 0, 1) ** 2 * .06 : 0); to(hornGain.gain, horn ? .1 : 0, .012);
    },
  };
}

// ---------------------------------------------------------------- the module
export function build(ctx) {
  const { scene, spine, camera } = ctx, world = createWorld(ctx), person = createPerson(), sound = createSound(), crash = ctx.crash = createCrash(ctx);
  scene.add(person.group);
  // Road coordinates over both roads: s below -30 is KRR Road, towards Bunts Hostel.
  const { krr } = ctx, FIRST = krr ? krr.end + 22 : -END_MARGIN + 4, START_S = 24;
  const { locate, frame } = ctx.route, groundAt = (x, z) => world.ground(spine.locate(x, z), x, z);
  const spot = (s, u) => { const f = frame(s); return { x: f.x + f.nx * u, z: f.z + f.nz * u }; };
  const held = new Set(), player = ctx.player = { x: 0, z: 0, yaw: 0, speed: 0, inCar: true, s: START_S, u: -LANE, horn: false };
  const foot = { x: 0, z: 0, y: 0, yaw: 0, speed: 0, vx: 0, vz: 0 };
  const parked = ctx.playerVehicles = ctx.leftVehicles = []; // vehicles the player has left on the street
  let started = false, paused = false, time = 0, car = null, unstuck = 0, trapped = 0, bumps = 0, thumpWait = 0, candidate = null, cameraMode = 0;

  const meshesOf = group => { const list = []; group.traverse(o => { if (o.isMesh) list.push(o); }); return list; };
  // Body leans on its springs while the wheels stay on the road, so the body parts move into their own group.
  function makeCar(kind, options, x, z, yaw) {
    const v = createVehicle(kind, options), meshes = meshesOf(v.group), rig = new THREE.Group(), sprung = new THREE.Group(), wheels = new Set(v.wheels.map(w => w.mesh));
    for (const child of [...v.group.children]) if (!wheels.has(child)) sprung.add(child);
    v.group.add(sprung); rig.add(v.group); rig.rotation.order = 'YXZ'; for (const w of v.wheels) w.mesh.rotation.order = 'YXZ'; scene.add(rig);
    const r = v.width / 2, reach = Math.max(0, v.length / 2 - r), n = reach < .15 ? 1 : Math.ceil(reach * 2 / (r * 1.1)) + 1;
    return { ...v, options, meshes, rig, sprung, handling: HANDLING[kind], base: v.length * .62, radius: r, probes: Array.from({ length: n }, (_, i) => n === 1 ? 0 : -reach + 2 * reach * i / (n - 1)), x, z, yaw, vx: 0, vz: 0, speed: 0, slip: 0, spin: 0, steer: 0, y: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, tiltX: 0, tiltZ: 0, throttle: 0 };
  }
  const start = spot(START_S, -LANE);
  car = makeCar('hatchback', { color: '#a81f1c', seed: 4, rider: true }, start.x, start.z, frame(START_S).yaw);

  const key = (...codes) => codes.some(c => held.has(c)) ? 1 : 0;
  const obstacles = self => { const out = []; for (const t of ctx.traffic || []) if (!t.taken && Math.abs(t.x - self.x) < 16 && Math.abs(t.z - self.z) < 16) out.push(t); for (const p of parked) if (p !== self) out.push(p); return out; };

  // Resolves every overlap of a body made of circles. Returns the deepest overlap that is still left.
  function collide(body, probes, radius, { isCar }) {
    const boxes = obstacles(body); let left = 0;
    for (let pass = 0; pass < 4; pass++) {
      left = 0;
      for (const o of probes) {
        const ox = Math.sin(body.yaw) * o, oz = Math.cos(body.yaw) * o;
        const hit = (nx, nz, depth, soft = false, tvx = 0, tvz = 0, other = null) => {
          const px = body.x + ox - nx * radius, pz = body.z + oz - nz * radius; // where the bodies touch
          left = Math.max(left, depth); body.x += nx * depth; body.z += nz * depth;
          if (isCar) body.yaw += clamp(depth * (oz * nx - ox * nz) * .3, -.03, .03); // a glancing nose swings along the wall
          const into = (body.vx - tvx) * nx + (body.vz - tvz) * nz; if (into >= 0) return;
          const push = -into * (isCar ? 1.12 : 1); body.vx += nx * push; body.vz += nz * push;
          const tx = -nz, tz = nx, slide = body.vx * tx + body.vz * tz, scrub = Math.min(Math.abs(slide), -into * .32) * Math.sign(slide); body.vx -= tx * scrub; body.vz -= tz * scrub;
          if (isCar && -into > 1.6) crash.hit(car, { x: px, z: pz, nx, nz, v: -into, soft });
          if (isCar && -into > 3 && other && !other.parked && !parked.includes(other)) crash.say(other.id ?? 0, other.x, 2.1 + (other.y || 0), other.z);
          if (isCar && -into > 1.5) { bumps++; body.pitchV += clamp(-into, 0, 9) * .035 * Math.sign(o || 1); if (thumpWait <= 0) { sound.thump(-into); thumpWait = .25; } }
        };
        for (const b of boxes) { const fx = Math.sin(b.yaw) * (b.speed || 0), fz = Math.cos(b.yaw) * (b.speed || 0); boxHit(b, body.x + ox, body.z + oz, radius, (nx, nz, d) => hit(nx, nz, d, false, fx, fz, b)); }
        if (isCar) world.medianHit(body.x + ox, body.z + oz, radius, spine.locate(body.x + ox, body.z + oz), (nx, nz, d) => hit(nx, nz, d, true));
        world.statics(body.x + ox, body.z + oz, radius, hit, !isCar);
      }
      if (left < .002) break;
    }
    return left;
  }
  // Soft limits: outward speed fades and the body is eased back in.
  function contain(body, dt) {
    const o = world.outside(body.x, body.z, spine.locate(body.x, body.z)); if (!o) return;
    const out = -(body.vx * o.nx + body.vz * o.nz), stop = out > 0 ? out * clamp(dt * 7 + o.d * .4, 0, 1) : 0, back = o.d > 1.2 ? o.d - 1.2 + dt : o.d * ease(4, dt);
    body.vx += o.nx * stop; body.vz += o.nz * stop; body.x += o.nx * back; body.z += o.nz * back;
  }

  function driveStep(dt) {
    const h = car.handling, gas = key('KeyW', 'ArrowUp'), back = key('KeyS', 'ArrowDown'), hand = key('Space'), steerInput = key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight');
    let fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), v = car.vx * fx + car.vz * fz, side = car.vx * fz - car.vz * fx; // side > 0 is a slide to the left
    const before = v, lock = h.steer / (1 + (Math.abs(v) / 9) ** 1.7); car.steer += (steerInput * lock - car.steer) * ease(steerInput ? 7 : 11, dt);
    let push = 0;
    if (gas) push = v < -.3 ? h.brake : h.push * Math.max(0, 1 - (Math.max(0, v) / h.top) ** 1.7);
    if (back) push = v > .4 ? -h.brake : -h.push * .7 * Math.max(0, 1 - Math.max(0, -v) / h.reverse);
    v += push * dt; car.throttle = gas;
    const resist = (gas || back ? .05 : .5 + Math.abs(v) * .045) + hand * 5.5; v -= Math.sign(v) * Math.min(Math.abs(v), resist * dt);
    // Bicycle model, limited by tyre grip. The handbrake frees the back of the car.
    const gripNow = hand ? h.grip * .42 : h.grip, most = (h.grip * (hand ? 1.75 : 1.25)) / Math.max(2, Math.abs(v)), yawRate = clamp(v / car.base * Math.tan(car.steer) * (hand && Math.abs(v) > 4 ? 1.55 : 1), -most, most);
    car.yaw += yawRate * dt; const vx = fx * v + fz * side, vz = fz * v - fx * side;
    fx = Math.sin(car.yaw); fz = Math.cos(car.yaw); v = vx * fx + vz * fz; side = vx * fz - vz * fx;
    const settle = Math.min(Math.abs(side) * (hand ? 2 : 11), gripNow * 1.35) * dt; side -= Math.sign(side) * Math.min(Math.abs(side), settle);
    car.slip = Math.abs(side); car.vx = fx * v + fz * side; car.vz = fz * v - fx * side;
    const ax = car.x, az = car.z; car.x += car.vx * dt; car.z += car.vz * dt;
    contain(car, dt); const left = collide(car, car.probes, car.radius, { isCar: true });
    trapped = left > .12 ? trapped + dt : 0; if (left > .12) { car.vx *= .5; car.vz *= .5; if (left < .6) { car.x = ax; car.z = az; } }
    if (trapped > .8) { unstuck++; trapped = 0; toLane(); return; }
    car.speed = car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw); car.spin += car.speed * dt;
    const along = clamp((car.speed - before) / dt, -14, 9), across = clamp(car.speed * yawRate, -12, 12);
    // Springs: nose dips under braking, body leans out of the turn (two wheelers lean in).
    car.pitchV += (-along * .0042 - car.pitch) * 90 * dt - car.pitchV * 11 * dt; car.pitch = clamp(car.pitch + car.pitchV * dt, -.09, .09);
    car.rollV += (across * .0052 * h.tilt - car.roll) * 80 * dt - car.rollV * 11 * dt; car.roll = clamp(car.roll + car.rollV * dt, h.tilt < 0 ? -.6 : -.1, h.tilt < 0 ? .6 : .1);
    car.braking = !!(back && car.speed > .3) || !!(gas && car.speed < -.3) || !!hand;
  }

  function walkStep(dt) {
    const ahead = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown'), left = key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight'), moving = ahead || left, pace = moving ? key('ShiftLeft', 'ShiftRight') ? 5.4 : 1.75 : 0;
    if (moving) { const want = view.yaw + Math.atan2(left, ahead); foot.yaw = turn(foot.yaw + turn(want - foot.yaw) * ease(9, dt)); }
    const k = ease(moving ? 8 : 12, dt); foot.vx += (Math.sin(foot.yaw) * pace - foot.vx) * k; foot.vz += (Math.cos(foot.yaw) * pace - foot.vz) * k;
    const ax = foot.x, az = foot.z; foot.x += foot.vx * dt; foot.z += foot.vz * dt; contain(foot, dt); const over = collide(foot, [0], .28, { isCar: false });
    if (over > .1) { trapped += dt; if (trapped > .8) { unstuck++; trapped = 0; toLane(); return; } } else trapped = 0;
    foot.speed = Math.min(Math.hypot(foot.vx, foot.vz), Math.hypot(foot.x - ax, foot.z - az) / dt);
  }

  function simulate(dt) {
    const me = player.inCar ? car : foot, n = Math.max(1, Math.ceil(Math.hypot(me.vx, me.vz) * dt / MAX_STEP)), h = dt / n;
    for (let i = 0; i < n; i++) player.inCar ? driveStep(h) : walkStep(h);
    if (![car.x, car.z, car.yaw, car.vx, car.vz, foot.x, foot.z].every(Number.isFinite)) { unstuck++; toLane(); }
  }

  // Puts the player in the car, in a lane, at the nearest free spot.
  // Back to the lane on a side road, d metres from MG Road.
  function toRoad(b, d, u) {
    const way = u < 0 ? 0 : Math.PI; let at = clamp(d, b.first, b.limit - 6);
    for (const o of [0, 6, -6, 12, -12, 18, -18]) { const [x, z] = b.at(at + o, u); if (at + o > b.first - 2 && at + o < b.limit && !(ctx.traffic || []).some(t => !t.taken && Math.hypot(t.x - x, t.z - z) < (t.length + car.length) / 2 + 1)) { at += o; break; } }
    const f = b.frame(at), [x, z] = b.at(at, u); Object.assign(car, { x, z, yaw: f.yaw + way, vx: 0, vz: 0, speed: 0, steer: 0, slip: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, braking: false }); seat();
  }
  function toLane(s, u) {
    if (s === undefined) { const h = player.inCar ? car : foot; for (const b of ctx.roads) if (b.holds(h.x, h.z)) { const q = b.locate(h.x, h.z); return toRoad(b, q.d, q.u < 0 ? -b.lane : b.lane); } }
    const here = player.inCar ? car : foot, q = locate(here.x, here.z); s = clamp(s ?? q.s, FIRST, spine.length + END_MARGIN - 4);
    const given = u !== undefined; u ??= q.u < 0 ? -LANE : LANE; const heading = u < 0 ? 0 : Math.PI;
    let at = s;
    if (!given) for (const d of [0, 7, -7, 14, -14, 21, -21, 28]) { const p = spot(s + d, u); if (s + d > FIRST && s + d < spine.length + 20 && !(ctx.traffic || []).some(t => !t.taken && Math.hypot(t.x - p.x, t.z - p.z) < (t.length + car.length) / 2 + 1)) { at = s + d; break; } }
    const f = frame(at); Object.assign(car, { x: f.x + f.nx * u, z: f.z + f.nz * u, yaw: f.yaw + heading, vx: 0, vz: 0, speed: 0, steer: 0, slip: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, braking: false });
    seat();
  }
  function seat() {
    const i = parked.indexOf(car); if (i >= 0) { parked.splice(i, 1); setRider(car, true); }
    player.inCar = true; person.group.visible = false; trapped = 0; view.yaw = car.yaw; view.lookYaw = view.lookPitch = 0;
  }

  // ---- getting in and out
  function freeSpot(x, z) { let ok = true; const no = () => { ok = false; }; world.statics(x, z, .3, no, true); for (const b of obstacles({ x, z })) boxHit(b, x, z, .3, no); return ok; }
  function leaveCar() {
    if (Math.abs(car.speed) > 3) return;
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), gap = car.width / 2 + .5;
    // Right-hand drive: try the driver's door first, then the kerb side, then behind and in front.
    const spots = [[-gap, .3], [gap, .3], [0, -car.length / 2 - .6], [0, car.length / 2 + .6]].map(([l, a]) => [car.x + fz * l + fx * a, car.z - fx * l + fz * a]), spot = spots.find(p => freeSpot(...p)) || spots[0];
    Object.assign(foot, { x: spot[0], z: spot[1], yaw: car.yaw, vx: 0, vz: 0, speed: 0 }); Object.assign(car, { vx: 0, vz: 0, speed: 0, steer: 0, throttle: 0, braking: false }); car.setBrake(false);
    setRider(car, false); parked.push(car); player.inCar = false; person.group.visible = true; view.yaw = car.yaw; view.lookYaw = view.lookPitch = 0;
  }
  function edgeDistance(b) { const dx = foot.x - b.x, dz = foot.z - b.z, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - b.length / 2), Math.max(0, Math.abs(dx * fz - dz * fx) - b.width / 2)); }
  function findVehicle() {
    let best = null, near = 1.8;
    for (const b of [...parked, ...(ctx.traffic || [])]) { if (b.taken || Math.abs(b.speed || 0) > .6 || !(parked.includes(b) || kindOf(b))) continue; const d = edgeDistance(b) - (b === car ? .3 : 0); if (d < near) { near = d; best = b; } }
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
    if (i >= 0) { parked.splice(i, 1); car = b; setRider(car, true); }
    else { // borrowed from the traffic: the original disappears and the player drives a copy
      car = makeCar(b.kind, { color: b.color, seed: b.seed ?? 1, rider: true }, b.x, b.z, b.yaw);
      if (b.parked) {
        b.taken = true; if (b.draw) b.draw = [];
        const own = ctx.colliders.findIndex(c => c.pts && Math.hypot(c.pts.reduce((n, p) => n + p[0], 0) / c.pts.length - b.x, c.pts.reduce((n, p) => n + p[1], 0) / c.pts.length - b.z) < .05); if (own >= 0) ctx.colliders.splice(own, 1);
      } else { b.active = false; b.retry = 12; const at = ctx.traffic.indexOf(b); if (at >= 0) ctx.traffic.splice(at, 1); }
      world.refresh(); let boxedIn = false; world.statics(b.x, b.z, car.radius, () => { boxedIn = true; });
      if (boxedIn) { const q = locate(b.x, b.z), side = Math.sign(q.u), f = frame(q.s), u = side * 5.9; Object.assign(car, { x: f.x + f.nx * u, z: f.z + f.nz * u, yaw: f.yaw + (side > 0 ? Math.PI : 0) }); } // rolled out of a tight row
    }
    player.inCar = true; trapped = 0; person.group.visible = false; view.yaw = car.yaw; view.lookYaw = view.lookPitch = 0;
    while (parked.length > 6) scene.remove(parked.shift().rig);
  }

  // ---- camera
  const view = { yaw: car.yaw, lookYaw: 0, lookPitch: 0, sinceDrag: 9, reach: 5.6, fov: camera.fov, intro: 1, x: 0, y: 0, z: 0 };
  function clearReach(tx, tz, dx, dz, length) {
    let best = length;
    for (const w of world.cameraWalls) { if ((w.x - tx) ** 2 + (w.z - tz) ** 2 > (w.reach + length + 1) ** 2) continue; const t = segmentHit(w.pts, tx, tz, tx + dx * (length + .5), tz + dz * (length + .5)); if (t < 1) best = Math.min(best, t * (length + .5) - .5); }
    return Math.max(.5, best);
  }
  function aimCamera(dt) {
    if (ctx.testCamera) return;
    view.sinceDrag += dt; const v = Math.abs(car.speed); let wantFov = 60, tx, ty, tz, yaw, pitch, reach, shoulder = 0;
    if (player.inCar) {
      // Follow the way the car travels a little, so slides show the side of the car.
      const travel = car.speed > 5 ? turn(Math.atan2(car.vx, car.vz) - car.yaw) * .35 : 0; view.yaw = turn(view.yaw + turn(car.yaw + travel - view.yaw) * ease(3.2 + v * .1, dt));
      if (view.sinceDrag > 1.6) { const k = ease(v > 2 ? 2.4 : .6, dt); view.lookYaw -= view.lookYaw * k; view.lookPitch -= view.lookPitch * k; }
      wantFov = 61 + smooth(6, 31, v) * 10;
      if (cameraMode === 1 && started) {
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), bike = car.handling.tilt < 0, flatNose = /bus|auto|truck/.test(car.kind), forward = bike ? .34 : flatNose ? car.length / 2 + .08 : car.length * .16, up = car.y + (bike ? 1.52 : car.height * (flatNose ? .7 : .84)); setFov(wantFov, dt);
        camera.position.set(car.x + fx * forward, up, car.z + fz * forward); const a = car.yaw + view.lookYaw, p = -.045 - car.pitch * .5 + view.lookPitch;
        camera.lookAt(car.x + fx * forward + Math.sin(a) * Math.cos(p), up + Math.sin(p), car.z + fz * forward + Math.cos(a) * Math.cos(p)); camera.rotateZ(-car.roll * .4); view.intro = 0; return;
      }
      tx = car.x; tz = car.z; ty = car.y + Math.max(1.15, car.height * .8); yaw = view.yaw + view.lookYaw; pitch = .2 + view.lookPitch; reach = 1.7 + car.length * .95 + v * .035;
    } else {
      // On foot the view turns slowly towards the walking direction.
      if (foot.speed > .5 && view.sinceDrag > 1.2) { const d = turn(foot.yaw - view.yaw); if (Math.abs(d) < 2.4) view.yaw = turn(view.yaw + d * ease(.9, dt)); }
      tx = foot.x; tz = foot.z; ty = foot.y + 1.5; yaw = view.yaw; pitch = .1 + view.lookPitch; reach = 2.7; shoulder = .42; wantFov = 60 + smooth(2, 5, foot.speed) * 4;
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
    setFov(wantFov, dt); camera.position.set(x, y, z); camera.lookAt(ax, ay, az);
  }
  function setFov(want, dt) { view.fov += (want - view.fov) * ease(3, dt); if (Math.abs(camera.fov - view.fov) > .01) { camera.fov = view.fov; camera.updateProjectionMatrix(); } }

  // ---- place the meshes
  function poseCar(c, dt) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), a = c.length * .32, w = c.width * .42, at = (l, f) => { const x = c.x + fz * l + fx * f, z = c.z - fx * l + fz * f; return groundAt(x, z); };
    const fl = at(w, a), fr = at(-w, a), bl = at(w, -a), br = at(-w, -a), k = ease(16, dt);
    c.y += ((fl + fr + bl + br) / 4 - c.y) * k; c.tiltX += (Math.atan2(bl + br - fl - fr, 4 * a) - c.tiltX) * k; c.tiltZ += (Math.atan2(fl + bl - fr - br, 4 * w) - c.tiltZ) * k;
    c.rig.position.set(c.x, c.y, c.z); c.rig.rotation.set(c.tiltX, c.yaw, c.tiltZ + (c.handling.tilt < 0 ? c.roll : 0));
    c.sprung.rotation.set(c.pitch, 0, c.handling.tilt < 0 ? 0 : c.roll); c.setBrake(!!c.braking);
    for (const wheel of c.wheels) { wheel.mesh.rotation.x = (c.spin / wheel.radius) % (Math.PI * 2); wheel.mesh.rotation.y = wheel.steer ? c.steer : 0; }
  }
  function publish() {
    const me = player.inCar ? car : foot, q = locate(me.x, me.z);
    Object.assign(player, { place: ctx.roads.reduce((found, b) => found || b.place(me.x, me.z), null), x: me.x, z: me.z, yaw: turn(me.yaw), speed: me.speed, s: q.s, u: q.u, horn: started && !paused && !!key('KeyH') && player.inCar, length: player.inCar ? car.length : .5, width: player.inCar ? car.width : .5 });
    return q;
  }
  function advance(dt) {
    world.refresh(); thumpWait -= dt; crash.update(dt, player.inCar ? car : null);
    if (started) simulate(dt); const q = publish();
    poseCar(car, dt);
    if (!player.inCar) { foot.y += (groundAt(foot.x, foot.z) - foot.y) * ease(14, dt); person.group.position.set(foot.x, foot.y, foot.z); person.group.rotation.y = foot.yaw; if (person.animate(dt, foot.speed)) sound.step(); candidate = findVehicle(); } else candidate = null;
    sound.update(car, player.inCar, car.throttle, car.slip, player.horn);
  }

  // ---- input
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyR', 'KeyC', 'KeyH', 'KeyM', 'KeyT', 'KeyV', 'KeyN', 'Escape']);
  function press(code) {
    if (!started && !hud.atlas.isOpen) return;
    if (hud.atlas.isOpen) { if (code === 'Escape' || code === 'KeyM') setMap(false); return; }
    if (code === 'Escape') return setPaused(!paused);
    if (paused || held.has(code)) return; held.add(code);
    if (code === 'KeyE') { if (player.inCar) leaveCar(); else { const b = findVehicle(); if (b) enterVehicle(b); } }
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
  // Puts the car on a road, facing away from a dead end close ahead.
  function travel(road, d) {
    const free = p => !(ctx.traffic || []).some(t => !t.taken && Math.hypot(t.x - p.x, t.z - p.z) < (t.length + car.length) / 2 + 2);
    if (road === 'route') { const u = d > spine.length - 40 ? LANE : -LANE; toLane([0, 8, -8, 16, -16, 24, -24].map(o => clamp(d + o, FIRST, spine.length + END_MARGIN - 4)).find(s => free(spot(s, u))) ?? d, u); } else toRoad(road, d, d > road.limit - 60 ? road.lane : -road.lane);
    car.y = groundAt(car.x, car.z); before = false; setMap(false); if (!started) begin(); else if (paused) setPaused(false); hud.setPaused(false); publish(); view.intro = 0; aimCamera(.016);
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
    get running() { return started && !paused; },
    state: () => ({ ...player, kmh: Math.abs(player.speed) * 3.6, place: player.place?.[0] || placeAt(player.s), started, paused, bumps, unstuck, kind: car.kind, slip: car.slip, pitch: car.pitch, roll: car.roll, steer: car.steer, braking: !!car.braking, canEnter: !!candidate, dents: crash.record(car)?.list.length || 0, dentDepth: crash.record(car)?.sum || 0, cameraMode, camera: camera.position.toArray(), fov: camera.fov, footY: foot.y, carY: car.y, time }),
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
