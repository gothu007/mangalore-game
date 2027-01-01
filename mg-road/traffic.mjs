// Moving and parked vehicles for MG Road.
// The simulation runs in road coordinates (s, u). All vehicles share BatchedMesh objects, one per material,
// so 34 moving vehicles and some 300 parked ones cost a handful of draw calls.
import { oldRoad } from './kalasha-site.mjs';
import { THREE, rng } from './core.mjs';
import { createVehicle, plateOf } from './vehicles.mjs';
import { createNpc } from './npc.mjs';
import { specOf } from './physics.mjs';

const MOVING = { scooter: 6, motorbike: 4, auto: 6, autoElectric: 2, hatchback: 6, sedan: 3, suv: 3, bus: 2, minitruck: 2 };
// Preferred |u| for each class, best first. Two-wheelers hug the left edge and filter between the two car lanes.
const SLOTS = { two: [6.12, 3.75, 5.5, 2.2], auto: [5.8, 2.3], car: [2.2, 5.4], bus: [5.12, 2.2], truck: [5.4, 2.2] };
const CLASS = { scooter: 'two', motorbike: 'two', auto: 'auto', autoElectric: 'auto', hatchback: 'car', sedan: 'car', suv: 'car', bus: 'bus', minitruck: 'truck' };
const SPEED = { two: [30, 45], auto: [24, 36], car: [30, 45], bus: [24, 36], truck: [22, 34] }; // km/h
const ACCEL = { two: 2.4, auto: 1.5, car: 1.9, bus: 1.1, truck: 1.2 };
const FAST = { two: 17, auto: 12.5, car: 24, bus: 19, truck: 17 }; // m/s on a highway
const agile = c => c.length > 6 ? .16 : c.length > 3.75 ? .34 : .42; // metres to the side for each metre forwards when steering round something
const LANE_EDGE = [.8, 6.42];                  // bodies stay between these |u| values
const SHOWN = 335, SLEEP = 350, MARK = 20, ROUND_ABOUT = 400, CELL = 64; // metres: nothing is drawn beyond SHOWN, a round farther than SLEEP stands still, ROUND_ABOUT is the reach of the list of near vehicles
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
const spare = new THREE.Matrix4(), tint = new THREE.Color();
class VehicleBatch {
  constructor(scene, name) { this.scene = scene; this.name = name; this.pending = []; this.meshes = new Map(); this.close = new Set(); }
  // Every mesh keeps the set of its visible instances, so that a picture costs what is near and not what the whole map holds.
  static see(m, id, on) { m.setVisibleAt(id, on); on ? m.live.add(id) : m.live.delete(id); }
  // Writes a place and notes the row of the texture that holds it: send() gives the graphics card only the rows that changed.
  static put(m, id, matrix) { if (!m.sent) { m.setMatrixAt(id, matrix); return; } const { data, width } = m._matricesTexture.image; matrix.toArray(data, id * 16); m.rows.add(Math.floor(id * 4 / width)); }
  static send(m, renderer) {
    if (!m.rows.size) return; const t = m._matricesTexture, place = renderer.properties.get(t).__webglTexture, { data, width } = t.image, rows = [...m.rows].sort((a, b) => a - b); m.rows.clear(); if (!place || rows.length > t.image.height * .6) { t.needsUpdate = true; return; }
    const gl = renderer.getContext(); renderer.state.bindTexture(gl.TEXTURE_2D, place); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (let i = 0; i < rows.length;) { let k = i; while (k + 1 < rows.length && rows[k + 1] - rows[k] < 12) k++; const from = rows[i], n = rows[k] - from + 1; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, from, width, n, gl.RGBA, gl.FLOAT, data, from * width * 4); i = k + 1; } // rows close to each other go together
  }
  // kind and plate give the number that the body shader writes on this vehicle's plates.
  add(parts, matrixOf, kind, plate) { const slots = parts.map(p => ({ ...p, local: p.local || p.mesh.matrixWorld.clone(), matrix: matrixOf(p), ids: [], kind, plate })); this.pending.push(slots); return slots; }
  // Moves parts that hang on a shared template (p.local) to a new place.
  place(slots, base) { for (const p of slots) { spare.multiplyMatrices(base, p.local); for (const i of p.ids) VehicleBatch.put(i.m, i.id, spare); } }
  finish() {
    const wants = new Map(); // material -> { geometries, instances }
    for (const slots of this.pending) for (const p of slots) for (const [material, lit] of [[p.off, false], [p.on, true]]) if (material) {
      if (!wants.has(material)) wants.set(material, { geometries: new Set(), items: [] }); const w = wants.get(material); w.geometries.add(p.mesh.geometry); w.items.push({ p, lit });
    }
    for (const [material, w] of wants) {
      let vertices = 0, indices = 0; for (const g of w.geometries) { vertices += g.attributes.position.count; indices += g.index ? g.index.count : 0; }
      const m = new THREE.BatchedMesh(w.items.length, vertices, indices, material), ids = new Map();
      for (const g of w.geometries) { if (!g.boundingSphere) g.computeBoundingSphere(); ids.set(g, m.addGeometry(g)); }
      m.sortObjects = false; m.frustumCulled = false; m.castShadow = w.items.some(i => i.p.mesh.castShadow); m.receiveShadow = true; m.name = this.name; m.live = new Set(); m.rows = new Set(); m.sent = false;
      m._matricesTexture.onUpdate = () => { m.sent = true; }; m.onBeforeRender = drawLive;
      for (const { p, lit } of w.items) { const id = m.addInstance(ids.get(p.mesh.geometry)); m.setMatrixAt(id, p.matrix); m.setVisibleAt(id, false); if (!p.on && p.plate !== undefined) m.setColorAt(id, plateOf(p.kind, p.plate, tint)); p.ids.push({ m, id, lit, shown: false }); }
      this.meshes.set(material, m); this.scene.add(m);
      // The shadow map draws the simple far bodies in place of the detailed near ones.
      const swap = near => { for (const pair of this.close) for (const p of pair) for (const i of p.ids) if (i.m === m && p.level !== 'both') if (p.level !== 'tiny') VehicleBatch.see(m, i.id, p.level === (near ? 'near' : 'far')); };
      m.onBeforeShadow = (...a) => { swap(false); m.onBeforeRender(a[0], null, a[3], a[4]); }; m.onAfterShadow = () => swap(true);
    }
    this.pending.length = 0;
  }
  // mode: 'near' | 'far' | 'tiny' | 'none'
  show(slots, mode, lit, move, base) {
    if (mode === slots.mode && (mode === 'none' || lit === slots.lit && !move)) return; slots.mode = mode; slots.lit = lit;
    if (mode === 'near' && slots.some(p => p.level === 'far')) this.close.add(slots); else this.close.delete(slots);
    for (const p of slots) for (const i of p.ids) {
      const on = mode !== 'none' && (p.level === 'both' || p.level === mode) && (!p.on || i.lit === lit);
      if (on !== i.shown) { i.shown = on; VehicleBatch.see(i.m, i.id, on); }
      if (move && (on || (mode === 'near' && p.level === 'far'))) VehicleBatch.put(i.m, i.id, base ? spare.multiplyMatrices(base, p.local) : p.mesh.matrixWorld);
    }
  }
}
// In place of BatchedMesh's own walk over all instances: only the visible ones are held against the camera. Works on the private lists of three.js r180.
const view = new THREE.Frustum(), viewMatrix = new THREE.Matrix4(), bound = new THREE.Sphere();
function drawLive(renderer, scene, camera, geometry) {
  VehicleBatch.send(this, renderer); const { live } = this; if (!live.size) { this._multiDrawCount = 0; return; } const wide = geometry.getIndex()?.array.BYTES_PER_ELEMENT || 1, texture = this._indirectTexture, order = texture.image.data; let n = 0;
  view.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld), camera.coordinateSystem, camera.reversedDepth);
  for (const id of live) { const g = this._instanceInfo[id].geometryIndex; this.getMatrixAt(id, spare); if (!view.intersectsSphere(this.getBoundingSphereAt(g, bound).applyMatrix4(spare))) continue; const info = this._geometryInfo[g]; this._multiDrawStarts[n] = info.start * wide; this._multiDrawCounts[n] = info.count; order[n++] = id; }
  if (n) texture.needsUpdate = true; this._multiDrawCount = n; this._visibilityChanged = false;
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

