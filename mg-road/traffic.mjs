// Moving and parked vehicles for MG Road.
// The simulation runs in road coordinates (s, u). All vehicles share BatchedMesh objects, one per material,
// so 34 moving vehicles and some 300 parked ones cost a handful of draw calls.
import { THREE, rng } from './core.mjs';
import { createVehicle } from './vehicles.mjs';

const MOVING = { scooter: 6, motorbike: 4, auto: 6, autoElectric: 2, hatchback: 6, sedan: 3, suv: 3, bus: 2, minitruck: 2 };
// Preferred |u| for each class, best first. Two-wheelers hug the left edge and filter between the two car lanes.
const SLOTS = { two: [6.12, 3.75, 5.5, 2.2], auto: [5.8, 2.3], car: [2.2, 5.4], bus: [5.12, 2.2], truck: [5.4, 2.2] };
const CLASS = { scooter: 'two', motorbike: 'two', auto: 'auto', autoElectric: 'auto', hatchback: 'car', sedan: 'car', suv: 'car', bus: 'bus', minitruck: 'truck' };
const SPEED = { two: [30, 45], auto: [24, 36], car: [30, 45], bus: [24, 36], truck: [22, 34] }; // km/h
const ACCEL = { two: 2.4, auto: 1.5, car: 1.9, bus: 1.1, truck: 1.2 };
const LANE_EDGE = [.8, 6.6];                  // bodies stay between these |u| values
const WINDOW = 262, TURN_R = 5.2, TURN_LEN = Math.PI * TURN_R;
const PAINT = {
  hatchback: ['#eceae4', '#eceae4', '#d9dad8', '#a9adb0', '#8e1c22', '#38424c', '#2b4d7c', '#b7a07a'],
  sedan: ['#efeeea', '#e6e5e0', '#b9bcbe', '#4c1620', '#2a2c30', '#70757a'],
  suv: ['#efeeea', '#dfe0de', '#3b3f44', '#6b1f1c', '#8b8f90', '#29384a'],
  bus: ['#d8b426', '#2f8f45', '#2d66ad', '#b7332c'], minitruck: ['#e9e6dc', '#c9a227', '#7e8b94'],
  scooter: ['#8b9096', '#222428', '#9c2320', '#e4e2dc', '#2b4a78', '#7c5a3a'], motorbike: ['#1b1c1f', '#8e1b1b', '#26375a', '#4a4d50'],
  auto: [undefined], autoElectric: [undefined], // the factory paints autos black and yellow, or blue
};
const KSRTC = '#efeae0'; // the red and white state buses
const meshesOf = group => { const list = []; group.traverse(o => { if (o.isMesh) list.push(o); }); return list; };
const pick = (list, r) => list[Math.floor(r() * list.length) % list.length];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------------------------------------------------------------- batched drawing of createVehicle() groups
// A cheaper copy of a far body for vehicles more than TINY metres off: vertices that share a grid cell, a facing and a colour are merged.
const TINY = 75, reduced = new WeakMap();
function reduce(g) {
  if (reduced.has(g)) return reduced.get(g);
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, uv = g.attributes.uv, cells = new Map(), remap = [], keep = [], size = (g.boundingSphere?.radius || 2) > 3.5 ? .3 : .17;
  for (let i = 0; i < p.count; i++) {
    const a = [n.getX(i), n.getY(i), n.getZ(i)], k = a.reduce((b, v, j) => Math.abs(v) > Math.abs(a[b]) ? j : b, 0);
    const key = [p.getX(i) / size, p.getY(i) / size, p.getZ(i) / size, c ? c.getX(i) * 6 + c.getZ(i) * 60 : 0, uv ? uv.getX(i) * 14 : 0, uv ? uv.getY(i) * 14 : 0].map(Math.round).join() + k + (a[k] > 0);
    if (!cells.has(key)) { cells.set(key, keep.length); keep.push(i); } remap[i] = cells.get(key);
  }
  const index = [], count = g.index ? g.index.count : p.count, at = i => remap[g.index ? g.index.getX(i) : i];
  for (let i = 0; i < count; i += 3) { const a = at(i), b = at(i + 1), d = at(i + 2); if (a !== b && b !== d && a !== d) index.push(a, b, d); }
  const out = new THREE.BufferGeometry(); out.setIndex(index);
  for (const [name, src] of Object.entries(g.attributes)) { const w = src.itemSize, array = new src.array.constructor(keep.length * w); keep.forEach((i, j) => { for (let k = 0; k < w; k++) array[j * w + k] = src.array[i * w + k]; }); out.setAttribute(name, new THREE.BufferAttribute(array, w, src.normalized)); }
  out.computeBoundingSphere(); reduced.set(g, out); return out;
}
// Splits a vehicle into near parts, far parts (from its THREE.LOD), a reduced body and brake lamps.
function partsOf(v) {
  const list = []; v.group.updateMatrixWorld(true); v.setBrake?.(false);
  v.group.traverse(o => {
    if (!o.isMesh) return; let level = 'both';
    for (let q = o; q.parent; q = q.parent) if (q.parent.isLOD) { const i = q.parent.levels.findIndex(l => l.object === q); level = i === 0 ? 'near' : i === 1 ? 'far' : 'never'; }
    if (level === 'never') return; list.push({ mesh: o, level, off: o.material, on: null });
    if (level === 'far') list.push({ mesh: { geometry: reduce(o.geometry), material: o.material, castShadow: false, matrixWorld: o.matrixWorld }, level: 'tiny', off: o.material, on: null });
  });
  v.setBrake?.(true); for (const p of list) if (p.mesh.material !== p.off) p.on = p.mesh.material; v.setBrake?.(false);
  return list;
}
// One BatchedMesh per material holds every part of every vehicle added to it, so the whole set is a few draw calls.
class VehicleBatch {
  constructor(scene, name) { this.scene = scene; this.name = name; this.pending = []; this.meshes = new Map(); this.close = new Set(); }
  add(parts, matrixOf) { const slots = parts.map(p => ({ ...p, matrix: matrixOf(p), ids: [] })); this.pending.push(slots); return slots; }
  finish() {
    const wants = new Map(); // material -> { geometries, instances }
    for (const slots of this.pending) for (const p of slots) for (const [material, lit] of [[p.off, false], [p.on, true]]) if (material) {
      if (!wants.has(material)) wants.set(material, { geometries: new Set(), items: [] }); const w = wants.get(material); w.geometries.add(p.mesh.geometry); w.items.push({ p, lit });
    }
    for (const [material, w] of wants) {
      let vertices = 0, indices = 0; for (const g of w.geometries) { vertices += g.attributes.position.count; indices += g.index ? g.index.count : 0; }
      const m = new THREE.BatchedMesh(w.items.length, vertices, indices, material), ids = new Map();
      for (const g of w.geometries) { if (!g.boundingSphere) g.computeBoundingSphere(); ids.set(g, m.addGeometry(g)); }
      m.sortObjects = false; m.frustumCulled = false; m.castShadow = w.items.some(i => i.p.mesh.castShadow); m.receiveShadow = true; m.name = this.name;
      for (const { p, lit } of w.items) { const id = m.addInstance(ids.get(p.mesh.geometry)); m.setMatrixAt(id, p.matrix); m.setVisibleAt(id, false); p.ids.push({ m, id, lit, shown: false }); }
      this.meshes.set(material, m); this.scene.add(m);
      // The shadow map draws the simple far bodies in place of the detailed near ones.
      const swap = near => { for (const pair of this.close) for (const p of pair) for (const i of p.ids) if (i.m === m && p.level !== 'both') if (p.level !== 'tiny') m.setVisibleAt(i.id, p.level === (near ? 'near' : 'far')); };
      m.onBeforeShadow = (...a) => { swap(false); THREE.BatchedMesh.prototype.onBeforeShadow.apply(m, a); }; m.onAfterShadow = () => swap(true);
    }
    this.pending.length = 0;
  }
  // mode: 'near' | 'far' | 'tiny' | 'none'
  show(slots, mode, lit, move) {
    if (mode === 'near' && slots.some(p => p.level === 'far')) this.close.add(slots); else this.close.delete(slots);
    for (const p of slots) for (const i of p.ids) {
      const on = mode !== 'none' && (p.level === 'both' || p.level === mode) && (!p.on || i.lit === lit);
      if (on !== i.shown) { i.shown = on; i.m.setVisibleAt(i.id, on); }
      if (move && (on || (mode === 'near' && p.level === 'far'))) i.m.setMatrixAt(i.id, p.mesh.matrixWorld);
    }
  }
}

