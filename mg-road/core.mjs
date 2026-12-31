// Shared foundations for the true-scale MG Road level. 1 unit = 1 metre, +x east, +z south, +y up.
import * as THREE from '../vendor/three.module.js';
import { createBranch } from './branch.mjs';
import { createBejai } from './bejai.mjs';
import { createYey } from './yey.mjs';
import { createTown } from './town.mjs';
import { createMore } from './more.mjs';
import { FX, glowing } from './fx.mjs';
import { picture } from './fetch.mjs';

export { THREE };
export const CHUNK = 80;
// What never moves: its place is worked out once, not in every frame.
export const still = o => { o.updateMatrix(); o.matrixAutoUpdate = false; o.matrixWorldNeedsUpdate = true; return o; };

// Cross-section, as |u| in metres from the median centre line. u < 0 is west (northbound), u > 0 is east (southbound).
export const SECTION = { median: .35, lane1: 2.1, lane2: 5.55, road: 7.35, shoulder: 8.6, kerb: 8.8, footpath: 10, buildingLine: 12 };

const NORTHBOUND = [1041902164, 1041902154, 1041902162, 1041902156, 1041902158, 1041902160, 902534332];
const SOUTHBOUND = [27189529, 1041902106, 27191050];

export function hash(n, salt = 0) { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); }
export function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function join(ways, ids) {
  const out = [];
  for (const id of ids) for (const p of ways.find(w => w.id === id).pts) if (!out.length || Math.hypot(p[0] - out.at(-1)[0], p[1] - out.at(-1)[1]) > .05) out.push(p);
  return out;
}
function closestOn(poly, x, z) {
  let best = null;
  for (let i = 1; i < poly.length; i++) {
    const [ax, az] = poly[i - 1], [bx, bz] = poly[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) best = { x: px, z: pz, d, i, t };
  }
  return best;
}
function resample(poly, step) {
  const out = [poly[0].slice()]; let carry = 0;
  for (let i = 1; i < poly.length; i++) {
    const [ax, az] = poly[i - 1], [bx, bz] = poly[i], len = Math.hypot(bx - ax, bz - az);
    let d = step - carry;
    while (d <= len) { out.push([ax + (bx - ax) * d / len, az + (bz - az) * d / len]); d += step; }
    carry = len - (d - step);
  }
  return out;
}