const templates = new Map();
// One vehicle without a driver per look, shared by all that stand or lie somewhere.
function template(kind, color, seed) {
  const key = kind + color + seed; if (!templates.has(key)) { const v = createVehicle(kind, { color, seed, rider: false }); v.parts = partsOf(v).map(p => ({ ...p, local: p.mesh.matrixWorld.clone() })); templates.set(key, v); }
  return templates.get(key);
}
const FACE = 8.58; // |u| of the kerb face on the wide roads; no parked body reaches over it
function buildParked(ctx, keepClear, batch) {
  const random = rng(4127), solid = nearColliders(ctx), parked = [], L = ctx.spine.length; ctx.standing = []; // outlines for people.mjs: parked vehicles are not in ctx.colliders, because they can be pushed
  const clear = (s, side, half) => s > 30 && s < L - 30 && !ctx.isOpen(s, side, half + 4) && !keepClear.some(k => Math.abs(k.s - s) < k.r + half)
    && !solid.some(c => c.s1 > s - half - .3 && c.s0 < s + half + .3 && (side > 0 ? c.u1 > 6.7 && c.u0 < 8.8 : c.u0 < -6.7 && c.u1 > -8.8));
  const place = (kind, side, s, u, turn, seed, solidAlone, pose) => {
    const color = pose?.color || pick(PAINT[kind], random); if (PAINT[kind].length > 1) seed = 1 + PAINT[kind].indexOf(color) % 3; // few distinct looks, so memory stays small
    const v = template(kind, color, seed), f = ctx.spine.frame(s), group = new THREE.Object3D(), reach = a => (Math.abs(Math.sin(a)) * v.length + Math.abs(Math.cos(a)) * v.width) / 2, plate = 5000 + parked.length; let yaw = f.yaw + (side > 0 ? Math.PI : 0) + turn;
    u = side * Math.min(Math.abs(u), FACE - reach(turn)); if (pose?.on && Math.abs(pose.u) > 7 && Math.abs(pose.u) < FACE) { const [x, z] = pose.on.at(pose.d, Math.sign(pose.u) * Math.min(Math.abs(pose.u), FACE - reach(pose.turn))); pose = { ...pose, x, z }; }
    if (pose) { group.position.set(pose.x, pose.y || 0, pose.z); yaw = pose.yaw; } else group.position.set(f.x + f.nx * u, 0, f.z + f.nz * u);
    group.rotation.y = yaw; group.updateMatrixWorld(true);
    const entry = { x: group.position.x, z: group.position.z, yaw, speed: 0, length: v.length, width: v.width, height: v.height, group, y: group.position.y, parked: true, state: 'parked', kind, color, seed, plate, s, u, draw: v.parts.map(p => ({ mesh: p.mesh })), taken: false, slots: batch.add(v.parts, p => new THREE.Matrix4().multiplyMatrices(group.matrixWorld, p.local), kind, plate) };
    parked.push(entry);
    if (solidAlone) { const fx = Math.sin(yaw) * v.length / 2, fz = Math.cos(yaw) * v.length / 2, wx = Math.cos(yaw) * v.width / 2, wz = -Math.sin(yaw) * v.width / 2; ctx.standing.push({ pts: [[entry.x + fx + wx, entry.z + fz + wz], [entry.x + fx - wx, entry.z + fz - wz], [entry.x - fx - wx, entry.z - fz - wz], [entry.x - fx + wx, entry.z - fz + wz]] }); }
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
        if (placed) { const c = [[first + .4, 6.95], [last + .4, 6.95], [last + .4, 8.6], [first + .4, 8.6]].map(([a, b]) => { const p = ctx.spine.at(a, b * side); return [p.x, p.z]; }); if (last - first < 14 && placed > count * .7) ctx.standing.push({ pts: c }); }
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
  const pose = (b, d, u, turn) => { const [x, z] = b.at(d, u); return { x, z, yaw: b.frame(d).yaw + turn, on: b, d, u, turn }; };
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

  // The same two-wheeler without its rider, for after a fall.
  const bare = (kind, color, seed, plate) => CLASS[kind] === 'two' ? moving.add(template(kind, color, seed).parts, () => new THREE.Matrix4(), kind, plate) : null;
  // ---- moving vehicles
  const cars = []; let serial = 0;
  for (const [kind, n] of Object.entries(MOVING)) for (let i = 0; i < n; i++) {
    const cls = CLASS[kind], index = i % PAINT[kind].length, color = PAINT[kind][index], seed = 1 + (PAINT[kind].length > 1 ? index : i) % 3, v = createVehicle(kind, { color, seed, rider: true }), [lo, hi] = SPEED[cls];
    v.group.rotation.order = 'YXZ'; const temper = random();
    cars.push({
      ...v, cls, color, seed, temper, plate: serial, slotsDrawn: moving.add(partsOf(v), p => p.mesh.matrixWorld, kind, serial), bareSlots: bare(kind, color, seed, serial), meshes: meshesOf(v.group), id: serial++, dir: i % 2 ? 1 : -1, s: 0, u: 0, v: 0, acc: 0, want: (lo + (temper * .8 + random() * .2) * (hi - lo)) / 3.6, slots: SLOTS[cls].map(a => clamp(a, LANE_EDGE[0] + v.width / 2, LANE_EDGE[1] - v.width / 2)),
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
    const id = 500 + loop.length + i, temper = own(), cls = CLASS[kind], fast = route.fast ? Math.min(route.fast, FAST[cls]) : 0;
    round.cars.push({ ...v, round, cls, color, seed: 1 + i % 3, temper, plate: id, slotsDrawn: moving.add(partsOf(v), p => p.mesh.matrixWorld, kind, id), bareSlots: bare(kind, color, 1 + i % 3, id), id, q: i * ROUND / kinds.length + own() * 20, off: 0, offT: 0, bend: 0, think: own(), waited: 0, v: 4, want: fast ? fast * (.74 + temper * .24) : 5 + temper * 3.8, active: true, retry: 0, x: 0, z: 0, yaw: 0, speed: 0, parked: false });
    });
    // Marks on the way every MARK metres and their box say how far a place is from the round. order: the vehicles one behind the other along the way.
    const n = Math.ceil(ROUND / MARK); round.marks = new Float32Array(n * 2); round.box = [1e9, -1e9, 1e9, -1e9]; round.order = [...round.cars]; round.longest = Math.max(...round.cars.map(c => c.length));
    for (let i = 0; i < n; i++) { const [x, z] = round.at(i * ROUND / n), b = round.box; round.marks[i * 2] = x; round.marks[i * 2 + 1] = z; b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], z); }
    loop.push(...round.cars); rounds.push(round);
  }
  if (ctx.branch) addRound(ctx.branch, { R: 2.3, D0: 15, SPAN: 225, seed: 3307 }, ['scooter', 'auto', 'motorbike', 'scooter', 'autoElectric', 'scooter', 'auto', 'motorbike']);
  if (ctx.bejai) {
    addRound(ctx.bejai, { R: 2.35, D0: 30, SPAN: 435, seed: 3407, reach: 11 }, ['scooter', 'auto', 'motorbike', 'auto', 'scooter', 'autoElectric', 'motorbike', 'auto', 'scooter', 'auto']);
    addRound(ctx.bejai, { R: 5.45, D0: 30, SPAN: 435, slow: 3, seed: 3413, reach: 11 }, ['bus', 'hatchback', 'suv', 'hatchback', 'bus', 'sedan', 'minitruck', 'bus', 'hatchback', 'suv']);
  }
  // K S Rao Road: two closed ways, kept clear of the stalls and posts beside the road. Speed falls where the way bends.
  const small = ['scooter', 'auto', 'motorbike', 'hatchback', 'auto', 'scooter', 'autoElectric', 'motorbike', 'auto', 'sedan'], large = ['bus', 'hatchback', 'suv', 'auto', 'hatchback', 'sedan', 'minitruck', 'scooter', 'suv', 'motorbike'];
  const OLD = ['hatchback', 'bus', 'auto', 'sedan', 'minitruck', 'hatchback', 'auto', 'motorbike', 'bus', 'auto', 'hatchback', 'scooter', 'minitruck', 'sedan', 'auto', 'suv']; // on the old road at Pumpwell, see kalasha.mjs
  // The road to Yeyyadi goes the same way round, clear of the islands at Circuit House and KPT.
  for (const [route, u, seed, d0, d1, sets = 4] of [ctx.ksr && [ctx.ksr, 2.15, 3511, 45, 22], ctx.ksr && [ctx.ksr, 5.35, 3517, 38, 14], ctx.yey && [ctx.yey, 2.15, 3607, 6, 18], ctx.yey && [ctx.yey, 5.35, 3613, 2, 14], ...ctx.more.flatMap((r, i) => [[r, 2.15, 3701 + i * 20, r.loops[0], r.loops[1], r.count], [r, 5.35, 3707 + i * 20, r.loops[0] - 4, r.loops[1] - 4, r.count]]), ...(ctx.oss || []).flatMap(q => q.roads.flatMap((r, i) => [[r, r.lane > 3 ? r.lane - .8 : r.lane > 2 ? 3 : 1.9, 3851 + i * 20, r.loops[0], r.loops[1], r.count], r.lane > 2 && [r, 6, 3857 + i * 20, r.loops[0] - 4, r.loops[1] - 4, r.count]])), ...ctx.town.map((r, i) => [r, Math.min(2.1, r.half(r.back) / 2 + .1), 3901 + i * 10, 14, 14, r.count]), ctx.oss?.some(q => q.name === 'pumpwell') && [oldRoad(ctx), 3.1, 3989, 0, 0, 1]].filter(Boolean)) { const kinds = route.memory ? OLD : u < 4 ? small : large;
    let pts = route.way(u, d0, (route.stop ? route.limit : route.turnAt ?? (route.onward ? route.length : route.limit)) - d1); const n = () => pts.length, even = () => { for (let k = 0; k < 6; k++) pts = pts.map((p, i) => { const a = pts[(i + n() - 1) % n()], b = pts[(i + 1) % n()]; return [(a[0] + p[0] * 2 + b[0]) / 4, (a[1] + p[1] * 2 + b[1]) / 4]; }); };
    for (let k = 0; k < 5; k++) { even(); if (k < 4) pts = pts.map(([x, z]) => { (route.solid || ctx.land?.solid)?.(x, z, u > 4 ? 1.2 : 1, (nx, nz, deep) => { x += nx * deep; z += nz * deep; }); return route.keepOff ? route.keepOff(x, z, u) : [x, z]; }); }
    const cum = [0]; for (let i = 1; i <= n(); i++) cum.push(cum[i - 1] + Math.hypot(pts[i % n()][0] - pts[i - 1][0], pts[i % n()][1] - pts[i - 1][1])); const ROUND = cum.at(-1), turn = i => { const a = pts[(i + n() - 3) % n()], p = pts[i], b = pts[(i + 3) % n()], h = Math.atan2(b[0] - p[0], b[1] - p[1]) - Math.atan2(p[0] - a[0], p[1] - a[1]); return Math.abs(Math.atan2(Math.sin(h), Math.cos(h))) / 3; };
    const limit = pts.map((_, i) => Math.max(2, Math.min(route.fast || 9, Math.sqrt(2 / Math.max(turn(i), .001))))); for (let k = 0; k < 2; k++) for (let i = n() - 1; i >= 0; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[(i + 1) % n()] ** 2 + 2.4 * (cum[i + 1] - cum[i])));
    const first = []; for (let q = 0, i = 1; q <= ROUND; q++) { while (i < n() && cum[i] < q) i++; first.push(i); } // the piece of the way at every whole metre
    const index = q => { let i = first[Math.floor(q)] ?? n(); while (i < n() && cum[i] < q) i++; return i; }, wrap = q => ((q % ROUND) + ROUND) % ROUND;
    addRound(route, { seed, reach: 14, ROUND, at: q => { q = wrap(q); const i = index(q), a = pts[i - 1], b = pts[i % n()], t = (q - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }, limit: q => limit[index(wrap(q)) - 1], height: route.ground }, Array.from({ length: sets }, () => kinds).flat());
  }
  // Metres from the way of a round to the left kerb (l) and to the farthest place on the right (r) that a body may use: the other kerb, or the median. Looked up when somebody needs it.
  const ossEdge = (route, x, z) => { let best = -9; for (const s of ctx.oss.find(q => q.name === route.oss)?.strips || []) { if (x < s.box[0] || x > s.box[1] || z < s.box[2] || z > s.box[3]) continue; const w = Math.min(s.left, s.right) < 3 ? 4.4 : Math.min(s.left, s.right); for (let i = 1; i < s.pts.length; i++) { const [a, b] = s.pts[i - 1], dx = s.pts[i][0] - a, dz = s.pts[i][1] - b, t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1), 0, 1); best = Math.max(best, w - Math.hypot(x - a - dx * t, z - b - dz * t)); } } return best; };
  function roomOf(round, q) {
    const i = Math.round(wrapQ(round, q)) , key = (i + Math.ceil(round.ROUND)) % Math.ceil(round.ROUND); round.rooms ||= []; if (round.rooms[key]) return round.rooms[key];
    const { route } = round, [x, z] = round.at(key), y = pathYaw(round, key), start = route.locate(x, z), median = route.medians ? route.medians.some(([a, b]) => start.d > a - 6 && start.d < b + 6) : route !== ctx.branch && !route.oss;
    const free = side => { for (let t = .5; t < 8; t += .25) { const px = x + Math.cos(y) * t * side, pz = z - Math.sin(y) * t * side, l = route.locate(px, pz); let ok = (route.oss && !route.half ? ossEdge(route, px, pz) : (route.half ? route.half(l.d) : route === ctx.branch ? 5 : FACE) - (l.far ?? Math.abs(l.u))) > .1; if (ok && median && (l.u * start.u < 0 || Math.abs(l.u) < .5)) ok = false; if (ok) (route.solid || ctx.land?.solid)?.(px, pz, .2, () => { ok = false; }); if (!ok) return t - .25; } return 8; };
    return round.rooms[key] = { l: free(1), r: free(-1) };
  }
  const wrapQ = (round, d) => { d = (d % round.ROUND + round.ROUND) % round.ROUND; return d > round.ROUND / 2 ? d - round.ROUND : d; };
  const pathYaw = (round, q) => { const [a, b] = round.at(q - .5), [c, d] = round.at(q + .5); return Math.atan2(c - a, d - b); };
  // The place on its way nearest to a vehicle that has left it.
  const nearQ = t => { const n = t.npc, { at } = t.round; let best = 1e9, hit = t.q; for (let step = 2, from = -36, to = 36, c = n.q ?? t.q; step > .2; step /= 4) { for (let d = from; d <= to; d += step) { const [x, z] = at(c + d), l = Math.hypot(x - n.x, z - n.z); if (l < best) { best = l; hit = c + d; } } c = hit; from = -step; to = step; } return hit; };
  // How far a place lies from the way of a round, to about MARK / 2 metres. Far rounds are told by their box.
  function farFrom(round, x, z) { const { box: b, marks: m } = round, dx = Math.max(0, b[0] - x, x - b[1]), dz = Math.max(0, b[2] - z, z - b[3]); if (dx * dx + dz * dz > SLEEP * SLEEP) return 1e3; let best = 1e9; for (let i = 0; i < m.length; i += 2) best = Math.min(best, (m[i] - x) ** 2 + (m[i + 1] - z) ** 2); return Math.sqrt(best) - MARK / 2; }
  // Height of the way at q, read every metre and again after two seconds, as the land may still be on its way.
  function heightAt(round, q) { const n = Math.ceil(round.ROUND), k = ((q % round.ROUND) + round.ROUND) % round.ROUND, i = Math.floor(k), a = heightCell(round, i), b = heightCell(round, (i + 1) % n); return a + (b - a) * (k - i); }
  function heightCell(round, i) { round.high ||= new Float32Array(Math.ceil(round.ROUND) + 1); round.read ||= new Float64Array(Math.ceil(round.ROUND) + 1).fill(-1e9); if (Math.abs(now - round.read[i]) > 2) { const [x, z] = round.at(i), h = round.height(x, z); if (round.read[i] > -1e9 && Math.abs(h - round.high[i]) > .05) round.read.fill(-1e9); round.read[i] = now; round.high[i] = h; } return round.high[i]; } // new land: all is read anew, so that no vehicle stands on a step between old and new
  // Everything that no round moves but that its drivers must see. Read once in every frame.
  const thing = (b, more) => ({ x: b.x, z: b.z, r: Math.max(.35, (b.width || 1) / 2), y: b.y, l: b.length || .5, yaw: b.yaw || 0, still: Math.abs(b.speed || 0) < .6, ...more }), common = [];
  function readCommon() { common.length = 0; if (ctx.player) common.push(thing(ctx.player, { free: true })); for (const b of ctx.leftVehicles || []) common.push(thing(b)); for (const b of npc.blocks) common.push(thing(b, { free: !!b.npc?.awake })); }
  const lanesOf = new Map(); for (const r of rounds) { r.room = q => roomOf(r, q); if (!lanesOf.has(r.route)) lanesOf.set(r.route, []); lanesOf.get(r.route).push(...r.cars); } // all vehicles on one road, both rounds
  function stepLoop(dt, round) {
    const { route, SPAN, TURN, ROUND, slow, reach, limit, height, at: onLoop, cars: loop } = round;
    // A round that nobody can see stands still. Its vehicles are placed once, so that they are not all at one point.
    const cam = ctx.camera.position, first = !round.placed; if (first || Math.hypot(cam.x - round.lookX, cam.z - round.lookZ) > 10) { round.lookX = cam.x; round.lookZ = cam.z; round.far = farFrom(round, cam.x, cam.z); }
    const asleep = !!round.off || round.far > SLEEP; if (asleep !== round.asleep) { round.asleep = asleep; changed = true; if (asleep) for (const c of loop) { c.mode = 'none'; moving.show(c.slotsDrawn, 'none'); if (c.bareSlots) moving.show(c.bareSlots, 'none'); } } if (asleep && !first) return; round.placed = true;
    const all = lanesOf.get(route), box = round.box, things = common.filter(b => b.x > box[0] - 40 && b.x < box[1] + 40 && b.z > box[2] - 40 && b.z < box[3] + 40 && (!route.near || route.near(b.x, b.z)) && route.locate(b.x, b.z).far < reach && !(route.own && ctx.land.layered(b.x, b.z) && Math.abs(route.ground(b.x, b.z) - (b.y ?? 0)) > 2.6)); // not what is on the other storey
    for (const o of all) if (o.active && !o.npc && (o.pull?.stopped || Math.abs(o.off) > .35)) things.push(thing(o, { own: o }));
    const hits = (b, x, z, w) => { const dx = x - b.x, dz = z - b.z, s = Math.sin(b.yaw), c = Math.cos(b.yaw); return Math.abs(dx * s + dz * c) < b.l / 2 + .4 && Math.abs(dx * c - dz * s) < b.r + w / 2 + .28; };
    // Can c take the way at `off` beside its own past the thing that stands k metres ahead?
    function plan(c, b, k) {
      const [x, z] = onLoop(c.q + k), y = pathYaw(round, c.q + k), s = Math.sin(y), o = Math.cos(y), dx = b.x - x, dz = b.z - z, lb = dx * o - dz * s, D = b.yaw - y, across = Math.abs(Math.sin(D)) * b.l / 2 + Math.abs(Math.cos(D)) * b.r, end = k + dx * s + dz * o + Math.abs(Math.cos(D)) * b.l / 2 + Math.abs(Math.sin(D)) * b.r + c.length / 2 + 1.2, w = c.width / 2;
      let lo = -9, hi = 9; for (let q = 0; q < end + 2; q += 1.5) { const r = round.room(c.q + q); hi = Math.min(hi, r.l - w - .1); lo = Math.max(lo, w + .1 - r.r); if (limit && limit(c.q + q) < 2.6) return false; }
      const [cx, cz] = onLoop(c.q), cy = pathYaw(round, c.q), cs = Math.sin(cy), co = Math.cos(cy);
      for (const off of [lb - across - w - .5, lb + across + w + .5].sort((p, q) => Math.abs(p - c.off) - Math.abs(q - c.off))) {
        if (off < lo || off > hi) continue; let clear = true;
        for (let d = Math.max(0, k - 2); d < end && clear; d += .8) { const [ex, ez] = onLoop(c.q + d), ey = pathYaw(round, c.q + d); if (things.some(t => t.own !== c && t.still && hits(t, ex + Math.cos(ey) * off, ez - Math.sin(ey) * off, c.width - .1))) clear = false; }
        // Those who come towards c on that side go first, and so does whoever drives beside it.
        const time = end / 3.2 + 1; if (clear) for (const t of all) { if (t === c || !t.active || t.npc) continue; const ax = t.x - cx, az = t.z - cz, a = ax * cs + az * co, l = ax * co - az * cs; if (Math.abs(l - off) > (t.width + c.width) / 2 + .5) continue; const towards = Math.cos(t.yaw - cy) < 0; if (towards ? a > -4 && a < end + (t.v + 1.5) * time + 4 : a > -(t.length + c.length) / 2 - 2 - t.v * 1.6 && a < end && t.v > .3) { clear = false; break; } }
        if (clear) { c.offT = off; c.passing = true; c.backAt = c.q + end; return true; }
      }
      return false;
    }
    // One behind the other. Only few change places from frame to frame, so sorting them in is quick.
    const { order, longest } = round, total = order.length; for (const c of loop) c.at = (c.q % ROUND + ROUND) % ROUND; for (let i = 1; i < total; i++) { const c = order[i]; let k = i; while (k > 0 && order[k - 1].at > c.at) { order[k] = order[k - 1]; k--; } order[k] = c; } for (let i = 0; i < total; i++) order[i].rank = i;
    const share = dt; for (const c of loop) {
      if (c.npc) continue;
      // Those far off move in fewer and longer steps.
      const away = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2, hidden = !first && away > SHOWN * SHOWN; dt = Math.min(.1, (c.owed || 0) + share); c.owed = dt; if (!first && dt < (hidden ? .085 : away > 4e4 ? .025 : 0)) continue; c.owed = 0;
      if (!c.active) { c.retry -= dt; const [x, z] = onLoop(c.q); if (c.retry <= 0 && Math.hypot(x - ctx.camera.position.x, z - ctx.camera.position.z) > 60 && !things.some(b => Math.hypot(b.x - x, b.z - z) < 9) && !loop.some(o => o !== c && on(o) && Math.abs(wrapQ(round, o.q - c.q)) < 8)) Object.assign(c, { active: true, v: 0, off: 0, offT: 0, bend: 0, passing: false, alert: null, pull: null, state: 'drive' }); else continue; }
      let gap = 60, seen = null, at = 0; for (let i = 1; i < total; i++) { const o = order[(c.rank + i) % total], between = ((o.q - c.q) % ROUND + ROUND) % ROUND; if (between > gap + (longest + c.length) / 2) { if (between > ROUND - 6) continue; break; } if (!on(o) || o.pull?.stopped) continue; const ahead = between - (o.length + c.length) / 2, w = (o.width + c.width) / 2 + .3; if (ahead < gap && (Math.abs(o.off - c.off) < w || Math.abs(o.off - c.offT) < w)) gap = ahead; }
      c.think -= dt; const far = 16 + c.v * c.v / 5;
      if (things.length && things.some(b => b.own !== c && Math.abs(b.x - c.x) < far + 12 && Math.abs(b.z - c.z) < far + 12)) {
        const shift = c.offT - c.off, gone = Math.sign(shift); // the way c will take
        for (let k = c.length / 2, step = Math.max(.7, far / 40); k < far && !seen; k += step) { let [x, z] = onLoop(c.q + k); if (shift || c.off) { const y = pathYaw(round, c.q + k), o = c.off + gone * Math.min(Math.abs(shift), Math.max(0, k - c.length * .3) * agile(c)); x += Math.cos(y) * o; z -= Math.sin(y) * o; } for (const b of things) if (b.own !== c && hits(b, x, z, c.width)) { seen = b; at = k; break; } }
        if (seen) { const real = at - c.length / 2 - .5; gap = Math.min(gap, seen.still && !c.passing ? Math.max(real - (c.length > 6 ? 8 : 4.5), Math.min(real, .3)) : real); if (seen.still && at < 28 && c.think <= 0 && !c.pull) { c.think = .35 + random() * .4; plan(c, seen, at); } }
      }
      if (c.passing && c.q > c.backAt && c.think <= 0) { c.think = .3; let clear = true; const y = pathYaw(round, c.q), [x, z] = onLoop(c.q); for (let d = -c.length / 2; d < c.length / 2 + 7 && clear; d += .8) { const [ex, ez] = onLoop(c.q + d); if (things.some(b => b.own !== c && hits(b, ex, ez, c.width - .1))) clear = false; }
        if (clear) for (const o of all) if (o !== c && on(o) && !o.npc) { const a = (o.x - x) * Math.sin(y) + (o.z - z) * Math.cos(y), l = (o.x - x) * Math.cos(y) - (o.z - z) * Math.sin(y); if (Math.abs(l) < (o.width + c.width) / 2 + .2 && Math.abs(a) < (o.length + c.length) / 2 + 1.5) clear = false; } if (clear) { c.offT = 0; c.passing = false; } }
      if (c.pull) { const p = c.pull; p.most -= dt; c.offT = Math.max(0, Math.min(2.4, round.room(c.q).l - c.width / 2 - .12)); if (Math.abs(c.offT - c.off) < .2 || p.most < 0) { p.stopped = c.v < .3; if (p.stopped && (p.hold -= dt) < 0 && !loop.some(o => { const d = wrapQ(round, o.q - c.q); return o !== c && on(o) && !o.npc && o.v > .3 && d < 3 && d > -c.length - 3 - o.v * 2.5; })) { c.pull = null; c.offT = 0; } } }
      const p = (c.q % ROUND + ROUND) % ROUND, leg = p % (SPAN + TURN), mood = npc.mood(c, dt); let v0 = limit ? limit(p) : leg > SPAN - 12 || leg < 1 ? slow + Math.max(0, SPAN - leg) * .28 : c.want;
      if (limit && v0 < 3.5 && !c.passing) gap -= 2.2; // on a tight bend the corners of two vehicles come closer than the way between them
      const beside = Math.abs(c.offT - c.off) > .25; if (c.passing || beside) v0 = Math.min(v0, 4.6); if (c.pull) v0 = c.pull.stopped || !beside || c.pull.most < 0 ? .1 : Math.min(v0, 3.2);
      let acc = idm(c, Math.min(c.want, v0, Math.max(mood, .1)), Math.max(gap, .15), 0); if (c.pull && acc < 0 && gap > 6) acc = Math.max(acc, -2.4); else if (mood < 1) acc = Math.max(acc, -6.2);
      c.v = Math.max(0, c.v + acc * dt); if (c.v < .12 && v0 <= .1) c.v = 0; let move = c.v * dt; const most = Math.max(0, gap - .3); if (move > most && !(seen?.free && c.v > 1 && at - c.length / 2 - .5 <= gap + 5)) { move = most; c.v = move / Math.max(dt, .001); }
      c.waited = c.v < .3 && seen?.still ? c.waited + dt : 0; if (c.waited > 4 && random() < dt * .12 * (1 + c.temper)) npc.honk(c);
      c.state = c.pull ? 'pullOver' : mood < 1 ? 'alert' : c.passing ? 'swerve' : seen?.still && c.v < .5 ? 'wait' : 'drive';
      const side = Math.min(1.3, c.v * agile(c)) + (c.waited > 8 ? .25 : 0), rate = clamp((c.offT - c.off) * 1.5, -side, side); c.off += rate * dt; if (Math.abs(c.offT - c.off) < .02) c.off = c.offT; c.bend *= Math.exp(-dt * Math.min(2.5, c.v)); if (Math.abs(c.bend) < .002) c.bend = 0;
      c.q += move; const [px, pz] = onLoop(c.q), way = pathYaw(round, c.q), x = px + Math.cos(way) * c.off, z = pz - Math.sin(way) * c.off, was = c.yaw; c.slant = (c.slant || 0) + (Math.atan2(rate, Math.max(c.v, 1.5)) - (c.slant || 0)) * Math.min(1, dt * 7); if (Math.abs(c.slant) < .001) c.slant = 0; c.yaw = way + c.bend + c.slant; c.x = x; c.z = z; c.speed = c.v; c.fresh = true; let y = 0; if (height) { if (Math.abs(c.off) < .6) { y = heightAt(round, c.q); if (!hidden) c.group.rotation.x = Math.atan((heightAt(round, c.q - 1.5) - heightAt(round, c.q + 1.5)) / 3); } else { const s2 = Math.sin(c.yaw) * 1.5, c2 = Math.cos(c.yaw) * 1.5; y = height(x, z); if (!hidden) c.group.rotation.x = Math.atan((height(x - s2, z - c2) - height(x + s2, z + c2)) / 3); } } c.y = y;
      const turnBy = Math.atan2(Math.sin(c.yaw - was), Math.cos(c.yaw - was)); c.steer = clamp(turnBy / Math.max(move, .02) * 1.3, -.5, .5); c.group.position.set(x, y, z); c.group.rotation.y = c.yaw; if (c.cls === 'two') c.group.rotation.z = clamp(-c.steer * Math.min(c.v / 8, 1) * .6, -.2, .2);
      if (away < TINY * TINY * 2) for (const w of c.wheels) { w.mesh.rotation.order = 'YXZ'; w.mesh.rotation.x = (w.mesh.rotation.x + move / w.radius) % 6.283185; if (w.steer) w.mesh.rotation.y = c.steer; }
      const brake = c.pull?.stopped ? now % .8 < .4 : acc < -.7 || c.v < .25; if (brake !== c.brake) { c.brake = brake; c.setBrake?.(brake); }
    }
  }
  moving.finish(); standing.finish();
  // Shuffle once, so kinds mix along the road.
  for (let i = cars.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cars[i], cars[j]] = [cars[j], cars[i]]; }
  cars.forEach((c, i) => { c.dir = i % 2 ? 1 : -1; });

  const drivers = [...cars, ...loop]; for (const c of drivers) c.state = 'drive';
  ctx.traffic = [];
  // ctx.traffic holds every vehicle of the map. It is written again only when one has come or gone, or when somebody has changed it.
  // near: those a player can meet, which is what costs time in every frame. movers: all that can move just now.
  let changed = true, listed = -1; const near = [], movers = [], cells = new Map(), around = { x: 1e9, z: 1e9, list: [] }, cellOf = (x, z) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
  const file = p => { const k = cellOf(p.x, p.z); if (p.cell === k) return; const was = cells.get(p.cell); if (was) was.splice(was.indexOf(p), 1); p.cell = k; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); around.x = 1e9; }; for (const p of parked) file(p);
  const publish = () => {
    if (changed) { movers.length = 0; for (const c of cars) movers.push(c); for (const r of rounds) if (!r.asleep) for (const c of r.cars) movers.push(c); }
    for (const c of movers) if (c.active !== c.listed) { c.listed = c.active; changed = true; }
    if (changed || ctx.traffic.length !== listed) { ctx.traffic.length = 0; for (const c of drivers) if (c.active) ctx.traffic.push(c); for (const p of parked) ctx.traffic.push(p); listed = ctx.traffic.length; } changed = false;
    // The parked ones round the camera, looked up again after a few metres.
    const { x, z } = ctx.camera.position, b = around; if (Math.hypot(x - b.x, z - b.z) > 20) {
      const old = b.list; b.x = x; b.z = z; b.list = []; for (let i = Math.floor((x - ROUND_ABOUT) / CELL); i <= Math.floor((x + ROUND_ABOUT) / CELL); i++) for (let j = Math.floor((z - ROUND_ABOUT) / CELL); j <= Math.floor((z + ROUND_ABOUT) / CELL); j++) { const list = cells.get(i * 100003 + j); if (list) for (const p of list) b.list.push(p); }
      const stay = new Set(b.list); for (const p of old) if (!stay.has(p) && p.mode !== 'none') { p.mode = 'none'; standing.show(p.slots, 'none', false, false); }
    }
    near.length = 0; for (const c of movers) if (c.active) near.push(c); for (const p of b.list) near.push(p);
  };
  // The vehicles that can lie within r metres of a place, and some more: the short list near the camera, or all of them elsewhere and after ctx.traffic was changed from outside.
  ctx.trafficNear = (x, z, r) => ctx.traffic.length === listed && Math.hypot(x - around.x, z - around.z) + r < SLEEP - 60 ? near : ctx.traffic;

  const side = d => -d;                                     // northbound (+1) runs on u < 0
  const endOf = d => d > 0 ? L + 12 : ctx.krr ? FIRST + 6 : -8;   // the U-turn: round the Ladyhill island, and across the open circle at the other end
  const TURN_U = TURN_R;
  const beside = (a, ua, b, ub, pad) => Math.abs(ua - ub) < (a.width + b.width) / 2 + pad + (a.swing || 0) + (b.swing || 0); // swing: how far the corners stick out while a body is turned
  const on = o => o.active && !o.npc; // on its lane; the others are obstacles
  const padFor = c => c.cls === 'two' ? .13 : .2;

  // Everything that is not a vehicle but must not be hit: the player and people crossing.
  const obstacles = []; let now = 0;
  // still: stands in the way, so drivers keep room to steer round it. free: may be run into, see npc.mjs.
  function obstacle(b, at, vs, more) { const rel = b.yaw - spine.frame(at.s).yaw, c = Math.abs(Math.cos(rel)), n = Math.abs(Math.sin(rel)); obstacles.push({ s: at.s, u: at.u, length: b.length * c + b.width * n, width: b.length * n + b.width * c, vs, soft: false, ...more }); }
  function readObstacles() {
    obstacles.length = 0; const f = cars.length && focus.s;
    for (const b of npc.blocks) { const at = spine.locate(b.x, b.z); if (Math.abs(at.u) - b.width / 2 > 8.5 || Math.abs(at.s - f) > WINDOW + 30) continue; const v = b.speed || 0; obstacle(b, at, v * Math.cos(b.yaw - spine.frame(at.s).yaw), { still: Math.abs(v) < .6, free: !!b.npc?.awake }); }
    const p = ctx.player;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      const at = Number.isFinite(p.s) && Number.isFinite(p.u) ? p : spine.locate(p.x, p.z), rel = (p.yaw || 0) - spine.frame(at.s).yaw, c = Math.abs(Math.cos(rel)), n = Math.abs(Math.sin(rel)), len = p.length || (p.inCar ? 4.2 : .6), wid = p.width || (p.inCar ? 1.8 : .6);
      obstacles.push({ s: at.s, u: at.u, length: len * c + wid * n, width: len * n + wid * c, vs: (p.speed || 0) * Math.cos(rel), soft: false, still: Math.abs(p.speed || 0) < .5, free: true });
    }
    for (const b of ctx.leftVehicles || []) { const at = spine.locate(b.x, b.z); obstacle(b, at, 0, { still: true }); } // cars the player has got out of, if published
    for (const q of ctx.crossing || []) obstacles.push({ s: q.s, u: q.u, length: .6, width: .9, vs: 0, soft: true });
  }

  // Distance from the front of c to the next thing in its way, and that thing's speed. Slot test at lateral position u.
  function lookAhead(c, u, out) {
    out.gap = 1e3; out.v = 0; out.who = null;
    const consider = (gap, v, who) => { if (gap < out.gap) { out.gap = gap; out.v = v; out.who = who; } };
    const pad = padFor(c), end = endOf(c.dir);
    if (c.turn) {
      for (const o of cars) if (o !== c && on(o)) {
        if (o.turn && o.turn.end === c.turn.end) { if (o.turn.q > c.turn.q) consider(o.turn.q - c.turn.q - (c.length + o.length) / 2 - .8, o.v, o); }
        else if (!o.turn && o.dir === -c.dir && beside(c, side(o.dir) * TURN_U, o, o.u, .3)) { const past = (o.s - c.turn.end) * o.dir; if (past > -2 && past < 40) consider(TURN_LEN - c.turn.q + past - (c.length + o.length) / 2 - .8, o.v, o); }
      }
    } else {
      const toEnd = (end - c.s) * c.dir;
      for (const o of cars) if (o !== c && on(o)) {
        if (o.turn) { if (o.turn.end === end && toEnd < 40) consider(toEnd + o.turn.q - (c.length + o.length) / 2 - .8, o.v, o); continue; }
        if (o.dir !== c.dir) { if (c.over || o.over) { const d = (o.s - c.s) * c.dir; if (d > 0 && d < 70 && beside(c, u, o, o.u, .35)) consider(d - (c.length + o.length) / 2 - (o.over ? 5 : 2), 0, o); } continue; } // one of them is on the wrong side of the road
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
      // Something that stands: stop so far off that the way round it is still open, and roll closer as the body moves aside.
      let room = o.soft ? 1.2 : .6; if (o.still && !c.turn) room += beside(c, c.target, o, o.u, .3) ? c.length > 6 ? 8 : 4.5 : Math.max(0, (c.width + o.width) / 2 + .35 - Math.abs(u - o.u)) / agile(c);
      consider(Math.max(gap - room, Math.min(gap - .4, .3)), Math.max(0, o.vs * c.dir), o);
    }
    return out;
  }

  // May c sit at lateral position u right now? Used for every sideways move, so bodies never slide into each other.
  function sideClear(c, u, front, back) {
    const pad = c.cls === 'two' ? .14 : c.length > 6 ? .42 : .3; // includes the corner swing of a body that is turning in
    for (const o of cars) if (o !== c && on(o) && !o.turn && (o.dir === c.dir || c.over || o.over)) {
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
    if (c.pull) { const u = sd * widest; c.slot = -1; c.target = c.wish = sideClear(c, u, 1, 1) ? u : c.u; return; }
    if (random() < .02) c.fancy = random() < .5 ? Math.floor(random() * c.slots.length) : -1; // now and then a driver likes the other lane better
    const choice = c.slots.map((a, i) => [sd * Math.min(a, widest), i, i * 7]);
    for (const o of obstacles) if (o.still && !o.soft) { const d = (o.s - c.s) * c.dir; if (d > 0 && d < 55) for (const k of [-1, 1]) { const u = o.u + k * ((c.width + o.width) / 2 + .45), a = u * sd; if (a > LANE_EDGE[0] + c.width / 2 && a < widest + .1) choice.push([u, -3, 9]); else if (a < LANE_EDGE[0] + c.width / 2 && k === -sd && wrongSide(c, u, d + (c.length + o.length) / 2 + 4)) choice.push([u, -4, 14]); } }
    choice.forEach(([u, i, cost]) => {
      lookAhead(c, u, scan);
      const free = Math.min(scan.gap + scan.v * 2.5, 55), same = i < 0 ? c.slot === i && Math.abs(c.target - u) < .4 : c.slot === i;
      const score = free - cost + (same ? 9 : 0) + (c.fancy === i ? 9 : 0) - Math.abs(u - c.u) * 1.2;
      if (score > dream) { dream = score; c.wish = u; }
      if ((same || sideClear(c, u, 1.5, 2.5)) && (!best || score > best.score)) best = { score, i, u };
    });
    if (best) { c.slot = best.i; c.target = best.u; } else c.target = c.u; if (best?.i === -4) c.over = true;
  }
  // KRR Road has no median: after a short wait a driver passes on the other side of the road, if nobody comes for the next `reach` metres.
  function wrongSide(c, u, reach) {
    if (!ctx.krr || c.s > -45 || c.s + c.dir * reach > -45 || Math.abs(u) > 5.2 || !(c.over || c.waited > 2.5)) return false; const time = reach / 3 + 1;
    for (let d = 0; d < reach; d += 2) if (roomAt(c.s + c.dir * d, -c.dir) < Math.abs(u) + c.width / 2 + .05) return false;
    for (const o of cars) if (o !== c && on(o)) { const d = (o.s - c.s) * c.dir; if (o.dir !== c.dir ? d > -8 && d < reach + (c.over ? 3 : (o.v + 2) * time) + 6 && beside(c, u, o, o.u, .5) : o.over && Math.abs(d) < reach + 8) return false; } return true;
  }

  // ---- entering and leaving the window
  const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4(), ball = new THREE.Sphere();
  const inView = (x, z, r = 4) => { ball.center.set(x, 1, z); ball.radius = r; return frustum.intersectsSphere(ball); };
  function fits(c, s, dir, u) {
    for (const o of cars) if (o !== c && on(o)) { if (o.turn ? Math.abs(o.s - s) < 26 : o.dir === dir && Math.abs(o.s - s) < (c.length + o.length) / 2 + 6 && beside(c, u, o, o.u, .3)) return false; }
    return !obstacles.some(o => Math.abs(o.s - s) < 16 && Math.sign(o.u) === Math.sign(u));
  }
  function settle(c, s, dir, i) {
    Object.assign(c, { s, dir, slot: i, u: side(dir) * c.slots[i], target: side(dir) * c.slots[i], wish: side(dir) * c.slots[i], v: c.want * (.75 + random() * .2), acc: 0, turn: null, swing: 0, active: true, held: 0, lat: 0, steer: 0, alert: null, pull: null, waited: 0, state: 'drive', over: false });
  }
  function enter(c, focus, anywhere) {
    const north = cars.filter(o => o !== c && on(o) && o.dir > 0).length, south = cars.filter(o => o !== c && on(o) && o.dir < 0).length;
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
    const a = ACCEL[c.cls], b = 2.4, headway = (c.cls === 'two' ? .75 : 1.05) * (1.35 - .6 * c.temper), s0 = c.cls === 'two' ? 1 : 1.6;
    let acc = a * (1 - Math.pow(c.v / Math.max(v0, .1), 4));
    if (gap < 900) { const want = s0 + Math.max(0, c.v * headway + c.v * (c.v - vLead) / (2 * Math.sqrt(a * b))); acc -= a * (want / Math.max(gap, .15)) ** 2; }
    return clamp(acc, -7.5, a);
  }

  // Drivers slow down for a bend: the speed that keeps the sideways push small, from the turn of the road line.
  const bends = []; for (let s = FIRST; s <= L; s += 3) { const a = spine.frame(s - 5).yaw, b = spine.frame(s + 5).yaw, k = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / 10; bends.push(Math.max(4.5, Math.sqrt(2.4 / Math.max(k, .001)))); }
  const bendLimit = c => { let v = 1e3; for (const d of [0, .8, 1.6]) v = Math.min(v, bends[Math.round((c.s + c.dir * (4 + c.v * d) - FIRST) / 3)] ?? 1e3); return v; };
  function step(c, dt, time) {
    c.think -= dt; if (c.think <= 0 && !c.turn) { c.think = .45 + random() * .5; chooseSlot(c); }
    const end = endOf(c.dir), toEnd = (end - c.s) * c.dir;
    lookAhead(c, c.u, scan); let gap = scan.gap, lead = scan.v;
    if (!c.turn && Math.abs(c.target - c.u) > .35) { lookAhead(c, c.u + Math.sign(c.target - c.u) * .4, scan2); if (scan2.gap < gap && scan2.gap > 0) { gap = scan2.gap; lead = scan2.v; } }
    let v0 = Math.min(c.want, bendLimit(c)); const mood = npc.mood(c, dt), who = gap < 60 ? scan.who : null; v0 = Math.min(v0, Math.max(mood, .1));
    if (c.pull) { const p = c.pull; p.most -= dt; if (Math.abs(c.u - c.target) < .3 || p.most < 0) { v0 = .1; p.stopped = c.v < .3; if (p.stopped && (p.hold -= dt) < 0) { c.pull = null; c.think = 0; } } else v0 = Math.min(v0, 3.4); }
    const standing = who?.still && gap < 14; c.waited = c.v < .3 && standing ? c.waited + dt : 0; if (c.waited > 4 && random() < dt * .12 * (1 + c.temper)) npc.honk(c);
    c.state = c.pull ? 'pullOver' : mood < 1 ? 'alert' : standing ? Math.abs(c.target - c.u) > .3 ? 'swerve' : 'wait' : 'drive'; if (standing && Math.abs(c.target - c.u) > .3) v0 = Math.min(v0, 4);
    if (c.turn) v0 = 3.9; else if (toEnd < 60) v0 = Math.min(v0, Math.sqrt(3.9 ** 2 + 2 * 1.3 * Math.max(0, toEnd)));
    // Filtering riders slow down beside a queue.
    if (c.cls === 'two' && !c.turn) for (const o of cars) if (o !== c && on(o) && o.dir === c.dir && !o.turn && o.v < 2 && Math.abs(o.s - c.s) < 5 && Math.abs(o.u - c.u) < 2) { v0 = Math.min(v0, 3.6); break; }
    let acc = idm(c, v0, gap, lead);
    const red = signalGap(c); if (red < 900) acc = Math.min(acc, idm(c, v0, red + .9, 0));
    let hold = 1e3;
    if (!c.turn && toEnd < 90 && Math.abs(Math.abs(c.u) - TURN_U) > .35) { hold = toEnd - 26 - c.length / 2; acc = Math.min(acc, idm(c, v0, Math.max(hold, .1) + 1, 0)); }
    // Wait short of a narrow place until there is a gap to pull in.
    if (!c.turn && ctx.krr && c.s < 20) for (let d = c.length / 2; d < 36; d += 1) if (roomAt(c.s + c.dir * d, c.dir) < Math.abs(c.u) + c.width / 2 + .02) { hold = Math.min(hold, d - c.length / 2 - 1); acc = Math.min(acc, idm(c, v0, Math.max(hold, .1) + 1, 0)); break; }
    if (c.pull && acc < 0) acc = Math.max(acc, gap < 6 ? -7 : -2.4); else if (mood < 1) acc = Math.max(acc, -6.2);
    c.acc += (acc - c.acc) * Math.min(1, dt * (acc < c.acc ? 9 : 4));
    c.v = Math.max(0, c.v + c.acc * dt); if (c.v < .06 && acc <= 0) c.v = 0;
    // Hard limit behind the smooth model: never move into the space of the thing ahead.
    let move = c.v * dt; const room = Math.min(gap, red < 900 ? red + .3 : 1e3, hold) - .35;
    if (move > room && !(who?.free && c.v > 1 && (red > 900 || red > gap))) { move = Math.max(0, room); c.v = Math.min(c.v, move / Math.max(dt, .001)); }

    if (c.turn) {
      c.turn.q += move; const a = Math.min(c.turn.q / TURN_R, Math.PI), d = c.turn.dir;
      c.s = c.turn.end + d * TURN_R * Math.sin(a); c.u = side(d) * TURN_U * Math.cos(a); c.lat = 0;
      const f = spine.frame(c.s), along = d * Math.cos(a), across = d * Math.sin(a);
      c.yaw = Math.atan2(f.tx * along + f.nx * across, f.tz * along + f.nz * across); c.steer = -.5;
      if (c.turn.q >= TURN_LEN) { c.dir = -d; c.s = c.turn.end - d * (c.turn.q - TURN_LEN); c.u = side(c.dir) * TURN_U; c.turn = null; c.slot = -1; c.target = c.u; c.think = 1.2; }
    } else {
      c.s += c.dir * move;
      const goal = c.target + Math.sin(time * c.swayRate + c.swayPhase) * (c.slot === 1 && c.cls === 'two' ? .05 : c.sway) * clamp(c.v / 5, 0, 1);
      const quick = standing ? agile(c) : c.cls === 'two' ? .2 : c.cls === 'bus' ? .09 : .13, shuffle = Math.abs(goal - c.u) > .04 && red > 900 && (gap < 8 || hold < 8) ? standing ? c.waited > 6 ? .35 : 0 : .5 : 0, limit = Math.max(shuffle, Math.min(c.v * quick, c.cls === 'two' ? 1.5 : 1.05)); // shuffle: edging out from behind something stopped
      const rate = clamp((goal - c.u) * .9, -limit, limit); c.lat += clamp(rate - c.lat, -dt * 1.6, dt * 1.6); if (Math.abs(c.lat) > limit) c.lat = Math.sign(c.lat) * limit;
      const own = (c.u + c.lat * dt) * side(c.dir), least = LANE_EDGE[0] + c.width / 2; if (c.over && own >= least && c.target * side(c.dir) >= least) c.over = false;
      const next = clamp(own, c.over ? -5.4 : least, (c.s < -10 && toEnd > 90 ? LANE_EDGE[1] - .5 : LANE_EDGE[1]) - (c.length > 6 ? .15 : 0) - c.width / 2) * side(c.dir);
      if (sideClear(c, next, .5, .5)) { c.u = next; c.held = 0; } else { c.lat = 0; c.held += dt; if (c.held > 1.5) { c.held = 0; if (toEnd > 150) c.think = 0; } }
      const f = spine.frame(c.s), slip = c.v > .3 ? clamp(c.lat / Math.max(c.v, standing ? 1 : 2), standing ? -agile(c) : -.16, standing ? agile(c) : .16) : 0;
      const wish = Math.atan2(f.tx * c.dir + f.nx * slip, f.tz * c.dir + f.nz * slip); let turnBy = wish - c.yaw; turnBy = Math.atan2(Math.sin(turnBy), Math.cos(turnBy));
      const road = c.yaw - Math.atan2(f.tx * c.dir, f.tz * c.dir); c.swing = Math.min(standing ? .9 : .45, Math.abs(Math.sin(road)) * c.length / 2);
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
    g.position.set(c.x, y, c.z); g.rotation.y = c.yaw; c.fresh = true;
    if (c.cls === 'two') { g.rotation.z = clamp(-c.steer * Math.min(c.v / 8, 1) * .6, -.22, .22); g.rotation.x = -c.slope; } else g.rotation.x = clamp(-c.acc * .004, -.012, .02) - c.slope;
    for (const w of c.wheels) { w.mesh.rotation.order = 'YXZ'; w.mesh.rotation.x = (w.mesh.rotation.x + c.v * dt / w.radius) % 6.283185; if (w.steer) w.mesh.rotation.y = c.steer; }
    const brake = c.pull?.stopped ? now % .8 < .4 : c.brakeTime > 0; if (brake !== c.brake) { c.brake = brake; c.setBrake?.(brake); }
  }

  // ---- drawing
  // The batches cull each part against the camera and the shadow frustum; here only distance picks the detail level.
  const modeAt = (o, d) => o.taken || d > (!o.parked ? 330 : o.length < 2.3 ? 150 : 230) ? 'none' : d > TINY ? 'tiny' : d < (o.length > 6 ? 40 : 28) ? 'near' : 'far';
  function draw() {
    const { x, z } = ctx.camera.position;
    for (const c of movers) {
      const mode = c.active ? modeAt(c, Math.hypot(c.x - x, c.z - z)) : 'none', move = mode !== 'none' && (c.fresh || !!c.npc || mode !== c.mode || !!c.brake !== c.lit || !c.bare !== !c.wasBare); if (!move && mode === c.mode) continue; c.fresh = false; c.mode = mode; c.lit = !!c.brake;
      // The smallest body has no parts that move by themselves, so its place follows from the vehicle's.
      if (mode === 'tiny') { c.group.updateMatrix(); c.group.matrixWorld.copy(c.group.matrix); } else if (mode !== 'none') c.group.updateMatrixWorld(true); moving.show(c.slotsDrawn, c.bare ? 'none' : mode, c.lit, move, mode === 'tiny' ? c.group.matrixWorld : null);
      if (c.bare || c.wasBare) { c.wasBare = c.bare; moving.show(c.bareSlots, c.bare ? mode : 'none', false, true, c.group.matrixWorld); }
    }
    for (const p of around.list) { const mode = modeAt(p, Math.hypot(p.x - x, p.z - z)); if (mode !== p.mode) { p.mode = mode; standing.show(p.slots, mode, false, false); } }
  }

  const focus = { s: NaN, v: 0 };
  function update(dt, time) {
    const useCamera = ctx.testCamera || !ctx.player, at = useCamera ? spine.locate(ctx.camera.position.x, ctx.camera.position.z).s : (Number.isFinite(ctx.player.s) ? ctx.player.s : spine.locate(ctx.player.x, ctx.player.z).s);
    const s = clamp(at, FIRST, L), jumped = !(Math.abs(s - focus.s) < 100); // also true on the first frame
    if (!jumped && dt > 0) focus.v += (clamp((s - focus.s) / dt, -40, 40) - focus.v) * Math.min(1, dt * 2); else if (jumped) focus.v = 0;
    focus.s = s;
    ctx.camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse));
    now = time; readObstacles(); readCommon();
    if (jumped) { for (const c of cars) { if (c.npc) npc.restore(c); c.active = false; } for (const c of cars) if (enter(c, focus, true)) { c.yaw = spine.frame(c.s).yaw + (c.dir > 0 ? 0 : Math.PI); pose(c, 0); } }
    // Front to back within each direction, so followers react to positions already updated this frame.
    cars.sort((a, b) => (a.turn ? -1 : 0) - (b.turn ? -1 : 0) || a.dir - b.dir || (b.s - a.s) * a.dir);
    for (const c of cars) {
      if (c.npc) continue; if (!c.active) { c.retry -= dt; if (c.retry <= 0 && enter(c, focus, false)) c.yaw = spine.frame(c.s).yaw + (c.dir > 0 ? 0 : Math.PI); else continue; }
      step(c, dt, time);
      const off = Math.abs(c.s - focus.s), nearEnd = (endOf(c.dir) - c.s) * c.dir < 80;
      if (off > WINDOW + 6 || (nearEnd && !c.turn && off > 60 && !inView(c.x, c.z, 8))) { if (off <= WINDOW + 6 || !inView(c.x, c.z, 5) || off > WINDOW + 30) { if (enter(c, focus, false)) c.yaw = spine.frame(c.s).yaw + (c.dir > 0 ? 0 : Math.PI); else continue; } }
      pose(c, dt);
    }
    for (const round of rounds) stepLoop(Math.min(dt, .1), round); npc.update(Math.min(dt, .1), time); publish(); draw();
  }

  // ---- what npc.mjs asks about the lanes
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), kerbU = (s, sd) => ctx.krr && s < -20 ? ctx.krr.room(s, sd) + .4 : FACE - .2;
  const npc = createNpc(ctx, {
    drivers: () => drivers, hidden: (x, z) => { const d = Math.hypot(x - ctx.camera.position.x, z - ctx.camera.position.z); return d > 190 || d > 30 && !inView(x, z, 7); },
    leave(t) { t.turn = null; t.swing = 0; t.over = false; if (t.round) t.offT = 0; },
    halt(t, by, v = 0) { t.v = t.speed = v; if (t.round) t.q -= by; else if (!t.turn) t.s -= t.dir * by; },
    moved(p) { file(p); p.group.updateMatrixWorld(true); standing.place(p.slots, p.group.matrixWorld); }, lamps(t, lit) { if (lit !== t.brake) { t.brake = lit; t.setBrake?.(lit); } },
    rise(t) { t.bare = true; ctx.bystander?.(t.x, t.z, t.yaw); },
    near: (x, z, r) => ctx.trafficNear(x, z, r), movers: () => movers,
    tow(t) { t.active = false; changed = true; t.retry = 5 + random() * 6; t.v = 0; if (t.round) { t.off = t.offT = 0; t.passing = false; } },
    aim(t, ahead) {
      const n = t.npc; if (t.round) { const { at, room } = t.round, q = nearQ(t), [x, z] = at(q + ahead), y = pathYaw(t.round, q), [px, pz] = at(q); n.q = q; n.off = (n.x - px) * Math.cos(y) - (n.z - pz) * Math.sin(y); return { x, z, yaw: y }; }
      const q = spine.locate(n.x, n.z); if (!n.side) { n.side = q.u < 0 ? -1 : 1; t.dir = -n.side; } if ((endOf(t.dir) - q.s) * t.dir < 14) { t.dir = -t.dir; n.side = -n.side; } if (Math.abs(q.u) > 45) return null;
      const s = q.s + t.dir * ahead, f = spine.frame(s), widest = Math.min(LANE_EDGE[1], roomAt(s, t.dir)) - t.width / 2 - .15, u = n.side * clamp(q.u * n.side, LANE_EDGE[0] + t.width / 2 + .2, Math.max(1.2, widest)); n.at = q;
      return { x: f.x + f.nx * u, z: f.z + f.nz * u, yaw: spine.frame(q.s).yaw + (t.dir > 0 ? 0 : Math.PI) };
    },
    join(t) {
      const n = t.npc; if (t.round) { const r = t.round.room(n.q), w = t.width / 2; if (n.off > Math.max(.5, r.l - w) || n.off < -.8) return false; if (t.round.cars.some(o => o !== t && on(o) && Math.abs(wrapQ(t.round, o.q - n.q)) < (o.length + t.length) / 2 + .8)) return false;
        Object.assign(t, { q: n.q, off: n.off, offT: 0, passing: false, bend: wrap(n.yaw - pathYaw(t.round, n.q)), v: Math.max(0, n.v), think: 0, waited: 0 }); return true; }
      const q = n.at, a = q.u * n.side; if (a < LANE_EDGE[0] + t.width / 2 - .1 || a > Math.min(LANE_EDGE[1], roomAt(q.s, t.dir)) - t.width / 2 + .15) return false;
      Object.assign(t, { s: q.s, u: q.u, target: q.u, wish: q.u, slot: -1, v: Math.max(0, n.v), acc: 0, lat: 0, held: 0, think: 0, turn: null, waited: 0 }); return true;
    },
    edge(t) {
      if (t.round) { const q = nearQ(t), y = pathYaw(t.round, q), [px, pz] = t.round.at(q), off = (t.npc.x - px) * Math.cos(y) - (t.npc.z - pz) * Math.sin(y), D = t.npc.yaw - y, ext = Math.abs(Math.sin(D)) * t.length / 2 + Math.abs(Math.cos(D)) * t.width / 2; return { x: Math.cos(y), z: -Math.sin(y), far: t.round.room(q).l - off - ext }; }
      const q = spine.locate(t.npc.x, t.npc.z), f = spine.frame(q.s), sd = q.u < 0 ? -1 : 1, D = t.npc.yaw - f.yaw, ext = Math.abs(Math.sin(D)) * t.length / 2 + Math.abs(Math.cos(D)) * t.width / 2; return { x: f.nx * sd, z: f.nz * sd, far: kerbU(q.s, sd) - Math.abs(q.u) - ext };
    },
  });
  // While the old circle at Pumpwell is shown (kalasha.mjs), its own vehicles drive there and those of today are gone. today(x, z): does a place belong to the flyover and its junction?
  const old = rounds.find(r => r.route.memory), rest = (r, off) => { if (!r || !!r.off === off) return; r.off = off; changed = true; for (const c of r.cars) { if (c.npc) npc.restore(c); c.active = !off && Math.hypot(c.x - (ctx.player?.x ?? 1e6), c.z - (ctx.player?.z ?? 1e6)) > 12; c.retry = 0; } }; let hidden = [];
  rest(old, true);
  ctx.trafficMemory = (on, today) => {
    for (const r of rounds) if (r !== old && on && !r.off && r.box[1] > 2500 && r.box[0] < 2800 && r.box[3] > 870 && r.box[2] < 1650) { for (let i = 0; i < r.marks.length; i += 2) if (today(r.marks[i], r.marks[i + 1])) { rest(r, true); break; } } else if (r !== old && !on) rest(r, false);
    rest(old, !on); if (on) { hidden = parked.filter(p => !p.taken && today(p.x, p.z)); for (const p of hidden) p.taken = true; } else { for (const p of hidden) p.taken = false; hidden = []; }
  };
  ctx.updaters.push(update);
  Object.assign(focus, { s: NaN }); publish();
  // Lets tests run the simulation faster than real time.
  ctx.trafficDebug = { npc, loop, rounds, cars, parked, update, focus };
}
