// Draws the old Kalasha circle at Pumpwell: garden, golden pot, lamp mast, ring road and the old highway. Loaded only when somebody asks for it.
// Shapes and sizes from Mangalore OSS (pull request 164), read there from two old films and newspaper pictures. Imagined, because no picture shows it well enough: height of the ground, the plants one by one, the marks on the road.
import { THREE, rng, mergeGeometries, photo } from './core.mjs';
import { lazyPicture } from './fetch.mjs';
import { enrich } from './fx.mjs';
import { MID, GARDEN, RING, REACH, BRIDGE, POT, MAST, HERE, PATHS, at, away, place } from './kalasha-site.mjs';

const TAU = Math.PI * 2, mix = THREE.MathUtils.lerp, ss = THREE.MathUtils.smoothstep, files = new URL('./krr/', import.meta.url);
const cellNoise = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return mix(mix(cellNoise(i, j), cellNoise(i + 1, j), a), mix(cellNoise(i, j + 1), cellNoise(i + 1, j + 1), a), b); };
// How much higher than the land of today the remembered ground lies: the garden is filled up and rises to the Kalasha.
export const rise = (x, z) => away(x, z) < GARDEN ? .21 + .3 * (1 - ss(away(x, z), 3, 17)) : .05;
const polar = (a, r) => [MID[0] + Math.sin(a) * r, MID[1] - Math.cos(a) * r];
const ROADS = [[345.5, 11.8], [73, 9.5], [152.5, 11.8], [233, 6.5], [278, 9]].map(([d, w]) => [d * Math.PI / 180, w]), mouth = (w, r) => w + Math.max(0, 44.5 - r) ** 2 * .16; // the five roads from the middle: direction, and half the width where they leave the ring

// Collects shapes by material. A frame places what follows.
class Kit {
  constructor() { this.bins = {}; this.m = new THREE.Matrix4(); }
  frame(x = 0, y = 0, z = 0, yaw = 0) { this.m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z); return this; }
  add(mat, g, color) {
    const n = g.attributes.position.count; if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (color && !g.attributes.color) { const c = new THREE.Color(color), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    g.applyMatrix4(this.m); (this.bins[mat] ||= []).push(g);
  }
  box(mat, x, y, z, w, h, d, color) { this.add(mat, new THREE.BoxGeometry(w, h, d).translate(x + w / 2, y + h / 2, z + d / 2), color); }
  tube(mat, pts, r, color, seg = 6, r2 = r, steps = pts.length === 2 ? 1 : (pts.length - 1) * 4) {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new THREE.Vector3(...p))), steps, 1, seg, false), P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) { const q = r + (r2 - r) * Math.floor(i / (seg + 1)) / steps - 1; P.setXYZ(i, P.getX(i) + N.getX(i) * q, P.getY(i) + N.getY(i) * q, P.getZ(i) + N.getZ(i) * q); } this.add(mat, g, color);
  }
}