export class Spine {
  constructor(data) {
    const south = join(data.mg, SOUTHBOUND);
    let line = resample(join(data.mg, NORTHBOUND), 2).map(([x, z]) => { const c = closestOn(south, x, z); return [(x + c.x) / 2, (z + c.z) / 2]; });
    for (let k = 0; k < 40; k++) line = line.map((p, i) => i && i < line.length - 1 ? [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4] : p);
    this.points = resample(line, 2);
    this.length = (this.points.length - 1) * 2;
  }
  // Frame at distance s from PVS Circle. t = northward tangent, n = unit vector to the east side (+u). Extrapolates past the ends.
  frame(s) {
    const P = this.points, f = Math.max(0, Math.min(P.length - 1.0001, s / 2)), i = Math.floor(f), k = f - i;
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    const t1x = c[0] - a[0], t1z = c[1] - a[1], t2x = d[0] - b[0], t2z = d[1] - b[1];
    let tx = t1x * (1 - k) + t2x * k, tz = t1z * (1 - k) + t2z * k; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    const over = s < 0 ? s : s > this.length ? s - this.length : 0;
    // yaw: rotation.y that makes an object's +z axis point north along the road.
    return { x: b[0] + (c[0] - b[0]) * k + tx * over, z: b[1] + (c[1] - b[1]) * k + tz * over, tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
  }
  at(s, u = 0, y = 0) { const f = this.frame(s); return new THREE.Vector3(f.x + f.nx * u, y, f.z + f.nz * u); }
  // World position to road coordinates.
  locate(x, z) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < this.points.length; i += 8) { const d = (this.points[i][0] - x) ** 2 + (this.points[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    for (let i = Math.max(0, bi - 8), e = Math.min(this.points.length - 1, bi + 8); i <= e; i++) { const d = (this.points[i][0] - x) ** 2 + (this.points[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    let s = bi * 2; for (let k = 0; k < 3; k++) { const f = this.frame(s); s += (x - f.x) * f.tx + (z - f.z) * f.tz; }
    const f = this.frame(s); return { s, u: (x - f.x) * f.nx + (z - f.z) * f.nz };
  }
}

// Side roads that meet MG Road: { s, side, width, name, dx, dz (unit direction away from MG Road), pts }.
function findJunctions(data, spine) {
  const found = [];
  for (const w of data.side) {
    if (/link/.test(w.kind) || w.name === 'Ladyhill Circle') continue;
    for (const pts of [w.pts, [...w.pts].reverse()]) {
      const a = spine.locate(...pts[0]); if (Math.abs(a.u) > 11 || a.s < 25 || a.s > spine.length - 25) continue;
      const far = pts.find(p => Math.abs(spine.locate(...p).u) > 20); if (!far) continue;
      const side = Math.sign(spine.locate(...far).u), dx = far[0] - pts[0][0], dz = far[1] - pts[0][1], l = Math.hypot(dx, dz);
      const width = /primary/.test(w.kind) ? 15 : /secondary|tertiary/.test(w.kind) ? 10 : 6.5;
      const same = found.find(j => j.side === side && Math.abs(j.s - a.s) < 16);
      if (same) { if (width > same.width) same.width = width; continue; }
      found.push({ s: a.s, side, width, name: w.name, dx: dx / l, dz: dz / l, pts });
    }
  }
  return found.sort((a, b) => a.s - b.s);
}

// Buildings modelled individually. Generic code must skip these ids and frontage intervals.
export const LANDMARKS = {
  south: { ids: [209735605, 306003402, 143831524, 143831534, 200097521, 209735602], extra: [{ name: 'Titan building', side: -1, near: [176, 518], length: 17 }] },
  north: { ids: [131709939, 143832344, 159316083, 132060060, 132060059, 330376862, 486953662, 103738568, 103738570], extra: [{ name: 'Food Lands hotel (position approximate)', side: -1, s: 1330, length: 34 }] },
};

export function createContext(data, scene) {
  still(scene); const spine = new Spine(data), junctions = findJunctions(data, spine);
  const buildings = data.buildings.map(b => {
    const q = b.pts.map(p => spine.locate(...p)), us = q.map(p => p.u), ss = q.map(p => p.s), side = Math.sign(us.reduce((a, c) => a + c, 0)) || 1;
    return { ...b, side, s0: Math.min(...ss), s1: Math.max(...ss), uMin: Math.min(...us.map(Math.abs)), uMax: Math.max(...us.map(Math.abs)) };
  });
  const strips = roads => roads.filter(Boolean).map(r => ({ base: r.base, frame: r.frame, y: 0 }));
  const reserved = [], branch = createBranch(data), bejai = createBejai(data), yey = createYey(data, bejai), more = bejai ? createMore(data) : [];
  // The junction at Lalbagh follows the middle of the two carriageways, not one of them.
  if (bejai) { const j = junctions.find(q => q.name === 'George Fernandes Road' && q.side > 0); if (j) { j.pts = bejai.pts.filter((_, i) => i % 8 === 0); j.s = spine.locate(...bejai.pts[0]).s; j.bejai = true; } }
  for (const [owner, l] of Object.entries(LANDMARKS)) for (const e of l.extra) { const s = e.s ?? spine.locate(...e.near).s; reserved.push({ ...e, owner, s0: s - e.length / 2, s1: s + e.length / 2 }); }

  const chunks = new Map();
  const chunkGroup = s => { const own = ctx.strips.findLast(q => s >= q.base - CHUNK), k = Math.floor((own ? s : Math.max(-CHUNK, Math.min(spine.length + CHUNK, s))) / CHUNK); if (!chunks.has(k)) { const g = new THREE.Group(); g.name = 'chunk' + k; g.userData.s = (k + .5) * CHUNK; if (own) { g.userData.at = own.frame((k + .5) * CHUNK - own.base); g.position.y = own.y; } still(g); scene.add(g); chunks.set(k, g); } return chunks.get(k); };
  const pending = new Map();

  const ctx = {
    THREE, scene, data, spine, branch, bejai, yey, more, roads: [branch, bejai, yey, ...more].filter(Boolean), junctions, buildings, reserved, SECTION, chunkGroup, chunks,
    strips: strips([bejai]), // side roads whose pieces are filed under their own s, from base on, on ground at height y
    colliders: [],   // { x, z, r } circles or { pts: [[x,z],...] } polygons, solid for the player
    updaters: [],    // functions (dt, time, player) called every frame
    // True when a side road opening (or an end circle) crosses this side of the road at s.
    isOpen(s, side, margin = 0) { return s < 14 + margin || s > spine.length - 14 - margin || junctions.some(j => j.side === Math.sign(side) && Math.abs(j.s - s) < j.width / 2 + margin); },
    // Median gaps: only at real crossroads.
    medianOpen(s, margin = 0) { return s < 14 + margin || s > spine.length - 14 - margin || junctions.some(j => j.width >= 10 && Math.abs(j.s - s) < j.width / 2 + 3 + margin); },
    // Queue static geometry (already in world space). Everything sharing a material and chunk becomes one draw call.
    add(geometry, material, s, { cast = true, receive = true } = {}) {
      const key = material.uuid + '|' + Math.floor(s / CHUNK) + '|' + cast + receive;
      if (!pending.has(key)) pending.set(key, { material, s, cast, receive, list: [] });
      pending.get(key).list.push(geometry);
    },
    // Box helper in road coordinates: centre (s,u,y), size along road / across road / height, optional extra yaw.
    box(material, s, u, y, along, across, height, { yaw = 0, ...opt } = {}) {
      const f = spine.frame(s), g = new THREE.BoxGeometry(across, height, along);
      g.rotateY(f.yaw + yaw); g.translate(f.x + f.nx * u, y, f.z + f.nz * u); ctx.add(g, material, s, opt); return g;
    },
    // Instances split per chunk. items: { s, matrix: Matrix4, color?: Color|string }
    instance(geometry, material, items, { cast = true, receive = true } = {}) {
      const by = new Map(); for (const it of items) { const k = Math.floor(it.s / CHUNK); if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
      for (const list of by.values()) {
        const m = new THREE.InstancedMesh(geometry, material, list.length); m.castShadow = cast; m.receiveShadow = receive;
        list.forEach((it, i) => { m.setMatrixAt(i, it.matrix); if (it.color) m.setColorAt(i, new THREE.Color(it.color)); });
        m.computeBoundingSphere(); chunkGroup(list[0].s).add(still(m));
      }
    },
    flush() {
      for (const p of pending.values()) { const g = mergeGeometries(p.list); if (ctx.land && p.s < 200) dropCovered(g, ctx.land); const m = new THREE.Mesh(g, p.material); m.castShadow = p.cast; m.receiveShadow = p.receive; chunkGroup(p.s).add(still(m)); }
      pending.clear();
    },
  };
  ctx.town = createTown(ctx); ctx.roads.push(...ctx.town);
  return ctx;
}

// Removes the triangles that lie where KRR Road's or K S Rao Road's own land and buildings stand.
function dropCovered(g, land) {
  const P = g.attributes.position.array, keep = []; for (let i = 0; i < P.length; i += 9) if (!land.covered((P[i] + P[i + 3] + P[i + 6]) / 3, (P[i + 2] + P[i + 5] + P[i + 8]) / 3)) keep.push(i / 9);
  if (keep.length * 9 === P.length) return;
  for (const [name, a] of Object.entries(g.attributes)) { const n = a.itemSize * 3, out = new a.array.constructor(keep.length * n); keep.forEach((t, k) => out.set(a.array.subarray(t * n, t * n + n), k * n)); g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize)); }
  g.computeBoundingSphere();
}

// Merges position/normal/uv (and colour when every input has it) into one non-indexed geometry.
export function mergeGeometries(list) {
  const flat = list.map(g => { if (!g.attributes.normal) g.computeVertexNormals(); return g.index ? g.toNonIndexed() : g; });
  const total = flat.reduce((n, g) => n + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
    if (name === 'color' && !flat.every(g => g.attributes.color)) continue;
    const arr = new Float32Array(total * size); let o = 0;
    for (const g of flat) { const a = g.attributes[name]; if (a) arr.set(a.array.subarray(0, a.count * size), o); o += g.attributes.position.count * size; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere(); return out;
}

// Canvas texture. draw(ctx2d, w, h). In metres, set texture.repeat or author uvs in the geometry.
export function canvasTexture(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export const photo = name => picture(new URL('../textures/' + name, import.meta.url), /normal/.test(name) ? { srgb: false, plain: 'relief' } : { plain: /tile/.test(name) ? 'tile' : 'tar' });

// Night light for a sheet that holds many pictures. spots: [u0, v0, u1, v1, strength 0..1, flood]; flood is light from lamps along the top edge.
export function litSheet(material, spots, W = 512, H = 512) {
  const map = canvasTexture(W, H, c => {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    for (const [u0, v0, u1, v1, k, flood] of spots) {
      const x = u0 * W, y = (1 - v1) * H, w = (u1 - u0) * W, h = (v1 - v0) * H, tone = (a, q) => `rgba(${[0, 1, 2].map(() => Math.round(255 * q)).join()},${a})`; c.fillStyle = tone(1, flood ? k * .4 : k); c.fillRect(x, y, w, h); if (!flood) continue;
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); for (const q of [.18, .5, .82]) { const g = c.createRadialGradient(x + w * q, y, 0, x + w * q, y, Math.max(h, w * .3)); g.addColorStop(0, tone(.9, k)); g.addColorStop(1, tone(0, k)); c.fillStyle = g; c.fillRect(x, y, w, h); } c.restore();
    }
  }, { srgb: false });
  map.generateMipmaps = false; map.minFilter = THREE.LinearFilter; const before = material.onBeforeCompile, own = material.customProgramCacheKey();
  material.onBeforeCompile = function (s, renderer) { before.call(this, s, renderer); s.uniforms.glowMap = { value: map }; s.uniforms.uNight = FX.uNight;
    s.fragmentShader = 'uniform sampler2D glowMap;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*texture2D(glowMap,vMapUv).r*uNight*1.5;'); };
  material.customProgramCacheKey = () => 'lit-sheet' + own; material.userData.still = true; return material;
}

// How strongly a board shines at night: road signs only return a little light, white boards are dimmer than dark ones so that they stay readable.
const shine = (bg, en, kn) => { if (bg === ROAD_GREEN) return .08; const c = new THREE.Color(bg), bright = c.r * .3 + c.g * .6 + c.b * .1 > .4; let n = 0; for (const q of en + kn) n = (n * 31 + q.charCodeAt(0)) % 9973; return n % 2 ? bright ? .4 : .7 : bright ? .7 : 1.1; };
const ROAD_GREEN = '#14633d';
// Shop sign material: Kannada line above English, as on real Mangaluru shopfronts.
export function signMaterial({ en, kn = '', bg = '#fff', fg = '#111', accent = fg, w = 4, h = 1, glow = shine(bg, en, kn), font = '700 {}px "Nirmala UI", "Noto Sans Kannada", Arial, sans-serif' }) {
  const W = 512, H = Math.max(64, Math.round(512 * h / w));
  const map = canvasTexture(W, H, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
    const line = (text, y, max, color) => { let px = max; do { c.font = font.replace('{}', px); px -= 2; } while (c.measureText(text).width > W * .92 && px > 8); c.fillStyle = color; c.fillText(text, W / 2, y); };
    if (kn) { line(kn, H * .3, H * .38, accent); line(en, H * .72, H * .4, fg); } else line(en, H * .52, H * .6, fg);
  });
  return glowing(new THREE.MeshStandardMaterial({ map, roughness: .55 }), glow);
}
