// George Fernandes Road (Bejai Main Road): from Lalbagh on MG Road past Bharath Mall to the KSRTC bus stand.
// d is metres from MG Road along the road; u is metres to the right when driving away from MG Road, so u < 0 is the carriageway going out.
// The road, the junctions and the outlines of both buildings follow OpenStreetMap. Fronts are modelled after street photographs; heights are estimates.
import { THREE, SECTION, signMaterial, canvasTexture, rng } from './core.mjs';
import { glowing } from './fx.mjs';
import { roadLine, board } from './branch.mjs';

// Pieces of this road are filed under s = BASE + d, so they are shown and hidden by their own distance from the viewer.
export const BASE = 3200, LENGTH = 505, LIMIT = 504; // yey.mjs carries the road on from here
export const START = 14;                                   // the concrete begins here; before it lies the junction apron
export const MEDIANS = [[36, 236], [282, 452], [480, 498]];
const EDGE = 10.4;                                         // outer edge of the footpath
// Where the footpath is built, per side. The gaps are the junction, the mall forecourt, the bus stand gates and the lane at the far end.
export const PATHS = { '-1': [[30, 204], [214, 228], [290, LENGTH]], 1: [[30, 252], [280, 341], [359, 452], [474, LENGTH]] };

const inside = (pts, x, z) => { let k = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [c, d] = pts[j]; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) k = !k; } return k; };
function nearestOnLine(pts, x, z, closed) {
  let best = { d: Infinity, x: 0, z: 0 };
  for (let i = closed ? 0 : 1; i < pts.length; i++) { const [ax, az] = pts[(i || pts.length) - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (d < best.d) best = { d, x: px, z: pz }; }
  return best;
}

export function createBejai(data) {
  const src = data.bejai; if (!src) return null;
  const line = roadLine(src.line, LENGTH), way = id => src.lanes.find(w => w.id === id)?.pts || data.side.find(w => w.id === id)?.pts;
  // Bejai Kavoor Road, midway between its two carriageways, and the lane beside the bus stand.
  const out = way(1041902170), back = way(131709936), kavoor = out && back ? out.map(p => { const q = nearestOnLine(back, ...p); return [(p[0] + q.x) / 2, (p[1] + q.z) / 2]; }).filter(p => p[1] < -556) : null;
  if (kavoor) kavoor.unshift(line.at(line.locate(...kavoor[0]).d - 2, -6.4));
  const lane = way(132077531)?.slice(1, 7); if (lane) lane.unshift(line.at(line.locate(...lane[0]).d, 6.4));
  const forecourt = [line.at(201, -EDGE), line.at(239, -EDGE), src.mall.at(-1), src.mall[0]].map(p => [...p]);
  const road = {
    ...line, name: 'bejai', base: BASE, limit: LIMIT, first: 30, lane: 2.3, medians: MEDIANS, yard: src.yard, forecourt, stand: src.stand, mall: src.mall, lanes: src.lanes, buildings: src.buildings,
    arms: [kavoor && { pts: kavoor, half: 7.4, width: 14, reach: 120, open: 125 }, lane && { pts: lane, half: 3.2, width: 5.5, reach: 60, open: 40 }].filter(Boolean),
    from: START, ranges: PATHS, zebras: [238.5, 281, 450], mouth: (d, side) => side < 0 ? Math.abs(d - 259) < 11 : Math.abs(d - 463) < 5 || Math.abs(d - 266) < 9 || Math.abs(d - 350) < 6,
    // Paved grounds beside the road as [outline, d, share of asphalt]; the last one is the strip between the road edge and the bus stand.
    grounds: [[src.yard, 300, .35], [forecourt, 222, 0], [[[252, 8.6], [359, 8.6], [359, 12.5], [252, 12.5]].map(([d, u]) => line.at(d, u)), 300, .35]],
    paths: (d, side) => PATHS[side].some(([a, b]) => d > a && d < b),
    near(x, z) { return x > -134 && x < 430 && z > -720 && z < -270; },
    // How far a point is outside the ground open to the player, and the way back in. d <= 0 is inside.
    outside(x, z) {
      if (!road.near(x, z)) return null;
      const q = line.locate(x, z), side = q.far - 10.2, end = q.d - LIMIT; if (Math.max(side, end) <= 0) return { d: 0 };
      const f = line.frame(q.d); let best = side > end ? { d: side, nx: (q.x - x) / q.far, nz: (q.z - z) / q.far } : { d: end, nx: -f.tx, nz: -f.tz };
      for (const pts of [src.yard, forecourt]) { if (inside(pts, x, z)) return { d: 0 }; const p = nearestOnLine(pts, x, z, true); if (p.d < best.d) best = { d: p.d, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; }
      for (const a of road.arms) { const p = nearestOnLine(a.pts, x, z), l = p.d - a.half; if (Math.hypot(x - a.pts[0][0], z - a.pts[0][1]) > a.open) continue; if (l <= 0) return { d: 0 }; if (l < best.d) best = { d: l, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; }
      return best;
    },
    // On this road or in the bus stand, rather than on MG Road.
    holds(x, z) { if (!road.near(x, z)) return false; const q = line.locate(x, z); return q.d > 20 && (q.far < 11 || road.outside(x, z).d <= 0); },
    ground(x, z) {
      const { d, u } = line.locate(x, z), a = Math.abs(u);
      if (a < SECTION.median) return MEDIANS.some(([p, q]) => d > p && d < q) ? .22 : 0;
      return a > SECTION.kerb && a < EDGE && road.paths(d, Math.sign(u)) ? .16 : 0;
    },
    place(x, z) {
      if (!road.holds(x, z)) return null; const { d, u } = line.locate(x, z);
      if (inside(src.yard, x, z) || u > 0 && d > 248 && d < 365) return ['KSRTC Bus Stand', 'ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ. ಬಸ್ ನಿಲ್ದಾಣ'];
      if (inside(forecourt, x, z) || u <= 0 && d > 195 && d < 246) return ['Bharath Mall', 'ಭಾರತ್ ಮಾಲ್'];
      return d < 140 ? ['Lalbagh', 'ಲಾಲ್‌ಬಾಗ್'] : ['Bejai', 'ಬಿಜೈ'];
    },
    inYard: (x, z) => inside(src.yard, x, z),
  };
  return road;
}

// A vertical face between two ground points, seen from outside: a runs left to right, y up, o outward.
export class Face {
  constructor(ctx, s, p, q) { this.ctx = ctx; this.s = s; this.p = p; this.len = Math.hypot(q[0] - p[0], q[1] - p[1]); this.rx = (q[0] - p[0]) / this.len; this.rz = (q[1] - p[1]) / this.len; this.nx = -this.rz; this.nz = this.rx; this.yaw = Math.atan2(this.nx, this.nz); }
  at(a, o) { return [this.p[0] + this.rx * a + this.nx * o, this.p[1] + this.rz * a + this.nz * o]; }
  box(material, a0, a1, y0, y1, o0, o1) { const g = new THREE.BoxGeometry(a1 - a0, y1 - y0, o1 - o0), [x, z] = this.at((a0 + a1) / 2, (o0 + o1) / 2); g.rotateY(this.yaw); g.translate(x, (y0 + y1) / 2, z); this.ctx.add(g, material, this.s); return this; }
  pic(material, a0, a1, y0, y1, o, repeat) { const g = new THREE.PlaneGeometry(a1 - a0, y1 - y0), [x, z] = this.at((a0 + a1) / 2, o); if (repeat) { const t = g.attributes.uv; for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * (a1 - a0) / repeat, t.getY(i) * (y1 - y0) / repeat); } g.rotateY(this.yaw); g.translate(x, (y0 + y1) / 2, z); this.ctx.add(g, material, this.s, { cast: false }); return this; }
  // Sloping sheet from (y0, o0) to (y1, o1), seen from both sides.
  sheet(material, a0, a1, y0, o0, y1, o1) { const c = [[a0, y0, o0], [a1, y0, o0], [a1, y1, o1], [a0, y1, o1]].map(([a, y, o]) => { const [x, z] = this.at(a, o); return new THREE.Vector3(x, y, z); }), v = [0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0].flatMap(i => c[i].toArray()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(24), 2)); g.computeVertexNormals(); this.ctx.add(g, material, this.s); return this; }
  solid(a0, a1, o0, o1) { this.ctx.colliders.push({ pts: [this.at(a0, o0), this.at(a1, o0), this.at(a1, o1), this.at(a0, o1)] }); return this; }
}
export const outward = pts => { let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a > 0 ? [...pts].reverse() : pts; };
export function roof(ctx, s, pts, y, material) {
  const v = []; for (const t of THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), [])) { const [a, b, c] = t.map(i => pts[i]), up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0; for (const p of up ? [a, b, c] : [a, c, b]) v.push(p[0], y, p[1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); g.computeVertexNormals(); ctx.add(g, material, s);
}
const KN = '"Nirmala UI", "Noto Sans Kannada", Arial, sans-serif';
// Tells the light of the level where a median lamp with two heads stands.
export function lampPost(ctx, road, d, y) { const f = road.frame(d); (ctx.lamps ||= []).push({ x: f.x, z: f.z, y, heads: [-2.3, 2.3].map(u => { const [x, z] = road.at(d, u); return [x, y + 8.66, z]; }) }); }
export const flat = (color, roughness = .85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const shining = (...a) => glowing(drawn(...a), .7);
export const drawn = (w, h, draw, options) => new THREE.MeshStandardMaterial({ map: canvasTexture(w, h, draw, options), roughness: .6 });
export function lines(c, w, list) { c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [text, y, px, color, weight = 700, x = .5, max = .92] of list) { let size = px; do c.font = `${weight} ${size}px ${KN}`; while (c.measureText(text).width > w * max && --size > 8); c.fillStyle = color; c.fillText(text, w * x, y); } }
// Rain streaks and dust, so large painted walls are not one flat colour.
export function weather(c, w, h, r, n = 60, dark = .16) { for (let i = 0; i < n; i++) { const x = r() * w, l = h * (.15 + r() * .7), g = c.createLinearGradient(0, 0, 0, l), a = r() * dark; g.addColorStop(0, `rgba(60,54,44,${a})`); g.addColorStop(1, 'rgba(60,54,44,0)'); c.fillStyle = g; c.fillRect(x, 0, 2 + r() * 12, l); } }

function buildStand(ctx, road) {
  const s = BASE + 300, r = rng(7411), pts = outward(road.stand);
  const cream = drawn(512, 512, (c, w, h) => { c.fillStyle = '#e3ddcb'; c.fillRect(0, 0, w, h); weather(c, w, h, r); }, { repeat: true }), trim = flat('#efece2'), grey = flat('#8f9496'), dark = flat('#23292c', .35), glass = flat('#3a474d', .25, .1), blue = flat('#3f86b8', .5, .25), red = flat('#a8272b', .6), steel = flat('#7d8386', .5, .4), concrete = flat('#a39e92');
  const H = 11.4, F = 3.7, base = .35;
  pts.forEach((p, i) => {
    const f = new Face(ctx, s, p, pts[(i + 1) % pts.length]), L = f.len, front = f.nz < -.9 && L > 50;
    f.pic(cream, 0, L, 0, H, 0, 9).box(concrete, -.1, L + .1, 0, base, 0, .5);
    // Upper floors: long shaded window bands behind thin white fins, with a projecting slab above each.
    for (const k of [1, 2]) {
      const y = k * F + 1; f.pic(glass, .8, L - .8, y, y + 1.75, .03); f.box(trim, .4, L - .4, y + 1.8, y + 1.96, 0, 1.05).box(trim, .4, L - .4, y - .14, y, 0, .3);
      for (let a = .8; a <= L - .7; a += front ? 1.35 : 2.2) f.box(trim, a - .05, a + .05, y, y + 1.8, .02, .2);
    }
    for (let a = 0; a <= L + .01; a += L / Math.round(L / 9.2)) f.box(trim, a - .22, a + .22, 0, H, 0, .34);
    f.box(trim, -.1, L + .1, H - .5, H + .2, -.2, .35).sheet(blue, -.8, L + .8, H + .45, 1.3, H + 2.6, -5.5).box(blue, -.8, L + .8, H + .2, H + .48, 1.18, 1.32);
    if (!front) { for (let a = 2; a < L - 3; a += 4.6) f.pic(dark, a, a + 2.8, base, 3, .03); return; }
    // Ground floor on the road side: shops and counters under a slab, and the entrance porch with the name board.
    const boards = [['ವಿಚಾರಣೆ', 'ENQUIRY', '#1f5f9c', '#ffffff'], ['ಮುಂಗಡ ಬುಕ್ಕಿಂಗ್', 'ADVANCE BOOKING', '#b3262b', '#ffffff'], ['ನಂದಿನಿ ಮಿಲ್ಕ್ ಪಾರ್ಲರ್', 'MILK PARLOUR', '#eef3f7', '#1d4f94'], ['ಉಪಾಹಾರ ಗೃಹ', 'CANTEEN', '#e9b62b', '#6b1a14'], ['ಪಾರ್ಸೆಲ್', 'PARCEL OFFICE', '#2d6a43', '#ffffff'], ['ಪುಸ್ತಕ ಮಳಿಗೆ', 'BOOK STALL', '#f1eee4', '#8e1f22']];
    f.box(trim, 0, L, 3.55, 3.75, 0, 1.9); let n = 0; for (let a = 1; a + 5 < L; a += 6) { if (a > 26 && a < 42) continue; const [kn, en, bg, fg] = boards[n++ % boards.length]; f.pic(dark, a, a + 5, base, 2.7, .04).pic(signMaterial({ kn, en, bg, fg, w: 5, h: .8 }), a, a + 5, 2.75, 3.5, .3).box(steel, a, a + 5, 2.72, 3.52, .1, .28); }
    f.pic(dark, 28, 45, base, 3.5, .05);
    const c0 = 27, c1 = 46, depth = 10.5; for (const a of [c0 + .8, c1 - .8]) for (const o of [depth - .8, 1]) { f.box(grey, a - .55, a + .55, 0, 4.7, o - .55, o + .55); if (o > 2) f.solid(a - .55, a + .55, o - .55, o + .55); }
    f.box(trim, c0 - .3, c1 + .3, 4.7, 5.05, 0, depth);
    const name = drawn(1536, 256, (c, w, h) => {
      c.fillStyle = '#f4f2ec'; c.fillRect(0, 0, w, h); c.fillStyle = '#e06a26'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h * .36); c.quadraticCurveTo(w * .5, h * .62, 0, h * .5); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 9; c.beginPath(); c.arc(112, h / 2, 78, 0, 7); c.stroke(); c.fillStyle = '#b5282b'; c.beginPath(); c.arc(112, h / 2, 74, 0, 7); c.fill(); lines(c, w, [['ಕ.ರಾ.ರ.ಸಾ', h * .5, 26, '#fff', 700, .073, .09]]);
      lines(c, w, [['ಮಂಗಳೂರು ಬಸ್ ನಿಲ್ದಾಣ', h * .25, 78, '#ffffff', 700, .56, .8], ['Karnataka State Road Transport Corporation', h * .64, 38, '#3b3a38', 600, .56, .8], ['MANGALORE BUS STAND', h * .85, 58, '#a81f22', 800, .56, .8]]);
    });
    f.box(grey, c0 - .3, c1 + .3, 5.05, 7.75, depth - .25, depth).pic(glowing(name, .4), c0 - .3, c1 + .3, 5.1, 7.7, depth + .02);
    // The same board on both flanks of the porch, so it reads from either direction on the road.
    const [w0, e0] = [f.at(c0 - .3, 0), f.at(c0 - .3, depth)], [w1, e1] = [f.at(c1 + .3, depth), f.at(c1 + .3, 0)]; for (const [a, b] of [[w0, e0], [w1, e1]]) { const g = new Face(ctx, s, a, b); g.box(grey, 0, depth, 5.05, 7.75, -.25, 0).pic(name, .1, depth - .1, 5.8, 7.55, .03); }
  });
  roof(ctx, s, pts, H + .2, concrete); ctx.colliders.push({ pts });
  // Boarding shed behind the hall: sheet roof with a red edge on steel posts, over a kerbed platform.
  const w = road.stand, shed = new Face(ctx, s, w[3], w[4]), L = shed.len; // from the hall's inner corner to its east end
  shed.sheet(steel, -.5, L - .4, 7.2, .2, 5.2, 15.5).box(red, -.5, L - .4, 5.05, 5.55, 15.4, 15.6).box(concrete, 0, L, 0, .3, .1, 9);
  for (let a = 1; a < L; a += 7.5) for (const o of [8.4]) { shed.box(steel, a - .11, a + .11, 0, 6.2, o - .11, o + .11); shed.solid(a - .15, a + .15, o - .15, o + .15); }
  const yellow = flat('#c99a1c'), black = flat('#26272a'); for (let a = 0, i = 0; a < L - 1; a += 1, i++) shed.box(i % 2 ? yellow : black, a, a + 1, .02, .32, 9, 9.15);
  shed.solid(0, L, .1, 9.1); road.shed = shed;
}