/* ---------- the Kalasha ---------- */
const SIDE = [[1, 1.44], [1.18, 1.46], [1.62, 1.72], [2.12, 2.2], [2.5, 2.8], [2.66, 3.25], [2.68, 3.62], [2.58, 4], [2.34, 4.32], [1.98, 4.66], [1.7, 4.96], [1.54, 5.28], [1.53, 5.5], [1.62, 5.72], [1.8, 5.88], [1.86, 5.94], [1.8, 5.99], [1.6, 5.98]]; // outline of the pot: metres from the axis, height
const radius = y => { let i = 1; while (i < SIDE.length - 4 && SIDE[i][1] < y) i++; const [a, b] = [SIDE[i - 1], SIDE[i]]; return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); }, skin = (a, y, out = 0) => { const r = radius(y) + out; return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r); };
function pot(k, rr) {
  const G = '#d8a94c', D = '#a97a26', V = list => list.map(p => new THREE.Vector2(...p));
  { // the body, a little darker where rain runs down
    const g = new THREE.LatheGeometry(new THREE.SplineCurve(V(SIDE)).getPoints(64), 96), P = g.attributes.position, c = new THREE.Color(G), a = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { const w = Math.round((Math.atan2(P.getX(i), P.getZ(i)) + Math.PI) / TAU * 96) % 96, y = P.getY(i), run = ss(noise(w * .55, y * .5) * .7 + noise(w * 1.9, y * 2.5) * .36, .56, .84), t = (.88 + .22 * noise(w * 2.3, y * 4)) * (1 - .34 * run); a[i * 3] = c.r * t; a[i * 3 + 1] = c.g * t; a[i * 3 + 2] = c.b * t * (1 - .2 * run); }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); k.add('gold', g);
  }
  const Y0 = 3.3, Y1 = 4.1; for (const y of [Y0 - .1, Y0 + .06, Y1 - .02, Y1 + .1]) k.add('gold', new THREE.TorusGeometry(radius(y) + .01, .024, 6, 64).rotateX(Math.PI / 2).translate(0, y, 0), D);
  for (const y of [Y0 - .02, Y1 + .04]) { const r = radius(y) + .03, n = Math.round(r * TAU / .13); for (let i = 0; i < n; i++) k.add('gold', new THREE.SphereGeometry(.045, 6, 5).translate(Math.sin(i / n * TAU) * r, y, Math.cos(i / n * TAU) * r), '#e2b452'); }
  for (let i = 0; i < 22; i++) { // scrolls that turn one way and then the other
    const a = i / 22 * TAU, way = i % 2 ? 1 : -1, L = []; for (let q = 0; q <= 26; q++) { const t = q / 26, w = t * 8.2, s = .27 * (1 - t * .82); L.push(skin(a + way * Math.cos(w) * s / 2.6, (Y0 + Y1) / 2 + .02 + Math.sin(w) * s * 1.05, .02)); }
    k.tube('gold', L, .034, D, 5, .02, 26); k.tube('gold', [skin(a + way * .1, Y0 + .1, .015), skin(a + .143 * way, (Y0 + Y1) / 2, .035), skin(a + way * .1, Y1 - .06, .015)], .024, D, 5);
  }
  for (let i = 0; i < 8; i++) { // mango leaves, folded along the middle, bent down at the tip
    const a = i / 8 * TAU + rr(-.06, .06), L = rr(1.75, 2), g = new THREE.PlaneGeometry(1, 1, 6, 12), P = g.attributes.position; for (let j = 0; j < P.count; j++) { const t = P.getY(j) + .5, x = P.getX(j) * 2, w = .46 * Math.sin(Math.PI * Math.min(1, t * .8 + .2)) ** .8; P.setXYZ(j, x * w, 6 + L * (.56 * t - .52 * t * t) + Math.abs(x) * w * .3, 1.35 + L * t); } g.rotateY(a); g.computeVertexNormals();
    const b = g.clone(), X = b.index.array; for (let q = 0; q < X.length; q += 3) [X[q], X[q + 1]] = [X[q + 1], X[q]]; b.computeVertexNormals(); k.add('paint', g, '#4c7a3a'); k.add('paint', b, '#3c5c34');
  }
  k.add('paint', new THREE.LatheGeometry(new THREE.SplineCurve(V([[1.56, 5.96], [1.52, 6.2], [1.36, 6.5], [1.06, 6.8], [.68, 7.08], [.4, 7.34], [.22, 7.6], [.1, 7.8], [.01, 7.9]])).getPoints(32), 48), '#b9644c'); // the coconut
  for (let i = 0; i < 3; i++) { const g = new THREE.BoxGeometry(1, 1, 1, 1, 8, 1), P = g.attributes.position; for (let j = 0; j < P.count; j++) { const t = P.getY(j) + .5, y = -.5 + t * 3.3, up = Math.max(0, y - 1.42), r = y < 1.42 ? 1.22 + (1.42 - y) * .72 : Math.max(1.22 + up * .62, radius(Math.max(1.5, y)) - .04); P.setXYZ(j, P.getX(j) * .72, y, r + (P.getZ(j) + .5) * (y < 1.42 ? .52 : .5 - up * .22)); } g.rotateY(i / 3 * TAU); g.computeVertexNormals(); k.add('conc', g, '#e9e7e0'); } // three bent legs
}