// ---------------------------------------------------------------- parked vehicles on the shoulder
function nearColliders(ctx) {
  const list = [];
  for (const c of ctx.colliders) {
    if (c.pts) { const q = c.pts.map(p => ctx.spine.locate(...p)); list.push({ s0: Math.min(...q.map(p => p.s)), s1: Math.max(...q.map(p => p.s)), u0: Math.min(...q.map(p => p.u)), u1: Math.max(...q.map(p => p.u)) }); }
    else { const p = ctx.spine.locate(c.x, c.z), r = c.r || .2; list.push({ s0: p.s - r, s1: p.s + r, u0: p.u - r, u1: p.u + r }); }
  }
  return list.filter(c => Math.min(Math.abs(c.u0), Math.abs(c.u1)) < 9.2);
}

function buildParked(ctx, keepClear, batch) {
  const random = rng(4127), solid = nearColliders(ctx), parked = [], templates = new Map(), L = ctx.spine.length;
  const template = (kind, color, seed) => {
    const key = kind + color + seed; if (!templates.has(key)) { const v = createVehicle(kind, { color, seed, rider: false }); v.parts = partsOf(v).map(p => ({ ...p, local: p.mesh.matrixWorld.clone() })); templates.set(key, v); }
    return templates.get(key);
  };
  const clear = (s, side, half) => s > 30 && s < L - 30 && !ctx.isOpen(s, side, half + 4) && !keepClear.some(k => Math.abs(k.s - s) < k.r + half)
    && !solid.some(c => c.s1 > s - half - .3 && c.s0 < s + half + .3 && (side > 0 ? c.u1 > 6.7 && c.u0 < 8.8 : c.u0 < -6.7 && c.u1 > -8.8));
  const place = (kind, side, s, u, turn, seed, solidAlone, pose) => {
    const color = pose?.color || pick(PAINT[kind], random); if (PAINT[kind].length > 1) seed = 1 + PAINT[kind].indexOf(color) % 3; // few distinct looks, so memory stays small
    const v = template(kind, color, seed), f = ctx.spine.frame(s), group = new THREE.Object3D(); let yaw = f.yaw + (side > 0 ? Math.PI : 0) + turn;
    if (pose) { group.position.set(pose.x, pose.y || 0, pose.z); yaw = pose.yaw; } else group.position.set(f.x + f.nx * u, 0, f.z + f.nz * u);
    group.rotation.y = yaw; group.updateMatrixWorld(true);
    const entry = { x: group.position.x, z: group.position.z, yaw, speed: 0, length: v.length, width: v.width, height: v.height, group, parked: true, kind, color, seed, s, u, draw: v.parts.map(p => ({ mesh: p.mesh })), taken: false, slots: batch.add(v.parts, p => new THREE.Matrix4().multiplyMatrices(group.matrixWorld, p.local)) };
    parked.push(entry);
    if (solidAlone) { const fx = Math.sin(yaw) * v.length / 2, fz = Math.cos(yaw) * v.length / 2, wx = Math.cos(yaw) * v.width / 2, wz = -Math.sin(yaw) * v.width / 2; ctx.colliders.push({ pts: [[entry.x + fx + wx, entry.z + fz + wz], [entry.x + fx - wx, entry.z + fz - wz], [entry.x - fx - wx, entry.z - fz - wz], [entry.x - fx + wx, entry.z - fz + wz]] }); }
    return entry;
  };
  for (const side of [-1, 1]) {
    // Shops draw scooters and cars; stretches with nothing near the kerb stay mostly empty.
    const busy = s => ctx.buildings.some(b => b.side === side && b.uMin < 22 && s > b.s0 - 12 && s < b.s1 + 12) || ctx.reserved.some(r => r.side === side && s > r.s0 - 8 && s < r.s1 + 8);
    let s = 34 + random() * 10, runs = 0;
    while (s < L - 34) {
      if (!busy(s) && random() < .62) { s += 14 + random() * 22; continue; }
      const roll = random();
      if (roll < .5) { // scooters and bikes, nose to the kerb, all leaning the same way in the row
        const count = 5 + Math.floor(random() * 9), slant = (random() < .5 ? -1 : 1) * (1.12 + random() * .28), first = s; let last = null, placed = 0;
        for (let i = 0; i < count; i++) {
          const kind = random() < .7 ? 'scooter' : 'motorbike'; s += .82 + (random() < .12 ? .8 : random() * .12);
          if (!clear(s, side, .5)) continue;
          place(kind, side, s, side * ((kind === 'scooter' ? 7.78 : 7.7) + (random() - .5) * .1), slant + (random() - .5) * .14, 1 + Math.floor(random() * 3), false); placed++; last = s;
        }
        if (placed) { const c = [[first + .4, 6.95], [last + .4, 6.95], [last + .4, 8.6], [first + .4, 8.6]].map(([a, b]) => { const p = ctx.spine.at(a, b * side); return [p.x, p.z]; }); if (last - first < 14 && placed > count * .7) ctx.colliders.push({ pts: c }); }
        s += 1.5;
      } else if (roll < .84) { // one to four cars, parked with the flow, not perfectly straight
        for (let i = 1 + Math.floor(random() * 3.6); i > 0; i--) {
          const kind = pick(['hatchback', 'hatchback', 'sedan', 'suv', 'suv', 'minitruck'], random); s += 2.6;
          if (clear(s, side, 2.4)) place(kind, side, s, side * (7.8 + random() * .08), (random() - .5) * .05, 1 + Math.floor(random() * 2), true);
          s += 2.6 + random() * 1.2;
        }
      } else { // auto rank
        for (let i = 3 + Math.floor(random() * 4); i > 0; i--) { s += 1.6; if (clear(s, side, 1.6)) place(random() < .8 ? 'auto' : 'autoElectric', side, s, side * (7.75 + random() * .15), (random() - .5) * .09, 1 + Math.floor(random() * 2), true); s += 1.6 + random() * .5; }
      }
      s += (busy(s) ? 6 : 18) + random() * 24; runs++;
    }
  }
  // B S Road: two-wheelers in front of the hotel and the office, a few cars and autos further on.
  const pose = (b, d, u, turn) => { const [x, z] = b.at(d, u); return { x, z, yaw: b.frame(d).yaw + turn }; };
  const b = ctx.branch; if (b) {
    const spot = (kind, d, u, turn, alone) => { const [x, z] = b.at(d, u); place(kind, 1, 640, -20, 0, 1 + Math.floor(random() * 3), alone, { x, z, yaw: b.frame(d).yaw + turn }); };
    for (const [from, count, kinds] of [[91, 5, ['scooter', 'scooter', 'motorbike']], [120, 7, ['scooter', 'motorbike', 'scooter']]]) for (let i = 0; i < count; i++) spot(kinds[i % 3], from + i * .92, 6.2, 1.25 + random() * .12, true);
    for (const [kind, d, u, turn] of [['hatchback', 101, 5.9, Math.PI], ['suv', 131.5, 5.9, Math.PI], ['auto', 60, -5.6, 0], ['auto', 63.4, -5.6, 0], ['hatchback', 168, -5.9, 0], ['sedan', 205, 5.9, Math.PI]]) spot(kind, d, u, turn, true);
  }
  // Milagres Church: cars and scooters in the forecourt. Hampankatta: autos waiting at the kerb.
  const k = ctx.ksr; if (k) {
    const put = (kind, at) => place(kind, 1, 20, 40, 0, 1 + Math.floor(random() * 3), true, { ...at, y: 7.15 });
    for (const [kind, x, z, yaw] of [['hatchback', 406, 1500, 1.7], ['suv', 405.4, 1503.4, 1.7], ['sedan', 404.6, 1510, 1.7], ['hatchback', 404, 1513.4, 1.7], ['suv', 386, 1516, -.9], ['sedan', 380, 1510, -.9], ['minitruck', 372, 1503, -1]]) put(kind, { x, z, yaw });
    for (let i = 0; i < 8; i++) put(i % 3 ? 'scooter' : 'motorbike', { x: 411 + i * .95, z: 1488.6 - i * .1, yaw: .1 });
    for (const [kind, d, u, turn] of [['auto', 22, -7.75, 0], ['auto', 25.6, -7.75, 0], ['autoElectric', 29.2, -7.75, 0], ['hatchback', 64, 7.8, Math.PI], ['auto', 196, 7.75, Math.PI], ['suv', 222, -7.8, 0], ['sedan', 232, -7.8, 0], ['hatchback', 330, -7.8, 0], ['auto', 345, 7.75, Math.PI], ['auto', 349, 7.75, Math.PI]]) put(kind, pose(k.tail, d, u, turn));
  }
  // Yeyyadi road: cars at the kerb, lorries waiting beside NH66, scooters and cars at Vishwas Anmol and inside the polytechnic gate.
  const w = ctx.yey; if (w) {
    const put = (kind, at) => place(kind, 1, 1105, 20, 0, 1 + Math.floor(random() * 3), true, at), kinds = ['hatchback', 'auto', 'suv', 'sedan', 'auto', 'minitruck', 'hatchback'];
    for (let d = 70, i = 0; d < w.limit - 30; d += 58 + random() * 40, i++) { const side = i % 2 ? 1 : -1; if (w.paths(d - 6, side) && w.paths(d + 6, side) && !w.shelters.some(q => q.side === side && Math.abs(q.d - d) < 12)) put(kinds[i % 7], pose(w, d, side * 7.8, side < 0 ? 0 : Math.PI)); }
    for (const h of w.highway) for (const [kind, d, side] of [['minitruck', 62, -1], ['bus', 88, 1], ['minitruck', 100, -1], ['auto', 40, 1]]) put(kind, pose(h, d, side * 7.4, side < 0 ? 0 : Math.PI));
    const [p, q, m] = w.yard, along = Math.atan2(q[0] - p[0], q[1] - p[1]), at = (a, o) => ({ x: p[0] + (q[0] - p[0]) * a + (m[0] - q[0]) * o, z: p[1] + (q[1] - p[1]) * a + (m[1] - q[1]) * o, yaw: along + Math.PI / 2 }); for (const a of [.78, .82, .86]) put('scooter', at(a, .74)); put('hatchback', { ...at(.68, .72), yaw: along });
  }
  // The further roads: cars and autos at the kerb.
  for (const r of ctx.more) { const kinds = ['auto', 'hatchback', 'scooter', 'suv', 'auto', 'sedan', 'motorbike', 'minitruck']; for (let d = r.front + 20, i = 0; d < r.limit - 40; d += 48 + random() * 44, i++) { const side = i % 2 ? 1 : -1; if (r.paths(d - 6, side) && r.paths(d + 6, side) && !r.shelters.some(q => q.side === side && Math.abs(q.d - d) < 12)) place(kinds[i % 8], 1, 1105, 20, 0, 1 + Math.floor(random() * 3), true, { ...pose(r, d, side * 7.8, side < 0 ? 0 : Math.PI), y: r.level }); } }
  // Bejai: buses at the boarding shed, autos and cars in front of the bus stand, scooters and cars at the mall.
  const e = ctx.bejai; if (e) {
    const put = (kind, at, color) => place(kind, 1, 1105, 20, 0, 1 + Math.floor(random() * 3), true, { ...at, color });
    const shed = e.shed; if (shed) for (let i = 0; i < 9; i++) { const [x, z] = shed.at(3.6 + i * 4.6, 15.6); if (i !== 3 && i !== 6) put('bus', { x, z, yaw: shed.yaw + Math.PI + (random() - .5) * .03 }, i % 3 === 1 ? '#2d66ad' : KSRTC); }
    for (const [kind, d, u, turn] of [['auto', 283, 13.6, Math.PI], ['auto', 287, 13.6, Math.PI], ['auto', 291, 13.6, Math.PI], ['autoElectric', 295, 13.6, Math.PI], ['suv', 326, 16, 1.5], ['sedan', 329.4, 16, 1.6], ['hatchback', 332.8, 16, 1.55], ['suv', 336.2, 16, 1.5], ['hatchback', 218, -14.6, .02], ['suv', 223.5, -14.6, 0], ['sedan', 207, -17, 1.6]]) put(kind, pose(e, d, u, turn));
    for (let i = 0; i < 9; i++) put(i % 4 === 3 ? 'motorbike' : 'scooter', pose(e, 304 + i * .95, 13.6, 1.3 + random() * .1));
    for (const [kind, d, u, turn] of [['auto', 96, -7.75, 0], ['auto', 99.6, -7.75, 0], ['hatchback', 142, -7.8, 0], ['minitruck', 172, 7.8, Math.PI], ['suv', 118, 7.8, Math.PI], ['sedan', 402, -7.8, 0], ['hatchback', 410, 7.8, Math.PI], ['auto', 384, 7.75, Math.PI]]) put(kind, pose(e, d, u, turn));
  }
  return parked;
}

