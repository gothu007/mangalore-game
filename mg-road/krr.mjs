// KRR Road from Bunts Hostel circle to PVS Circle. Streets and buildings come from Mangalore-OSS mangaluru-3d, baked by tools/bake-krr.
// Along this road s is negative: s = -START at PVS Circle, falling to -START - length at Bunts Hostel. u is metres to the right when driving to PVS Circle,
// so on both roads u < 0 is the left lane for the trip from Bunts Hostel to Ladyhill, and s always grows on the way to Ladyhill.
import { THREE } from './core.mjs';
import { enrich, glowing } from './fx.mjs';
import { bigFile, buffer, json, net, picture as photograph, swaps } from './fetch.mjs';

const START = 30, SEAM_X = 229.5, REACH = 13.5, SIDE_REACH = 45;
const files = new URL('./krr/', import.meta.url), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function nearest(pts, cum, x, z) {
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) best = { d, x: px, z: pz, k: cum[i - 1] + (cum[i] - cum[i - 1]) * t, u: (z - pz) * dx - (x - px) * dz >= 0 ? d : -d };
  }
  return best;
}
const lengths = pts => pts.reduce((c, p, i) => { c.push(i ? c[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0); return c; }, []);

// Land and walls of one baked set. inside(x, z) limits it to the ground that belongs to it.
export function bakedLand(info, inside) {
  const B = info.bounds, tiles = new Set([...info.tiles, ...(info.aloft || [])].map(t => t.e / B.tile + ',' + t.n / B.tile)), tileOf = (x, z) => Math.floor((x - B.x0) / B.tile) + ',' + Math.floor((B.z1 - z) / B.tile);
  let felt = null, blocked = null;
  const set = {
    info,
    // True where this map's own land replaces the MG Road level's land.
    covered(x, z) { return inside(x, z) && tiles.has(tileOf(x, z)); },
    // Height of the ground. 0 on the MG Road side of the seam.
    ground(x, z) {
      if (!felt || !set.covered(x, z)) return 0; const a = clamp(x - B.x0, 0, B.w - 1.001), b = clamp(B.z1 - z, 0, B.h - 1.001), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, h = (p, q) => felt[q * B.w + p];
      return ((h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v) / 200;
    },
    // The deepest overlap of a circle with walls, posts and buildings, from a map of half-metre squares.
    solid(x, z, r, hit) {
      if (!blocked || x < B.x0 - 1 || x > B.x0 + B.w || z > B.z1 + 1 || z < B.z1 - B.h) return; const W = (B.w - 1) * 2, H = (B.h - 1) * 2, a = (x - B.x0) * 2, b = (B.z1 - z) * 2, k = r * 2; let deep = 0, nx = 0, nz = 0;
      for (let j = Math.max(0, Math.floor(b - k)); j <= Math.min(H - 1, Math.floor(b + k)); j++) for (let i = Math.max(0, Math.floor(a - k)); i <= Math.min(W - 1, Math.floor(a + k)); i++) {
        if (!blocked[j * W + i]) continue; const px = clamp(a, i, i + 1), pz = clamp(b, j, j + 1); let dx = a - px, dz = b - pz, d = Math.hypot(dx, dz); if (d >= k) continue;
        if (d < 1e-4) { dx = a - i - .5; dz = b - j - .5; d = Math.hypot(dx, dz) || 1; if (k > deep) { deep = k; nx = dx / d; nz = -dz / d; } } else if (k - d > deep) { deep = k - d; nx = dx / d; nz = -dz / d; }
      }
      if (deep) hit(nx, nz, deep / 2);
    },
    setGrids(f, b) { felt = f; blocked = b; },
  };
  return set;
}

// Everything the other modules ask about this road. The heavy files are read later, by build().
export async function loadRoute(ctx) {
  const info = await json(new URL('index.json', files)), B = info.bounds;
  // One line from Bunts Hostel to the mouth of PVS Circle, smoothed where two pieces meet.
  let line = []; for (const r of info.roads.filter(r => r.main >= 0).sort((a, b) => a.main - b.main)) for (const p of [...r.pts].reverse()) if (!line.length || Math.hypot(p[0] - line.at(-1)[0], p[1] - line.at(-1)[1]) > .4) line.push(p);
  line = line.filter(p => p[0] > 222); line.push([212, 565.2]);
  for (let k = 0; k < 12; k++) line = line.map((p, i) => i && i < line.length - 1 ? [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4] : p);
  const cum = lengths(line), length = cum.at(-1), first = -START - length;
  const sides = info.roads.filter(r => r.main < 0 && r.id !== 'pvs-mg').map(r => ({ ...r, cum: lengths(r.pts), half: Math.max(r.left, r.right) + 3 }));
  let rooms = null;
  const krr = {
    ...bakedLand(info, (x, z) => x > SEAM_X && (z > 535 || x > 300) && !(x < 245 && z > 574)), line, length, start: -START, end: first, sides,
    // Is a point on or beside this road rather than on MG Road?
    owns(x, z) { return x > 214 && z > 548 || x > 300; },
    frame(s) {
      const k = clamp(s - first, 0, length); let i = 1; while (i < cum.length - 1 && cum[i] < k) i++;
      const a = line[i - 1], b = line[i], t = (k - cum[i - 1]) / (cum[i] - cum[i - 1]), dir = j => { const p = line[Math.max(0, j - 1)], q = line[Math.min(line.length - 1, j + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
      const p = dir(i - 1), q = dir(i), l = Math.hypot(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t), tx = (p[0] + (q[0] - p[0]) * t) / l, tz = (p[1] + (q[1] - p[1]) * t) / l, over = s - first < 0 ? s - first : s > -START ? s + START : 0;
      return { x: a[0] + (b[0] - a[0]) * t + tx * over, z: a[1] + (b[1] - a[1]) * t + tz * over, tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
    },
    locate(x, z) { const q = nearest(line, cum, x, z); return { s: first + q.k, u: q.u, d: q.d, x, z, krr: true }; },
    // Null inside the drivable area, else how far outside and the way back.
    outside(x, z) {
      const near = [[nearest(line, cum, x, z), REACH]]; for (const r of sides) { const q = nearest(r.pts, r.cum, x, z); if (nearest(line, cum, q.x, q.z).d < SIDE_REACH) near.push([q, r.half]); }
      let best = null; for (const [q, half] of near) { const over = q.d - half; if (over <= 0) return null; if (!best || over < best.d) best = { d: over, nx: (q.x - x) / q.d, nz: (q.z - z) / q.d }; }
      return best;
    },
    // How far from the middle of the road vehicles can use at s before something solid: side -1 is left, 1 is right.
    room(s, side) {
      if (!rooms) { const raw = { '-1': [], 1: [] }; for (const k of [-1, 1]) for (let i = 0; i <= length; i++) { const f = krr.frame(first + i); let u = 1.6, stop = false; while (u < 7 && !stop) { u += .25; krr.solid(f.x + f.nx * u * k, f.z + f.nz * u * k, .15, () => { stop = true; }); } raw[k].push(stop ? u - .3 : 6.6); }
        rooms = {}; for (const k of [-1, 1]) rooms[k] = raw[k].map((_, i) => Math.min(...raw[k].slice(Math.max(0, i - 6), i + 7))); } // even out, so a line of stalls is one narrow place
      const at = Math.round(s - first); return rooms[side][at] ?? 6.6;
    },
  };
  return krr;
}

// One road from Bunts Hostel to Ladyhill: KRR Road, a curve through PVS Circle, then MG Road. s grows all the way and u < 0 is the left side.
export function joinRoads(spine, krr) {
  if (!krr) return { start: 0, end: spine.length, frame: s => spine.frame(s), locate: (x, z) => spine.locate(x, z) };
  const A = -START, B = 10, a = krr.frame(A), b = spine.frame(B), k = B - A, pts = [], cum = [], N = 40;
  const turn = t => { const q = t * t, c = q * t, h = [2 * c - 3 * q + 1, c - 2 * q + t, 3 * q - 2 * c, c - q]; return [h[0] * a.x + h[1] * k * a.tx + h[2] * b.x + h[3] * k * b.tx, h[0] * a.z + h[1] * k * a.tz + h[2] * b.z + h[3] * k * b.tz]; };
  for (let i = 0; i <= N; i++) { pts.push(turn(i / N)); cum.push(A + k * i / N); }
  return {
    start: krr.end, end: spine.length,
    frame(s) {
      if (s <= A) return krr.frame(s); if (s >= B) return spine.frame(s);
      const t = (s - A) / k, [x, z] = turn(t), p = turn(Math.max(0, t - .01)), q = turn(Math.min(1, t + .01)), l = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
      return { x, z, tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
    },
    locate(x, z) {
      if (krr.owns(x, z)) return krr.locate(x, z); const m = spine.locate(x, z); if (m.s >= B) return m;
      const q = nearest(pts, cum, x, z); return { s: q.k, u: q.u, d: q.d, x, z };
    },
  };
}

// The baked sets in the order in which they are asked: { land, files, name, later }. later: true for a set far from the start that touches no town street.
export const bakedSets = ctx => [[ctx.krr, files, 'krr'], [ctx.ksr?.land, ctx.ksr?.files, 'ksr'], ...(ctx.oss || []).map(q => [q.land, q.files, q.name, !!q.later])].filter(q => q[0]).map(([land, from, name, later]) => ({ land, files: from, name, later }));

const NEAR = 110, FINE_REACH = 62; // metres round the start whose shapes must stand before the game begins
// Opens every set: which pieces there are and which bytes and pictures each one needs. The bytes come nearest first, and so are the pieces built. main.mjs calls it once the heights are read.
export function openSets(ctx) {
  const sets = bakedSets(ctx).map(q => openSet(ctx, q)), pieces = sets.flatMap(s => s.pieces), far = (p, at = net.focus) => Math.hypot(p.x - at.x, p.z - at.z), out = p => far(p) - p.reach;
  const has = p => p.b ? p.set.file.has(p.a, p.b) : !!p.set.land.heights;
  let todo = [], sorted = -1e9, streaming = false, target = null, looked = 0, built = 0; const rests = new Map();
  // Asks for the bytes of all pieces that pick(p) names.
  const fetchPieces = (pick, rank) => Promise.all(sets.map(s => { const runs = s.pieces.filter(p => !p.done && p.b && pick(p) && !s.file.has(p.a, p.b)).map(p => [p.a, p.b]); return runs.length ? s.file.want(runs, () => rank) : null; }));
  const within = (at, r) => p => far(p, at) < Math.min(r, p.reach + 40), left = (at, r) => pieces.filter(p => !p.done && within(at, r)(p));
  // The rest of the sets, one file at a time. A file that stops is asked again after a pause.
  async function rest() {
    if (streaming) return; const now = performance.now(), next = sets.filter(s => s.file.missing && (rests.get(s) || 0) < now).sort((a, b) => Math.min(...a.pieces.map(p => far(p))) - Math.min(...b.pieces.map(p => far(p))))[0]; if (!next) return;
    streaming = true; try { await (next.file.missing < .2 ? next.file.want([[0, next.file.size]], () => -500) : next.file.stream(() => -500)); } finally { streaming = false; if (next.file.missing) rests.set(next, performance.now() + 20000); }
  }
  const baked = {
    sets, pieces, get left() { return pieces.length - built; },
    // Builds waiting pieces for so many milliseconds, those in view first and land before all else.
    work(ms) {
      const end = performance.now() + ms; swaps.run(ms > 50 ? Infinity : 2);
      if (end - sorted > 500) { sorted = end; todo = pieces.filter(p => !p.done); for (const p of todo) p.rank = out(p) - (p.b ? 0 : 200); todo.sort((a, b) => a.rank - b.rank); }
      for (const p of todo) { if (performance.now() >= end) return; if (!p.done && has(p)) add(p); }
    },
    // Called in every frame of the game: moves the centre along and keeps the downloads going.
    update() {
      const c = ctx.camera.position; if (!target) { net.focus.x = c.x; net.focus.z = c.z; } baked.work(target ? 12 : 5);
      const now = performance.now(); if (now - looked < 1000) return; looked = now; rest(); fetchPieces(p => out(p) < 120, -1000);
    },
    // The start: asks for what stands near this place, then builds what has come. open(at) tells what is still missing there.
    start: at => { Object.assign(net.focus, at); return fetchPieces(within(at, NEAR), -1000); }, open: at => pieces.filter(p => !p.done && (p.b ? within(at, NEAR)(p) : far(p, at) < p.reach)),
    first(at) { swaps.run(); for (const p of baked.open(at)) if (has(p)) add(p); },
    ready: (x, z) => !left({ x, z }, 200).length && !sets.some(s => !s.land.heights && s.land.covered(x, z)),
    // Settles when the shapes round this place stand and its pictures have come or have been given up. Never waits longer than half a minute without any byte coming in, or 90 seconds in all.
    async ensure(x, z) {
      const at = { x, z }, began = performance.now(), mine = target = at; Object.assign(net.focus, at); sorted = -1e9;
      const quiet = () => performance.now() - Math.max(began, net.moved) > 30000 || performance.now() - began > 90000; let asked = null, shapes = 0;
      try { for (;;) {
        const now = performance.now(), open = left(at, 200).length; if (open && (!asked || asked.over)) { const a = asked = { over: false }; fetchPieces(within(at, 200), -2000).then(() => setTimeout(() => { a.over = true; }, 1000)); }
        if (!open) { shapes ||= now; if (now - shapes > 5000 || pieces.every(p => far(p, at) > 200 || p.art.every(t => t.userData.settled))) break; } if (quiet() || target !== mine) break;
        if (document.hidden) baked.work(40); await new Promise(done => setTimeout(done, 40));
      } } finally { if (target === mine) target = null; }
      return baked.ready(x, z);
    },
  };
  function add(p) {
    p.done = true; built++; let mesh; try { mesh = p.make(); } catch (e) { console.error('a piece of the city could not be built', p.set.name, e); return; }
    enrich(mesh.material); mesh.receiveShadow = true; p.set.root.add(mesh); const entry = [mesh, p.x, p.z, p.reach]; ctx.krrMeshes.push(entry); ctx.stream?.add(...entry); // stream.mjs shows it within its distance
  }
  // A picture is as urgent as the nearest piece that shows it.
  const users = new Map(); for (const p of pieces) for (const t of p.art) { if (!users.has(t)) users.set(t, []); users.get(t).push(p); }
  for (const [t, list] of users) { let at = -1e9, value = 0; t.userData.rank = () => { const now = performance.now(); if (now - at > 400) { at = now; value = Infinity; for (const p of list) value = Math.min(value, out(p)); } return value; }; }
  ctx.krrMeshes = []; return ctx.baked = baked;
}

// Puts the land under everything and builds what is near. The rest follows during the game.
export async function build(ctx) {
  const { baked } = ctx; if (!baked) { ctx.krrMeshes = []; return; } let slow; await Promise.race([Promise.all(ctx.farLand || []), new Promise(done => { slow = setTimeout(done, 20000); })]); clearTimeout(slow); // land that is still on its way is put in when it comes
  baked.standing = true; for (const s of baked.sets) {
    const { land } = s, { info } = land; if (land.heights) land.setGrids(land.heights.felt, land.heights.blocked); s.root.name = s.name; ctx.scene.add(s.root);
    ctx.colliders = ctx.colliders.filter(c => { const p = c.pts ? c.pts.reduce((a, q) => [a[0] + q[0] / c.pts.length, a[1] + q[1] / c.pts.length], [0, 0]) : [c.x, c.z]; return !land.covered(...p); });
    for (const b of info.buildings) ctx.colliders.push({ pts: b.pts, viewOnly: true }); // keep the chase camera out of buildings; the car is stopped by the finer map
  }
}
// The heights and walls of the sets. Those of far sets come while the street is built, and are asked again for as long as it takes.
export function readLand(ctx) {
  const read = async ({ land, files: from }, rank) => { const b = await buffer(new URL('ground.bin', from), { rank: () => rank }), { w, h } = land.info.bounds, n = w * h; land.heights = { drawn: new Int16Array(b, 0, n), felt: new Int16Array(b, n * 2, n), blocked: new Uint8Array(b, n * 4) }; if (ctx.baked?.standing) land.setGrids(land.heights.felt, land.heights.blocked); };
  const keep = q => read(q, -900).catch(() => new Promise(done => setTimeout(done, 5000)).then(() => keep(q))), sets = bakedSets(ctx); ctx.farLand = sets.filter(q => q.later).map(keep); return Promise.all(sets.filter(q => !q.later).map(q => read(q, -3000)));
}

// One baked set as a list of pieces, each with the bytes it needs (a to b) and a function that builds it. land.edge is a shader condition for land that belongs to a neighbour.
function openSet(ctx, { land, files: from, name }) {
  const { info, edge } = land, B = info.bounds, sharp = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()), wide = c => c.n > 65535 ? 4 : 2;
  const size = Math.max(0, ...info.meshes.map(c => c.ix + c.i * wide(c)), ...info.leaves.map(L => L.s + L.n * 8)), file = bigFile(new URL(name + '.bin', from), size), bin = file.data.buffer, root = new THREE.Group(), pieces = [], set = { name, land, file, root, pieces };
  const picture = (file, { at = from, ...o } = {}) => { let t; return t = photograph(new URL(file, at), { sharp, rank: () => t?.userData.rank?.() ?? 0, ...o }); };
  // Colours are stored as square roots; large faces get the uneven tone that weather leaves.
  const patch = (m, extra = '') => { m.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vKrr;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_COLOR\n vColor.rgb*=vColor.rgb;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\n vKrr=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = `varying vec3 vKrr; float kh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float kn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(kh(i),kh(i+vec2(1,0)),f.x),mix(kh(i+vec2(0,1)),kh(i+vec2(1,1)),f.x),f.y);}\n` + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + (extra || 'diffuseColor.rgb*=.8+.34*kn(vec2(vKrr.x+vKrr.z,vKrr.y*.8)*.55);'));
  }; m.customProgramCacheKey = () => 'krr' + extra; return m; };
  // Night light of the baked pictures: shop signs and shelves shine, stains and moss (0) do not, road signs return a little.
  const STAINS = name === 'krr' ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 17, 19], shine = pic => { const n = +pic.match(/^sign(\d+)/)?.[1]; return pic.startsWith('boards1') ? .08 : pic.startsWith('boards0') ? .7 : STAINS.includes(n) ? 0 : n === 28 ? 1.1 : name === 'krr' && (n === 9 || n === 18) ? .4 : .7; };
  const materials = new Map();
  const material = name => {
    if (materials.has(name)) return materials.get(name); let m;
    if (name.startsWith('pic-')) { const cut = name.endsWith('-cut'), map = picture(name.slice(4).replace(/-cut$/, '') + '.webp', { repeat: true, plain: cut ? 'clear' : 'stone' }); m = patch(new THREE.MeshStandardMaterial({ map, roughness: .6, color: '#d4d4d4', vertexColors: true, ...(cut ? { alphaTest: .5, side: THREE.DoubleSide } : {}) }), ' '); const k = shine(name.slice(4)); if (k) glowing(m, k); }
    else if (info.metres[name]) { const k = 1 / info.metres[name], scale = [k, name === 'laterite' ? .5 : k], map = picture(name + '-c.webp', { repeat: true, at: files, scale }), normalMap = picture(name + '-n.webp', { srgb: false, repeat: true, at: files, scale, plain: 'relief' }); m = patch(new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: .92 })); }
    else m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, ...(name === 'glass' ? { roughness: .12, metalness: .2, envMapIntensity: 1.2 } : name === 'metal' ? { roughness: .55, metalness: .4 } : name === 'net' ? { roughness: .9, transparent: true, opacity: .8, side: THREE.DoubleSide } : { roughness: .68, side: name === 'paint2' ? THREE.DoubleSide : THREE.FrontSide }) }));
    materials.set(name, m); return m;
  };
  const art = m => [m.map, m.normalMap].filter(Boolean), piece = p => pieces.push({ set, done: false, art: [], ...p });

  const slice = (Type, at, n) => new Type(bin, at, n), attribute = (a, size, normal) => new THREE.BufferAttribute(a, size, normal);
  for (const c of info.meshes) piece({ x: c.x, z: c.z, reach: c.fine ? FINE_REACH : 330, a: c.p, b: c.ix + c.i * wide(c), art: art(material(c.mat)), make() {
    const g = new THREE.BufferGeometry(); // four values each, as the graphics card reads whole words
    g.setAttribute('position', attribute(slice(Int16Array, c.p, c.n * 4), 4)); g.setAttribute('normal', attribute(slice(Int8Array, c.no, c.n * 4), 4, true)); g.setAttribute('color', attribute(slice(Uint8Array, c.c, c.n * 4), 4, true));
    const pic = c.mat.startsWith('pic-'); if (c.uv !== undefined) { if (pic) g.setAttribute('uv', attribute(slice(Uint16Array, c.uv, c.n * 2), 2, true)); else { const src = slice(Int16Array, c.uv, c.n * 2), uv = new Float32Array(src.length); for (let i = 0; i < uv.length; i++) uv[i] = src[i] / 512; g.setAttribute('uv', attribute(uv, 2)); } }
    g.setIndex(attribute(slice(c.n > 65535 ? Uint32Array : Uint16Array, c.ix, c.i), 1));
    const m = new THREE.Mesh(g, material(c.mat)); m.position.set(c.x, c.y, c.z); m.scale.setScalar(1 / 256); m.castShadow = !c.fine && c.mat !== 'net'; m.matrixAutoUpdate = false; m.updateMatrix(); g.computeBoundingSphere(); return m;
  } });

  // Leaves: flat cards, each with its own place, turn, size and shade.
  const card = new THREE.PlaneGeometry(1, 1), frond = (() => { const g = new THREE.PlaneGeometry(1.9, 4.2, 2, 6); g.translate(0, 2.1, 0); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), t = y / 4.2; P.setXYZ(i, P.getX(i) * (t < .12 ? .35 : 1), y * (1 - .12 * t), t * t * 2.52 - Math.abs(P.getX(i)) * .3); } g.computeVertexNormals(); return g; })();
  const foliage = new Map(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), scale = new THREE.Vector3(), matrix = new THREE.Matrix4();
  for (const L of info.leaves) {
    if (!foliage.has(L.kind)) { const map = picture(`leaf-${L.kind}.png`, { plain: 'clear' }); foliage.set(L.kind, { m: new THREE.MeshLambertMaterial({ map, alphaTest: .42, side: THREE.DoubleSide }), depth: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .42, side: THREE.DoubleSide }) }); }
    const f = foliage.get(L.kind); piece({ x: L.x, z: L.z, reach: ['grass', 'dry', 'root'].includes(L.kind) ? 80 : 300, a: L.p, b: L.s + L.n * 8, art: art(f.m), make() {
      const p = slice(Int16Array, L.p, L.n * 4), q = slice(Int16Array, L.q, L.n * 4), s = slice(Uint8Array, L.s, L.n * 8), I = new THREE.InstancedMesh(L.kind === 'palm' ? frond : card, f.m, L.n), tint = new Float32Array(L.n * 3);
      for (let i = 0; i < L.n; i++) { const a = i * 4, b = i * 8; I.setMatrixAt(i, matrix.compose(at.set(p[a] / 256, p[a + 1] / 256, p[a + 2] / 256), turn.set(q[a], q[a + 1], q[a + 2], q[a + 3]).normalize(), scale.set(s[b] / 40, s[b + 1] / 40, s[b] / 40))); for (let d = 0; d < 3; d++) tint[i * 3 + d] = s[b + 4 + d] / 127; }
      I.instanceColor = new THREE.InstancedBufferAttribute(tint, 3); I.customDepthMaterial = f.depth; I.castShadow = true; I.position.set(L.x, 0, L.z); I.computeBoundingSphere(); return I;
    } });
  }

  // The land: heights every metre, with a photograph-like picture of the surface and fine grain close up. It needs no bytes of the large file.
  const grain = picture('plaster-n.webp', { srgb: false, repeat: true, at: files, plain: 'relief', scale: [1 / info.metres.plaster, 1 / info.metres.plaster] }), H = (i, j) => land.heights.drawn[clamp(j, 0, B.h - 1) * B.w + clamp(i, 0, B.w - 1)] / 200;
  const lies = new Set(info.tiles.map(t => t.e + ',' + t.n));
  for (const t of info.tiles) { const map = picture(t.file, { plain: 'ground' }); piece({ x: B.x0 + t.e + B.tile / 2, z: B.z1 - t.n - B.tile / 2, reach: 420, art: [map], make() {
    const N = B.tile, step = t.px >= 512 ? 1 : 2, W = N / step + 1, pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), uv = new Float32Array(W * W * 2), idx = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const a = t.e + i * step, b = t.n + j * step, k = j * W + i, dx = H(a - 1, b) - H(a + 1, b), dz = H(a, b + 1) - H(a, b - 1), l = Math.hypot(dx, 2, dz); pos.set([B.x0 + a, H(a, b), B.z1 - b], k * 3); nor.set([dx / l, 2 / l, dz / l], k * 3); uv.set([i * step / N, j * step / N], k * 2); if (i && j) idx.push(k - W - 1, k - W, k, k - W - 1, k, k - 1); }
    // Where the baked land ends, a bank closes its edge down to the ground beside it.
    const P = [...pos], Q = [...nor], R = [...uv]; ; for (const [de, dn, first, stride] of [[-1, 0, 0, W], [1, 0, W - 1, W], [0, -1, 0, 1], [0, 1, W * (W - 1), 1]]) {
      if (lies.has(t.e + de * N + ',' + (t.n + dn * N))) continue; const from = P.length / 3; for (let i = 0; i < W; i++) { const k = first + i * stride; P.push(pos[k * 3] + de * 1.5, Math.min(pos[k * 3 + 1] - 3, -.4), pos[k * 3 + 2] - dn * 1.5); Q.push(de * .7, .7, -dn * .7); R.push(uv[k * 2], uv[k * 2 + 1]); if (i) { const a = first + (i - 1) * stride, b = from + i - 1; idx.push(a, k, b, k, from + i, b, a, b, k, k, b, from + i); } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', attribute(new Float32Array(P), 3)); g.setAttribute('normal', attribute(new Float32Array(Q), 3)); g.setAttribute('uv', attribute(new Float32Array(R), 2)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.MeshStandardMaterial({ map, roughness: .95 });
    m.onBeforeCompile = sh => { sh.uniforms.grain = { value: grain }; sh.vertexShader = 'varying vec3 vKrr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vKrr=position;'); sh.fragmentShader = 'varying vec3 vKrr; uniform sampler2D grain;\n' + sh.fragmentShader.replace('#include <map_fragment>', (edge ? `if(${edge}) discard;\n` : '') + '#include <map_fragment>\n vec3 kg=texture2D(grain,vKrr.xz/1.7).rgb+texture2D(grain,vKrr.zx/.53).rgb-1.; float kd=length(vViewPosition); diffuseColor.rgb*=1.+(kg.x+kg.y)*1.1*smoothstep(26.,3.,kd);'); };
    m.customProgramCacheKey = () => name + '-land'; return new THREE.Mesh(g, m);
  } }); }
  // One tiny stand-in for every kind of surface, so that all shaders are made before the start and none during the drive.
  set.samples = () => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', attribute(new Int16Array(12), 4)); g.setAttribute('normal', attribute(new Int8Array(12), 4, true)); g.setAttribute('color', attribute(new Uint8Array(12), 4, true)); g.setAttribute('uv', attribute(new Uint16Array(6), 2, true)); const group = new THREE.Group();
    for (const m of materials.values()) { enrich(m); const o = new THREE.Mesh(g, m); o.receiveShadow = true; group.add(o); } const tile = land.heights && pieces.find(p => !p.b); if (tile) { const o = tile.make(); enrich(o.material); o.receiveShadow = true; group.add(o); }
    for (const f of foliage.values()) { enrich(f.m); const I = new THREE.InstancedMesh(card, f.m, 1); I.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); I.receiveShadow = true; group.add(I); } return group;
  };
  return set;
}