// land(x, z): height of the visible ground of today. leaf(kind): picture of a leaf card. Works in steps, so that the game goes on meanwhile; gives { root, dispose }.
export async function build({ land, leaf, pause }) {
  const random = rng(20120901), rr = (a, b) => a + random() * (b - a), pick = l => l[Math.floor(random() * l.length)], k = new Kit(), high = (x, z) => land(x, z) + rise(x, z);
  const shade = (hex, by, f) => { const c = new THREE.Color(hex); return (x, z) => c.clone().multiplyScalar(1 - by / 2 + by * noise(x * f, z * f)); }, flat = hex => { const c = new THREE.Color(hex); return () => c; };
  // A sheet of ground in rows of points. tone gives its colour, size how many metres its picture covers.
  function sheet(mat, rows, tone, lift, size) {
    const pos = [], uv = [], col = [], id = [], w = rows[0].length; for (const R of rows) for (const [x, z] of R) { pos.push(x, high(x, z) + lift, z); uv.push((x - MID[0]) / size, (z - MID[1]) / size); const c = tone(x, z); col.push(c.r, c.g, c.b); }
    for (let j = 1; j < rows.length; j++) for (let i = 1; i < w; i++) { const a = (j - 1) * w + i - 1, b = a + 1, d = a + w, f = d + 1; id.push(a, b, f, a, f, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(id); g.computeVertexNormals();
    if (g.attributes.normal.getY(w + 1) < 0) { for (let q = 0; q < id.length; q += 3) [id[q], id[q + 1]] = [id[q + 1], id[q]]; g.setIndex(id); g.computeVertexNormals(); } k.add(mat, g);
  }
  const TAR = shade('#c9bfb0', .3, .13), EARTH = shade('#a58e74', .32, .3), LAWN = (() => { const green = new THREE.Color('#75834a'), dry = new THREE.Color('#8a7150'); return (x, z) => green.clone().lerp(dry, ss(noise(x * .23, z * .23) * .65 + noise(x * .9, z * .9) * .35, .46, .66)).multiplyScalar(.85 + .3 * noise(x * 1.7, z * 1.7)); })();
  const ring = (rows, n = 180) => rows.map(r => Array.from({ length: n + 1 }, (_, i) => polar(i / n * TAU, typeof r === 'number' ? r : r(i % n)))), rim = i => RING - 1.2 + 2.2 * noise(Math.cos(i / 180 * TAU) * 5 + 9, Math.sin(i / 180 * TAU) * 5 + 9);

  // The ring road, the mouths of the five roads and the earth between them.
  sheet('soil', ring([GARDEN + 11, 36.5, 38, 39.5, 41, 42.5, REACH + .3]), EARTH, -.01, 4); sheet('tar', ring([GARDEN - .4, 25, 27, 29, 31, 33, 35, 37, rim]), TAR, .02, 4.3);
  for (const [a, w] of ROADS) { const u = [Math.sin(a), -Math.cos(a)], rows = []; for (let r = 35; r < REACH + 2.6; r += .9) rows.push(Array.from({ length: 17 }, (_, i) => (i / 8 - 1) * mouth(w, r)).map(q => [MID[0] + u[0] * r - u[1] * q, MID[1] + u[1] * r + u[0] * q])); sheet('tar', rows, TAR, .045, 4.3); }
  await pause();
  // NH 66 north and south of the circle, where the ramps stand today: earth on both sides, in the north a low divider.
  for (const [a, b] of [[BRIDGE.from - 6, HERE - 38], [HERE + 38, BRIDGE.to + 6]]) {
    const n = Math.round((b - a) / 2.5), s = Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); sheet('soil', s.filter(v => Math.abs(v - HERE) > 40.4).map(v => [-15.2, -13, -11, -9, -7, -4, 0, 4, 7, 9, 11, 13, 15.2].map(r => place(v, r))), EARTH, .005, 4);
    sheet('tar', s.map(v => [-1, -.75, -.5, -.25, 0, .25, .5, .75, 1].map(q => place(v, q * (7.4 + .7 * noise(v * .13, q * 3 + 5))))), TAR, .065, 4.3);
    if (a < HERE) for (let v = b - 14; v > a + 4; v -= 2) { const [x, z] = place(v), [x1, z1] = place(v + 1); k.frame(x, land(x, z), z, Math.atan2(z - z1, x1 - x)); k.box('conc', -.98, -.1, -.22, 1.96, .42, .44, pick(['#b9b4a6', '#a8a396', '#c4bfb0'])); }
    else for (let v = a + 3; v < b - 4; v += 9) { k.frame(); sheet('paint', [v, v + 1.5, v + 3].map(q => [place(q, -.06), place(q, .06)]), flat('#c9c6ba'), .075, 1); } k.frame();
    await pause();
  }

  // The garden: lawn, edge of round-backed blocks in yellow and black with a thin rail, three paths.
  sheet('verge', ring([.02, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, GARDEN], 120), LAWN, 0, 4);
  { const n = 122, R = GARDEN + .05, shape = new THREE.Shape([[-.34, -.1], [-.33, .28], [-.2, .47], [0, .53], [.18, .47], [.28, .3], [.28, -.1]].map(p => new THREE.Vector2(...p))), w = R * TAU / n - .03; for (let i = 0; i < n; i++) { const a = i / n * TAU, [x, z] = polar(a, R); k.frame(x, land(x, z), z, Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI); k.add('conc', new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2), i % 2 ? pick(['#3a3935', '#45433d', '#33322f']) : pick(['#d9ab3c', '#cfa03a', '#c79c45'])); }
    k.frame(); const P = Array.from({ length: 33 }, (_, i) => { const [x, z] = polar(i / 32 * TAU, GARDEN - .42); return [x, land(x, z), z]; }); for (let i = 0; i < 32; i++) { const [x, y, z] = P[i], q = P[i + 1]; k.tube('metal', [[x, y, z], [x, y + .98, z]], .045, '#c9a23e', 6); for (const h of [.66, .92]) k.tube('metal', [[x, y + h, z], [q[0], q[1] + h, q[2]]], .018, '#3b3a37', 4); } }
  const way = ([u, v], off, a = 5, b = 21.6) => Array.from({ length: 12 }, (_, i) => { const t = mix(a, b, i / 11); return at(u * t - v * off, v * t + u * off); });
  for (const A of PATHS) { const R = [-.9, 0, .9].map(o => way(A, o, 4.6)); sheet('flag', R[0].map((_, i) => R.map(L => L[i])), flat('#c9bfae'), .03, 1.2); }
  sheet('flag', [2.9, 3.7, 4.5, 5.3].map(r => Array.from({ length: 49 }, (_, i) => at(Math.sin(i / 48 * TAU) * r, Math.cos(i / 48 * TAU) * r))), flat('#c9bfae'), .035, 1.2);
  // Boards on the lawns. What is written on them cannot be read in the films, so they stay empty.
  for (const [x, y, w, top, c] of [[-16.6, -6.2, 1.7, 2.9, '#2c5a44'], [-18.4, -5.2, .9, 1.5, '#2f3330'], [-17.6, -7.6, .8, 1.4, '#2f3330'], [17, -5.4, 1.5, 2.1, '#2f3330'], [15.4, -6.6, 1, 1.5, '#2f3330'], [4.4, 15.4, 1.5, 1.8, '#2f3330'], [.8, 17.2, 1.6, 1.8, '#2f3330']]) { const [X, Z] = at(x, y); k.frame(X, high(X, Z), Z, .49 + rr(-.12, .12)); for (const q of [-w / 2 + .08, w / 2 - .08]) k.tube('metal', [[q, -.2, 0], [q, top, 0]], .035, '#3d3b38', 6); k.box('paint', -w / 2, top - .85, -.03, w, .85, .06, c); }
  await pause();
  // The mast with its crown of lamps, and small kerbed islands between the two directions at the mouths of the roads.
  { const [x, z] = MAST; k.frame(x, high(x, z), z); k.tube('metal', [[0, -.3, 0], [0, 25.6, 0]], .24, '#a7abab', 12, .1); k.box('conc', -.6, -.2, -.6, 1.2, .55, 1.2, '#b0aca2'); k.add('metal', new THREE.TorusGeometry(.95, .05, 6, 24).rotateX(Math.PI / 2).translate(0, 25.3, 0), '#8f9494'); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, s = Math.sin(a), c = Math.cos(a); k.tube('metal', [[s * .1, 25.5, c * .1], [s * .95, 25.3, c * .95]], .03, '#8f9494', 5); k.add('paint', new THREE.BoxGeometry(.5, .42, .24).rotateX(-.5).translate(0, 25.15, 1.15).rotateY(a), '#4b4f50'); } }
  for (const [d, r, l, w] of [[344, 41.5, 6, 4.4], [278, 41.5, 5.6, 4], [73, 41.8, 5, 3.6]]) { const a = d * Math.PI / 180, [x, z] = polar(a, r), u = [Math.sin(a), -Math.cos(a)], P = [[-l / 2, -w / 2], [-l / 2, w / 2], [l / 2, 0]].map(([p, q]) => [x + u[0] * p - u[1] * q, z + u[1] * p + u[0] * q]); for (let i = 0; i < 3; i++) { const p = P[i], q = P[(i + 1) % 3], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / .95)); for (let j = 0; j < n; j++) { const t = (j + .5) / n, X = mix(p[0], q[0], t), Z = mix(p[1], q[1], t); k.frame(X, land(X, Z) + .17, Z, Math.atan2(p[1] - q[1], q[0] - p[0])); k.add('conc', new THREE.CapsuleGeometry(.16, L / n - .26, 3, 9).rotateZ(Math.PI / 2), pick(['#a89a80', '#9c8e76', '#b5a78c', '#8f836d'])); } } }
  k.frame(POT[0], high(...POT), POT[1], -2.653); pot(k, rr); k.frame(); await pause(); // one leg points away from the near path

  const plaster = (o = {}) => ({ map: lazyPicture(new URL('plaster-c.webp', files), { repeat: true, plain: 'stone', ...o }), normalMap: lazyPicture(new URL('plaster-n.webp', files), { repeat: true, srgb: false, plain: 'relief' }) }), surface = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93, ...o });
  const MATS = { soil: () => surface(plaster()), verge: () => surface(plaster()), tar: () => surface({ map: photo('asphalt_02_color.jpg'), normalMap: photo('asphalt_02_normal.jpg') }), flag: () => surface({ map: lazyPicture(new URL('flag-c.webp', files), { repeat: true, plain: 'stone' }), normalMap: lazyPicture(new URL('flag-n.webp', files), { repeat: true, srgb: false, plain: 'relief' }) }), conc: () => surface({ roughness: .85 }), paint: () => surface({ roughness: .68 }), metal: () => surface({ roughness: .55, metalness: .4 }), gold: () => surface({ roughness: .4, metalness: .62, envMapIntensity: 1.25 }) };
  const root = new THREE.Group(), used = new Set(), things = []; root.name = 'kalasha'; root.visible = false;
  for (const name in k.bins) { const m = new THREE.Mesh(mergeGeometries(k.bins[name]), MATS[name]()); m.receiveShadow = true; m.castShadow = !/soil|tar|verge|flag/.test(name); m.name = 'kalasha ' + name; for (const t of [m.material.map, m.material.normalMap]) if (t?.userData.lazy) used.add(t); root.add(m); things.push(m); await pause(); }

  // Hedges, clipped low, with flowers here and there; flower beds under the pot; tufts of grass on the lawn. All are leaf cards.
  const cards = {}, dir = new THREE.Vector3(), put = (kind, x, y, z, n, wide, tall, tone, spin) => (cards[kind] ||= []).push({ x, y, z, n, wide, tall, tone, spin });
  const shrub = (x, z, r, kind, N, tone) => { const h = high(x, z); for (let i = 0; i < N; i++) { do dir.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)); while (dir.lengthSq() > 1 || dir.lengthSq() < .01); dir.normalize(); const q = rr(.5, 1), s = rr(.45, .9) * Math.min(1.5, r + .3); put(kind, x + dir.x * r * q, Math.max(h + .15, h + r * .55 + dir.y * r * .8 * q), z + dir.z * r * q, [dir.x, dir.y + .5, dir.z], s, s, rr(.75, 1.15) * tone, rr(0, TAU)); } };
  const hedge = (L, w) => { for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .4)); for (let j = 0; j < m; j++) { const t = (j + .5) / m; shrub(mix(a[0], b[0], t) + rr(-.06, .06), mix(a[1], b[1], t) + rr(-.06, .06), w * rr(.9, 1.1), random() < .05 ? 'flower' : 'fine', 13, rr(1.15, 1.4)); } } };
  const round = (r, n, gap) => { const L = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, x = Math.sin(a), y = Math.cos(a); if (!gap || !PATHS.some(([u, v]) => x * u + y * v > gap)) L.push(at(x * r, y * r)); } return L; };
  for (const A of PATHS) for (const o of [-1.35, 1.35]) hedge(way(A, o, 5.8), .36); hedge(Array.from({ length: 61 }, (_, i) => polar(i / 60 * TAU, GARDEN - 1.15)), .4); await pause();
  for (const q of round(5.75, 60, .968)) shrub(...q, rr(.4, .5), 'fine', 16, rr(1.3, 1.6)); for (const q of round(2.95, 34)) shrub(...q, rr(.36, .46), 'fine', 16, rr(1.3, 1.6)); for (const q of round(1.5, 9)) shrub(...q, rr(.45, .7), pick(['broad', 'flower']), 20, rr(.8, 1));
  for (let i = 0; i < 2600; i++) { const r = Math.sqrt(random()) * (GARDEN - 1.8), a = random() * TAU, x = Math.sin(a) * r, y = Math.cos(a) * r; if (r < 6.4 || PATHS.some(([u, v]) => x * u + y * v > 0 && Math.abs(x * v - y * u) < 1.7)) continue; const [X, Z] = at(x, y), s = rr(.09, .2), t = rr(0, TAU); put('grass', X, high(X, Z) + s * .4, Z, [Math.sin(t), .5, Math.cos(t)], s * 1.5, s, rr(1.3, 1.9), 0); }
  const o = new THREE.Object3D(), from = new THREE.Vector3(0, 0, 1), turn = new THREE.Quaternion(), c = new THREE.Color();
  for (const kind in cards) {
    const map = leaf(kind); if (!map) continue; used.add(map); const list = cards[kind], m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map, alphaTest: .42, side: THREE.DoubleSide }), list.length);
    list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.quaternion.setFromUnitVectors(from, dir.set(...q.n).normalize()).multiply(turn.setFromAxisAngle(from, q.spin)); o.scale.set(q.wide, q.tall, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, kind === 'fine' ? c.setRGB(q.tone * 1.5, q.tone * 1.3, q.tone * .75) /* yellow-green, as the films show them */ : c.setScalar(q.tone)); });
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .42, side: THREE.DoubleSide }); m.castShadow = kind !== 'grass'; m.receiveShadow = true; m.computeBoundingSphere(); m.name = 'kalasha ' + kind; root.add(m); things.push(m); await pause();
  }
  for (const m of things) { enrich(m.material); m.matrixAutoUpdate = false; } for (const t of used) t.userData.use?.();
  return { root, things, dispose() { root.removeFromParent(); for (const m of things) { m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial?.dispose(); if (m.isInstancedMesh) m.dispose(); } for (const t of used) t.userData.free?.(); } };
}