// ---------------------------------------------------------------- module
export async function build(ctx) {
  const spine = ctx.route, L = ctx.spine.length, FIRST = spine.start, random = rng(90210), moving = new VehicleBatch(ctx.scene, 'moving vehicles'), standing = new VehicleBatch(ctx.scene, 'parked vehicles');
  let signalState = null, SIGNALS = [];
  try { const f = await import('./furniture.mjs'); signalState = f.signalState || null; SIGNALS = f.SIGNALS || []; } catch { /* no signals: traffic flows freely */ }

  const keepClear = SIGNALS.map(g => ({ s: g.s, r: g.stop + 12 }));
  const parked = buildParked(ctx, keepClear, standing);

  // ---- moving vehicles
  const cars = []; let serial = 0;
  for (const [kind, n] of Object.entries(MOVING)) for (let i = 0; i < n; i++) {
    const cls = CLASS[kind], index = i % PAINT[kind].length, color = PAINT[kind][index], seed = 1 + (PAINT[kind].length > 1 ? index : i) % 3, v = createVehicle(kind, { color, seed, rider: true }), [lo, hi] = SPEED[cls];
    v.group.rotation.order = 'YXZ';
    cars.push({
      ...v, cls, color, seed, slotsDrawn: moving.add(partsOf(v), p => p.mesh.matrixWorld), meshes: meshesOf(v.group), id: serial++, dir: i % 2 ? 1 : -1, s: 0, u: 0, v: 0, acc: 0, want: (lo + random() * (hi - lo)) / 3.6, slots: SLOTS[cls].map(a => clamp(a, LANE_EDGE[0] + v.width / 2, LANE_EDGE[1] - v.width / 2)),
      slot: 0, target: 0, wish: 0, sway: (cls === 'bus' ? .05 : cls === 'two' ? .16 : .11), swayPhase: random() * 6.28, swayRate: .25 + random() * .35, turn: null, think: random(), held: 0, active: false, retry: 0, brakeTime: 0, steer: 0, lat: 0, yaw: 0, x: 0, z: 0, speed: 0, parked: false,
    });
  }
  // Each side road has its own short round: out on the left, round at the far end, back, and round again before MG Road.
  const loop = [], rounds = [];
  // A road that needs another shape brings its own way: at(q), ROUND, the speed limit(q) and the height(x, z).
  function addRound(route, { R = 1, D0, SPAN, slow = 2.2, seed, reach = 9, at, limit, height, ROUND: own0 }, kinds) {
    const TURN = Math.PI * R, ROUND = own0 || 2 * (SPAN + TURN), round = { route, SPAN, TURN, ROUND, slow, reach, limit, height, cars: [] };
    round.at = at || (q => { q = ((q % ROUND) + ROUND) % ROUND; if (q < SPAN) return route.at(D0 + q, -R); q -= SPAN; if (q < TURN) return route.at(D0 + SPAN + R * Math.sin(q / R), -R * Math.cos(q / R)); q -= TURN; if (q < SPAN) return route.at(D0 + SPAN - q, R); q -= SPAN; return route.at(D0 - R * Math.sin(q / R), R * Math.cos(q / R)); });
    const own = rng(seed); kinds.forEach((kind, i) => {
    const color = kind === 'bus' ? KSRTC : PAINT[kind][(i * 3 + 1) % PAINT[kind].length], v = createVehicle(kind, { color, seed: 1 + i % 3, rider: true }); v.group.rotation.order = 'YXZ';
    round.cars.push({ ...v, round, cls: CLASS[kind], color, seed: 1 + i % 3, slotsDrawn: moving.add(partsOf(v), p => p.mesh.matrixWorld), id: 500 + loop.length + i, q: i * ROUND / kinds.length + own() * 20, v: 4, want: 5.5 + own() * 3, active: true, retry: 0, x: 0, z: 0, yaw: 0, speed: 0, parked: false });
    });
    loop.push(...round.cars); rounds.push(round);
  }
  if (ctx.branch) addRound(ctx.branch, { R: 2.3, D0: 15, SPAN: 225, seed: 3307 }, ['scooter', 'auto', 'motorbike', 'scooter', 'autoElectric', 'scooter', 'auto', 'motorbike']);
  if (ctx.bejai) {
    addRound(ctx.bejai, { R: 2.35, D0: 30, SPAN: 435, seed: 3407, reach: 11 }, ['scooter', 'auto', 'motorbike', 'auto', 'scooter', 'autoElectric', 'motorbike', 'auto', 'scooter', 'auto']);
    addRound(ctx.bejai, { R: 5.45, D0: 30, SPAN: 435, slow: 3, seed: 3413, reach: 11 }, ['bus', 'hatchback', 'suv', 'hatchback', 'bus', 'sedan', 'minitruck', 'bus', 'hatchback', 'suv']);
  }
  // K S Rao Road: two closed ways, kept clear of the stalls and posts beside the road. Speed falls where the way bends.
  const small = ['scooter', 'auto', 'motorbike', 'hatchback', 'auto', 'scooter', 'autoElectric', 'motorbike', 'auto', 'sedan'], large = ['bus', 'hatchback', 'suv', 'auto', 'hatchback', 'sedan', 'minitruck', 'scooter', 'suv', 'motorbike'];
  // The road to Yeyyadi goes the same way round, clear of the islands at Circuit House and KPT.
  for (const [route, u, seed, d0, d1, sets = 4] of [ctx.ksr && [ctx.ksr, 2.15, 3511, 45, 22], ctx.ksr && [ctx.ksr, 5.35, 3517, 38, 14], ctx.yey && [ctx.yey, 2.15, 3607, 6, 18], ctx.yey && [ctx.yey, 5.35, 3613, 2, 14], ...ctx.more.flatMap((r, i) => [[r, 2.15, 3701 + i * 20, r.loops[0], r.loops[1], r.count], [r, 5.35, 3707 + i * 20, r.loops[0] - 4, r.loops[1] - 4, r.count]]), ...(ctx.oss || []).flatMap(q => q.roads.flatMap((r, i) => [[r, r.lane > 2 ? 3 : 1.9, 3851 + i * 20, r.loops[0], r.loops[1], r.count], r.lane > 2 && [r, 6, 3857 + i * 20, r.loops[0] - 4, r.loops[1] - 4, r.count]])), ...ctx.town.map((r, i) => [r, Math.min(2.1, r.half(r.back) / 2 + .1), 3901 + i * 10, 14, 14, r.count])].filter(Boolean)) { const kinds = u < 4 ? small : large;
    let pts = route.way(u, d0, (route.turnAt ?? (route.onward ? route.length : route.limit)) - d1); const n = () => pts.length, even = () => { for (let k = 0; k < 6; k++) pts = pts.map((p, i) => { const a = pts[(i + n() - 1) % n()], b = pts[(i + 1) % n()]; return [(a[0] + p[0] * 2 + b[0]) / 4, (a[1] + p[1] * 2 + b[1]) / 4]; }); };
    for (let k = 0; k < 5; k++) { even(); if (k < 4) pts = pts.map(([x, z]) => { ctx.land?.solid(x, z, u > 4 ? 1.2 : 1, (nx, nz, deep) => { x += nx * deep; z += nz * deep; }); return route.keepOff ? route.keepOff(x, z, u) : [x, z]; }); }
    const cum = [0]; for (let i = 1; i <= n(); i++) cum.push(cum[i - 1] + Math.hypot(pts[i % n()][0] - pts[i - 1][0], pts[i % n()][1] - pts[i - 1][1])); const ROUND = cum.at(-1), turn = i => { const a = pts[(i + n() - 3) % n()], p = pts[i], b = pts[(i + 3) % n()], h = Math.atan2(b[0] - p[0], b[1] - p[1]) - Math.atan2(p[0] - a[0], p[1] - a[1]); return Math.abs(Math.atan2(Math.sin(h), Math.cos(h))) / 3; };
    const limit = pts.map((_, i) => Math.max(2, Math.min(9, Math.sqrt(2 / Math.max(turn(i), .001))))); for (let k = 0; k < 2; k++) for (let i = n() - 1; i >= 0; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[(i + 1) % n()] ** 2 + 2.4 * (cum[i + 1] - cum[i])));
    const index = q => { let lo = 1, hi = n(); while (lo < hi) { const m = lo + hi >> 1; if (cum[m] < q) lo = m + 1; else hi = m; } return lo; }, wrap = q => ((q % ROUND) + ROUND) % ROUND;
    addRound(route, { seed, reach: 14, ROUND, at: q => { q = wrap(q); const i = index(q), a = pts[i - 1], b = pts[i % n()], t = (q - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }, limit: q => limit[index(wrap(q)) - 1], height: route.ground }, Array.from({ length: sets }, () => kinds).flat());
  }
  function stepLoop(dt, round) {
    const { route, SPAN, TURN, ROUND, slow, reach, limit, height, at: onLoop, cars: loop } = round;
    // A road that nobody can see stands still. Its vehicles are placed once, so that they are not all at one point.
    if (route.count) { const c = ctx.camera.position, far = route.near(c.x, c.z) ? route.locate(c.x, c.z).far : 1e3; if (far > 450 && round.placed) return; round.placed = true; }
    const things = [...(ctx.player ? [{ x: ctx.player.x, z: ctx.player.z, r: Math.max(.5, (ctx.player.width || 1) / 2), l: ctx.player.length || .5, yaw: ctx.player.yaw }] : []), ...(ctx.leftVehicles || []).map(b => ({ x: b.x, z: b.z, r: b.width / 2, l: b.length, yaw: b.yaw }))].filter(b => route.locate(b.x, b.z).far < reach);
    const blocked = (x, z, w) => things.some(b => { const dx = x - b.x, dz = z - b.z, s = Math.sin(b.yaw), c = Math.cos(b.yaw); return Math.abs(dx * s + dz * c) < b.l / 2 + .4 && Math.abs(dx * c - dz * s) < b.r + w / 2 + .3; });
    for (const c of loop) {
      if (!c.active) { c.retry -= dt; const [x, z] = onLoop(c.q); if (c.retry <= 0 && Math.hypot(x - ctx.camera.position.x, z - ctx.camera.position.z) > 60 && !loop.some(o => o !== c && o.active && Math.abs(o.q - c.q) < 8)) { c.active = true; c.v = 0; } else continue; }
      let gap = 60; for (const o of loop) if (o !== c && o.active) { const ahead = ((o.q - c.q) % ROUND + ROUND) % ROUND - (o.length + c.length) / 2; if (ahead < gap) gap = ahead; }
      if (things.length) for (let k = c.length / 2; k < 16; k += .7) { const [x, z] = onLoop(c.q + k); if (blocked(x, z, c.width)) { gap = Math.min(gap, k - c.length / 2 - .5); break; } }
      const p = (c.q % ROUND + ROUND) % ROUND, leg = p % (SPAN + TURN), v0 = limit ? limit(p) : leg > SPAN - 12 || leg < 1 ? slow + Math.max(0, SPAN - leg) * .28 : c.want;
      if (limit && v0 < 3.5) gap -= 2.2; // on a tight bend the corners of two vehicles come closer than the way between them
      const acc = idm(c, Math.min(c.want, v0), Math.max(gap, .15), 0); c.v = Math.max(0, c.v + acc * dt); const move = Math.min(c.v * dt, Math.max(0, gap - .3)); if (move < c.v * dt) c.v = move / Math.max(dt, .001);
      c.q += move; const [x, z] = onLoop(c.q), [ax, az] = onLoop(c.q - .5), [bx, bz] = onLoop(c.q + .5), was = c.yaw; c.yaw = Math.atan2(bx - ax, bz - az); c.x = x; c.z = z; c.speed = c.v; const y = height ? height(x, z) : 0, s2 = Math.sin(c.yaw) * 1.5, c2 = Math.cos(c.yaw) * 1.5; c.y = y; if (height) c.group.rotation.x = Math.atan((height(x - s2, z - c2) - height(x + s2, z + c2)) / 3);
      const turnBy = Math.atan2(Math.sin(c.yaw - was), Math.cos(c.yaw - was)); c.steer = clamp(turnBy / Math.max(move, .02) * 1.3, -.5, .5); c.group.position.set(x, y, z); c.group.rotation.y = c.yaw; if (c.cls === 'two') c.group.rotation.z = clamp(-c.steer * Math.min(c.v / 8, 1) * .6, -.2, .2);
      for (const w of c.wheels) { w.mesh.rotation.order = 'YXZ'; w.mesh.rotation.x = (w.mesh.rotation.x + move / w.radius) % 6.283185; if (w.steer) w.mesh.rotation.y = c.steer; }
      const brake = acc < -.7 || c.v < .25; if (brake !== c.brake) { c.brake = brake; c.setBrake?.(brake); }
    }
  }
  moving.finish(); standing.finish();
  // Shuffle once, so kinds mix along the road.
  for (let i = cars.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cars[i], cars[j]] = [cars[j], cars[i]]; }
  cars.forEach((c, i) => { c.dir = i % 2 ? 1 : -1; });

  ctx.traffic = [];
  const publish = () => { ctx.traffic.length = 0; for (const c of cars) if (c.active) ctx.traffic.push(c); for (const c of loop) if (c.active) ctx.traffic.push(c); for (const p of parked) ctx.traffic.push(p); };

  const side = d => -d;                                     // northbound (+1) runs on u < 0
  const endOf = d => d > 0 ? L + 12 : ctx.krr ? FIRST + 6 : -8;   // the U-turn: round the Ladyhill island, and across the open circle at the other end
  const TURN_U = TURN_R;
  const beside = (a, ua, b, ub, pad) => Math.abs(ua - ub) < (a.width + b.width) / 2 + pad + (a.swing || 0) + (b.swing || 0); // swing: how far the corners stick out while a body is turned
  const padFor = c => c.cls === 'two' ? .13 : .2;

  // Everything that is not a vehicle but must not be hit: the player and people crossing.
  const obstacles = []; let now = 0;
  function readObstacles() {
    obstacles.length = 0;
    const p = ctx.player;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      const at = Number.isFinite(p.s) && Number.isFinite(p.u) ? p : spine.locate(p.x, p.z), rel = (p.yaw || 0) - spine.frame(at.s).yaw, c = Math.abs(Math.cos(rel)), n = Math.abs(Math.sin(rel)), len = p.length || (p.inCar ? 4.2 : .6), wid = p.width || (p.inCar ? 1.8 : .6);
      obstacles.push({ s: at.s, u: at.u, length: len * c + wid * n, width: len * n + wid * c, vs: (p.speed || 0) * Math.cos(rel), soft: false });
    }
    for (const b of ctx.leftVehicles || []) { const at = spine.locate(b.x, b.z); obstacles.push({ s: at.s, u: at.u, length: b.length, width: b.width, vs: 0, soft: false }); } // cars the player has got out of, if published
    for (const q of ctx.crossing || []) obstacles.push({ s: q.s, u: q.u, length: .6, width: .9, vs: 0, soft: true });
  }

  // Distance from the front of c to the next thing in its way, and that thing's speed. Slot test at lateral position u.
  function lookAhead(c, u, out) {
    out.gap = 1e3; out.v = 0; out.who = null;
    const consider = (gap, v, who) => { if (gap < out.gap) { out.gap = gap; out.v = v; out.who = who; } };
    const pad = padFor(c), end = endOf(c.dir);
    if (c.turn) {
      for (const o of cars) if (o !== c && o.active) {
        if (o.turn && o.turn.end === c.turn.end) { if (o.turn.q > c.turn.q) consider(o.turn.q - c.turn.q - (c.length + o.length) / 2 - .8, o.v, o); }
        else if (!o.turn && o.dir === -c.dir && beside(c, side(o.dir) * TURN_U, o, o.u, .3)) { const past = (o.s - c.turn.end) * o.dir; if (past > -2 && past < 40) consider(TURN_LEN - c.turn.q + past - (c.length + o.length) / 2 - .8, o.v, o); }
      }
    } else {
      const toEnd = (end - c.s) * c.dir;
      for (const o of cars) if (o !== c && o.active) {
        if (o.turn) { if (o.turn.end === end && toEnd < 40) consider(toEnd + o.turn.q - (c.length + o.length) / 2 - .8, o.v, o); continue; }
        if (o.dir !== c.dir) continue;
        const ahead = (o.s - c.s) * c.dir; if (ahead <= 0 || ahead > 90) continue;
        if (beside(c, u, o, o.u, pad) || (Math.abs(o.target - o.u) > .5 && beside(c, u, o, o.u + Math.sign(o.target - o.u) * .5, pad))) consider(ahead - (c.length + o.length) / 2, o.v, o);
        // Courtesy: at times, let a stuck neighbour pull in ahead.
        else if (o.v < 2.5 && Math.abs(o.wish - o.u) > .8 && Math.sin(now * .35 + c.id * 2.1) > -.1 && beside(c, u, o, o.wish, pad)) { const gap = ahead - (c.length + o.length) / 2; if (gap > 2.5 + c.v * c.v / 5 && gap < 25) consider(gap - 2, o.v, o); }
      }
    }
    for (const o of obstacles) {
      const ahead = (o.s - c.s) * c.dir; if (ahead <= 0 || ahead > 60) continue;
      if (!beside(c, u, o, o.u, o.soft ? .5 : .35)) continue;
      const gap = ahead - (c.length + o.length) / 2; if (o.soft && gap < c.v * c.v / 14 - .5) continue; // already too close to stop for a walker who steps out
      consider(gap - (o.soft ? 1.2 : .6), Math.max(0, o.vs * c.dir), o);
    }
    return out;
  }

  // May c sit at lateral position u right now? Used for every sideways move, so bodies never slide into each other.
  function sideClear(c, u, front, back) {
    const pad = c.cls === 'two' ? .14 : c.length > 6 ? .42 : .3; // includes the corner swing of a body that is turning in
    for (const o of cars) if (o !== c && o.active && !o.turn && o.dir === c.dir) {
      const d = (o.s - c.s) * c.dir, reach = (c.length + o.length) / 2;
      if (d > -(reach + back + Math.max(0, o.v - c.v) * 1.2 * (back > 1 ? 1 : 0)) && d < reach + front && beside(c, u, o, o.u, pad) && Math.abs(u - o.u) < Math.abs(c.u - o.u)) return false;
    }
    for (const o of obstacles) { const d = (o.s - c.s) * c.dir, reach = (c.length + o.length) / 2; if (d > -reach - .5 && d < reach + front && beside(c, u, o, o.u, .3) && Math.abs(u - o.u) < Math.abs(c.u - o.u)) return false; }
    return true;
  }

  const scan = {}, scan2 = {};
  // The usable width on the side c drives on, d metres ahead of it. Kerbs, stalls and islands narrow KRR Road in places.
  const roomAt = (s, dir) => ctx.krr && s < -20 ? ctx.krr.room(s, side(dir)) : LANE_EDGE[1];
  function roomAhead(c) { if (!ctx.krr || c.s > 40) return LANE_EDGE[1]; let r = LANE_EDGE[1]; for (let d = -c.length / 2; d < 45; d += 1) r = Math.min(r, roomAt(c.s + c.dir * d, c.dir)); return r; }
  function chooseSlot(c) {
    const sd = side(c.dir), toEnd = (endOf(c.dir) - c.s) * c.dir;
    if (toEnd < (ctx.krr && c.dir < 0 ? 115 : 150)) { c.slot = -1; c.target = c.wish = sd * TURN_U; return; }           // single file for the turn at the circle
    let best = null, dream = -1e9; c.wish = c.u; const widest = roomAhead(c) - c.width / 2 - .15;
    c.slots.forEach((a, i) => {
      const u = sd * Math.min(a, widest); lookAhead(c, u, scan);
      const free = Math.min(scan.gap + scan.v * 2.5, 55), same = c.slot === i;
      const score = free - i * 7 + (same ? 9 : 0) - Math.abs(u - c.u) * 1.2;
      if (score > dream) { dream = score; c.wish = u; }
      if ((same || sideClear(c, u, 1.5, 2.5)) && (!best || score > best.score)) best = { score, i, u };
    });
    if (best) { c.slot = best.i; c.target = best.u; } else c.target = c.u;
  }

  // ---- entering and leaving the window
  const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4(), ball = new THREE.Sphere();
  const inView = (x, z, r = 4) => { ball.center.set(x, 1, z); ball.radius = r; return frustum.intersectsSphere(ball); };
  function fits(c, s, dir, u) {
    for (const o of cars) if (o !== c && o.active) { if (o.turn ? Math.abs(o.s - s) < 26 : o.dir === dir && Math.abs(o.s - s) < (c.length + o.length) / 2 + 6 && beside(c, u, o, o.u, .3)) return false; }
    return !obstacles.some(o => Math.abs(o.s - s) < 16 && Math.sign(o.u) === Math.sign(u));
  }
  function settle(c, s, dir, i) {
    Object.assign(c, { s, dir, slot: i, u: side(dir) * c.slots[i], target: side(dir) * c.slots[i], wish: side(dir) * c.slots[i], v: c.want * (.75 + random() * .2), acc: 0, turn: null, swing: 0, active: true, held: 0, lat: 0, steer: 0 });
  }
  function enter(c, focus, anywhere) {
    const north = cars.filter(o => o !== c && o.active && o.dir > 0).length, south = cars.filter(o => o !== c && o.active && o.dir < 0).length;
    for (let tries = anywhere ? 30 : 6; tries > 0; tries--) {
      let dir = north === south ? (random() < .5 ? 1 : -1) : north < south ? 1 : -1; if (tries % 3 === 0) dir = -dir;
      let s;
      if (anywhere) s = focus.s + (random() * 2 - 1) * (WINDOW - 8);
      else {
        const edge = random() < .5 ? -1 : 1; s = focus.s + edge * (WINDOW - 4 - random() * 14);
        if ((dir * c.want - focus.v) * edge > -.5) continue;                       // must be closing on the viewer
      }
      if (s < FIRST + 40 || s > L - 40) continue;
      const i = random() < .75 ? 0 : 1, u = side(dir) * c.slots[i]; if (!fits(c, s, dir, u) || roomAt(s, dir) < c.slots[i] + c.width / 2 || roomAt(s + dir * 8, dir) < c.slots[i] + c.width / 2) continue;
      const f = spine.frame(s); if (!anywhere && inView(f.x + f.nx * u, f.z + f.nz * u) && Math.abs(s - focus.s) < 235) continue;
      if (anywhere && signalNear(s, dir)) continue;
      settle(c, s, dir, i); return true;
    }
    c.active = false; c.retry = .4 + random() * .8; return false;
  }
  const signalNear = (s, dir) => SIGNALS.some(g => Math.abs(s - g.s) < g.stop + 5);

  // Gap to a stop line that must be obeyed now, or 1e3.
  function signalGap(c) {
    if (!signalState || c.turn) return 1e3;
    for (const g of SIGNALS) {
      const line = g.s - c.dir * g.stop, gap = (line - c.s) * c.dir - c.length / 2 - .7; if (gap < -1.2 || gap > 85) continue;
      const state = signalState(ctx, line); if (state === 'green') return 1e3;
      if (gap < c.v * c.v / (2 * (state === 'red' ? 5.5 : 3)) - .3) return 1e3;     // past the point of stopping: clear the junction
      return Math.max(gap, .01);
    }
    return 1e3;
  }

  function idm(c, v0, gap, vLead) {
    const a = ACCEL[c.cls], b = 2.4, headway = c.cls === 'two' ? .75 : 1.05, s0 = c.cls === 'two' ? 1 : 1.6;
    let acc = a * (1 - Math.pow(c.v / Math.max(v0, .1), 4));
    if (gap < 900) { const want = s0 + Math.max(0, c.v * headway + c.v * (c.v - vLead) / (2 * Math.sqrt(a * b))); acc -= a * (want / Math.max(gap, .15)) ** 2; }
    return clamp(acc, -7.5, a);
  }

  function step(c, dt, time) {
    c.think -= dt; if (c.think <= 0 && !c.turn) { c.think = .45 + random() * .5; chooseSlot(c); }
    const end = endOf(c.dir), toEnd = (end - c.s) * c.dir;
    lookAhead(c, c.u, scan); let gap = scan.gap, lead = scan.v;
    if (!c.turn && Math.abs(c.target - c.u) > .35) { lookAhead(c, c.u + Math.sign(c.target - c.u) * .4, scan2); if (scan2.gap < gap && scan2.gap > 0) { gap = scan2.gap; lead = scan2.v; } }
    let v0 = c.want;
    if (c.turn) v0 = 3.9; else if (toEnd < 60) v0 = Math.min(v0, Math.sqrt(3.9 ** 2 + 2 * 1.3 * Math.max(0, toEnd)));
    // Filtering riders slow down beside a queue.
    if (c.cls === 'two' && !c.turn) for (const o of cars) if (o !== c && o.active && o.dir === c.dir && !o.turn && o.v < 2 && Math.abs(o.s - c.s) < 5 && Math.abs(o.u - c.u) < 2) { v0 = Math.min(v0, 3.6); break; }
    let acc = idm(c, v0, gap, lead);
    const red = signalGap(c); if (red < 900) acc = Math.min(acc, idm(c, v0, red + .9, 0));
    let hold = 1e3;
    if (!c.turn && toEnd < 90 && Math.abs(Math.abs(c.u) - TURN_U) > .35) { hold = toEnd - 26 - c.length / 2; acc = Math.min(acc, idm(c, v0, Math.max(hold, .1) + 1, 0)); }
    // Wait short of a narrow place until there is a gap to pull in.
    if (!c.turn && ctx.krr && c.s < 20) for (let d = c.length / 2; d < 36; d += 1) if (roomAt(c.s + c.dir * d, c.dir) < Math.abs(c.u) + c.width / 2 + .02) { hold = Math.min(hold, d - c.length / 2 - 1); acc = Math.min(acc, idm(c, v0, Math.max(hold, .1) + 1, 0)); break; }
    c.acc += (acc - c.acc) * Math.min(1, dt * (acc < c.acc ? 9 : 4));
    c.v = Math.max(0, c.v + c.acc * dt); if (c.v < .06 && acc <= 0) c.v = 0;
    // Hard limit behind the smooth model: never move into the space of the thing ahead.
    let move = c.v * dt; const room = Math.min(gap, red < 900 ? red + .3 : 1e3, hold) - .35;
    if (move > room) { move = Math.max(0, room); c.v = Math.min(c.v, move / Math.max(dt, .001)); }

    if (c.turn) {
      c.turn.q += move; const a = Math.min(c.turn.q / TURN_R, Math.PI), d = c.turn.dir;
      c.s = c.turn.end + d * TURN_R * Math.sin(a); c.u = side(d) * TURN_U * Math.cos(a); c.lat = 0;
      const f = spine.frame(c.s), along = d * Math.cos(a), across = d * Math.sin(a);
      c.yaw = Math.atan2(f.tx * along + f.nx * across, f.tz * along + f.nz * across); c.steer = -.5;
      if (c.turn.q >= TURN_LEN) { c.dir = -d; c.s = c.turn.end - d * (c.turn.q - TURN_LEN); c.u = side(c.dir) * TURN_U; c.turn = null; c.slot = -1; c.target = c.u; c.think = 1.2; }
    } else {
      c.s += c.dir * move;
      const goal = c.target + Math.sin(time * c.swayRate + c.swayPhase) * (c.slot === 1 && c.cls === 'two' ? .05 : c.sway) * clamp(c.v / 5, 0, 1);
      const quick = c.cls === 'two' ? .2 : c.cls === 'bus' ? .09 : .13, shuffle = Math.abs(goal - c.u) > .04 && red > 900 && (gap < 8 || hold < 8) ? .5 : 0, limit = Math.max(shuffle, Math.min(c.v * quick, c.cls === 'two' ? 1.5 : 1.05)); // shuffle: edging out from behind something stopped
      const rate = clamp((goal - c.u) * .9, -limit, limit); c.lat += clamp(rate - c.lat, -dt * 1.6, dt * 1.6); if (Math.abs(c.lat) > limit) c.lat = Math.sign(c.lat) * limit;
      const next = clamp(Math.abs(c.u + c.lat * dt), LANE_EDGE[0] + c.width / 2, (c.s < -10 && toEnd > 90 ? LANE_EDGE[1] - .5 : LANE_EDGE[1]) - (c.length > 6 ? .15 : 0) - c.width / 2) * side(c.dir);
      if (sideClear(c, next, .5, .5)) { c.u = next; c.held = 0; } else { c.lat = 0; c.held += dt; if (c.held > 1.5) { c.held = 0; if (toEnd > 150) c.think = 0; } }
      const f = spine.frame(c.s), slip = c.v > .3 ? clamp(c.lat / Math.max(c.v, 2), -.16, .16) : 0;
      const wish = Math.atan2(f.tx * c.dir + f.nx * slip, f.tz * c.dir + f.nz * slip); let turnBy = wish - c.yaw; turnBy = Math.atan2(Math.sin(turnBy), Math.cos(turnBy));
      const road = c.yaw - Math.atan2(f.tx * c.dir, f.tz * c.dir); c.swing = Math.min(.45, Math.abs(Math.sin(road)) * c.length / 2);
      if (Math.abs(turnBy) > 1) c.yaw = wish; else c.yaw += turnBy * Math.min(1, dt * 6);
      c.steer += (clamp(turnBy * 4, -.45, .45) - c.steer) * Math.min(1, dt * 6);
      if ((end - c.s) * c.dir <= 0) c.turn = { end, dir: c.dir, q: Math.abs(end - c.s) };
    }
    c.speed = c.v; c.brakeTime = c.acc < -.7 || c.v < .25 ? .25 : c.brakeTime - dt;
  }

  function pose(c, dt) {
    const f = spine.frame(c.s), g = c.group; c.x = f.x + f.nx * c.u; c.z = f.z + f.nz * c.u;
    const on = ctx.krr && c.s < 0, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), high = a => ctx.krr.ground(c.x + fx * a, c.z + fz * a), y = on ? high(0) : 0, slope = on ? Math.atan((high(1.5) - high(-1.5)) / 3) : 0;
    c.y = y; c.slope = (c.slope || 0) + (slope - (c.slope || 0)) * (dt ? Math.min(1, dt * 8) : 1);
    g.position.set(c.x, y, c.z); g.rotation.y = c.yaw;
    if (c.cls === 'two') { g.rotation.z = clamp(-c.steer * Math.min(c.v / 8, 1) * .6, -.22, .22); g.rotation.x = -c.slope; } else g.rotation.x = clamp(-c.acc * .004, -.012, .02) - c.slope;
    for (const w of c.wheels) { w.mesh.rotation.order = 'YXZ'; w.mesh.rotation.x = (w.mesh.rotation.x + c.v * dt / w.radius) % 6.283185; if (w.steer) w.mesh.rotation.y = c.steer; }
    const brake = c.brakeTime > 0; if (brake !== c.brake) { c.brake = brake; c.setBrake?.(brake); }
  }

  // ---- drawing
  // The batches cull each part against the camera and the shadow frustum; here only distance picks the detail level.
  const modeAt = (o, d) => o.taken || d > (!o.parked ? 330 : o.length < 2.3 ? 150 : 230) ? 'none' : d > TINY ? 'tiny' : d < (o.length > 6 ? 40 : 28) ? 'near' : 'far';
  function draw() {
    const { x, z } = ctx.camera.position;
    for (const c of [...cars, ...loop]) { const mode = c.active ? modeAt(c, Math.hypot(c.x - x, c.z - z)) : 'none'; if (mode !== 'none') c.group.updateMatrixWorld(true); moving.show(c.slotsDrawn, mode, !!c.brake, true); }
    for (const p of parked) { const mode = modeAt(p, Math.hypot(p.x - x, p.z - z)); if (mode !== p.mode) { p.mode = mode; standing.show(p.slots, mode, false, false); } }
  }

  const focus = { s: NaN, v: 0 };
  function update(dt, time) {
    const useCamera = ctx.testCamera || !ctx.player, at = useCamera ? spine.locate(ctx.camera.position.x, ctx.camera.position.z).s : (Number.isFinite(ctx.player.s) ? ctx.player.s : spine.locate(ctx.player.x, ctx.player.z).s);
    const s = clamp(at, FIRST, L), jumped = !(Math.abs(s - focus.s) < 100); // also true on the first frame
    if (!jumped && dt > 0) focus.v += (clamp((s - focus.s) / dt, -40, 40) - focus.v) * Math.min(1, dt * 2); else if (jumped) focus.v = 0;
    focus.s = s;
    ctx.camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse));
    now = time; readObstacles();
    if (jumped) { for (const c of cars) c.active = false; for (const c of cars) if (enter(c, focus, true)) { c.yaw = spine.frame(c.s).yaw + (c.dir > 0 ? 0 : Math.PI); pose(c, 0); } }
    // Front to back within each direction, so followers react to positions already updated this frame.
    cars.sort((a, b) => (a.turn ? -1 : 0) - (b.turn ? -1 : 0) || a.dir - b.dir || (b.s - a.s) * a.dir);
    for (const c of cars) {
      if (!c.active) { c.retry -= dt; if (c.retry <= 0 && enter(c, focus, false)) c.yaw = spine.frame(c.s).yaw + (c.dir > 0 ? 0 : Math.PI); else continue; }
      step(c, dt, time);
      const off = Math.abs(c.s - focus.s), nearEnd = (endOf(c.dir) - c.s) * c.dir < 80;
      if (off > WINDOW + 6 || (nearEnd && !c.turn && off > 60 && !inView(c.x, c.z, 8))) { if (off <= WINDOW + 6 || !inView(c.x, c.z, 5) || off > WINDOW + 30) { if (enter(c, focus, false)) c.yaw = spine.frame(c.s).yaw + (c.dir > 0 ? 0 : Math.PI); else continue; } }
      pose(c, dt);
    }
    for (const round of rounds) stepLoop(Math.min(dt, .1), round); publish(); draw();
  }
  ctx.updaters.push(update);
  Object.assign(focus, { s: NaN }); publish();
  // Lets tests run the simulation faster than real time.
  ctx.trafficDebug = { loop, rounds, cars, parked, update, focus };
}