function buildMall(ctx, road) {
  const s = BASE + 225, r = rng(3391), pts = outward(road.mall), H = 23.5;
  const panel = drawn(512, 512, (c, w, h) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) { const v = 158 + r() * 16; c.fillStyle = `rgb(${v},${v + 3},${v + 4})`; c.fillRect(x * w / 6, y * h / 8, w / 6, h / 8); } c.strokeStyle = 'rgba(50,54,58,.75)'; c.lineWidth = 2.5; for (let x = 0; x <= 6; x++) { c.beginPath(); c.moveTo(x * w / 6, 0); c.lineTo(x * w / 6, h); c.stroke(); } for (let y = 0; y <= 8; y++) { c.beginPath(); c.moveTo(0, y * h / 8); c.lineTo(w, y * h / 8); c.stroke(); } weather(c, w, h, r, 26, .1); }, { repeat: true });
  const white = flat('#d9dbd8'), blue = flat('#2b56a5', .45), dark = flat('#1d2226', .3), steel = flat('#a9afb2', .4, .5), stone = flat('#8e8a82'), glass = new THREE.MeshStandardMaterial({ color: '#b9cdd0', roughness: .12, metalness: .1, transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false });
  // The lit hall behind the glass: gallery floors, rails and ceiling lamps.
  const hall = drawn(1024, 1024, (c, w, h) => { const rows = 4; for (let k = 0; k < rows; k++) { const y = k * h / rows, q = h / rows, g = c.createLinearGradient(0, y, 0, y + q); g.addColorStop(0, '#b7b098'); g.addColorStop(.5, '#7f7b6d'); g.addColorStop(1, '#55534c'); c.fillStyle = g; c.fillRect(0, y, w, q); for (let i = 0; i < 12; i++) { c.fillStyle = '#fff3cf'; c.beginPath(); c.arc(40 + i * 86, y + 26 + (i % 2) * 16, 7, 0, 7); c.fill(); } for (let i = 0; i < 7; i++) { c.fillStyle = ['#7c3b34', '#3c5a75', '#b99a4d', '#5b6d4b'][i % 4]; c.fillRect(30 + i * 144, y + q * .36, 108, q * .4); c.fillStyle = 'rgba(20,22,24,.55)'; c.fillRect(46 + i * 144, y + q * .46, 76, q * .3); } c.fillStyle = '#d6d4cc'; c.fillRect(0, y + q * .86, w, q * .14); c.fillStyle = '#8b9092'; c.fillRect(0, y + q * .66, w, 6); } });
  const poster = (a, b, title, sub) => shining(512, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.35)'; for (const [x, k] of [[.24, 1], [.45, 1.2], [.7, .95]]) { c.beginPath(); c.arc(w * x, h * .4, 34 * k, 0, 7); c.fill(); c.beginPath(); c.ellipse(w * x, h * .95, 66 * k, 92 * k, 0, 0, 7); c.fill(); } lines(c, w, [[title, h * .74, 58, '#ffe9b8', 800], [sub, h * .92, 22, '#ffffff', 600]]); });
  const posters = [poster('#5a1f1a', '#d9812e', 'ಕಡಲ ತೀರ', 'NOW SHOWING'), poster('#143a4e', '#5fa3a0', 'ಮಳೆಗಾಲ', 'SCREEN 2'), poster('#2c2440', '#a8485c', 'ರಾತ್ರಿ ರೈಲು', 'THIS FRIDAY')];
  pts.forEach((p, i) => {
    const f = new Face(ctx, s, p, pts[(i + 1) % pts.length]), L = f.len, front = f.nz > .9 && L > 40 && p[1] > -565;
    f.pic(panel, 0, L, 0, H, 0, 7.2).box(white, -.05, L + .05, H, H + .5, -.3, .3).box(stone, 0, L, 0, 1.3, 0, .12);
    if (!front) { const east = f.nx > .8; if (L > 12) for (let k = 0; k < 4; k++) f.pic(dark, L * .1, L * .9, 6.2 + k * 4.3, 7.8 + k * 4.3, .04); if (east && L > 15) for (let a = 1; a < L - 4; a += 5) f.pic(dark, a, a + 4, 1.4, 5, .05); return; }
    const A0 = 14.5, A1 = 29.5;                             // the glazed hall, with screens to its left and shops to its right
    f.pic(hall, A0, A1, 6.4, 21.4, .06); for (let k = 0; k <= 4; k++) f.box(steel, A0, A1, 6.4 + k * 3.75 - .09, 6.4 + k * 3.75 + .09, .1, .5); for (let k = 0; k <= 6; k++) { const a = A0 + k * 2.5; f.box(steel, a - .05, a + .05, 6.4, 21.4, .4, .55); } f.pic(glass, A0, A1, 6.4, 21.4, .5);
    for (const a of [A0 - .9, A1 + .9]) f.pic(panel, a - .9, a + .9, 1.3, 21.8, 1.25, 7.2).box(white, a - .9, a + .9, 1.3, 21.8, 0, 1.2);
    f.box(white, A0 - 3.5, A1 + 4.5, 21.8, 22.7, 0, 4.2);
    // Entrance: blue posts, name over the doors, and the tilted glass canopy on steel ribs.
    f.pic(dark, A0, A1, 1.3, 6.2, .06); for (const a of [A0 + 3.2, A1 - 3.2]) f.box(blue, a - .45, a + .45, 0, 6, .4, 1.3);
    f.box(white, A0 + 2.7, A1 - 2.7, 4.6, 6.2, .8, 1.5).pic(signMaterial({ kn: 'ಭಾರತ್ ಮಾಲ್', en: 'Bharath Mall', bg: '#f0f1ee', fg: '#1d4ea2', accent: '#c1272d', w: 9.6, h: 1.5 }), A0 + 2.8, A1 - 2.8, 4.65, 6.15, 1.53);
    f.sheet(glass, A0 + .6, A1 - .6, 6.9, .6, 8.8, 5.2); for (let k = 0; k < 6; k++) { const a = A0 + .8 + k * (A1 - A0 - 1.6) / 5; f.sheet(steel, a - .07, a + .07, 6.8, .6, 8.72, 5.3); }
    // Left: cinema boards beside the mall's name.
    f.box(steel, .8, 9.2, 5.6, 20.6, .1, .7); posters.forEach((m, k) => f.pic(m, 1, 9, 5.9 + k * 4.95, 10.5 + k * 4.95, .73));
    f.pic(signMaterial({ kn: 'ಭಾರತ್', en: 'ಮಾಲ್', bg: '#a4a9ab', fg: '#4a2b1c', accent: '#4a2b1c', w: 3, h: 2.6 }), 9.8, 12.6, 13.4, 16, .07); f.pic(dark, 1, 12, 1.3, 5, .05);
    // Right: shops behind blue columns at the top of the steps, with the long sign band above.
    f.pic(dark, A1 + 1.9, L - .4, 1.3, 7, .05); for (let a = A1 + 3; a < L; a += 4.2) f.box(blue, a - .5, a + .5, 1.2, 7.2, .5, 1.5); f.box(white, A1 + 1.8, L, 7.2, 8, 0, 1.6);
    f.box(steel, A1 + 2, L - .2, 12, 17.4, .1, .8).pic(signMaterial({ kn: 'ಭಾರತ್ ಮಾಲ್', en: 'BHARATH MALL', bg: '#24508f', fg: '#ffffff', accent: '#ffd9a0', w: 13, h: 5.2 }), A1 + 2.1, L - .3, 12.1, 17.3, .83);
    for (let k = 0; k < 7; k++) f.box(stone, A1 + 1.9, L, 0, 1.22 - k * .17, k ? 1.6 + k * .42 : 0, 2.02 + k * .42); f.box(stone, A0 - 1, A1 + 1, 0, 1.22, 0, 1.7); for (let k = 1; k < 7; k++) f.box(stone, A0 + 1, A1 - 1, 0, 1.22 - k * .17, 1.3 + k * .42, 1.72 + k * .42);
    f.solid(A0 - 1, L, 0, 4.6);
  });
  roof(ctx, s, pts, H, stone); ctx.colliders.push({ pts });
}

export function build(ctx) {
  const road = ctx.bejai; if (!road) return; buildStand(ctx, road); buildMall(ctx, road);
  const steel = flat('#8d9395', .5, .45), head = flat('#c9ccc6', .4), pale = flat('#a9a498');
  // Names of the two hotels that the map gives, on the wall that faces the road.
  for (const [id, sign] of [[1418669373, { en: 'MANGALORE DONNE BIRYANI', kn: 'ದೊನ್ನೆ ಬಿರಿಯಾನಿ', bg: '#7a1f17', fg: '#ffe9bf', accent: '#f5c84a' }], [1146041796, { en: 'KUDLA RASA PRAKASH', kn: 'ಕುಡ್ಲ ರಸ ಪ್ರಕಾಶ್', bg: '#f3f0e4', fg: '#8a1d1d', accent: '#1f6a3a' }]]) {
    const b = road.buildings.find(q => q.id === id); if (!b) continue; const pts = outward(b.pts); let best = null;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), far = road.locate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).far; if (l > 6 && (!best || far < best.far)) best = { far, p, q, l }; });
    if (best) board(ctx, BASE + road.locate(...best.p).d, [best.p, best.q], .5, best.l - .5, 3.95, 5.5, .85, sign);
  }
  // Lamps along the median.
  for (const [a, b] of MEDIANS) for (let d = a + 9; d < b - 4; d += 30) {
    const s = BASE + d, f = road.frame(d), pole = new THREE.CylinderGeometry(.06, .11, 8.6, 8), arm = new THREE.BoxGeometry(4.6, .08, .08); pole.translate(f.x, 4.45, f.z); arm.rotateY(f.yaw); arm.translate(f.x, 8.7, f.z); ctx.add(pole, steel, s); ctx.add(arm, steel, s);
    for (const u of [-2.3, 2.3]) { const g = new THREE.BoxGeometry(.8, .09, .28), [x, z] = road.at(d, u); g.rotateY(f.yaw); g.translate(x, 8.72, z); ctx.add(g, head, s); } ctx.colliders.push({ x: f.x, z: f.z, r: .16 }); lampPost(ctx, road, d, 0);
  }
  // Power poles with sagging wires at the back of the south footpath.
  const wire = flat('#1d1e1f'), poles = []; for (let d = 40; d < LENGTH; d += 31) { if (!road.paths(d, 1)) { poles.push(null); continue; } const [x, z] = road.at(d, 10), f = road.frame(d), g = new THREE.CylinderGeometry(.11, .16, 8.4, 7), bar = new THREE.BoxGeometry(1.8, .09, .09); g.translate(x, 4.2, z); bar.rotateY(f.yaw); bar.translate(x, 7.9, z); ctx.add(g, pale, BASE + d); ctx.add(bar, steel, BASE + d); ctx.colliders.push({ x, z, r: .2 }); poles.push([x, z, f, d]); }
  const strung = poles.filter(Boolean); for (let i = 1; i < strung.length; i++) for (const o of [-.8, 0, .8]) { const [ax, az, f] = strung[i - 1], [bx, bz, h, d] = strung[i], p = k => new THREE.Vector3(ax + f.nx * o + (bx + h.nx * o - ax - f.nx * o) * k, 7.96 - 2.4 * k * (1 - k), az + f.nz * o + (bz + h.nz * o - az - f.nz * o) * k); ctx.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, .25, .5, .75, 1].map(p)), 8, .014, 3).toNonIndexed(), wire, BASE + d - 15, { cast: false }); }
  // Green direction signs: on MG Road before the turn for traffic from the south, and before the bus stand.
  const sign = (f, u, s, text) => { const x = f.x + f.nx * u, z = f.z + f.nz * u, yaw = Math.atan2(-f.tx, -f.tz), put = (w, h, l, px, y, pz) => { const g = new THREE.BoxGeometry(w, h, l); g.rotateY(yaw); g.translate(px, y, pz); ctx.add(g, steel, s); };
    for (const o of [-.8, .8]) { put(.09, 3.8, .09, x + f.nx * o, 1.9, z + f.nz * o); ctx.colliders.push({ x: x + f.nx * o, z: z + f.nz * o, r: .1 }); } put(2.9, 1.3, .06, x, 3.2, z);
    const g = new THREE.PlaneGeometry(2.82, 1.22); g.rotateY(yaw); g.translate(x - f.tx * .07, 3.2, z - f.tz * .07); ctx.add(g, signMaterial({ ...text, bg: '#14633d', fg: '#ffffff', accent: '#ffffff', w: 2.82, h: 1.22 }), s, { cast: false }); };
  const S = ctx.spine.locate(...road.pts[0]).s; sign(ctx.spine.frame(S - 34), -9.6, S, { kn: 'ಬಸ್ ನಿಲ್ದಾಣ  →', en: 'KSRTC · Bharath Mall' });
  sign(road.frame(176), -9.6, BASE + 176, { kn: 'ಬಸ್ ನಿಲ್ದಾಣ  →', en: 'KSRTC Bus Stand' });
}
